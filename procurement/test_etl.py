import sqlite3
import unittest
from pathlib import Path

import etl


class ReleaseTests(unittest.TestCase):
    def test_snapshot_publish_delta_and_rollback(self):
        db = sqlite3.connect(":memory:")
        db.executescript((Path(__file__).parent / "migrations/0001_procurement.sql").read_text())
        dataset = {
            "premises": [(1, "Store", "Address", "Hypermarket", "Selangor", "Sepang", None, 1, "store")],
            "items": [(1, "AYAM BERSIH - STANDARD", "1kg", "FRESH", "AYAM", "ayam")],
            "ingredient_mapping": [(1, "zh", "鸡肉")],
            "latest_prices": [(1, 1, "2026-12-04", 849)],
            "regional_price_stats": [(1, "Selangor", "", 1, 849, 849, 849, "2026-12-04")],
        }
        metadata = {"latestCollectedOn": "2026-12-04"}
        version = "a" * 64
        sql, changes, _ = etl.plan(db, dataset, version, metadata)
        self.assertEqual(changes["latest_prices"], 1)
        db.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
        self.assertEqual(etl.active_version(db), version)
        dataset["latest_prices"] = [(1, 1, "2026-12-04", 869)]
        sql, changes, _ = etl.plan(db, dataset, "b" * 64, metadata)
        self.assertEqual(changes["latest_prices"], 1)
        self.assertEqual(changes["premises"], 0)
        stale, _, _ = etl.plan(db, dataset, "c" * 64, metadata)
        db.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
        with self.assertRaises(sqlite3.IntegrityError):
            db.executescript("BEGIN;\n" + stale + "\nCOMMIT;")
        db.rollback()
        self.assertEqual(etl.active_version(db), "b" * 64)
        self.assertEqual(db.execute("select price_sen from latest_prices").fetchone(), (869,))
        self.assertEqual(etl.plan(db, dataset, "b" * 64, metadata)[1]["latest_prices"], 0)

    def test_large_alias_retirement_fits_d1_expression_depth(self):
        db = sqlite3.connect(':memory:')
        db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 100)
        db.executescript((Path(__file__).parent / 'migrations/0001_procurement.sql').read_text())
        db.execute("INSERT INTO items VALUES (1605,'GARAM','+-350g','g','c','garam')")
        db.executemany('INSERT INTO ingredient_mapping VALUES (1605,?,?)', [('en',f'old-{i}') for i in range(151)])
        dataset = {t: [] for t in etl.FIELDS}
        dataset['items'] = db.execute('SELECT * FROM items').fetchall()
        dataset['ingredient_mapping'] = [(1605,'en','salt')]
        sql, _, _ = etl.plan(db, dataset, 'c'*64, {'latestCollectedOn':'2026-12-04'})
        for statement in sql.splitlines():
            if statement.startswith('DELETE FROM ingredient_mapping '): db.execute(statement)
        self.assertEqual(db.execute('SELECT count(*) FROM ingredient_mapping').fetchone(), (0,))

    def test_months_use_malaysia_calendar_and_handle_new_year(self):
        from datetime import date
        self.assertEqual(etl.months(date(2027, 1, 1)), ["2027-01", "2026-12"])


if __name__ == "__main__":
    unittest.main()
