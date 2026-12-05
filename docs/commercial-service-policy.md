# Commercial service policy (PR A)

Free/Plus successful generations per UTC+8 day / month and live concurrent leases remain **3/10/1** and **20/100/3**; both retain four attempts per plan. Developer is an explicit grant and separate pool, not a purchase. Admin and Plus test access do not confer paid pool priority. No new default spend, billing product or provider retry. Public prices and payment contracts are outside this release.

## Optional runtime controls

All bindings are server-only. Unset preserves current behavior; blank, fractional, negative and unsafe values fail closed. `AI_FREE_RESERVED_DAILY_REQUESTS` and `AI_PLUS_RESERVED_DAILY_REQUESTS` default to zero, and their sum cannot exceed `AI_DAILY_REQUEST_LIMIT` (unchanged default 100). They reserve **attempts**, not successful menus or a guaranteed vendor SLA. A tier may spend shared capacity only while preserving the other tier's remaining floor. Example policy, not production configuration: cap 10, Plus floor 3, Free floor 2. Before any Plus attempts, Free may use up to 7. Once Plus has used 3 and Free has used 2, all remaining capacity is shared. Current subscription at admission determines the tier; a refund changes new admissions without reclassifying history. Unused reserved capacity can remain idle at day end.

`AI_GLOBAL_CONCURRENT_LIMIT` caps live reservations across accounts, providers and both pools (omitted = existing account limits only). `AI_DEEPSEEK_DAILY_REQUEST_LIMIT` and `AI_QWEN_DAILY_REQUEST_LIMIT` each cap UTC+8 daily admitted attempts across both pools, including failures. Zero disables the corresponding managed provider. These guards supplement, never replace, global request/money limits. A lower global limit, missing rate for a configured budget, unavailable D1 or upstream outage may prevent either tier from consuming a reserved share. BYOK is not an alternative route for managed credentials.

When capacity is denied, the API reports a platform/tier/provider constraint, not a personal quota exhaustion. A user may choose local deterministic planning or explicitly select another available provider; there is no silent retry/double spend. Emergency stop: set `AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT=0` to block new managed reservations, allow in-flight work to settle. Remove optional settings to revert allocation. Disable managed AI before rolling back a Worker that does not understand the new policy. Keep all usage rows. No schema migration needed for A.

## Validation

The existing atomic conditional INSERT is the only admission point. Tests in `tests/ai-usage.test.ts` cover the last slot, bounded global budget, leases/duplicate IDs, independent pool, cross-provider limits, Free protection, Plus protection and cancelled subscriptions. Generation and switching account are exercised by the existing local Worker/Chrome release harnesses. Missing vendor billing data is unknown, not zero: see [commercial cost reporting](commercial-ai-costs.md).
