# Publishing one D1 administrator or developer change

This is an operator procedure, not an app route. The Node generator only reads files and writes one new SQL file. Wrangler is a separate, authorized operator action. `scripts/admin-bootstrap.mjs` remains **local SQLite only**. Do not upload SQLite files, install an operator Worker, add SQL endpoints, or expose D1 credentials to developers.

Scope: `bootstrap` creates the first admin only; `grant-developer` gives one account `developer_access` for **24 hours from lookup**; `revoke-developer` revokes that capability only. No demotion, additional admin, Plus, subscription, quota, or billing changes. Admin authority is separate from developer access. The runbook refuses repeat bootstrap, active/scheduled grant replacement, and absent/already revoked grants. Reasons: `owner-initialization`, `operator-handoff`, `approved-testing`, `testing-complete`, `security-review`. Do not use names or ticket text as reasons.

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
ACTION=grant-developer             # bootstrap | grant-developer | revoke-developer
REASON=approved-testing
wr=(node node_modules/wrangler/bin/wrangler.js)
gen=(node scripts/admin-d1-maintenance.mjs)
dest=(--config "$CFG" --env "$ENV")
args=(--env "$ENV" --db "$DB" --account "$ACCOUNT" --action "$ACTION" --reason "$REASON" --info "$W/info.json")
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

Compare the role/grant against the reviewed **after** state and the revision against the generated audit UUID. If another operator has since acted, inspect the audit by that UUID on the same verified database. Record the UUID and outcome in the restricted change ticket; do not attach private artifacts. If status is unknown, verify first; do not retry the file blindly. For stale/expired reads, start again with a fresh lookup and both confirmations. To end testing early use a separately reviewed `revoke-developer` publication. For the disposable offline acceptance test: `node --import tsx --test tests/admin-d1-maintenance.test.ts` (no Cloudflare credentials or remote writes).
