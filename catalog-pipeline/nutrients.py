"""Source-specific mappings, never a shared assumption about carbohydrate conventions."""
import math
import re
import unicodedata


def text(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', str(value or '').lower())
                   if not unicodedata.combining(c)).replace('µ', 'u').replace('μ', 'u').strip()


def number(value):
    if value is None or isinstance(value, bool):
        return None
    s = str(value).strip().replace(',', '.')
    try:
        n = float(s)
        return n if math.isfinite(n) and n >= 0 else None
    except ValueError:
        return None  # Includes ND, traces and <x: never a fabricated measured zero.


UNITS = {'calories': 'kcal', 'proteins': 'g', 'carbs': 'g', 'fats': 'g',
         'fiber': 'g', 'sugar': 'g', 'saturated_fat': 'g', 'polyols': 'g',
         'omega3_mg': 'mg'}
for key in ('sodium', 'potassium', 'magnesium', 'calcium', 'iron', 'zinc', 'phosphorus',
            'copper', 'manganese', 'vitamin_c', 'vitamin_e', 'vitamin_b1', 'vitamin_b2',
            'vitamin_b3', 'vitamin_b5', 'vitamin_b6'):
    UNITS[key + '_mg'] = 'mg'
for key in ('vitamin_a', 'vitamin_d', 'vitamin_b9', 'vitamin_b12', 'vitamin_k', 'selenium', 'iodine'):
    UNITS[key + '_mcg'] = 'ug'


def convert(value, unit, key):
    """Convert mass/energy values to UNITS[key]. International Units (IU) intentionally return None."""
    target = UNITS.get(key)
    if not target:
        return None
    n = number(value)
    if n is None:
        return None
    u = text(unit).replace('micrograms', 'ug').replace('mcg', 'ug')
    if u.endswith('/100g') or u.endswith('/100ml'):
        u = u.split('/', 1)[0]
    if target == 'kcal':
        return n if u == 'kcal' else n / 4.184 if u == 'kj' else None
    scales = {'g': 1, 'mg': .001, 'ug': .000001}
    return n * scales[u] / scales[target] if u in scales else None


# First matching label wins; specific folate/energy fields must precede generic ones.
LABELS = [
    ('calories', r'energie.*kcal|energy.*kilocalories|^calories$|^energy$'),
    ('proteins', r'^proteines|^protein|^eiweiss'),
    ('fats', r'^lipides|^fat, total|^total fat$|^fett, total'),
    ('carbs', r'^glucides|^carbohydrates, available|^total carbohydrate$|^kohlenhydrate, verfugbar'),
    ('fiber', r'^fibres alimentaires|^dietary fibres|^dietary fiber$|^nahrungsfasern'),
    ('sugar', r'^sucres\b|^sugars\b|^zucker'),
    ('saturated_fat', r'^ag satures|^fatty acids, saturated|^saturated fat$|^fettsauren, gesattigt'),
    ('polyols', r'^polyols'),
    ('vitamin_b9_mcg', r'^folates totaux|^vitamin[e]? b9\b|^folate\b|^folat\b'),
    ('vitamin_b12_mcg', r'^vitamin[e]? b12'),
    ('vitamin_d_mcg', r'^vitamin[e]? d\b'),
    ('vitamin_k_mcg', r'^vitamin[e]? k1?\b|^phylloquinone|^menaquinone'),
    ('vitamin_c_mg', r'^vitamin[e]? c\b'),
    ('vitamin_e_mg', r'^vitamin[e]? e\b|^alpha-tocopherol'),
    ('vitamin_a_mcg', r'^vitamin a activity, rae|^activite vitaminique a'),
    ('sodium_mg', r'^sodium\b|^natrium'),
    ('potassium_mg', r'^potassium\b|^kalium'),
    ('magnesium_mg', r'^magnesium'),
    ('calcium_mg', r'^calcium'),
    ('iron_mg', r'^fer\b|^iron\b|^eisen'),
    ('zinc_mg', r'^zinc|^zink'),
    ('phosphorus_mg', r'^phosphore|^phosphorus|^phosphor'),
    ('copper_mg', r'^cuivre\b|^copper\b|^kupfer'),
    ('manganese_mg', r'^manganese\b|^mangan\b'),
    ('selenium_mcg', r'^selenium|^selen'),
    ('iodine_mcg', r'^iode\b|^iodide|^iodine|^jod'),
    ('vitamin_b1_mg', r'^vitamin[e]? b1\b|^thiamin'),
    ('vitamin_b2_mg', r'^vitamin[e]? b2\b|^riboflavin'),
    ('vitamin_b3_mg', r'^vitamin[e]? b3\b|^niacin(?:e|\s*\(| equivalents?)'),
    ('vitamin_b5_mg', r'^pantothenic|^pantothen|^vitamin[e]? b5\b'),
    ('vitamin_b6_mg', r'^vitamin[e]? b6\b'),
]


def label_key(label):
    s = text(label)
    return next((k for k, pattern in LABELS if re.search(pattern, s)), None)


def label_unit(label):
    m = re.search(r'\((kcal|kj|g|mg|ug|mcg)(?:\s*/\s*100\s*(?:g|ml))?\)', text(label))
    return m.group(1) if m else None


FDC = {1008: 'calories', 2048: 'calories', 2047: 'calories', 1003: 'proteins',
       1004: 'fats', 1005: 'carbs', 1079: 'fiber', 2000: 'sugar', 1258: 'saturated_fat',
       1093: 'sodium_mg', 1092: 'potassium_mg', 1090: 'magnesium_mg', 1087: 'calcium_mg',
       1089: 'iron_mg', 1095: 'zinc_mg', 1091: 'phosphorus_mg', 1103: 'selenium_mcg',
       1100: 'iodine_mcg', 1106: 'vitamin_a_mcg', 1162: 'vitamin_c_mg', 1114: 'vitamin_d_mcg',
       1109: 'vitamin_e_mg', 1190: 'vitamin_b9_mcg', 1177: 'vitamin_b9_mcg', 1178: 'vitamin_b12_mcg',
       1165: 'vitamin_b1_mg', 1166: 'vitamin_b2_mg', 1167: 'vitamin_b3_mg',
       1170: 'vitamin_b5_mg', 1175: 'vitamin_b6_mg', 1185: 'vitamin_k_mcg'}
PREFERENCE = {1008: 0, 2048: 1, 2047: 2, 1190: 0, 1177: 1}

TFDA = {'修正熱量': 'calories', '熱量': 'calories', '粗蛋白': 'proteins', '粗脂肪': 'fats',
        '總碳水化合物': 'carbs', '膳食纖維': 'fiber', '糖質總量': 'sugar', '飽和脂肪': 'saturated_fat',
        '鈉': 'sodium_mg', '鉀': 'potassium_mg', '鎂': 'magnesium_mg', '鈣': 'calcium_mg',
        '鐵': 'iron_mg', '鋅': 'zinc_mg', '磷': 'phosphorus_mg', '維生素C': 'vitamin_c_mg',
        '維生素D總量(ug)': 'vitamin_d_mcg', 'α-維生素E當量(α-TE)': 'vitamin_e_mg',
        '葉酸': 'vitamin_b9_mcg', '維生素B12': 'vitamin_b12_mcg', '維生素B1': 'vitamin_b1_mg',
        '維生素B2': 'vitamin_b2_mg', '菸鹼素': 'vitamin_b3_mg', '維生素B6': 'vitamin_b6_mg'}

OFF = {'energy-kcal': 'calories', 'proteins': 'proteins', 'carbohydrates': 'carbs', 'fat': 'fats',
       'fiber': 'fiber', 'sugars': 'sugar', 'saturated-fat': 'saturated_fat', 'polyols': 'polyols',
       'omega-3-fat': 'omega3_mg', 'sodium': 'sodium_mg', 'potassium': 'potassium_mg',
       'magnesium': 'magnesium_mg', 'calcium': 'calcium_mg', 'iron': 'iron_mg', 'zinc': 'zinc_mg',
       'vitamin-c': 'vitamin_c_mg', 'vitamin-d': 'vitamin_d_mcg', 'vitamin-e': 'vitamin_e_mg',
       'vitamin-b9': 'vitamin_b9_mcg', 'vitamin-b12': 'vitamin_b12_mcg',
       'vitamin-a': 'vitamin_a_mcg', 'vitamin-k': 'vitamin_k_mcg',
       'vitamin-b1': 'vitamin_b1_mg', 'vitamin-b2': 'vitamin_b2_mg',
       'vitamin-pp': 'vitamin_b3_mg', 'pantothenic-acid': 'vitamin_b5_mg',
       'vitamin-b6': 'vitamin_b6_mg', 'phosphorus': 'phosphorus_mg',
       'copper': 'copper_mg', 'manganese': 'manganese_mg',
       'selenium': 'selenium_mcg', 'iodine': 'iodine_mcg'}
