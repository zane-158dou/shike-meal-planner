# Refresh Malaysia’s PriceCatcher premise directory (local administrator)

Source: [PriceCatcher Premise Lookup](https://data.gov.my/data-catalogue/lookup_premise), published by the Ministry of Domestic Trade, Malaysia (KPDN) and Department of Statistics Malaysia (DOSM), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We normalize and classify the official fields and infer brand matches. This lookup does **not** establish opening status, inventory, current prices, exact coordinates or certification. It contains historical listings. No price history or geocoding is imported.

## Refresh the bundled fallback

```sh
npm run procurement:my:generate-static
npm run procurement:my:validate-static
# Optional comparison against an archived official source file
npm run procurement:my:validate-static -- --file /path/to/lookup_premise.csv
```

The generator downloads the official CSV, applies the same schema and classification rules as the D1 operator, and checks quality against the prior snapshot before switching `data/procurement/my/active.mts`. It writes only eligible stores into state shards with their original premise identifiers and addresses. Each shard is verified against the manifest's row count and SHA-256 before the pointer moves. A failed download or validation leaves the current pointer usable. Old version directories can be kept for rollback. A refresh reaches users only when its Worker build is released. To regenerate from a verified CSV, pass `--file` and optionally `--source-last-modified` with the original upstream timestamp.

New searches use the D1 version after its activation report and availability are checked. Empty results from that version stay empty. A missing, invalid or unavailable D1 dataset falls back to the bundled snapshot. Worker-side imports load only the relevant state shards when a location filter is provided. National searches may read all shards. Paging is scoped to the backend, snapshot and filters. Static paging stays on its original snapshot if D1 recovers. If a D1 page fails or a cursor's version is replaced, the page discards the old results and starts from page one.

The included official snapshot has 3,932 raw rows, 3,931 valid distinct rows and 2,995 eligible stores across 16 states and territories. Its upstream Last-Modified timestamp is 2026-11-02 12:00:27 UTC. The full version, CSV checksum, attribution and shard checksums are in the active snapshot's manifest.

## Run from the repository root

Install the locked dependencies (including dev dependencies); use Node 22.13+ on a platform supported by Wrangler. Stop any local server sharing the state directory before migration/refresh. These tools need no Cloudflare account or secrets. They only use local D1; there is no public refresh endpoint or remote import mode.

```sh
npm run procurement:my:migrate    # apply pending project migrations, .wrangler/state
npm run procurement:my:validate   # fetch the fixed official CSV, parse and check, no DB writes
npm run procurement:my:import     # fetch again, verify, stage, read back, publish
npm run procurement:my:stats      # successful active report and last activation time
```

For an isolated operator run, use the same external state directory for migration and both database commands. Point `--file` only at a trusted copy of the official CSV; this offline option does not attest origin or substitute a local file timestamp for download time. Keep CSV, state directories and logs outside version control.

```sh
npx --no-install wrangler d1 migrations apply DB --local --config scripts/procurement-local.json --persist-to /tmp/shike-d1
npm run procurement:my:validate -- --file /tmp/lookup_premise.csv
npm run procurement:my:import -- --file /tmp/lookup_premise.csv --state-dir /tmp/shike-d1
npm run procurement:my:stats -- --state-dir /tmp/shike-d1
```

Use absolute local paths appropriate to your OS. For a weekly refresh, schedule the same `import` command as a trusted operator with a stable working directory and persistence path. Check its exit status; use `npm run --silent procurement:my:stats` for machine-readable active JSON. No timer or cloud infrastructure is installed. Compare the `validate` SHA-256 and `datasetVersion` with `stats` to check for changes. `importedAt` is our activation time; the upstream HTTP `sourceLastModified` (when available) is a distinct timestamp, not verification that individual stores were updated.

## Safety and recovery

- Downloads accept only HTTP 200 at `https://storage.data.gov.my/pricecatcher/lookup_premise.csv`, no redirects, within 60 seconds / 12 MiB. Strict UTF-8, CSV quotes, row widths and the six-column contract are checked before staging.
- The version hashes the input checksum and sorted transformed rows. Source code is unique *within* its version; exact duplicates count once, conflicting duplicates abort. Invalid codes/names are excluded. Missing fields stay missing with quality flags. Unknown categories and restaurants are retained but ineligible. Postcodes are extracted from addresses, not geocoded.
- Activation requires at least 1,000 valid rows, 12 states/territories, at least 50% eligible, at most 5% invalid and at least 80% of the previous active row count. Unexpected shrinkage calls for review, not a force flag.
- Rows are written in batches (≤96 binds/statement); every stored field is compared to the prepared snapshot. A single D1 batch switches the pointer and records success together. A failed download, write, comparison or activation leaves the last active directory available. Retry the same command after correcting the cause; partially written versions resume without overwriting rows. No automatic pruning: budget local disk space for retained partitions. To restore a known good snapshot, reimport its archived official CSV under the matching transform/registry revision, subject to the same checks.
- Always join the pointer when consuming the directory, e.g. `SELECT p.* FROM procurement_premises p JOIN procurement_active a USING (dataset_version,source) WHERE p.country_code='MY' AND p.eligible=1`. Reading the base table alone also returns old or staged versions.

## Observed local D1 quality report

Live official download `2026-12-03T06:41:54.358Z`; upstream Last-Modified `2026-11-02T12:00:27Z`; successful local activation `2026-12-03T06:41:57.286Z`. These are evidence from one run, not expected constants for future imports.

| Metric | Observed |
|---|---:|
| Source rows | 3,932 |
| Valid unique premise codes | 3,931 |
| Invalid / duplicate | 1 / 0 |
| Eligible / excluded | 2,995 / 936 |
| Brand matched / unmatched (all valid rows) | 671 / 3,260 |
| Missing address / district / state (valid rows) | 0 / 0 / 0 |
| States and federal territories represented | 16 |

Source SHA-256: `28fdc9e7143aa55a41eacaeea391b7e985e718df3bc07ce52f0f77374c9f1c84`. Version: `205c7a714064406dce02119c03dfc18a24699398a0235d1df2dee1cfcd04e55f`. Rerunning against the independently supplied CSV copy returned `unchanged: true` with the same activation timestamp. `stats` lists the actual state names and source/attribution metadata. The import test exercises a D1 error after the pointer update but before report publication; the old directory remains active and a subsequent retry succeeds.
