"""Read-only cross-check of one published quote against downloaded official files.
Example: python procurement/verify_reference_quote.py --items lookup_item.csv --premises lookup_premise.csv --prices pricecatcher_2026-11.parquet --code 1605 --premise 18471 --date 2026-11-30 --sen 70
No network or database credentials. Use the catalogue URL/manifest for provenance.
"""
import argparse
import csv
import hashlib
import json
from datetime import date
from pathlib import Path

import duckdb


def lookup(path, field, code):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        rows = [r for r in csv.DictReader(stream) if r[field] == str(code)]
    if len(rows) != 1:
        raise ValueError(f'Expected exactly one {field} {code}, found {len(rows)}')
    return rows[0]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ('items', 'premises', 'prices'):
        p.add_argument('--' + name, type=Path, required=True)
    p.add_argument('--code', type=int, required=True)
    p.add_argument('--premise', type=int, required=True)
    p.add_argument('--date', type=date.fromisoformat, required=True)
    p.add_argument('--sen', type=int, required=True)
    a = p.parse_args()
    item = lookup(a.items, 'item_code', a.code)
    store = lookup(a.premises, 'premise_code', a.premise)
    with duckdb.connect(':memory:') as db:
        n, = db.execute('''select count(*) from read_parquet(?) where item_code=? and premise_code=?
            and date::DATE=? and cast(price as decimal(12,2))*100=?''',
                        [str(a.prices), a.code, a.premise, a.date, a.sen]).fetchone()
    if not n:
        raise ValueError('No official observation matches this dated quote')
    print(json.dumps(dict(item_code=a.code, name=item['item'], unit=item['unit'], premise_code=a.premise,
                          district=store['district'], state=store['state'], date=str(a.date), currency='MYR',
                          price_sen=a.sen, matching_observations=n,
                          sha256={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (a.items,a.premises,a.prices)}), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
