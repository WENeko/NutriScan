import csv
import gzip
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import adapters
import catalogs
from merge import merge


class OffTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def tsv(self, rows):
        fields = list(dict.fromkeys(k for row in rows for k in row))
        output = io.StringIO(newline='')
        writer = csv.DictWriter(output, fieldnames=fields, delimiter='\t')
        writer.writeheader()
        writer.writerows(rows)
        path = self.root / 'input.bin'
        path.write_bytes(gzip.compress(('\ufeff' + output.getvalue()).encode()))
        return path

    def row(self, **extra):
        return {'code': '000123', 'product_name': 'Crème\t"noisette"\nfrançaise',
                'countries_tags': 'en:belgium, en:france', 'proteins_100g': '4',
                'fat_100g': '8', 'carbohydrates_100g': '12', 'unique_scans_n': '1', **extra}

    def test_france_filter_and_identity(self):
        path = self.tsv([self.row(), self.row(code='999', countries_tags='en:united-states')])
        foods = list(adapters.off(path, ('en:france',)))
        self.assertEqual(len(foods), 1)
        self.assertEqual(foods[0]['barcode'], '000123')
        self.assertEqual(foods[0]['name'], 'Crème\t"noisette"\nfrançaise')
        self.assertEqual(foods[0]['countries'], ['BE', 'FR'])
        self.assertEqual(len(list(adapters.off(path, ()))), 2)

    def test_country_codes_are_resolved_from_iso_registry(self):
        self.assertEqual(adapters.extract_iso_countries('en:singapore,en:india'), ['IN', 'SG'])
        self.assertEqual(adapters.extract_iso_countries('en:sg'), ['SG'])
        self.assertEqual(adapters.extract_iso_countries('en:not-a-country'), [])

    def test_official_energy_zero_and_missing(self):
        path = self.tsv([self.row(**{'energy-kcal_100g': '0', 'energy_100g': '418.4',
                                    'fiber_100g': '', 'sugars_100g': '0'})])
        food = next(adapters.off(path, ('en:france',)))
        self.assertEqual(food['per100']['calories'], 0)
        self.assertEqual(food['per100']['sugar'], 0)
        self.assertNotIn('fiber', food['per100'])
        self.assertNotIn('calories', food['nutrientFlags'])

    def test_kj_fallback_and_micro_units(self):
        path = self.tsv([self.row(**{'energy_100g': '418.4', 'sodium_100g': '0.2',
                                    'vitamin-d_100g': '0.000005', 'iodine_100g': '0.00015',
                                    'vitamin-b1_100g': '0.001'})])
        food = next(adapters.off(path, ('en:france',)))
        self.assertAlmostEqual(food['per100']['calories'], 100)
        self.assertEqual(food['per100']['sodium_mg'], 200)
        self.assertAlmostEqual(food['per100']['vitamin_d_mcg'], 5)
        self.assertAlmostEqual(food['per100']['iodine_mcg'], 150)
        self.assertEqual(food['per100']['vitamin_b1_mg'], 1)

    def test_json_legacy(self):
        path = self.root / 'legacy.gz'
        path.write_bytes(gzip.compress(json.dumps({**self.row(), 'countries_tags': ['en:france'],
                                                 'nutriments': {'energy-kcal_100g': 123}}).encode()))
        self.assertEqual(next(adapters.off(path, ('en:france',)))['per100']['calories'], 123)

    def test_pack_merge_and_unchanged_guard(self):
        path = self.tsv([
            self.row(**{'energy-kcal_100g': '123'}),
            self.row(code='999', countries_tags='en:india'),
        ])
        output = self.root / 'raw' / 'off'
        entry = catalogs.build('off', [path], output)
        merged = merge(self.root / 'raw', self.root / 'dist', 'WENeko/NutriScan')
        self.assertEqual(merged['changedSources'], ['off'])
        self.assertEqual(merged['sources']['off']['count'], 1)
        self.assertEqual(merged['sources']['off']['skipped'], 1)
        countries = {c['code']: c for c in merged['sources']['off']['countries']}
        self.assertEqual(set(countries), {'BE', 'FR'})
        france = countries['FR']
        self.assertEqual(france['count'], 1)
        self.assertTrue(france['revisedAt'])
        self.assertTrue(france['chunks'][0]['url'].endswith('.json.gz'))
        revision_manifest = json.loads((self.root / 'dist' / 'manifest.json').read_text())
        revision_countries = revision_manifest['sources']['off']['countries']
        self.assertEqual({c['code'] for c in revision_countries}, {'BE', 'FR'})
        self.assertLess((self.root / 'dist' / 'manifest.json').stat().st_size, 65536)
        url = catalogs.SOURCES['off']['url']
        self.assertTrue(url.endswith('fr.openfoodfacts.org.products.csv.gz'))
        signature = {'etag': 'same', 'bytes': 100}
        entry['upstream'] = [{'url': url, **signature}]
        with patch.object(catalogs, 'head', return_value=signature):
            self.assertTrue(catalogs.upstream_unchanged(entry, [url]))
            self.assertFalse(catalogs.upstream_unchanged(entry, ['https://example.org/world.json.gz']))

    def test_reject_oversized_download_before_read(self):
        with patch.object(catalogs, 'open_url') as opened:
            response = opened.return_value.__enter__.return_value
            response.headers = {'Content-Length': '14000000000'}
            with self.assertRaisesRegex(ValueError, 'size limit'):
                catalogs.download('https://example.org/data', self.root / 'large', max_bytes=3 * 1024**3)
            response.read.assert_not_called()

    def test_reject_invalid_header(self):
        path = self.tsv([{'code': '123', 'product_name': 'Produit'}])
        with self.assertRaisesRegex(ValueError, 'TSV columns'):
            list(adapters.off(path, ('en:france',)))

    def test_reject_missing_mandatory_macros(self):
        # Sans glucides
        row_no_carbs = self.row(energy_kcal_100g='100', proteins_100g='5', fat_100g='2', carbohydrates_100g='')
        item = adapters.off_food(row_no_carbs)
        self.assertFalse(catalogs.validate_record(item, 'off'))

    def test_reject_atwater_aberration(self):
        # 800 kcal pour seulement 2g de protéines (calc = 8 kcal)
        aberrant = self.row(energy_kcal_100g='800', proteins_100g='2', fat_100g='0', carbohydrates_100g='0')
        item = adapters.off_food(aberrant)
        self.assertFalse(catalogs.validate_record(item, 'off'))

    def test_reject_unscanned_product(self):
        for scans in ('0', '', None):
            with self.subTest(scans=scans):
                row = self.row(**{'energy-kcal_100g': '136', 'unique_scans_n': scans})
                row['nutriments'] = {k: v for k, v in row.items() if k.endswith('_100g')}
                self.assertFalse(catalogs.validate_record(adapters.off_food(row), 'off'))

    def test_accept_scanned_product(self):
        row = self.row(**{'energy-kcal_100g': '136', 'unique_scans_n': '1'})
        row['nutriments'] = {k: v for k, v in row.items() if k.endswith('_100g')}
        self.assertTrue(catalogs.validate_record(adapters.off_food(row), 'off'))

    def test_merge_allows_off_reduction(self):
        from unittest.mock import patch
        dist = self.root / 'dist'
        dist.mkdir(parents=True, exist_ok=True)
        prev = {'sources': {'off': {'count': 100000, 'revision': 'old', 'chunks': [], 'checkedAt': '2026-01-01T00:00:00Z'}}}
        raw = self.root / 'raw'
        off_dir = raw / 'off'
        off_dir.mkdir(parents=True, exist_ok=True)
        (off_dir / 'off-manifest.json').write_text(json.dumps({
            'source': 'off', 'count': 100, 'revision': 'new', 'chunks': []
        }))
        with patch('merge.verify_source'):
            res = merge(raw, dist, 'test/repo', previous=prev)
        self.assertIn('off', res['changedSources'])



if __name__ == '__main__':
    unittest.main()
