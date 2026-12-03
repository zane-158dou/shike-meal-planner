// Offline operator tool only. Never import into a Worker or expose through an HTTP route.
import { createHash } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

class OperatorError extends Error {}
function check(ok, message) { if (!ok) throw new OperatorError(message); }
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reasons = ['owner-initialization', 'operator-handoff', 'approved-testing', 'testing-complete', 'security-review'];
const actions = ['bootstrap', 'promote-admin', 'demote-admin', 'grant-developer', 'revoke-developer', 'grant-plus-test', 'revoke-plus-test'];
function time(value) {
  if (value === undefined) return null;
  const n = Number(value);
  check(/^\d{1,16}$/.test(value) && Number.isSafeInteger(n) && n >= 0, 'Use nonnegative integer Unix milliseconds.');
  return n;
}

export function operate(db, file, action, opts) {
  check(actions.includes(action), 'Unknown action.');
  check(reasons.includes(opts.reason), 'Choose a documented non-sensitive reason code.');
  check(typeof opts.account === 'string' && /^[\w-]{1,128}$/.test(opts.account), 'Supply an existing internal account ID.');
  const grant = action.startsWith('grant-');
  const cap = action.endsWith('-developer') ? 'developer_access' : action.endsWith('-plus-test') ? 'plus_testing_access' : null;
  const start = time(opts.starts), expiry = time(opts.expires);
  check(grant || (start === null && expiry === null), 'Dates apply only to a grant.');
  db.exec(opts.apply ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const now = db.prepare("SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) AS t").get().t;
    const a = db.prepare('SELECT id,issuer,subject,email,role FROM auth_accounts WHERE id=?').get(opts.account);
    check(a, 'Target account not found.');
    const targetRef = hash(['account', a.id]);
    // Bind confirmation to the latest audited revision, not just the identity. An old
    // apply command must never re-grant access after a subsequent revocation.
    const revision = db.prepare('SELECT id FROM admin_audit_logs WHERE target_ref=? ORDER BY rowid DESC LIMIT 1').get(targetRef)?.id ?? null;
    const intent = [file, a.id, a.issuer, a.subject, a.email, action, opts.reason, start, expiry];
    const identity = hash(['preview', revision, intent]);
    const eventId = hash(['apply', opts.proof, intent]);
    const replay = revision === eventId;
    if (opts.apply) check(opts.confirm === a.id && (opts.proof === identity || replay), 'Preview first; confirm the exact account ID and identity proof.');
    const admins = db.prepare("SELECT COUNT(*) AS n FROM auth_accounts WHERE role='admin'").get().n;
    let before, after, write;
    if (!cap) {
      const role = action === 'demote-admin' ? 'user' : 'admin';
      if (action === 'bootstrap') {
        const initial = db.prepare("SELECT target_ref FROM admin_audit_logs WHERE action='bootstrap' LIMIT 1").get();
        check((!initial && admins === 0) || (initial?.target_ref === targetRef && a.role === 'admin'), 'Bootstrap already completed or an administrator already exists.');
      } else {
        check(admins > 0, 'Bootstrap an administrator first.');
        check(role !== 'user' || a.role !== 'admin' || admins > 1, 'Cannot demote the last administrator.');
      }
      before = { role:a.role }; after = { role };
      write = () => db.prepare('UPDATE auth_accounts SET role=? WHERE id=?').run(role, a.id);
    } else {
      check(admins > 0, 'Bootstrap an administrator first.');
      before = db.prepare('SELECT starts_at,expires_at,revoked_at FROM account_capability_grants WHERE account_id=? AND capability=?').get(a.id, cap) ?? null;
      if (grant) {
        check(expiry === null || expiry > Math.max(now, start ?? now), 'Expiry must follow start and be in the future.');
        const begins = start ?? (before && before.revoked_at === null && before.starts_at <= now && (before.expires_at === null || before.expires_at > now) ? before.starts_at : now);
        after = {starts_at:begins, expires_at:expiry, revoked_at:null};
        write = () => db.prepare(`INSERT INTO account_capability_grants(account_id,capability,starts_at,expires_at,revoked_at) VALUES(?,?,?,?,NULL)
          ON CONFLICT(account_id,capability) DO UPDATE SET starts_at=excluded.starts_at,expires_at=excluded.expires_at,revoked_at=NULL`).run(a.id, cap, begins, expiry);
      } else {
        after = before && { ...before, revoked_at:before.revoked_at ?? now };
        write = () => db.prepare('UPDATE account_capability_grants SET revoked_at=? WHERE account_id=? AND capability=?').run(now, a.id, cap);
      }
    }
    const changed = JSON.stringify(before) !== JSON.stringify(after);
    check(!replay || !changed, 'State changed after the previous operation; preview again.');
    let auditId = replay ? revision : null;
    if (opts.apply && changed) {
      check(write().changes === 1, 'Unexpected mutation result.');
      auditId = eventId;
      check(db.prepare(`INSERT INTO admin_audit_logs(id,actor_ref,action,target_ref,reason,before_state,after_state,created_at)
        VALUES(?,'local-operator',?,?,?,?,?,?)`).run(auditId, action, targetRef, opts.reason, JSON.stringify(before), JSON.stringify(after), now).changes === 1, 'Audit not recorded.');
    }
    db.exec('COMMIT');
    return {mode:opts.apply ? 'apply' : 'preview', action, reason:opts.reason, account:a.id, emailHint:(a.email.match(/^[a-z0-9]/i)?.[0] ?? '*')+'***', proof:identity, changed, before, after, auditId};
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values, positionals } = parseArgs({allowPositionals:true, options:{
      db:{type:'string'}, account:{type:'string'}, reason:{type:'string'}, starts:{type:'string'}, expires:{type:'string'},
      apply:{type:'boolean'}, confirm:{type:'string'}, proof:{type:'string'},
    }});
    check(positionals.length === 1 && values.db && !/^(?:[a-z]+:\/\/|[\\/]{2}|file:)/i.test(values.db), 'Use a local SQLite file; no remote mode exists.');
    const file = realpathSync(values.db);
    check(statSync(file).isFile() && !/^[\\/]{2}/.test(file), 'Use an existing local SQLite file.');
    const db = new DatabaseSync(file, { readOnly:!values.apply });
    try { console.log(JSON.stringify(operate(db, file, positionals[0], values), null, 2)); } finally { db.close(); }
  } catch (error) {
    console.error(error instanceof OperatorError ? error.message : 'Operation failed; check the local database, migrations and arguments.');
    process.exitCode = 1;
  }
}
