#!/usr/bin/env python3
"""Collecte temporaire des fiches Ciqual depuis https://ciqual.anses.fr/ en JSONL."""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = 'https://ciqual.anses.fr'
USER_AGENT = 'NutriScan-CatalogBuilder/1.0 (+https://github.com/WENeko/NutriScan)'


def fetch_json(url, timeout=30, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    'User-Agent': USER_AGENT,
                    'Accept': 'application/json, text/plain, */*',
                    'Referer': f'{BASE}/',
                },
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode('utf-8-sig')
                return json.loads(raw)
        except Exception as exc:
            if attempt == retries - 1:
                raise
            time.sleep(1.5 * (attempt + 1))


def discover_foods():
    # Endpoints typiques de la SPA Ciqual
    candidates = [
        f'{BASE}/cms/sites/default/files/ind/aliments.json',
        f'{BASE}/api/aliments',
        f'{BASE}/api/foods',
    ]
    last_err = None
    for url in candidates:
        try:
            data = fetch_json(url)
            if isinstance(data, list) and data:
                print(f'[fetch_ciqual_web] index trouvé: {url} ({len(data)} entrées)', file=sys.stderr)
                return data
            if isinstance(data, dict) and any(isinstance(data.get(k), list) for k in ('data', 'items', 'aliments', 'foods')):
                for k in ('data', 'items', 'aliments', 'foods'):
                    if isinstance(data.get(k), list) and data[k]:
                        print(f'[fetch_ciqual_web] index trouvé: {url} ({len(data[k])} entrées)', file=sys.stderr)
                        return data[k]
        except Exception as exc:
            last_err = exc
            print(f'[fetch_ciqual_web] échec index {url}: {exc}', file=sys.stderr)
    raise RuntimeError(f'Impossible de trouver l’index JSON sur {BASE}: {last_err}')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--output', required=True, help='Fichier .jsonl de sortie')
    p.add_argument('--delay', type=float, default=0.05, help='Pause entre requêtes (s)')
    p.add_argument('--limit', type=int, default=0, help='Limiter le nombre de fiches (0 = tout)')
    args = p.parse_args()

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)

    foods = discover_foods()
    if args.limit > 0:
        foods = foods[:args.limit]

    written = 0
    with out.open('w', encoding='utf-8') as f:
        for idx, item in enumerate(foods, 1):
            if not isinstance(item, dict):
                continue
            code = str(item.get('alim_code') or item.get('code') or '').strip()
            name = str(item.get('alim_nom_fr') or item.get('name') or item.get('label') or '').strip()
            nutrients = item.get('nutrients') or item.get('constituents') or item.get('composition')
            if isinstance(nutrients, dict) and code and name:
                f.write(json.dumps({'alim_code': code, 'alim_nom_fr': name, 'nutrients': nutrients}, ensure_ascii=False) + '\n')
                written += 1
                continue
            if code:
                for detail_url in (
                    f'{BASE}/api/aliments/{code}',
                    f'{BASE}/api/foods/{code}',
                ):
                    try:
                        detail = fetch_json(detail_url, retries=2)
                        if isinstance(detail, dict):
                            f.write(json.dumps(detail, ensure_ascii=False) + '\n')
                            written += 1
                            break
                    except Exception:
                        continue
            if args.delay > 0:
                time.sleep(args.delay)
            if idx % 200 == 0:
                print(f'[fetch_ciqual_web] progression: {idx}/{len(foods)} (écrits: {written})', file=sys.stderr)

    if not written:
        raise RuntimeError('Aucune fiche exploitable récupérée depuis ciqual.anses.fr')
    print(f'[fetch_ciqual_web] terminé: {written} fiches écrites dans {out}', file=sys.stderr)


if __name__ == '__main__':
    main()
  
