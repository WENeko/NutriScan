"""Read official files as streams; no calls to the app's backend."""
import csv
import gzip
import io
import json
import re
import zipfile
from pathlib import Path

import ijson
import openpyxl
from nutrients import FDC, OFF, PREFERENCE, TFDA, convert, label_key, label_unit, number, text


def record(source, identity, name, values, **extra):
    return {
        'id': f'{source}:{identity}',
        'source': source,
        'name': str(name).strip(),
        'aliases': [],
        'kind': 'food',
        'basis': {'quantity': 100, 'unit': 'g'},
        'per100': values,
        **extra,
    }


def workbook(path, source):
    w = openpyxl.load_workbook(path, read_only=True, data_only=True)
    found = False
    try:
        for sheet in w:
            header = None
            id_i = name_i = -1
            fields = []
            for row in sheet.values:
                if not row:
                    continue
                if header is None:
                    h = [text(x) for x in row]
                    ids = ['alim_code', 'id']
                    names = ['alim_nom_fr', 'nom', 'name']
                    if not any(x in h for x in ids) or not any(x in h for x in names):
                        continue
                    header = list(row)
                    id_i = next(i for i, x in enumerate(h) if x in ids)
                    name_i = next(i for i, x in enumerate(h) if x in names)
                    fields = [(i, label_key(x), label_unit(x)) for i, x in enumerate(header)]
                    if sum(k is not None for _, k, _ in fields) < 4:
                        raise ValueError(f'{source}: unrecognised nutrient columns')
                    found = True
                    continue
                if len(row) <= max(id_i, name_i):
                    continue
                if row[id_i] is None or not row[name_i]:
                    continue
                values, flags = {}, {}
                for i, key, unit in fields:
                    if not key or not unit or key in values or i >= len(row):
                        continue
                    v = convert(row[i], unit, key)
                    if v is not None:
                        values[key] = v
                        if source == 'fsvo' and i + 1 < len(row) and re.search('estimat|schatz', text(row[i + 1])):
                            flags[key] = 'estimated'
                    elif row[i] not in (None, '', '-'):
                        flags[key] = 'unquantified'
                aliases = []
                for i, h in enumerate(header):
                    if i < len(row) and text(h) in ('synonyms', 'synonyme', 'synonymes', 'alim_nom_eng') and row[i]:
                        aliases.extend(re.split('[;|]', str(row[i])))
                basis = {'quantity': 100, 'unit': 'g'}
                for i, h in enumerate(header):
                    if i < len(row) and text(h) in ('matrix unit', 'bezugseinheit') and 'ml' in text(row[i]):
                        basis['unit'] = 'ml'
                identity = str(row[id_i])
                if source == 'fsvo':
                    identity = ('b' if re.search('brand|marken', sheet.title, re.I) else 'g') + identity
                yield record(
                    source,
                    identity,
                    row[name_i],
                    values,
                    aliases=[s.strip() for s in aliases if s and s.strip()],
                    basis=basis,
                    nutrientFlags=flags,
                    carbohydrateConvention='available',
                )
        if not found:
            raise ValueError(f'{source}: food header not found')
    finally:
        w.close()


def usda_food(food):
    values, preferences, flags = {}, {}, {}
    for entry in food.get('foodNutrients') or []:
        n = entry.get('nutrient') or {}
        nid = n.get('id', entry.get('nutrientId'))
        key = FDC.get(nid)
        if not key:
            continue
        v = convert(entry.get('amount', entry.get('value')), n.get('unitName', entry.get('unitName')), key)
        priority = PREFERENCE.get(nid, 0)
        if v is not None and priority < preferences.get(key, 99):
            values[key], preferences[key] = v, priority
            if nid in (2047, 2048):
                flags[key] = 'source-atwater'
            else:
                flags.pop(key, None)
    return record(
        'usda',
        food['fdcId'],
        food['description'],
        values,
        nutrientFlags=flags,
        carbohydrateConvention='total_including_fiber',
        sourceVersion=food.get('publicationDate'),
        servings=food.get('foodPortions') or [],
    )


def usda(path):
    with zipfile.ZipFile(path) as z:
        files = [n for n in z.namelist() if n.lower().endswith('.json')]
        if not files:
            raise ValueError('USDA: JSON missing from archive')
        for name in files:
            with z.open(name) as f:
                prefix = next((p for p, event, _ in ijson.parse(f) if event == 'start_array'), None)
            if prefix is None:
                raise ValueError('USDA: array missing')
            with z.open(name) as f:
                for food in ijson.items(f, (prefix + '.item') if prefix else 'item', use_float=True):
                    if food.get('fdcId') is not None and food.get('description'):
                        yield usda_food(food)


def _tfda_rows_from_json(path):
    payload = json.loads(Path(path).read_text(encoding='utf-8-sig'))
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ('records', 'data', 'items', 'results'):
            if isinstance(payload.get(key), list):
                return payload[key]
    raise ValueError('TFDA: unsupported JSON structure')


def _tfda_ingest_rows(rows):
    foods = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        identity = str(row.get('整合編號') or '').strip()
        if not identity:
            continue
        if identity not in foods:
            raw_en = str(row.get('樣品英文名稱') or '')
            english = [s.strip() for s in raw_en.split(';') if s.strip()]
            zh_name = str(row.get('樣品名稱') or '').strip()
            name = english[0] if english else zh_name
            if not name:
                continue
            if english and not re.search(r'\b(raw|cooked|boiled|fried|dried|steamed|baked)\b', name, re.I):
                description = str(row.get('內容物描述') or '')
                if re.search('樣品狀態:\\s*生', description):
                    name += ', raw'
                elif re.search('樣品狀態:\\s*熟', description):
                    name += ', cooked'
            aliases = [a for a in (zh_name, *english[1:]) if a]
            foods[identity] = record(
                'tfda',
                identity,
                name,
                {},
                aliases=aliases,
                carbohydrateConvention='total_including_fiber',
            )
        food = foods[identity]
        item = str(row.get('分析項') or '').strip()
        key = TFDA.get(item)
        if not key:
            continue
        unit = str(row.get('含量單位') or '').strip()
        v = convert(row.get('每100克含量'), unit, key)
        if v is not None and (key not in food['per100'] or item == '修正熱量'):
            food['per100'][key] = v
    return foods.values()


def tfda(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            csv_name = next((n for n in z.namelist() if n.lower().endswith('.csv')), None)
            if csv_name:
                with z.open(csv_name) as raw:
                    with io.TextIOWrapper(raw, encoding='utf-8-sig') as f:
                        reader = csv.DictReader(f)
                        if not {'整合編號', '樣品名稱', '分析項', '每100克含量'}.issubset(reader.fieldnames or []):
                            raise ValueError('TFDA: unsupported CSV columns')
                        yield from _tfda_ingest_rows(reader)
                return
            json_name = next((n for n in z.namelist() if n.lower().endswith('.json')), None)
            if json_name:
                with z.open(json_name) as raw:
                    payload = json.loads(raw.read().decode('utf-8-sig'))
                rows = payload if isinstance(payload, list) else next(
                    (payload[k] for k in ('records', 'data', 'items', 'results') if isinstance(payload.get(k), list)),
                    None,
                )
                if rows is None:
                    raise ValueError('TFDA: unsupported JSON structure in archive')
                yield from _tfda_ingest_rows(rows)
                return
            raise ValueError('TFDA: no CSV or JSON found in archive')

    raw_bytes = Path(path).read_bytes()
    stripped = raw_bytes.lstrip()
    if stripped.startswith((b'[', b'{')):
        yield from _tfda_rows_from_json(path)
        return

    with io.TextIOWrapper(io.BytesIO(raw_bytes), encoding='utf-8-sig') as f:
        reader = csv.DictReader(f)
        if not {'整合編號', '樣品名稱', '分析項', '每100克含量'}.issubset(reader.fieldnames or []):
            raise ValueError('TFDA: unsupported CSV columns')
        yield from _tfda_ingest_rows(reader)


def dsld_label(label):
    if label.get('id') is None or not label.get('fullName'):
        return None
    serving_sizes = label.get('servingSizes') or []
    serving = next((s for s in serving_sizes if isinstance(s, dict) and s.get('order') == 1), {})
    quantity = number(serving.get('minQuantity'))
    unit = serving.get('unit')
    ingredients, per_serving = [], {}
    stack = list(label.get('ingredientRows') or [])
    while stack:
        row = stack.pop(0)
        if not isinstance(row, dict):
            continue
        stack.extend(row.get('nestedRows') or [])
        quantities = [q for q in (row.get('quantity') or []) if isinstance(q, dict) and q.get('servingSizeOrder') == 1]
        q = quantities[0] if quantities else {}
        name = row.get('name', '')
        category = text(row.get('category'))
        key = label_key(row.get('ingredientGroup') or name)
        if key and category in ('mineral', 'vitamin', 'fat', 'protein', 'carbohydrate', 'sugar', 'fatty acid'):
            v = convert(q.get('quantity'), q.get('unit', ''), key) if q.get('operator') in (None, '=') else None
            if v is not None and key not in per_serving:
                per_serving[key] = v
        ingredients.append({
            'name': name,
            'amount': number(q.get('quantity')),
            'unit': q.get('unit'),
            'operator': q.get('operator'),
            'category': row.get('category'),
            'forms': row.get('forms') or [],
        })
    return {
        'id': f"dsld:{label['id']}",
        'source': 'dsld',
        'name': label['fullName'],
        'aliases': [],
        'brand': label.get('brandName'),
        'kind': 'supplement',
        'basis': {'quantity': quantity, 'unit': unit},
        'perServing': per_serving,
        'ingredients': ingredients,
        'barcode': label.get('upcSku'),
        'sourceUrl': f"https://dsld.od.nih.gov/label/{label['id']}",
    }


def dsld(path):
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            if not name.endswith('.json'):
                continue
            with z.open(name) as f:
                data = json.load(f)
            for label in data if isinstance(data, list) else [data]:
                if isinstance(label, dict):
                    result = dsld_label(label)
                    if result:
                        yield result


_OFF_COUNTRY_MAP = {
    'en:france': 'FR', 'france': 'FR', 'fr': 'FR',
    'en:belgium': 'BE', 'belgium': 'BE', 'be': 'BE',
    'en:switzerland': 'CH', 'switzerland': 'CH', 'ch': 'CH',
    'en:canada': 'CA', 'canada': 'CA', 'ca': 'CA',
    'en:luxembourg': 'LU', 'luxembourg': 'LU', 'lu': 'LU',
    'en:united-states': 'US', 'united states': 'US', 'us': 'US', 'usa': 'US',
    'en:germany': 'DE', 'germany': 'DE', 'de': 'DE',
    'en:spain': 'ES', 'spain': 'ES', 'es': 'ES',
    'en:italy': 'IT', 'italy': 'IT', 'it': 'IT',
    'en:united-kingdom': 'GB', 'united kingdom': 'GB', 'uk': 'GB', 'gb': 'GB',
}


def extract_iso_countries(tags):
    if isinstance(tags, str):
        raw_list = [t.strip().lower() for t in tags.split(',') if t.strip()]
    elif isinstance(tags, (list, set, tuple)):
        raw_list = [str(t).strip().lower() for t in tags if str(t).strip()]
    else:
        raw_list = []
    found = set()
    for tag in raw_list:
        norm = tag if tag.startswith('en:') else tag.split(':')[-1]
        iso = _OFF_COUNTRY_MAP.get(norm) or _OFF_COUNTRY_MAP.get(tag)
        if iso:
            found.add(iso)
        elif len(tag) == 2 and tag.isalpha():
            found.add(tag.upper())
    return sorted(found) or ['FR']


def off_food(product):
    n = product.get('nutriments') or {}
    values = {}
    for field, key in OFF.items():
        unit = 'kcal' if field == 'energy-kcal' else 'g'
        v = convert(n.get(field + '_100g'), unit, key)
        if v is not None:
            values[key] = v
    flags = {}
    if 'calories' not in values:
        kj = number(n.get('energy-kj_100g'))
        if kj is None:
            kj = number(n.get('energy_100g'))
        if kj is not None:
            values['calories'] = kj / 4.184
            flags['calories'] = 'derived_from_kj'
    en_name = product.get('product_name_en')
    aliases = [en_name.strip()] if isinstance(en_name, str) and en_name.strip() else []
    iso_countries = extract_iso_countries(product.get('countries_tags'))
    return record(
        'off',
        product['code'],
        product.get('product_name_fr') or product.get('product_name'),
        values,
        aliases=aliases,
        brand=product.get('brands'),
        barcode=product['code'],
        countries=iso_countries,
        scans=number(product.get('unique_scans_n')) or 0,
        completeness=number(product.get('completeness')) or 0,
        carbohydrateConvention='source_label_unspecified',
        nutrientFlags=flags,
        sourceVersion=product.get('last_modified_t'),
    )


def off(path, countries):
    # The official French-language export is TSV, not a France-only dataset.
    # Keep the country filter and read incrementally (no whole-file load).
    csv.field_size_limit(16 * 1024 * 1024)
    with gzip.open(path, 'rt', encoding='utf-8-sig', newline='') as f:
        first = f.read(1)
        f.seek(0)
        is_json = first in ('{', '[')
        if is_json:
            def json_rows():
                for line in f:
                    if line.strip():
                        try:
                            yield json.loads(line)
                        except json.JSONDecodeError:
                            continue
            products = json_rows()
        else:
            products = csv.DictReader(f, delimiter='\t')
            required = {'code', 'product_name', 'countries_tags', 'proteins_100g', 'fat_100g', 'carbohydrates_100g'}
            if not required.issubset(products.fieldnames or []):
                raise ValueError('OFF: unsupported TSV columns')
        for product in products:
            if not isinstance(product, dict):
                continue
            tags = product.get('countries_tags') or []
            if isinstance(tags, str):
                tags = [tag.strip() for tag in tags.split(',') if tag.strip()]
            if countries and not set(tags).intersection(countries):
                continue
            code = str(product.get('code') or '').strip()
            name = str(product.get('product_name_fr') or product.get('product_name') or '').strip()
            if code and name:
                product = {**product, 'code': code, 'product_name': name}
                if not is_json:
                    product['nutriments'] = {k: v for k, v in product.items() if k and k.endswith('_100g')}
                yield off_food(product)

# Colonnes Ciqual en double : la variante citée ici l'emporte sur les autres.
_CIQUAL_PREFERRED = ('reglement ue', 'n x 6.25', 'folates totaux (')
_CIQUAL_OMEGA3 = ('18:3', '20:5', '22:6')


def _ciqual_value(raw_val):
    """Valeur Ciqual brute -> (valeur, drapeau) ; None si non mesurée."""
    if isinstance(raw_val, str):
        s = raw_val.strip().lower().replace(',', '.')
        if not s or s in ('-', 'nd', 'na'):
            return None
        if 'trace' in s:
            return 0.0, 'trace'
        if s.startswith('<'):
            cleaned = re.sub(r'[^0-9.]', '', s)
            return (float(cleaned) / 2.0, 'censored_lt') if cleaned else None
        raw_val = s
    return raw_val, None


def _parse_ciqual_fragment(payload, fallback_code=None):
    """Normalise un fragment JSON/HTML de fiche Ciqual en enregistrement NutriScan."""
    if not isinstance(payload, dict):
        return None

    code = str(payload.get('alim_code') or payload.get('code') or fallback_code or '').strip()
    name = str(payload.get('alim_nom_fr') or payload.get('name') or payload.get('title') or '').strip()
    raw_nutrients = payload.get('nutrients') or payload.get('constituents') or {}
    values, flags = {}, {}

    if isinstance(raw_nutrients, dict):
        ordered = sorted(raw_nutrients.items(),
                         key=lambda kv: not any(p in text(kv[0]) for p in _CIQUAL_PREFERRED))
        omega3 = {}
        for label, entry in ordered:
            if isinstance(entry, dict):
                raw_val = entry.get('value', entry.get('amount'))
                unit = entry.get('unit') or label_unit(label)
            else:
                raw_val = entry
                unit = label_unit(label)
            if not unit:
                continue  # Unité inconnue : jamais de conversion supposée.
            parsed = _ciqual_value(raw_val)
            if parsed is None:
                continue
            t = text(label)
            acid = next((a for a in _CIQUAL_OMEGA3 if t.startswith('ag ' + a) and 'n-3' in t), None)
            if acid:
                v = convert(parsed[0], unit, 'omega3_mg')
                if v is not None:
                    omega3[acid] = v
                continue
            key = label_key(label)
            if not key or key in values:
                continue
            v = convert(parsed[0], unit, key)
            if v is not None:
                values[key] = v
                if parsed[1]:
                    flags[key] = parsed[1]
        # Oméga-3 = ALA + EPA + DHA, seulement si les trois sont mesurés (pas de somme partielle).
        if 'omega3_mg' not in values and len(omega3) == len(_CIQUAL_OMEGA3):
            values['omega3_mg'] = round(sum(omega3.values()), 2)
            flags['omega3_mg'] = 'derived_ala_epa_dha'

    if code and name and values:
        return record(
            'ciqual',
            code,
            name,
            values,
            aliases=[],
            nutrientFlags=flags,
            carbohydrateConvention='available',
            sourceUrl=f'https://ciqual.anses.fr/#/aliments/{code}',
        )
    return None



def ciqual_fragments(source_path):
    """Lit un répertoire, une archive .zip ou un fichier .jsonl de fiches Ciqual fractionnées."""
    p = Path(source_path)
    if zipfile.is_zipfile(p):
        with zipfile.ZipFile(p) as z:
            for member in sorted(z.namelist()):
                if member.lower().endswith('.json'):
                    data = json.loads(z.read(member).decode('utf-8-sig'))
                    items = data if isinstance(data, list) else [data]
                    for item in items:
                        rec = _parse_ciqual_fragment(item, fallback_code=Path(member).stem)
                        if rec:
                            yield rec
        return

    if p.is_dir():
        for file_path in sorted(p.rglob('*')):
            if file_path.suffix.lower() == '.json':
                data = json.loads(file_path.read_text(encoding='utf-8-sig'))
                items = data if isinstance(data, list) else [data]
                for item in items:
                    rec = _parse_ciqual_fragment(item, fallback_code=file_path.stem)
                    if rec:
                        yield rec
            elif file_path.suffix.lower() == '.jsonl':
                for line in file_path.read_text(encoding='utf-8-sig').splitlines():
                    if line.strip():
                        rec = _parse_ciqual_fragment(json.loads(line))
                        if rec:
                            yield rec
        return

    if p.suffix.lower() == '.jsonl':
        for line in p.read_text(encoding='utf-8-sig').splitlines():
            if line.strip():
                rec = _parse_ciqual_fragment(json.loads(line))
                if rec:
                    yield rec
                    
