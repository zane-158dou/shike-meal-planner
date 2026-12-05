"""Read-only audit of an original official lookup CSV. No quotes inferred from products."""
import csv
import hashlib
import json
import subprocess
import sys
from pathlib import Path

source = Path(sys.argv[1])
with source.open(encoding='utf-8-sig', newline='') as f:
    reader = csv.DictReader(f)
    columns = ['item_code', 'item', 'unit', 'item_group', 'item_category']
    if reader.fieldnames != columns:
        raise ValueError('Unexpected official schema')
    items = [(int(row['item_code']), *(row[c] for c in columns[1:])) for row in reader if row['item_code'] != '-1']
if len(items) < 650 or len(set(i[0] for i in items)) != len(items):
    raise ValueError('Incomplete or ambiguous lookup')
index = subprocess.run(['node', str(Path(__file__).with_name('ingredient-index.mjs')), '--coverage'],
                       input=json.dumps({'items': items}), capture_output=True, text=True, check=True)
print(json.dumps({'sha256': hashlib.sha256(source.read_bytes()).hexdigest(), 'officialProducts': len(items),
                  'saltProductRows': [item for item in items if item[1].startswith('GARAM ')],
                  **json.loads(index.stdout)}, indent=2))
