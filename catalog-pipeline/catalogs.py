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
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

import adapters
from nutrients import UNITS

ROOT = Path(__file__).resolve().parent
SOURCES = json.loads((ROOT / 'sources.json').read_text())
USER_AGENT = 'NutriScan-CatalogBuilder/1.0 (official open datasets; monthly refresh)'
RETRY_STATUSES = {429, 500, 502, 503, 504}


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


def open_url(url, max_attempts=5):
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
                raise
            retry_after = exc.headers.get('Retry-After') if exc.headers else None
            if retry_after and retry_after.isdigit():
                delay = min(120.0, float(retry_after))
            else:
                delay = min(60.0, 5.0 * (2 ** attempt)) + random.uniform(0.0, 2.0)
            time.sleep(delay)
        except Exception:
            if attempt == max_attempts - 1:
                raise
            delay = min(60.0, 5.0 * (2 ** attempt)) + random.uniform(0.0, 2.0)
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
        return [u.strip() for u in override.split('|') if u.strip()]

    if source == 'ciqual':
        # Discover the newest published French workbook within ANSES's official dataset.
        metadata = 'https://entrepot.recherche.data.gouv.fr/api/datasets/:persistentId/?persistentId=doi:10.57745/RDMHWY'
        try:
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
            return ['https://entrepot.recherche.data.gouv.fr/api/access/datafile/' + str(chosen['id'])]
        except Exception:
            fallbacks = _fallback_urls(config)
            if fallbacks:
                return fallbacks
            raise

    if source not in ('fsvo', 'usda'):
        urls = _fallback_urls(config)
        if not urls:
            raise ValueError(f'{source}: no download URL configured')
        return urls

    try:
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
    except Exception:
        fallbacks = _fallback_urls(config)
        if fallbacks:
            return fallbacks
        raise


def download(url, destination, max_bytes=12 * 1024**3):
    with open_url(url) as response, open(destination, 'wb') as out:
        total = 0
        while chunk := response.read(1024 * 1024):
            total += len(chunk)
            if total > max_bytes:
                raise ValueError('Download exceeds configured size limit')
            out.write(chunk)
        if not total:
            raise ValueError('Empty upstream download')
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
    return item.get('kind') == 'supplement' or bool(values)


def build(source, paths, output, countries=('en:france',), chunk_size=1000, upstream=None):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    config = SOURCES[source]
    # Disk spool bounds memory, deduplicates by provider ID and gives deterministic order.
    with tempfile.TemporaryDirectory() as tmp:
        db = sqlite3.connect(str(Path(tmp) / 'spool.db'))
        db.execute('CREATE TABLE records (id TEXT PRIMARY KEY, value TEXT NOT NULL)')
        read, skipped = 0, 0
        for path in paths:
            reader = (
                adapters.workbook(path, source)
                if source in ('ciqual', 'fsvo')
                else (adapters.off(path, countries) if source == 'off' else getattr(adapters, source)(path))
            )
            for item in reader:
                read += 1
                if not validate_record(item, source):
                    skipped += 1
                    continue
                item.update(license=config['license'], attribution=config['attribution'])
                item.setdefault('sourceUrl', config['page'])
                db.execute('INSERT OR REPLACE INTO records VALUES (?, ?)', (item['id'], canonical(item).decode()))
                if read % 1000 == 0:
                    db.commit()
        db.commit()
        count = db.execute('SELECT COUNT(*) FROM records').fetchone()[0]
        if not count:
            raise ValueError(source + ': no usable records; refusing empty pack')
        chunks, rows = [], []

        def emit():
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
            rows.clear()

        for (value,) in db.execute('SELECT value FROM records ORDER BY id'):
            rows.append(json.loads(value))
            if len(rows) == chunk_size:
                emit()
        if rows:
            emit()
        db.close()
    revision = digest(canonical([c['sha256'] for c in chunks]))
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
        'scope': {'countries': list(countries)} if source == 'off' else {'dataset': 'full supplied files'},
        'upstream': upstream or [],
    }
    (output / (source + '-manifest.json')).write_bytes(canonical(manifest))
    return manifest


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--source', required=True, choices=SOURCES)
    p.add_argument('--output', required=True)
    p.add_argument('--input', action='append', help='Already-downloaded official file (repeatable)')
    p.add_argument('--off-countries', default='en:france', help='Comma-separated OFF tags; * = all countries')
    args = p.parse_args()
    countries = () if args.off_countries == '*' else tuple(args.off_countries.split(','))
    with tempfile.TemporaryDirectory() as tmp:
        upstream, paths = [], args.input or []
        if not paths:
            urls = discover(args.source)
            last_error = None
            for url in urls:
                try:
                    temp_paths, temp_upstream = [], []
                    for index, target_url in enumerate([url] if len(urls) > 1 else urls):
                        path = Path(tmp) / ('input-' + str(index) + ('.xlsx' if args.source in ('ciqual', 'fsvo') else '.bin'))
                        temp_upstream.append(download(target_url, path))
                        temp_paths.append(str(path))
                    paths = temp_paths
                    upstream = temp_upstream
                    break
                except Exception as exc:
                    last_error = exc
            if not paths and last_error is not None:
                raise last_error
        result = build(args.source, paths, args.output, countries, upstream=upstream)
        print(json.dumps({'source': args.source, 'count': result['count'], 'revision': result['revision']}))


if __name__ == '__main__':
    main()
                        
