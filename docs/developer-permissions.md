# Developer authorization: local operator runbook

**Scope:** trusted local operator, existing test accounts, migration `0013` or later. No remote mode, deployment command, HTTP grant endpoint, new login or payment action. The OS user with access to the SQLite file is the operator; do not grant file access to application users. Do not copy production databases or credentials into this workflow.

| Server state | Effective access (subject to feature availability) |
| --- | --- |
| No valid SHIKE session | No protected account access |
| Free / paid Plus | Existing commercial features only; neither tier confers console permissions |
| Active Plus test grant | Plus feature testing, not consumer quota changes or console permissions |
| Active Developer grant | Plus testing, independent AI product quota eligibility, aggregate usage, sanitized diagnostics, flag reads, sandbox eligibility |
| Admin | User and membership management, audit reads, flag management, aggregate usage, sanitized diagnostics and sandbox eligibility. **No implicit Plus or AI exemption.** |
| Admin and Developer | Union of the two sets |

Only D1 server time matters: `starts_at <= now < expires_at`, or no end date; any non-null revocation disables the grant. Protected handlers use `lib/authorization-boundary.ts`; conditional SQL uses `lib/authorization.ts`. A capability neither implements a feature nor enables a disabled pool or opens a real payment path. No role or grant change writes a subscription, order or membership field.

## Select, preview, confirm

1. The owner signs in via normal verified email OTP in the **local test app**. Confirm the internal account ID out of band, e.g. from the signed-in user's own account export. Do not identify anyone by a mailbox prefix or assume the first account is the owner.
2. Stop the local Worker/Miniflare before directly opening its SQLite file. Back up the stopped local state directory, including any WAL and SHM files. Positively identify the binding’s existing migrated local SQLite file; never use a guessed filename, live mounted database or remote database. Use Node 22.13+.
3. Preview first. Example (replace placeholders locally):

   ```text
   node scripts/admin-bootstrap.mjs bootstrap --db "<local-file>" --account <account-id> --reason owner-initialization
   ```

   The default opens the file read-only. Check action, stable ID, masked email hint, proposed before/after state and exact target file. The mailbox hint is **not** proof of ownership. The CLI does not enumerate accounts or accept email as a target.
4. Repeat that command with `--apply --confirm <same-account-id> --proof <proof-from-preview>`. Proof is bound to the file, identity, requested operation, dates, reason and latest audited revision. A stale proof fails; preview again rather than blindly retrying. No-op desired states create no extra audit rows. Keep console output in the trusted operator session, not public logs.
5. Repeat the preview/confirm flow for `grant-developer --reason approved-testing` using the chosen existing account ID. Restart the local app and check that the grant applies to that account's existing session, while another account has not changed.

Supported actions: `bootstrap`, `promote-admin`, `demote-admin`, `grant-developer`, `revoke-developer`, `grant-plus-test`, `revoke-plus-test`. For grants `--starts <unix-ms>` defaults to immediate; omit `--expires <unix-ms>` for permanent access. Specify absolute dates on temporary grants; a new grant replaces the old window. Only the first administrator is bootstrapped; subsequent handoff requires `promote-admin` on another verified account before demoting or erasing the last administrator. If administrators existed before this tool, continue with normal promote/grant operations, not bootstrap.

Reasons are fixed codes: `owner-initialization`, `operator-handoff`, `approved-testing`, `testing-complete`, `security-review`. Free text, email addresses, tickets containing personal data, tokens and credentials are not accepted. SQLite `BEGIN IMMEDIATE` serializes preview verification, last-admin checks, mutation and audit insertion. Any write failure rolls back both; do not substitute manual SQL updates. D1 account erasure applies a last-admin condition to **every** statement in its batch before any upstream deletion.

## Audit and deletion

A changed state produces one audit row: event ID, `local-operator`, action, hashed random internal account ID, reason code, before/after role or grant window, and server timestamp. Account deletion cascades grants, not audit evidence. The target reference is pseudonymous, not anonymous: someone who separately knows the internal ID may correlate it. Never log email, issuer, subject, session or the complete account row. There is no application audit editing/deletion interface or developer audit export.

For local fixtures, retain these records for the lifetime of the test database, including across account deletion and rollback. Destroy the entire disposable fixture and backups under the local test retention policy when testing is finished. The bootstrap record also prevents reinitialization; do not individually purge it. Production retention, named operator attribution, access review and any controlled archival job require an approved policy **before** enabling production management. This tool does not authorize production operations.

## Rollback / verification

Preview and confirm `revoke-developer` and separately `revoke-plus-test` if that explicit grant exists (`--reason testing-complete`). Check the account returns to its commercial tier without receiving any extra AI allowance. If changing admins, verify the replacement before demotion. Disable the independent AI pool first if reverting the Worker; pause managed AI until the rollback version's budget, ledger and reservations are verified. Keep grant, audit and usage history; do not undo migrations, clear ledgers or grant Plus commercially as a workaround. Verify with a normal account, developer-only account and admin-only account.

Run `node --experimental-strip-types --test tests/developer-authorization.test.ts tests/account-data.test.ts` from the repository root. These tests use disposable local state, not a production account, live authentication service or model API.
