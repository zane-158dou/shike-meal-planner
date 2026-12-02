"""Import USDA SR Legacy; Python 3.9+ standard library only. See nutrition-data/README.md."""
import argparse
import csv
import hashlib
import io
import json
import math
import re
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'nutrition-data'
DATASET = 'FoodData_Central_sr_legacy_food_csv_2018-04'
URL = 'https://fdc.nal.usda.gov/fdc-datasets/' + DATASET + '.zip'
SHA = 'b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0'
FIELDS = {'1008': ('kcal', 'KCAL'), '1003': ('protein', 'G'), '1005': ('carbs', 'G'),
          '1004': ('fat', 'G'), '1079': ('fiber', 'G'), '1089': ('iron', 'MG'),
          '1087': ('calcium', 'MG'), '1162': ('vitaminC', 'MG'), '1093': ('sodium', 'MG')}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def table(z, name):
    with z.open(f'{DATASET}/{name}.csv') as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig', newline=''))


def mappings():
    result, names, state = {}, set(), None
    for line in (OUT / 'mapping.txt').read_text('utf8').splitlines():
        if not line or line.startswith('#'):
            continue
        if line.startswith('['):
            state = line.strip('[]')
            require(state in ['raw', 'dry', 'cooked', 'frozen', 'processed'], line)
            continue
        key, zh, *rest = line.split('|')
        aliases = rest[0].split('/') if rest else []
        require(state and len(rest) <= 1 and key.isdigit() and key not in result, line)
        for name in [zh, *aliases]:
            require(name and name not in names, 'duplicate or empty name: ' + line)
            names.add(name)
        result[key] = dict(nameZh=zh, aliases=aliases, preparationState=state)
    return result, names


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, help='verified offline copy of official ZIP')
    parser.add_argument('--check', action='store_true', help='compare without writing')
    args = parser.parse_args()
    if args.archive:
        archive = args.archive.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=90) as response:
            archive = response.read()
    require(hashlib.sha256(archive).hexdigest() == SHA, 'official archive SHA-256 mismatch')
    mapping, names = mappings()
    version = 'sr-legacy-2018-04.' + hashlib.sha256(json.dumps(mapping, sort_keys=True).encode()).hexdigest()[:12]
    records = {}
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        units = {r['id']: r['unit_name'] for r in table(z, 'nutrient')}
        for nid, (_, unit) in FIELDS.items():
            require(units.get(nid) == unit, 'unexpected unit: ' + nid)
        categories = {r['id']: r['description'] for r in table(z, 'food_category')}
        total = 0
        for row in table(z, 'food'):
            total += 1
            key = row['fdc_id']
            if key in mapping:
                require(key not in records and row['data_type'] == 'sr_legacy_food', key)
                records[key] = dict(foodId='fdc-' + key, **mapping[key], nameEn=row['description'],
                                    category=categories[row['food_category_id']], sourceFoodId=key,
                                    sourceUrl=f'https://fdc.nal.usda.gov/food-details/{key}/nutrients',
                                    per100g={field: None for field, unit in FIELDS.values()})
        require(records.keys() == mapping.keys(), 'missing mapped FDC ID')
        seen = set()
        for row in table(z, 'food_nutrient'):
            key, nid = row['fdc_id'], row['nutrient_id']
            if key in records and nid in FIELDS:
                require((key, nid) not in seen, f'duplicate nutrient: {key}/{nid}')
                seen.add((key, nid))
                if row['amount'] != '':
                    n = float(row['amount'])
                    require(math.isfinite(n) and n >= 0, f'invalid amount: {key}/{nid}')
                    records[key]['per100g'][FIELDS[nid][0]] = int(n) if n.is_integer() else n
    foods = [records[key] for key in sorted(records)]
    recipes = (ROOT / 'lib/chinese-recipes.ts').read_text('utf8')
    usage = Counter(re.findall(r'"name"\s*:\s*"([^"]+)"', recipes))
    require(bool(usage), 'Chinese recipe format changed: cannot audit coverage')
    matched = names.intersection(usage)
    manifest = dict(databaseVersion=version, sourceDatabase='USDA FoodData Central', sourceVersion='SR Legacy, April 2018',
                    retrievedAt='2026-12-02', sourceArchive=URL, sha256=SHA, license='CC0-1.0',
                    licenseUrl='https://fdc.nal.usda.gov/data-documentation/',
                    ediblePortionBasis='100 g edible portion in the stated preparation state',
                    matchQuality='curated FDC ID; check original description for variety, cut and preparation',
                    dataNotes='US reference foods, not product-specific analyses. Null means not reported; zero is an explicit source value.')
    quality = dict(databaseVersion=version, sourceRecords=total, validRecords=len(foods),
                   mappingRows=len(mapping), mappingCoverage=len(foods)/len(mapping),
                   excluded={'no reviewed Chinese ingredient mapping': total-len(foods)},
                   missingFields={f: sum(r['per100g'][f] is None for r in foods) for f, u in FIELDS.values()},
                   recipeSource='lib/chinese-recipes.ts', recipeUniqueMatched=len(matched), recipeUniqueTotal=len(usage),
                   recipeOccurrencesMatched=sum(usage[n] for n in matched), recipeOccurrencesTotal=sum(usage.values()),
                   unmatchedRecipeNames={n: c for n, c in usage.most_common() if n not in matched})
    artifacts = {'foods.json': '[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in foods) + '\n]',
                 'source.json': json.dumps(manifest, ensure_ascii=False, indent=2),
                 'quality.json': json.dumps(quality, ensure_ascii=False, indent=2)}
    for name, text in artifacts.items():
        path = OUT / name
        if args.check:
            require(path.read_text('utf8') == text + '\n', 'stale artifact: ' + name)
        else:
            path.write_bytes((text + '\n').encode())
    print(f'{len(foods)} curated records; {len(matched)}/{len(usage)} exact recipe names.')


if __name__ == '__main__':
    main()
