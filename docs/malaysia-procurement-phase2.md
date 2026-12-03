# Malaysia procurement: local adapters and reference data

`lib/procurement-adapters.ts` selects Malaysia for `MY`, the existing Chinese shopping suggestions for `CN`, and generic suggestions elsewhere. Explicit country takes precedence over structured address, authorized reverse-geocode, and selected-region country fields. Browser language and timezone are not inputs. Provider selection, coordinates, navigation, and quotas remain in the map layer. The shopping page uses the selected adapter for its default keyword and suggestion chips; typing and ingredient classification require no network, AI, account, or subscription.

`malaysiaAdapter` exposes `states`, `districts(state)`, `brandsForState(state)`, `searchLocal(query,state?)`, and `suggestions(items,query?,state?)`. State/district choices use raw PriceCatcher labels for filtering, with display aliases for Penang and the federal territories. Districts are source values, not a gazetteer of administrative boundaries. A state list without a query is not a proximity ranking. Suggestions return channels or brand search terms, not stores, prices, inventory or certification. In particular, `halal` is a search preference only.

## Registry verification

Derived from [PriceCatcher Premise Lookup](https://data.gov.my/data-catalogue/lookup_premise), Ministry of Domestic Trade, Malaysia and Department of Statistics Malaysia, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Input: [official CSV](https://storage.data.gov.my/pricecatcher/lookup_premise.csv), SHA-256 `28fdc9e7143aa55a41eacaeea391b7e985e718df3bc07ce52f0f77374c9f1c84`. `lib/malaysia-evidence.ts` is a derived index, not the original dataset: one sample `premise_code` per matched brand/state pair and distinct district values for all 16 states/federal territories. Historical listing does **not** establish current operations or complete chain coverage.

35 candidates, 32 enabled. **Qra** and **KK Super Mart** have no clear operator-label match. **Pasaraya Matahari** remains disabled: a company containing “Matahari” and a café do not independently establish that retail brand. Absence is not evidence a chain does not operate. Prefixes, search-only aliases (including Tesco, TF, NSK), spelling suggestions, and a standalone BIG never establish brand attribution. `matchMalaysiaBrand(name)` returns an enabled brand ID or `null`; importers should separately check procurement eligibility.

To refresh, review changes from the official file, not another place directory. In PowerShell from the package root (set `$csv` to the local snapshot):

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
Get-FileHash $csv -Algorithm SHA256
$out = Import-Csv $csv -Encoding UTF8 | ConvertTo-Json -Compress | node --experimental-strip-types scripts/verify-malaysia-registry.ts
if ($LASTEXITCODE -ne 0) { throw 'Registry verification failed' }
$out   # review brand/state exemplars, district changes and any newly enabled candidate
```

After review, replace the generated snapshot with the printed UTF-8 text, record its input hash here, and run `node --experimental-strip-types --test tests/malaysia-procurement.test.ts`. To add a brand, extend `lib/malaysia-candidates.ts`; keep aliases for exact attribution separate from search-only terms. Never enable a candidate merely because a similarly spelled store exists.
