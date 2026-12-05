"""Import a verified two-month PriceCatcher snapshot into the dedicated D1."""
import argparse
import calendar
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import duckdb

ROOT = Path(__file__).resolve().parent
WRANGLER = ROOT.parent / "node_modules/wrangler/bin/wrangler.js"
DB_NAME = "shike-procurement-db"
DB_ID = "fc1f82ff-f123-4fcc-84db-dd9b6ee6466b"
SOURCE = "https://storage.data.gov.my/pricecatcher/"
CATALOGUE = "https://data.gov.my/data-catalogue/pricecatcher"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
PILOT = ("Selangor", "W.P. Kuala Lumpur", "W.P. Putrajaya", "Negeri Sembilan")
RETAIL = ("pasar mini", "pasar raya / supermarket", "kedai runcit", "pasar basah",
          "hypermarket", "borong", "kedai serbaneka")
FIELDS = {
    "premises": ("premise_code", "name", "address", "premise_type", "state", "district",
                 "brand_id", "retail", "search_text"),
    "items": ("item_code", "name", "unit", "item_group", "item_category", "search_text"),
    "ingredient_mapping": ("item_code", "language", "alias"),
    "latest_prices": ("item_code", "premise_code", "collected_on", "price_sen"),
    "regional_price_stats": ("item_code", "state", "district", "premises_count",
                             "min_sen", "max_sen", "median_sen", "latest_collected_on"),
}
KEY_LEN = dict(zip(FIELDS, (1, 1, 3, 2, 3)))
WRITE_WEIGHT = dict(zip(FIELDS, (3, 1, 1, 1, 1)))
MAX_DAILY_WRITES = 85_000


def malaysia_now():
    try:
        return datetime.now(ZoneInfo("Asia/Kuala_Lumpur"))
    except ZoneInfoNotFoundError:
        from datetime import timezone
        return datetime.now(timezone(timedelta(hours=8)))


def months(today):
    first = today.replace(day=1)
    return [first.strftime("%Y-%m"), (first - timedelta(days=1)).strftime("%Y-%m")]


def normalize(value):
    text = unicodedata.normalize("NFKC", value).lower().translate(str.maketrans("", "", "'’‘" + chr(96) + "´"))
    return " ".join("".join(c if c.isalnum() else " " for c in text).split())


def obtain(target, name, offline):
    path = target / name
    if offline:
        if not path.is_file():
            raise ValueError(f"Required official file is missing: {name}")
        modified = None
        etag = None
    else:
        with urllib.request.urlopen(SOURCE + name, timeout=45) as response:
            if response.status != 200 or response.url != SOURCE + name:
                raise ValueError(f"Unexpected origin/status for {name}")
            size = int(response.headers.get("Content-Length", 0))
            if not 0 < size <= 64 * 1024 * 1024:
                raise ValueError(f"Lookup or price file has an unexpected size: {name}")
            payload = response.read(size + 1)
            if len(payload) != size:
                raise ValueError(f"Incomplete download: {name}")
            modified = response.headers.get("Last-Modified")
            etag = (response.headers.get("ETag") or "").strip('"').lower() or None
            if etag and re.fullmatch(r"[0-9a-f]{32}", etag):
                if hashlib.md5(payload, usedforsecurity=False).hexdigest() != etag:
                    raise ValueError(f"Official object checksum mismatch: {name}")
        path.write_bytes(payload)
    payload = path.read_bytes()
    if not 0 < len(payload) <= 64 * 1024 * 1024:
        raise ValueError(f"Unexpected file size: {name}")
    if name.endswith(".parquet") and (payload[:4] != b"PAR1" or payload[-4:] != b"PAR1"):
        raise ValueError(f"Invalid Parquet footer or header: {name}")
    return path, {"url": SOURCE + name, "bytes": len(payload),
                  "sha256": hashlib.sha256(payload).hexdigest(), "lastModified": modified, "etag": etag}


def lookup(data, path, kind, expected, minima):
    relation = data.read_csv(str(path), all_varchar=True, header=True, strict_mode=True)
    if relation.columns != expected:
        raise ValueError(f"Unexpected {kind} CSV schema: {relation.columns}")
    source = relation.fetchall()
    rows = {}
    for raw in source:
        if raw[0] == "-1":
            continue
        if not re.fullmatch(r"[1-9][0-9]{0,8}", raw[0] or "") or any(
            not field or not field.strip() or "\0" in field for field in raw[1:]
        ):
            raise ValueError(f"Invalid {kind} row: {raw}")
        code = int(raw[0])
        row = (code, *raw[1:])
        if code in rows and rows[code] != row:
            raise ValueError(f"Conflicting {kind} code: {code}")
        rows[code] = row
    if len(rows) < minima:
        raise ValueError(f"{kind} source below quality floor: {len(rows)}")
    return sorted(rows.values())


def price_data(data, paths, today):
    source_counts = {}
    schema = [("date", "DATE"), ("premise_code", "BIGINT"), ("item_code", "BIGINT"), ("price", "DOUBLE")]
    for path in paths:
        month = path.stem.removeprefix("pricecatcher_")
        year, number = map(int, month.split("-"))
        observed = data.from_parquet(str(path))
        if list(zip(observed.columns, map(str, observed.types))) != schema:
            raise ValueError(f"Unexpected Parquet schema in {path.name}")
        count, minimum, maximum = observed.aggregate("count(*), min(date), max(date)").fetchall()[0]
        end = min(today, date(year, number, calendar.monthrange(year, number)[1]))
        if not count or minimum < date(year, number, 1) or maximum > end:
            raise ValueError(f"Empty or out-of-month source: {path.name}")
        source_counts[month] = {"rows": count, "firstCollectedOn": str(minimum), "lastCollectedOn": str(maximum)}
    data.execute("CREATE TABLE raw AS SELECT * FROM read_parquet(?)", [[str(path) for path in paths]])
    missing_premises, missing_items, invalid = data.execute("""
        SELECT count(*) FILTER (WHERE p.premise_code IS NULL),
               count(*) FILTER (WHERE i.item_code IS NULL),
               count(*) FILTER (WHERE r.date IS NULL OR r.price IS NULL OR NOT isfinite(r.price)
                                  OR r.price <= 0 OR r.price > 1000000
                                  OR abs(round(r.price*100)-r.price*100)>0.000001)
          FROM raw r LEFT JOIN premise_lookup p USING(premise_code)
                     LEFT JOIN item_lookup i USING(item_code)
    """).fetchone()
    total = sum(x["rows"] for x in source_counts.values())
    if missing_premises > total * .05 or missing_items > total * .10 or invalid > total * .01:
        raise ValueError("Price source failed the join or price quality thresholds")
    return {"months": source_counts, "rawRows": total, "unmatchedPremises": missing_premises,
            "unmatchedItems": missing_items, "invalidPrices": invalid}


def latest_prices(data):
    data.execute("""
      CREATE TABLE pilot_daily AS
      SELECT date, r.premise_code, r.item_code, min(round(price*100))::INTEGER AS sen,
             count(*) AS samples, count(DISTINCT round(price*100)) AS variants
        FROM raw r JOIN premise_lookup p USING(premise_code) JOIN item_lookup i USING(item_code)
       WHERE state IN (SELECT unnest(?)) AND lower(trim(premise_type)) IN (SELECT unnest(?))
         AND date IS NOT NULL AND price > 0 AND price <= 1000000 AND isfinite(price)
         AND abs(round(price*100)-price*100) <= 0.000001
       GROUP BY date, r.premise_code, r.item_code
    """, [list(PILOT), list(RETAIL)])
    data.execute("""
      CREATE TABLE valid_daily AS
      SELECT d.* FROM pilot_daily d JOIN (
        SELECT item_code, median(sen) midpoint, count(*) sample_count
          FROM pilot_daily WHERE variants = 1 GROUP BY item_code
      ) m USING(item_code)
       WHERE variants = 1 AND (sample_count < 10 OR sen BETWEEN midpoint/5 AND midpoint*5)
    """)
    data.execute("""
      CREATE TABLE snapshot AS
      SELECT item_code, premise_code, CAST(date AS VARCHAR) AS collected_on, sen AS price_sen
        FROM valid_daily
      QUALIFY row_number() OVER (PARTITION BY item_code, premise_code ORDER BY date DESC) = 1
    """)
    raw_count, duplicates, conflicts = data.execute("""
        SELECT sum(samples), sum(samples-variants), count(*) FILTER (WHERE variants>1) FROM pilot_daily
    """).fetchone()
    outliers = data.execute("""
        SELECT count(*) FROM pilot_daily d ANTI JOIN valid_daily v USING(date,premise_code,item_code)
         WHERE d.variants=1
    """).fetchone()[0]
    return {"pilotJoinedRows": raw_count, "duplicateRows": duplicates, "conflictedDayKeys": conflicts,
            "outlierDayKeys": outliers}


def coverage(data, latest):
    cutoff = (date.fromisoformat(latest) - timedelta(days=6)).isoformat()
    columns = ("name", "listedRetail", "storesWithPrices", "storesWithin7Days", "distinctItems",
               "latestQuotes", "quotesWithin7Days")
    data.execute("""
      CREATE VIEW focus_areas AS
      SELECT 'Sepang' AS locality, * FROM premise_lookup WHERE state='Selangor' AND lower(district)='sepang'
      UNION ALL SELECT 'Cyberjaya', * FROM premise_lookup WHERE state IN ('Selangor','W.P. Putrajaya')
        AND (lower(district)='cyberjaya' OR regexp_matches(lower(name || ' ' || address), '(^|[^a-z])cyberjaya([^a-z]|$)'))
      UNION ALL SELECT 'Kota Warisan', * FROM premise_lookup WHERE state='Selangor'
        AND regexp_matches(lower(name || ' ' || address), 'kota[ -]+warisan')
      UNION ALL SELECT 'Nilai', * FROM premise_lookup WHERE state='Negeri Sembilan'
        AND regexp_matches(lower(name || ' ' || address), '(^|[^a-z])nilai([^a-z]|$)')
    """)
    select = """
        count(DISTINCT p.premise_code), count(DISTINCT s.premise_code),
        count(DISTINCT s.premise_code) FILTER (WHERE s.collected_on>=?),
        count(DISTINCT s.item_code), count(s.item_code), count(*) FILTER (WHERE s.collected_on>=?)
    """
    groups = {}
    for key, field, table in (("states", "state", "premise_lookup"), ("localities", "locality", "focus_areas")):
        rows = data.execute(f"""
          SELECT {field}, {select} FROM {table} p LEFT JOIN snapshot s USING(premise_code)
           WHERE state IN (SELECT unnest(?)) AND lower(trim(premise_type)) IN (SELECT unnest(?))
           GROUP BY 1 ORDER BY 1
        """, [cutoff, cutoff, list(PILOT), list(RETAIL)]).fetchall()
        groups[key] = [dict(zip(columns, row)) for row in rows]
    return groups


def prepare(target, today, offline=False):
    data = duckdb.connect()
    inputs = {}
    price_paths = []
    for name in ("lookup_premise.csv", "lookup_item.csv", *(f"pricecatcher_{m}.parquet" for m in months(today))):
        try:
            path, inputs[name] = obtain(target, name, offline)
        except urllib.error.HTTPError as error:
            # Before the first daily release of a new month the prior month is still in service.
            # Leave that published snapshot untouched and retry the following day.
            if name == f"pricecatcher_{today:%Y-%m}.parquet" and today.day <= 3 and error.code in (403, 404):
                raise ValueError("Current-month official file is not available yet; existing snapshot retained") from error
            raise
        if name.endswith(".parquet"):
            price_paths.append(path)

    premises = lookup(data, target / "lookup_premise.csv", "premise",
                      ["premise_code", "premise", "address", "premise_type", "state", "district"], 3500)
    items = lookup(data, target / "lookup_item.csv", "item",
                   ["item_code", "item", "unit", "item_group", "item_category"], 650)
    data.execute("CREATE TABLE premise_lookup(premise_code BIGINT,name VARCHAR,address VARCHAR,premise_type VARCHAR,state VARCHAR,district VARCHAR)")
    data.executemany("INSERT INTO premise_lookup VALUES (?,?,?,?,?,?)", premises)
    data.execute("CREATE TABLE item_lookup(item_code BIGINT)")
    data.executemany("INSERT INTO item_lookup VALUES (?)", [(row[0],) for row in items])
    quality = price_data(data, price_paths, today)
    quality.update(latest_prices(data))
    quotes = data.execute("SELECT * FROM snapshot ORDER BY item_code,premise_code").fetchall()
    states = data.execute("SELECT count(DISTINCT state) FROM premise_lookup").fetchone()[0]
    if len(quotes) < 25_000 or states != 16:
        raise ValueError("Price or nationwide directory coverage is below the release floor")
    first = min(row[2] for row in quotes)
    latest = max(row[2] for row in quotes)
    regions = coverage(data, latest)
    if any(g["storesWithin7Days"] < 5 for g in regions["states"]) or len(regions["states"]) != len(PILOT):
        raise ValueError("At least one pilot state has insufficient recent observations")
    statistics = data.execute("""
      SELECT item_code, state, coalesce(district,''), count(*), min(price_sen), max(price_sen),
             CAST(round(median(price_sen)) AS INTEGER), max(collected_on)
        FROM snapshot JOIN premise_lookup USING(premise_code)
       GROUP BY GROUPING SETS ((item_code,state,district), (item_code,state))
       ORDER BY 1,2,3
    """).fetchall()
    brands = json.loads(subprocess.run(
        ["node", str(ROOT / "brand-ids.mjs")],
        input=json.dumps([row[1] for row in premises]), capture_output=True, check=True,
        encoding="utf-8", timeout=30,
    ).stdout)
    cutoff = (today - timedelta(days=13)).isoformat()
    codes = [row[0] for row in data.execute("""
        SELECT DISTINCT item_code FROM snapshot JOIN premise_lookup USING(premise_code)
        WHERE state='Selangor' AND lower(district)='sepang' AND collected_on>=?
    """, [cutoff]).fetchall()]
    index = json.loads(subprocess.run(["node", str(ROOT / "ingredient-index.mjs")],
        input=json.dumps({"items": items, "localCodes": codes}), capture_output=True,
        check=True, encoding="utf-8", timeout=30).stdout)
    regions["recipeIngredients"] = {**index["coverage"], "district": "Sepang", "state": "Selangor",
                                    "from": cutoff, "through": today.isoformat()}
    mapping = set(map(tuple, index["mapping"]))
    by_code = {}
    for code, _, alias in mapping:
        by_code.setdefault(code, set()).add(alias)
    # Preserve the published field order (name, unit, category, group) so a dictionary-only
    # release rewrites only changed item aliases rather than nearly the entire lookup.
    indexed_items = [(*row, normalize(" ".join([row[1], row[2], row[4], row[3], *sorted(by_code.get(row[0], ()))]))) for row in items]
    dataset = {
        "premises": [
            (*row, brand, int(row[3].strip().lower() in RETAIL),
             normalize(" ".join([row[1], row[2], row[3], row[4], row[5]])))
            for row, brand in zip(premises, brands, strict=True)
        ],
        "items": indexed_items,
        "ingredient_mapping": sorted(mapping),
        "latest_prices": quotes,
        "regional_price_stats": statistics,
    }
    report = {"source": "PriceCatcher", "publisher": "KPDN / DOSM", "sourceUrl": CATALOGUE,
              "license": "CC BY 4.0", "licenseUrl": LICENSE, "files": inputs, "quality": quality,
              "coverage": regions, "firstCollectedOn": first, "latestCollectedOn": latest,
              "counts": {table: len(rows) for table, rows in dataset.items()}}
    content = json.dumps([2, {k: v["sha256"] for k, v in inputs.items()}, dataset, quality, regions],
                         ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    data.close()
    return dataset, hashlib.sha256(content.encode("utf-8")).hexdigest(), report


def literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, int):
        return str(value)
    return "'" + value.replace("'", "''") + "'"


def active_version(db):
    row = db.execute("SELECT version FROM import_runs WHERE status='published' ORDER BY id DESC LIMIT 1").fetchone()
    return row[0] if row else None


def upserts(table, columns, keys, rows):
    updates = ",".join(f"{column}=excluded.{column}" for column in columns[keys:])
    conflict = f"DO UPDATE SET {updates}" if updates else "DO NOTHING"
    for start in range(0, len(rows), 150):
        values = ",".join("(" + ",".join(map(literal, row)) + ")" for row in rows[start:start + 150])
        yield f"INSERT INTO {table}({','.join(columns)}) VALUES {values} ON CONFLICT({','.join(columns[:keys])}) {conflict};"


def plan(db, dataset, version, report):
    current = active_version(db)
    previous = {}
    changes, deleted = {}, {}
    if current:
        previous = json.loads(db.execute("SELECT report_json FROM import_runs WHERE version=? AND status='published'", (current,)).fetchone()[0])
    for table, columns in FIELDS.items():
        size = KEY_LEN[table]
        existing = {row[:size]: row for row in db.execute(f"SELECT {','.join(columns)} FROM {table}")}
        new_keys = {row[:size] for row in dataset[table]}
        changes[table] = [row for row in dataset[table] if existing.get(row[:size]) != row]
        deleted[table] = sorted(existing.keys() - new_keys)
    counts = {table: len(rows) for table, rows in dataset.items()}
    if current and (previous["latestCollectedOn"] > report["latestCollectedOn"]
                    or any(counts[t] < previous.get("counts", {}).get(t, 0) * .8
                           for t in ("premises", "items", "latest_prices"))):
        raise ValueError("Unexpected dataset shrinkage or collection date regression")
    if current == version and any(changes[t] or deleted[t] for t in FIELDS):
        raise ValueError("Published version matches, but D1 contents differ from the source snapshot")
    writes = 3 + sum((len(changes[t]) + len(deleted[t])) * WRITE_WEIGHT[t] for t in FIELDS)
    statements = ["PRAGMA defer_foreign_keys = ON;"]
    for table in reversed(FIELDS):
        for offset in range(0, len(deleted[table]), 100):
            keys = deleted[table][offset:offset + 100]
            cols = FIELDS[table][:KEY_LEN[table]]
            # Avoid a left-deep OR chain: D1 limits expression depth to 100.
            values = ",".join("(" + ",".join(map(literal, key)) + ")" for key in keys)
            statements.append(f"DELETE FROM {table} WHERE ({','.join(cols)}) IN (VALUES {values});")
    for table, columns in FIELDS.items():
        statements.extend(upserts(table, columns, KEY_LEN[table], changes[table]))
    delta = {t: len(changes[t]) + len(deleted[t]) for t in FIELDS}
    conditions = [f"(SELECT version FROM import_runs WHERE status='published' ORDER BY id DESC LIMIT 1) IS {literal(current)}",
                  f"(SELECT max(collected_on) FROM latest_prices) = {literal(report['latestCollectedOn'])}"]
    conditions.extend(f"(SELECT count(*) FROM {table}) = {count}" for table, count in counts.items())
    audit = {**report, "counts": counts, "delta": delta, "estimatedWrites": writes}
    # The D1 file import transaction rolls back if this NOT NULL assertion fails.
    statements.append(f"""INSERT INTO import_runs(version,status,synced_at,latest_collected_on,report_json)
       VALUES ({literal(version)}, CASE WHEN {' AND '.join(conditions)} THEN 'published' END,
               strftime('%Y-%m-%dT%H:%M:%fZ','now'),{literal(report['latestCollectedOn'])},
               {literal(json.dumps(audit, ensure_ascii=False, separators=(',', ':')))});""")
    return "\n".join(statements), delta, writes


def wrangler(*args, remote=False, state=None):
    env = dict(os.environ, WRANGLER_SEND_METRICS="false")
    command = ["node", str(WRANGLER), "d1", *args, "--config", str(ROOT / "wrangler.jsonc")]
    if args[0] != "info":
        command += ["--remote"] if remote else ["--local", "--persist-to", str(state)]
    result = subprocess.run(command, env=env, capture_output=True, encoding="utf-8", timeout=480)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip() or "Wrangler failed")
    return result.stdout


def command_json(output):
    # Wrangler 4.92 prints remote file-ingestion progress before the JSON array.
    decoder = json.JSONDecoder()
    for match in re.finditer(r"^\s*\[\s*\{", output, flags=re.MULTILINE):
        try:
            value, _ = decoder.raw_decode(output[match.start():].lstrip())
            return value
        except json.JSONDecodeError:
            continue
    raise ValueError("Wrangler did not return an execution result")


def snapshot_db(temp, remote, state):
    if not remote:
        files = [path for path in (state / "v3" / "d1").glob("*/*.sqlite") if path.stem != "metadata"]
        if len(files) != 1:
            raise ValueError("Use a migrated, dedicated local Wrangler state directory")
        return sqlite3.connect(files[0].as_uri() + "?mode=ro", uri=True)
    path = temp / "previous.sql"
    wrangler("export", DB_NAME, "--output", str(path), "--skip-confirmation", remote=True)
    connection = sqlite3.connect(":memory:")
    connection.executescript(path.read_bytes().decode("utf-8"))
    return connection


def verify_remote_target():
    info = json.loads(wrangler("info", DB_NAME, "--json", remote=True))
    if info["uuid"] != DB_ID or info["name"] != DB_NAME:
        raise ValueError("Wrangler target does not match the dedicated procurement database")
    return info


def release(args, temp, dataset, version, report):
    state = args.state.resolve()
    info = verify_remote_target() if args.remote else {}
    with snapshot_db(temp, args.remote, state) as current:
        sql, delta, writes = plan(current, dataset, version, report)
        if active_version(current) == version:
            print(json.dumps({"unchanged": True, "version": version, "delta": delta}))
            return
    rolling_writes = int(info.get("rows_written_24h") or 0)
    if writes + rolling_writes > args.write_budget:
        raise ValueError(f"Write budget exceeded: {writes} estimated + {rolling_writes} already used")
    path = temp / "release.sql"
    path.write_text(sql, encoding="utf-8", newline="\n")
    print(json.dumps({"version": version, "delta": delta, "estimatedWrites": writes}), flush=True)
    response = command_json(wrangler("execute", DB_NAME, "--file", str(path), "--json", "--yes",
                                   remote=args.remote, state=state))
    if not response or not all(entry.get("success") for entry in response):
        raise RuntimeError("D1 did not confirm successful import")
    result = json.loads(wrangler("execute", DB_NAME, "--command",
                                 "SELECT version,synced_at,latest_collected_on FROM import_runs WHERE status='published' ORDER BY id DESC LIMIT 1",
                                 "--json", remote=args.remote, state=state))
    if result[0]["results"][0]["version"] != version:
        raise RuntimeError("D1 did not publish the expected version")
    # Read back the actual index, not just its row count or the version marker.
    check = json.loads(wrangler("execute", DB_NAME, "--command",
        "SELECT item_code,language,alias FROM ingredient_mapping ORDER BY item_code,language,alias",
        "--json", remote=args.remote, state=state))
    actual = [(r["item_code"], r["language"], r["alias"]) for r in check[0]["results"]]
    if sorted(actual) != sorted(dataset["ingredient_mapping"]):
        raise RuntimeError("D1 ingredient alias read-back differs from the official import")
    metrics = {key: sum((entry.get("meta") or {}).get(key, 0) or 0 for entry in response)
               for key in ("rows_read", "rows_written", "changes")}
    print(json.dumps({"published": result[0]["results"][0], "d1Meta": metrics}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["report", "sync"])
    parser.add_argument("--date", type=date.fromisoformat, default=malaysia_now().date())
    parser.add_argument("--input-dir", type=Path, help="Trusted offline copies of the four original official files")
    parser.add_argument("--state", type=Path, default=ROOT / ".wrangler" / "state")
    parser.add_argument("--remote", action="store_true")
    parser.add_argument("--write-budget", type=int, default=MAX_DAILY_WRITES)
    args = parser.parse_args()
    if not 1 <= args.write_budget <= MAX_DAILY_WRITES:
        parser.error(f"write budget must be between 1 and {MAX_DAILY_WRITES}")
    version = None
    with tempfile.TemporaryDirectory(prefix="shike-procurement-") as directory:
        temp = Path(directory)
        try:
            dataset, version, report = prepare(args.input_dir or temp, args.date, args.input_dir is not None)
            if args.action == "report":
                print(json.dumps({"version": version, **report}, ensure_ascii=False, indent=2))
            else:
                release(args, temp, dataset, version, report)
        except (ValueError, RuntimeError, OSError, duckdb.Error, subprocess.SubprocessError) as error:
            print(json.dumps({"status": "failed", "error": str(error)}, ensure_ascii=False), file=sys.stderr)
            if args.action == "sync":
                when = malaysia_now().isoformat()
                failed = {"stage": "prepare" if version is None else "publish", "type": type(error).__name__}
                attempt = version or hashlib.sha256(when.encode()).hexdigest()
                query = f"""INSERT INTO import_runs(version,status,synced_at,report_json)
                            VALUES ({literal(attempt)}, 'failed', {literal(when)},
                                    {literal(json.dumps(failed))});"""
                try:
                    if args.remote and int(verify_remote_target().get("rows_written_24h") or 0) >= args.write_budget:
                        raise ValueError("D1 audit write budget exceeded")
                    wrangler("execute", DB_NAME, "--command", query, "--json",
                             remote=args.remote, state=args.state.resolve())
                except (ValueError, RuntimeError, OSError, subprocess.SubprocessError):
                    print("Could not record failure in D1. The update log retains its error.", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
