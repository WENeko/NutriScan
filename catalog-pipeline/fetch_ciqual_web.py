#!/usr/bin/env python3
"""Collecte des fiches Ciqual depuis l'index Elasticsearch de ciqual.anses.fr en JSONL."""
import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

ES_BASE = 'https://ciqual.anses.fr/esearch'
USER_AGENT = 'NutriScan-CatalogBuilder/1.0 (+https://github.com/WENeko/NutriScan)'
PAGE_SIZE = 1000
MAX_HITS_CAP = 10000  # Limite classique from/size d'Elasticsearch sans scroll/search_after


def http_json(url, method='GET', payload=None, timeout=15, retries=2):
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
        except Exception:
            if attempt == retries - 1:
                raise
            time.sleep(1.0 * (attempt + 1))


def _extract_total(res):
    total = ((res or {}).get('hits') or {}).get('total')
    if isinstance(total, dict):
        return int(total.get('value') or 0)
    if isinstance(total, (int, float)):
        return int(total)
    return None


def detect_search_endpoint():
    probe = {'from': 0, 'size': 1, 'query': {'match_all': {}}}
    candidates = [
        (f'{ES_BASE}/aliments/_search', 'POST', probe),
        (f'{ES_BASE}/_search', 'POST', probe),
        (f'{ES_BASE}/aliment/_search', 'POST', probe),
    ]
    last_err = None
    for url, method, payload in candidates:
        try:
            res = http_json(url, method=method, payload=payload, timeout=15, retries=2)
            hits = ((res or {}).get('hits') or {}).get('hits')
            if isinstance(hits, list):
                total = _extract_total(res)
                print(
                    f'[fetch_ciqual_web] endpoint détecté: {method} {url} (total={total})',
                    file=sys.stderr,
                )
                return url, method, total
        except Exception as exc:
            last_err = exc
            print(f'[fetch_ciqual_web] échec sonde {method} {url}: {exc}', file=sys.stderr)
    raise RuntimeError(f'Impossible de lire l’index Elasticsearch Ciqual: {last_err}')


def fetch_hits(limit=0, page_size=PAGE_SIZE, delay=0.15):
    page_size = max(1, min(int(page_size), 1000))
    url, method, total = detect_search_endpoint()

    target = MAX_HITS_CAP
    if total is not None and total > 0:
        target = min(target, total)
    if limit > 0:
        target = min(target, limit)

    all_hits = []
    offset = 0

    while offset < target:
        current_size = min(page_size, target - offset)
        payload = {
            'from': offset,
            'size': current_size,
            'query': {'match_all': {}},
        }
        res = http_json(url, method=method, payload=payload, timeout=15, retries=2)
        hits = ((res or {}).get('hits') or {}).get('hits') or []
        if not hits:
            break

        all_hits.extend(hits)
        offset += len(hits)
        print(
            f'[fetch_ciqual_web] page récupérée: {len(hits)} hits (cumul={len(all_hits)})',
            file=sys.stderr,
        )

        if len(hits) < current_size:
            break
        if delay > 0 and offset < target:
            time.
            
