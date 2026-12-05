# Publishing one D1 administrator or developer change

This is an operator procedure, not an app route. The Node generator only reads files and writes one new SQL file. Wrangler is a separate, authorized operator action. `scripts/admin-bootstrap.mjs` remains **local SQLite only**. Do not upload SQLite files, install an operator Worker, add SQL endpoints, or expose D1 credentials to developers.

Admin authority and Developer access are separate. Authorization changes affect one capability and leave commercial subscriptions, payments and usage history intact.

| Action | Eligible state | Result |
| --- | --- | --- |
| `inspect-developer` | Existing account | Read-only grant status, start, expiry and revocation |
| `grant-developer` | Missing, expired or revoked grant | New window with an explicit UTC expiry, or 24 hours from lookup |
| `renew-developer` | Active grant with a finite expiry | Extends expiry and keeps the original start and audit history |
| `revoke-developer` | Existing grant without a revocation | Ends Developer access immediately |
| `bootstrap` | Separate owner-approved initialization of a database with no admin | Creates the first admin |

Use one of the existing reason codes `owner-initialization`, `operator-handoff`, `approved-testing`, `testing-complete`, `security-review`. Reason is optional for read-only inspection. Keep personal identifiers and ticket text out of reason codes. Repeat mutations are rejected by the state and revision checks.

## 1. Verify destination and read the target

Use the project-pinned Wrangler from the repository and an operator workstation with authorized Cloudflare access. Instructions below are **Bash**, from the repository root. Use the approved immutable deployment config with a named `preview` or `production` environment; each must bind its own physical D1. Use the actual physical database name (not a reused binding alias). Stop if that environment/binding does not exist or migrations through 0013 are not deployed. Get the expected **UUID independently** from release inventory/dashboard, not from the command being checked. Confirm the Cloudflare account, environment, physical name and deployment binding with the approver. **Never use `scripts/procurement-local.json` remotely.**

```bash
set -euo pipefail
umask 077
W=$(mktemp -d); trap 'rm -rf -- "$W"' EXIT
ENV=preview                       # or production, separately approved
CFG=/absolute/path/to/approved/wrangler.jsonc
NAME='actual-physical-database-name'
DB='expected-lowercase-d1-uuid-from-inventory'
ACCOUNT='existing-internal-account-id'
ACTION=grant-developer             # inspect-developer | grant-developer | renew-developer | revoke-developer | bootstrap
REASON=approved-testing
EXPIRY=''                         # optional UTC ISO timestamp for a grant, required for renewal
wr=(node node_modules/wrangler/bin/wrangler.js)
gen=(node scripts/admin-d1-maintenance.mjs)
dest=(--config "$CFG" --env "$ENV")
args=(--env "$ENV" --db "$DB" --account "$ACCOUNT" --action "$ACTION" --reason "$REASON" --info "$W/info.json")
if [[ -n "$EXPIRY" ]]; then args+=(--expires-at "$EXPIRY"); fi
verify_db() {
  "${wr[@]}" d1 info "$NAME" "${dest[@]}" --json > "$W/info.json" || return 1
  node -e 'const i=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if(i.uuid!==process.argv[2]||i.name!==process.argv[3]) process.exit(1); console.log(i.name,i.uuid)' "$W/info.json" "$DB" "$NAME"
}
verify_db
LOOKUP=$("${gen[@]}" lookup "${args[@]}")
"${wr[@]}" d1 execute "$NAME" "${dest[@]}" --remote --command "$LOOKUP" --json > "$W/read.json"
"${gen[@]}" review "${args[@]}" --snapshot "$W/read.json"
```

Obtain the stable account ID from an independently authenticated account/owner record. Inspect the read result privately and match **internal ID and canonical issuer + subject** to that record; do not derive a grant from email. Email is mutable and is not part of authentication identity. Review action, reason, admin count, prior revision, before/after state and expiry. A missing/mismatched account or unexpected state means **stop**. Treat the snapshot and SQL as private: they contain internal and provider identifiers; never commit them. No email column is read or written, and email-like provider identifiers are refused.

For a first authorization, the empty expiry retains the short 24-hour window. To authorize an approved 90-day or other fixed term, set the exact deadline in UTC. Renewal requires an expiry later than the existing one. An expired or revoked grant requires a new grant and new approvals. The expiry is part of the snapshot scope and cannot change after review. For `inspect-developer`, use a fresh lookup and read the state at its reported observation time. The review output contains only account and provider reference hashes. The command does not generate a SQL publication artifact.

## 2. Confirm generation, review the artifact, reconfirm immediately before import

```bash
read -r -p 'Type reviewed environment:database-UUID:account-ID: ' KEY
read -r -p 'Enter proof from reviewed snapshot: ' PROOF
"${gen[@]}" publish "${args[@]}" --snapshot "$W/read.json" --confirm "$KEY" --proof "$PROOF" --out "$W/change.sql"
cat "$W/change.sql"                  # inspect EVERY statement, action, identity and time window
verify_db                           # fresh control-plane check; same config/name as import
read -r -p 'Final approval: type APPLY environment:UUID:account-ID action: ' FINAL
[[ "$FINAL" == "APPLY $ENV:$DB:$ACCOUNT $ACTION" ]] || exit 1
"${wr[@]}" d1 execute "$NAME" "${dest[@]}" --remote --file "$W/change.sql"
```

**Transactional import only.** Use exactly one `d1 execute --remote --file` on the verified destination; this uses the D1 file import API, which restores the database to its pre-import state on failure. Check Wrangler's destination and interactive import warning too. Do not paste individual statements, split the file, or use an adapter that autocommits statements. A sequential, nontransactional executor cannot guarantee rollback. SQL cannot attest its Cloudflare UUID (a clone could have identical rows); the independent UUID checks and final human confirmation are mandatory. Config/destination and reviewed artifact must not change between verification and execution.

At import the database compares the exact ID/issuer/subject, role, admin count, existence of bootstrap, latest global audit UUID and prior developer grant. The snapshot expires after 15 minutes. A stale guard fails the audit insert, including replay after revoke/regrant. Changes from the local operator CLI advance the same append-only audit stream. The only allowed role write is `user → admin` on an uninitialized DB, so the last admin cannot be removed. Audit and one checked mutation succeed or roll back together; the audit uses `local-operator`, `SHA-256(JSON.stringify(['account', internalId]))` (lowercase hex), the exact action/reason and role/grant JSON, not personal identifiers.

## 3. Verify before closing the change

```bash
verify_db
"${wr[@]}" d1 execute "$NAME" "${dest[@]}" --remote --command "$LOOKUP" --json > "$W/after.json"
node -e 'const s=JSON.parse(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))[0].results[0].state); console.log({id:s.id,role:s.role,admins:s.admins,grant:s.grant,revision:s.revision})' "$W/after.json"
```

Compare the role/grant against the reviewed **after** state and the revision against the generated audit UUID. If another operator has since acted, inspect the audit by that UUID on the same verified database. Record the UUID and outcome in the restricted change ticket; do not attach private artifacts. If status is unknown, verify first; do not retry the file blindly. For stale/expired reads, start again with a fresh lookup and both confirmations. To renew or end testing, use a fresh lookup with `renew-developer` or `revoke-developer` and both confirmations. To add another tester, have the owner of that account sign in by OTP, verify the authenticated identity against the operator’s restricted identity record, then approve a grant for that single stable ID. For the disposable offline acceptance test: `node --import tsx --test tests/admin-d1-maintenance.test.ts` (no Cloudflare credentials or remote writes).
