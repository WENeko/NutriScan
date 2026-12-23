#!/usr/bin/env python3
"""Build independently downloadable packs. Output never lives under public/ or android/."""
import argparse
import gzip
import hashlib
import json
import os
import random
import re
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

import adapters
import pycountry
from nutrients import UNITS

ROOT = Path(__file__).resolve().parent
SOURCES = json.loads((ROOT / 'sources.json').read_text())
USER_AGENT = 'NutriScan-CatalogBuilder/1.0 (official open datasets; monthly refresh)'
RETRY_STATUSES = {429, 500, 502, 503, 504}
DEFAULT_MAX_ATTEMPTS = int(os.environ.get('CATALOG_MAX_ATTEMPTS', '3'))
DEFAULT_MAX_DOWNLOAD_BYTES = int(os.environ.get('CATALOG_MAX_DOWNLOAD_BYTES', str(64 * 1024**3)))


def log(message):
    print(f'[catalogs] {message}', file=sys.stderr, flush=True)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.links.extend(v for k, v in attrs if k == 'href')


def open_url(url, max_attempts=DEFAULT_MAX_ATTEMPTS):
    if urllib.parse.urlparse(url).scheme != 'https':
        raise ValueError('HTTPS source required')
    for attempt in range(max_attempts):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    'User-Agent': USER_AGENT,
                    'Accept': 'application/json, text/html, application/octet-stream, */*',
                },
            )
            return urllib.request.urlopen(req, timeout=90)
        except urllib.error.HTTPError as exc:
            if exc.code not in RETRY_STATUSES or attempt == max_attempts - 1:
                log(f'HTTP {exc.code} on {url} (attempt {attempt + 1}/{max_attempts}, giving up)')
                raise
            retry_after = exc.headers.get('Retry-After') if exc.headers else None
            if retry_after and retry_after.isdigit():
                delay = min(120.0, float(retry_after))
            else:
                delay = min(45.0, 4.0 * (2 ** attempt)) + random.uniform(0.0, 2.0)
            log(f'HTTP {exc.code} on {url} (attempt {attempt + 1}/{max_attempts}, retry in {delay:.1f}s)')
            time.sleep(delay)
        except Exception as exc:
            if attempt == max_attempts - 1:
                log(f'Error {type(exc).__name__} on {url} (attempt {attempt + 1}/{max_attempts}, giving up)')
                raise
            delay = min(45.0, 4.0 * (2 ** attempt)) + random.uniform(0.0, 2.0)
            log(f'Error {type(exc).__name__} on {url} (attempt {attempt + 1}/{max_attempts}, retry in {delay:.1f}s)')
            time.sleep(delay)


def _fallback_urls(config):
    urls = []
    extra = config.get('fallbackUrls')
    if isinstance(extra, list):
        urls.extend(u for u in extra if isinstance(u, str) and u.strip())
    direct = config.get('url')
    if isinstance(direct, str) and direct.strip() and direct not in urls:
        urls.append(direct)
    return urls


def discover(source):
    config = SOURCES[source]
    override = os.environ.get(source.upper() + '_URL')
    if override:
        urls = [u.strip() for u in override.split('|') if u.strip()]
        log(f'{source}: using override URL(s): {urls}')
        return urls

    if source == 'ciqual':
        metadata = 'https://entrepot.recherche.data.gouv.fr/api/datasets/:persistentId/?persistentId=doi:10.57745/RDMHWY'
        try:
            log(f'{source}: querying Dataverse metadata')
            with open_url(metadata) as response:
                data = json.load(response)
            files = data['data']['latestVersion']['files']
            candidates = [
                f['dataFile']
                for f in files
                if re.search(r'ciqual.*FR.*\.xlsx$', f['dataFile']['filename'], re.I)
            ]
            if not candidates:
                raise ValueError('CIQUAL: official French workbook not found')
            chosen = sorted(candidates, key=lambda f: f['filename'])[-1]
            url = 'https://entrepot.recherche.data.gouv.fr/api/access/datafile/' + str(chosen['id'])
            log(f'{source}: discovered {chosen["filename"]} -> {url}')
            return [url]
        except Exception as exc:
            fallbacks = _fallback_urls(config)
            if fallbacks:
                log(f'{source}: discover failed ({exc}); falling back to {fallbacks}')
                return fallbacks
            raise

    if source not in ('fsvo', 'usda'):
        urls = _fallback_urls(config)
        if not urls:
            raise ValueError(f'{source}: no download URL configured')
        return urls

    try:
        log(f'{source}: scraping {config["page"]}')
        with open_url(config['page']) as response:
            parser = Links()
            parser.feed(response.read().decode('utf-8', errors='replace'))
        links = [urllib.parse.urljoin(config['page'], x) for x in parser.links]
        if source == 'fsvo':
            selected = sorted(
                set(x for x in links if re.search(r'(Swiss_food_composition|Schweizer.*N.hrwert).*\.xlsx$', x, re.I))
            )
            if not selected:
                raise ValueError('FSVO: official workbook link not found')
            return [selected[-1]]
        result = []
        for family in ('foundation', 'sr_legacy'):
            selected = sorted(
                set(x for x in links if re.search('FoodData_Central_' + family + r'_food_json_[\d-]+\.zip$', x))
            )
            if not selected:
                raise ValueError('USDA: ' + family + ' archive not found')
            result.append(selected[-1])
        return result
    except Exception as exc:
        fallbacks = _fallback_urls(config)
        if fallbacks:
            log(f'{source}: discover failed ({exc}); falling back to {fallbacks}')
            return fallbacks
        raise


def pipeline_revision():
    """Parsing rules version: a rule change must rebuild even when upstream is unchanged."""
    return digest(b''.join(
        (ROOT / name).read_bytes()
        for name in ('nutrients.py', 'adapters.py', 'catalogs.py', 'requirements.txt')
    ))


def head(url):
    req = urllib.request.Request(url, method='HEAD', headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as response:
        length = response.headers.get('Content-Length')
        return {
            'etag': response.headers.get('ETag'),
            'lastModified': response.headers.get('Last-Modified'),
            'bytes': int(length) if length and length.isdigit() else None,
        }


def same_upstream(previous, current):
    if previous.get('etag') and current.get('etag'):
        return previous['etag'] == current['etag']
    return bool(
        previous.get('lastModified')
        and previous['lastModified'] == current.get('lastModified')
        and previous.get('bytes')
        and previous['bytes'] == current.get('bytes')
    )


def upstream_unchanged(previous_entry, urls):
    """True only when every previously used file is provably identical upstream."""
    if not previous_entry or previous_entry.get('pipeline') != pipeline_revision():
        return False
    known = {u.get('url'): u for u in previous_entry.get('upstream') or []}
    if not known or set(known) != set(urls):
        return False
    try:
        return all(same_upstream(known[url], head(url)) for url in urls)
    except Exception as exc:
        log(f'HEAD check failed ({exc}); rebuilding')
        return False


def download(url, destination, max_bytes=DEFAULT_MAX_DOWNLOAD_BYTES):
    log(f'downloading {url}')
    with open_url(url) as response, open(destination, 'wb') as out:
        length = response.headers.get('Content-Length')
        if max_bytes is not None and length and length.isdigit() and int(length) > max_bytes:
            raise ValueError('Download exceeds configured size limit')
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if max_bytes is not None and total > max_bytes:
                raise ValueError('Download exceeds configured size limit')
            out.write(chunk)
        if not total:
            raise ValueError('Empty upstream download')
        log(f'downloaded {total} bytes from {url}')
        return {
            'url': url,
            'bytes': total,
            'etag': response.headers.get('ETag'),
            'lastModified': response.headers.get('Last-Modified'),
        }


def validate_record(item, source):
    if item.get('source') != source or not item.get('id', '').startswith(source + ':') or not item.get('name', '').strip():
        raise ValueError('Invalid identity/name/source')
    values = item.get('per100', item.get('perServing', {}))
    if not isinstance(values, dict) or any(
        k not in UNITS or not isinstance(v, (int, float)) or v < 0 for k, v in values.items()
    ):
        raise ValueError('Invalid nutrients')
    canonical(item)  # Reject NaN/Infinity too.

    if source == 'off':
        cal = values.get('calories')
        p = values.get('proteins')
        c = values.get('carbs')
        f = values.get('fats')
        if cal is None or p is None or c is None or f is None:
            return False

        if not (0 <= p <= 100 and 0 <= c <= 100 and 0 <= f <= 100 and 0 <= cal <= 900):
            return False
        if p + c + f > 105:
            return False

        calc = 4.0 * p + 4.0 * c + 9.0 * f
        if cal > 50 and calc < 10:
            return False
        if calc > 80 and cal < 20:
            return False
        if calc >= 20:
            diff = abs(cal - calc)
            if diff > max(50.0, 0.50 * calc):
                return False

        name = str(item.get('name') or '').strip()
        barcode = str(item.get('barcode') or '').strip()
        if len(name) < 2 or len(barcode) < 4:
            return False

        if float(item.get('scans') or 0) < 1.0:
            return False

    return item.get('kind') == 'supplement' or bool(values)


def _select_reader(source, path, countries):
    p = Path(path)
    if source == 'ciqual':
        if p.is_dir() or p.suffix.lower() in ('.jsonl', '.zip'):
            if p.suffix.lower() == '.zip' and zipfile.is_zipfile(p):
                with zipfile.ZipFile(p) as z:
                    names = [n.lower() for n in z.namelist()]
                if any(n.endswith('.xlsx') for n in names) and not any(n.endswith('.json') for n in names):
                    return adapters.workbook(path, source)
            return adapters.ciqual_fragments(path)
        return adapters.workbook(path, source)
    if source == 'fsvo':
        return adapters.workbook(path, source)
    if source == 'off':
        return adapters.off(path, countries)
    return getattr(adapters, source)(path)


def build(source, paths, output, countries=(), chunk_size=1000, upstream=None, degraded_source=None):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    config = SOURCES[source]
    if source == 'off':
        adapters.UNMAPPED_OFF_COUNTRY_TAGS.clear()
    with tempfile.TemporaryDirectory() as tmp:
        import math
        db = sqlite3.connect(str(Path(tmp) / 'spool.db'))
        db.execute('CREATE TABLE records (id TEXT PRIMARY KEY, score REAL, value TEXT NOT NULL)')
        if source == 'off':
            db.execute('CREATE TABLE record_countries (food_id TEXT NOT NULL, country TEXT NOT NULL, PRIMARY KEY (food_id, country))')
            db.execute('CREATE INDEX record_countries_country ON record_countries(country)')
        read, skipped = 0, 0
        selected_country_codes = {
            code
            for tag in countries
            for code in adapters.extract_iso_countries(tag)
        }
        for path in paths:
            reader = _select_reader(source, path, countries)
            for item in reader:
                read += 1
                if not validate_record(item, source):
                    skipped += 1
                    continue
                item.update(license=config['license'], attribution=config['attribution'])
                item.setdefault('sourceUrl', config['page'])
                
                score = 0.0
                if source == 'off':
                    scans = float(item.get('scans') or 0)
                    completeness = float(item.get('completeness') or 0)
                    ts = float(item.get('sourceVersion') or 0)
                    scan_score = min(50.0, 12.5 * math.log10(1.0 + max(0.0, scans)))
                    comp_score = min(30.0, max(0.0, completeness) * 30.0)
                    age_s = max(0.0, 1798000000.0 - ts)
                    fresh_score = max(0.0, min(20.0, 20.0 * (1.0 - age_s / (8 * 365 * 86400))))
                    score = scan_score + comp_score + fresh_score

                existing = db.execute('SELECT score FROM records WHERE id = ?', (item['id'],)).fetchone()
                if existing is None or score >= existing[0]:
                    db.execute('INSERT OR REPLACE INTO records VALUES (?, ?, ?)', (item['id'], score, canonical(item).decode()))
                if source == 'off':
                    item_countries = set(item.get('countries') or [])
                    if selected_country_codes:
                        item_countries.intersection_update(selected_country_codes)
                    db.executemany(
                        'INSERT OR IGNORE INTO record_countries (food_id, country) VALUES (?, ?)',
                        ((item['id'], code) for code in item_countries),
                    )
                if read % 1000 == 0:
                    db.commit()
        db.commit()

        count = (
            db.execute('SELECT COUNT(DISTINCT food_id) FROM record_countries').fetchone()[0]
            if source == 'off'
            else db.execute('SELECT COUNT(*) FROM records').fetchone()[0]
        )
        if not count:
            raise ValueError(source + ': no usable records; refusing empty pack')

        def emit(rows):
            chunks = []
            if not rows:
                return chunks
            raw = canonical(rows)
            compressed = gzip.compress(raw, mtime=0)
            sha = digest(compressed)
            filename = f'{source}-{sha}.json.gz'
            (output / filename).write_bytes(compressed)
            chunks.append({
                'file': filename,
                'sha256': sha,
                'bytes': len(compressed),
                'uncompressedBytes': len(raw),
                'count': len(rows),
                'encoding': 'gzip',
            })
            return chunks

        countries_manifest = []
        if source == 'off':
            revised_at = datetime.now(timezone.utc).isoformat()
            country_codes = db.execute('SELECT DISTINCT country FROM record_countries').fetchall()
            for (code,) in country_codes:
                country = pycountry.countries.get(alpha_2=code)
                if country is None:
                    continue
                country_count = db.execute(
                    'SELECT COUNT(*) FROM record_countries WHERE country = ?', (code,)
                ).fetchone()[0]
                country_chunks, rows = [], []
                for (value,) in db.execute(
                    'SELECT r.value FROM records r JOIN record_countries c ON c.food_id = r.id '
                    'WHERE c.country = ? ORDER BY r.score DESC, r.id ASC',
                    (code,),
                ):
                    rows.append(json.loads(value))
                    if len(rows) == chunk_size:
                        country_chunks.extend(emit(rows))
                        rows = []
                if rows:
                    country_chunks.extend(emit(rows))
                country_revision = digest(canonical([chunk['sha256'] for chunk in country_chunks]))
                countries_manifest.append({
                    'code': code,
                    'name': country.name,
                    'count': country_count,
                    'revision': country_revision,
                    'revisedAt': revised_at,
                    'chunks': country_chunks,
                })
            countries_manifest.sort(key=lambda entry: (entry['name'].casefold(), entry['code']))
            revision = digest(canonical([
                [entry['code'], entry['name'], entry['count'], entry['revision']]
                for entry in countries_manifest
            ]))
            chunks = []
        else:
            chunks, rows = [], []
            for (value,) in db.execute('SELECT value FROM records ORDER BY score DESC, id ASC'):
                rows.append(json.loads(value))
                if len(rows) == chunk_size:
                    chunks.extend(emit(rows))
                    rows = []
            if rows:
                chunks.extend(emit(rows))
            revision = digest(canonical([c['sha256'] for c in chunks]))
        db.close()
    manifest = {
        'name': config['name'],
        'source': source,
        'revision': revision,
        'count': count,
        'read': read,
        'skipped': skipped,
        'license': config['license'],
        'attribution': config['attribution'],
        'sourcePage': config['page'],
        'nutrientUnits': UNITS,
        'chunks': chunks,
        'scope': {'countries': [entry['code'] for entry in countries_manifest]} if source == 'off' else {'dataset': 'full supplied files'},
        'upstream': upstream or [],
        'pipeline': pipeline_revision(),
    }
    if source == 'off':
        manifest['countries'] = countries_manifest
        manifest['unmappedCountryTags'] = sorted(adapters.UNMAPPED_OFF_COUNTRY_TAGS)
    if degraded_source:
        manifest['degradedSource'] = degraded_source
    (output / (source + '-manifest.json')).write_bytes(canonical(manifest))
    return manifest


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--source', required=True, choices=SOURCES)
    p.add_argument('--output', required=True)
    p.add_argument('--input', action='append', help='Already-downloaded official file or fragment archive (repeatable)')
    p.add_argument('--off-countries', default='*', help='Comma-separated OFF tags; * = all countries')
    p.add_argument('--previous', help='Previously published catalogs.json, to skip unchanged upstream files')
    args = p.parse_args()
    countries = () if args.off_countries == '*' else tuple(args.off_countries.split(','))
    degraded_source = None
    with tempfile.TemporaryDirectory() as tmp:
        upstream, paths = [], args.input or []
        if paths:
            if args.source == 'ciqual' and any(
                Path(x).is_dir() or Path(x).suffix.lower() in ('.jsonl', '.zip') for x in paths
            ):
                degraded_source = 'ciqual-web-fragments'
        else:
            discovered = discover(args.source)
            previous_entry = None
            if args.previous and Path(args.previous).is_file() and os.environ.get('CATALOG_FORCE') != 'true':
                try:
                    previous_entry = json.loads(Path(args.previous).read_text()).get('sources', {}).get(args.source)
                except Exception as exc:
                    log(f'{args.source}: unreadable previous manifest ({exc})')
            checked = discovered if args.source == 'usda' else discovered[:1]
            if upstream_unchanged(previous_entry, checked):
                Path(args.output).mkdir(parents=True, exist_ok=True)
                (Path(args.output) / (args.source + '-unchanged')).write_text(previous_entry['revision'])
                log(f'{args.source}: upstream unchanged; download skipped')
                print(json.dumps({'source': args.source, 'unchanged': True, 'revision': previous_entry['revision']}))
                return
            if args.source == 'usda':
                for index, url in enumerate(discovered):
                    path = Path(tmp) / f'input-{index}.bin'
                    upstream.append(download(url, path))
                    paths.append(str(path))
            else:
                fallbacks = [u for u in _fallback_urls(SOURCES[args.source]) if u not in discovered]
                candidates = discovered + fallbacks
                last_error = None
                for index, url in enumerate(candidates):
                    ext = '.xlsx' if args.source in ('ciqual', 'fsvo') else '.bin'
                    path = Path(tmp) / f'input-{index}{ext}'
                    try:
                        meta = download(url, path)
                    except Exception as exc:
                        last_error = exc
                        log(f'{args.source}: download fallback failed for {url} ({exc})')
                        continue
                    upstream.append(meta)
                    paths.append(str(path))
                    if args.source == 'ciqual' and Path(path).suffix.lower() in ('.jsonl', '.zip') and zipfile.is_zipfile(path):
                        with zipfile.ZipFile(path) as z:
                            names = [n.lower() for n in z.namelist()]
                        if any(n.endswith('.json') for n in names):
                            degraded_source = 'ciqual-web-fragments'
                    break
                if not paths and last_error is not None:
                    raise last_error
        result = build(
            args.source,
            paths,
            args.output,
            countries,
            upstream=upstream,
            degraded_source=degraded_source,
        )
        print(json.dumps({'source': args.source, 'count': result['count'], 'revision': result['revision']}))


if __name__ == '__main__':
    main()
                
