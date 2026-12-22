#!/usr/bin/env python3
"""Validate before publication, retain previous working sources after upstream failures."""
import argparse
import gzip
import json
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path
from catalogs import canonical, digest


def verify_source(entry, directory):
    def verify_chunks(chunks, expected_count):
        total = 0
        for chunk in chunks:
            filename = chunk['file']
            if Path(filename).name != filename:
                raise ValueError('Unsafe asset path')
            data = (directory / filename).read_bytes()
            if len(data) != chunk['bytes'] or digest(data) != chunk['sha256']:
                raise ValueError('Checksum mismatch: ' + filename)
            items = json.loads(gzip.decompress(data))
            if len(items) != chunk['count']:
                raise ValueError('Chunk count mismatch')
            total += len(items)
        if total != expected_count or not total:
            raise ValueError('Empty or inconsistent source')

    if entry.get('countries'):
        seen_codes = set()
        associated_count = 0
        for country in entry['countries']:
            code = country.get('code')
            if not isinstance(code, str) or len(code) != 2 or not code.isalpha() or not code.isupper() or code in seen_codes:
                raise ValueError('Invalid or duplicate OFF country code')
            seen_codes.add(code)
            if (
                not country.get('name')
                or not country.get('revision')
                or not country.get('revisedAt')
                or country.get('count', 0) <= 0
            ):
                raise ValueError('Incomplete OFF country metadata')
            associated_count += country['count']
            verify_chunks(country.get('chunks') or [], country['count'])
        if (
            entry.get('count', 0) <= 0
            or entry['count'] > associated_count
            or not entry.get('revision')
        ):
            raise ValueError('Empty or invalid OFF manifest')
        return

    verify_chunks(entry['chunks'], entry['count'])


def merge(input_dir, output_dir, repository, previous=None):
    root, out = Path(input_dir), Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    old = previous or {'sources': {}}
    sources = dict(old.get('sources', {}))
    failures, changed = [], []
    base = f'https://raw.githubusercontent.com/{repository}/catalogs-dist/'
    for source in ('ciqual', 'fsvo', 'usda', 'tfda', 'dsld', 'off'):
        matches = sorted(root.rglob(source + '-manifest.json'))
        if not matches and source in sources and list(root.rglob(source + '-unchanged')):
            continue  # Upstream identical: published entry and chunks stay as they are.
        if not matches:
            failures.append(source + ': import failed or absent; previous version retained if available')
            continue
        try:
            entry = json.loads(matches[0].read_text())
            verify_source(entry, matches[0].parent)
            previous_entry = sources.get(source)
            if previous_entry and entry['count'] < previous_entry['count'] * .7:
                if source != 'off':
                    raise ValueError('More than 30% of records lost; manual investigation required')
            if not previous_entry or previous_entry['revision'] != entry['revision']:
                changed.append(source)
                entry['checkedAt'] = datetime.now(timezone.utc).isoformat()
            elif previous_entry.get('checkedAt'):
                entry['checkedAt'] = previous_entry['checkedAt']
            else:
                entry['checkedAt'] = datetime.now(timezone.utc).isoformat()
            if source == 'off' and entry.get('countries'):
                previous_countries = {
                    country['code']: country
                    for country in previous_entry.get('countries', [])
                } if previous_entry else {}
                for country in entry['countries']:
                    previous_country = previous_countries.get(country['code'])
                    if previous_country and previous_country.get('revision') == country['revision']:
                        country['revisedAt'] = previous_country.get('revisedAt') or entry['checkedAt']
                    else:
                        country['revisedAt'] = entry['checkedAt']
            for chunk in entry['chunks']:
                shutil.copyfile(matches[0].parent / chunk['file'], out / chunk['file'])
                chunk['url'] = base + chunk['file']
            for country in entry.get('countries', []):
                for chunk in country.get('chunks', []):
                    shutil.copyfile(matches[0].parent / chunk['file'], out / chunk['file'])
                    chunk['url'] = base + chunk['file']
            sources[source] = entry
        except Exception as error:
            failures.append(source + ': ' + str(error))
    manifest = {
        'schemaVersion': 1,
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'sources': sources,
        'errors': failures,
        'changedSources': changed,
    }
    (out / 'catalogs.json').write_bytes(canonical(manifest))
    revision_sources = {}
    for source, entry in sorted(sources.items()):
        revision_sources[source] = {
            'revision': entry.get('revision', ''),
            'checkedAt': entry.get('checkedAt') or datetime.now(timezone.utc).isoformat(),
        }
        if source == 'off':
            revision_sources[source]['countries'] = [
                {
                    key: country[key]
                    for key in ('code', 'name', 'count', 'revision', 'revisedAt')
                }
                for country in entry.get('countries', [])
            ]
    revision_manifest = {
        'schemaVersion': 1,
        'generatedAt': manifest['generatedAt'],
        'sources': revision_sources,
    }
    revision_bytes = canonical(revision_manifest)
    if len(revision_bytes) >= 65536:
        raise ValueError(f'Revision manifest exceeds 64 KiB ({len(revision_bytes)} bytes)')
    (out / 'manifest.json').write_bytes(revision_bytes)
    return manifest


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--input', required=True)
    p.add_argument('--output', required=True)
    p.add_argument('--repository', required=True)
    p.add_argument('--previous')
    a = p.parse_args()
    old = json.loads(Path(a.previous).read_text()) if a.previous and Path(a.previous).exists() else None
    result = merge(a.input, a.output, a.repository, old)
    print(json.dumps({'changed': result['changedSources'], 'errors': result['errors']}))

    # Transmission du statut de changement à GitHub Actions
    github_output = os.environ.get('GITHUB_OUTPUT')
    if github_output:
        has_changes = 'true' if result['changedSources'] else 'false'
        with open(github_output, 'a', encoding='utf-8') as f:
            f.write(f'has_changes={has_changes}\n')
            f.write(f'changed_sources={",".join(result["changedSources"])}\n')
            f.write(f'changed_count={len(result["changedSources"])}\n')

    if not result['sources']:
        raise SystemExit('No valid catalogue to publish')

