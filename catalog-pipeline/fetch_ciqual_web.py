#!/usr/bin/env python3
"""Collecte des fiches Ciqual depuis l'index Elasticsearch de ciqual.anses.fr en JSONL."""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ES_BASE = 'https://ciqual.anses.fr/esearch'
USER_AGENT = 'NutriScan-CatalogBuilder/1.0 (+https://github.com/WENeko/NutriScan)'


def http_json(url, method='GET', payload=None, timeout=45, retries=3):
    data = None
    headers = {
        'User-Agent': USER_AGENT,
        'Accept': 'application/json',
        'Referer': 'https://ciqual.anses.fr/',
    }
    if payload is not None:
        data = json.dumps(payload).encode('utf-8')
        headers['Content-Type'] = 'application/json'

    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode('utf-8-sig'))
        except Exception as exc:
            if attempt == retries - 1:
                raise
            time.sleep(1.5 * (attempt + 1))


def fetch_hits():
    query = {
        'size': 5000,
        'query': {'match_all': {}},
    }
    endpoints = [
        (f'{ES_BASE}/_search', 'POST', query),
        (f'{ES_BASE}/aliment/_search', 'POST', query),
        (f'{ES_BASE}/aliments/_search', 'POST', query),
        (f'{ES_BASE}/_search?size=5000', 'GET', None),
    ]
    last_err = None
    for url, method, payload in endpoints:
        try:
            res = http_json(url, method=method, payload=payload)
            hits = ((res or {}).get('hits') or {}).get('hits') or []
            if hits:
                print(f'[fetch_ciqual_web] {len(hits)} hits via {method} {url}', file=sys.stderr)
                return hits
        except Exception as exc:
            last_err = exc
            print(f'[fetch_ciqual_web] échec {method} {url}: {exc}', file=sys.stderr)
    raise RuntimeError(f'Impossible de lire l’index Elasticsearch Ciqual: {last_err}')


def normalize_hit(hit):
    src = hit.get('_source') if isinstance(hit, dict) else None
    if not isinstance(src, dict):
        return None

    code = str(src.get('code') or src.get('alim_code') or hit.get('_id') or '').strip()
    name = str(src.get('nomFr') or src.get('alim_nom_fr') or src.get('name') or '').strip()
    if not code or not name:
        return None

    nutrients = {}
    compos = src.get('compos') or []
    if isinstance(compos, list):
        for comp in compos:
            if not isinstance(comp, dict):
                continue
            label = str(
                comp.get('constNomFr')
                or comp.get('nomConst')
                or comp.get('libelle')
                or comp.get('name')
                or ''
            ).strip()
            val = comp.get('compoTeneur')
            if val is None:
                val = comp.get('teneur')
            if label and val not in (None, '', '-'):
                nutrients[label] = str(val).strip()

    # Certaines versions exposent aussi alimentDtos / constituant
    if not nutrients and isinstance(src.get('constituant'), dict):
        for k, v in src['constituant'].items():
            if v not in (None, '', '-'):
                nutrients[str(k)] = v

    return {
        'alim_code': code,
        'alim_nom_fr': name,
        'nutrients': nutrients,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--output', required=True, help='Fichier .jsonl de sortie')
    p.add_argument('--limit', type=int, default=0, help='Limiter le nombre de fiches (0 = tout)')
    args = p.parse_args()

    hits = fetch_hits()
    if args.limit > 0:
        hits = hits[: args.limit]

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)

    written = 0
    with_nutrients = 0
    with out.open('w', encoding='utf-8') as f:
        for hit in hits:
            rec = normalize_hit(hit)
            if not rec:
                continue
            f.write(json.dumps(rec, ensure_ascii=False) + '\n')
            written += 1
            if rec['nutrients']:
                with_nutrients += 1

    if not written:
        raise RuntimeError('0 fiche Ciqual normalisée depuis Elasticsearch')
    print(
        f'[fetch_ciqual_web] écrit {written} fiches (dont {with_nutrients} avec nutriments) dans {out}',
        file=sys.stderr,
    )


if __name__ == '__main__':
    main()
    
