// Offline SQL generator. No Wrangler, DB client, credentials, or network access.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote = s => `'${s.replaceAll("'", "''")}'`;
const clock = "CAST(unixepoch('subsec')*1000 AS INTEGER)";
const reasons = ['owner-initialization','operator-handoff','approved-testing','testing-complete','security-review'];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const check = (ok, message) => { if (!ok) throw new Error(message); };

function explicitExpiry(value) {
  if (value === undefined) return null;
  const format = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
  const parsed = Date.parse(value);
  check(typeof value === 'string' && format.test(value) && Number.isFinite(parsed), 'Use a UTC ISO expiry such as 2027-03-05T04:00:00Z.');
  check(new Date(parsed).toISOString() === (value.length === 20 ? value.replace('Z','.000Z') : value), 'Use a valid calendar date for the UTC expiry.');
  return parsed;
}

function grantStatus(grant, observed) {
  if (!grant) return 'none';
  if (grant.revoked_at !== null) return 'revoked';
  if (grant.starts_at > observed) return 'scheduled';
  if (grant.expires_at !== null && grant.expires_at <= observed) return 'expired';
  return 'active';
}

export function workflow(o, info, snapshot) {
  check(['preview','production'].includes(o.env) && typeof o.db === 'string' && uuid.test(o.db) && info.uuid === o.db, 'Expected environment and verified D1 UUID required.');
  check(typeof o.account === 'string' && /^[\w-]{1,128}$/.test(o.account), 'Use an existing internal account ID, never email.');
  const bootstrap = o.action === 'bootstrap', grant = o.action === 'grant-developer';
  const renew = o.action === 'renew-developer', revoke = o.action === 'revoke-developer';
  const inspect = o.action === 'inspect-developer';
  check(bootstrap || grant || renew || revoke || inspect, 'Invalid action.');
  check(inspect ? o.reason === undefined || reasons.includes(o.reason) : reasons.includes(o.reason), 'Invalid action reason code.');
  const expiry = explicitExpiry(o['expires-at']);
  check(expiry === null ? !renew : grant || renew, 'Explicit expiry is required for renewal and accepted for grants only.');
  check(!inspect || (o.confirm === undefined && o.proof === undefined), 'Inspection is read-only.');
  const key = `${o.env}:${o.db}:${o.account}`, id = quote(o.account), ref = hash(['account', o.account]);
  const grantRow = `account_id=${id} AND capability='developer_access'`;
  // Canonical authentication identity is (issuer,subject), not the editable email.
  const state = `SELECT json_object('id',id,'issuer',issuer,'subject',subject,'role',role,
    'admins',(SELECT count(*) FROM auth_accounts WHERE role='admin'),
    'initialized',EXISTS(SELECT 1 FROM admin_audit_logs WHERE action='bootstrap'),
    'revision',(SELECT id FROM admin_audit_logs ORDER BY rowid DESC LIMIT 1),
    'grant',(SELECT json_object('starts_at',starts_at,'expires_at',expires_at,'revoked_at',revoked_at) FROM account_capability_grants WHERE ${grantRow})) FROM auth_accounts WHERE id=${id}`;
  const scope = hash([key,o.action,o.reason,expiry]);
  if (!snapshot) return `SELECT ${quote(scope)} AS scope, ${clock} AS observed, (${state}) AS state;`;
  check(snapshot.length === 1 && snapshot[0].success === true && snapshot[0].results.length === 1, 'Expected one verified Wrangler read result.');
  const { scope:actual, observed, state:raw } = snapshot[0].results[0];
  check(actual === scope && Number.isSafeInteger(observed) && typeof raw === 'string', 'Snapshot not found or scope mismatch.');
  const s = JSON.parse(raw);
  // Fail closed on email-like provider identifiers; never copy them into a publication file.
  check(s.id === o.account && !raw.includes('@') && !/[\x00-\x1f;]/.test(raw) && raw.length < 4096 && typeof s.issuer === 'string' && typeof s.subject === 'string', 'Unsupported target identity.');
  check(['user','admin'].includes(s.role) && Number.isSafeInteger(s.admins) && s.admins >= 0 &&
    [0,1].includes(s.initialized) && (s.revision === null || uuid.test(s.revision)), 'Invalid target state.');
  const prior = s.grant;
  check(prior === null || (prior && Number.isSafeInteger(prior.starts_at) &&
    (prior.expires_at === null || (Number.isSafeInteger(prior.expires_at) && prior.expires_at > prior.starts_at)) &&
    (prior.revoked_at === null || Number.isSafeInteger(prior.revoked_at))), 'Invalid prior grant.');
  const status = grantStatus(prior, observed);
  const identity = {target_ref:ref,identity_ref:hash([s.issuer,s.subject]),revision:s.revision,admins:s.admins};
  if (inspect) return {action:o.action,...identity,status,observed_at:new Date(observed).toISOString(),role:s.role,grant:prior};
  if (bootstrap) check(s.admins === 0 && s.role === 'user' && s.initialized === 0, 'Bootstrap requires no existing admin or bootstrap audit.');
  else check(s.admins > 0, 'Bootstrap first.');
  if (grant) check(['none','expired','revoked'].includes(status), 'No eligible grant transition.');
  if (renew) check(status === 'active' && prior.expires_at !== null && expiry > prior.expires_at, 'Renewal must extend an active, finite grant.');
  if (revoke) check(prior && prior.revoked_at === null, 'No eligible grant transition.');
  if (expiry !== null) check(expiry > observed, 'Expiry must be after the database snapshot time.');
  const before = bootstrap ? {role:s.role} : prior;
  const after = bootstrap ? {role:'admin'} : grant ? {starts_at:observed,expires_at:expiry??observed+86400000,revoked_at:null}
    : renew ? {...prior,expires_at:expiry} : {...prior,revoked_at:observed};
  const proof = hash([scope,observed,raw]);
  const review = {key,action:o.action,reason:o.reason,...identity,before,after,proof};
  if (o.confirm === undefined && o.proof === undefined) return review;
  check(o.confirm === key && o.proof === proof, 'Confirm the exact environment:UUID:account and reviewed proof.');
  const revision = quote(randomUUID());
  const mutation = bootstrap ? `UPDATE auth_accounts SET role='admin' WHERE id=${id}` : grant ?
    `INSERT INTO account_capability_grants(account_id,capability,starts_at,expires_at,revoked_at) VALUES(${id},'developer_access',${observed},${after.expires_at},NULL) ON CONFLICT(account_id,capability) DO UPDATE SET starts_at=excluded.starts_at,expires_at=excluded.expires_at,revoked_at=NULL` :
    renew ? `UPDATE account_capability_grants SET expires_at=${after.expires_at} WHERE ${grantRow}` :
    `UPDATE account_capability_grants SET revoked_at=${observed} WHERE ${grantRow}`;
  const timeGuard = [`${clock} BETWEEN ${observed} AND ${observed+900000}`];
  if (grant || renew) timeGuard.push(`${clock}<${after.expires_at}`);
  if (renew) timeGuard.push(`${clock}<${prior.expires_at}`);
  // A NULL audit PK raises NOT NULL rather than silently succeeding on stale input.
  // The importer MUST execute the entire file transactionally (see runbook).
  return `-- ${key} ${o.action}; transactional D1 file import only\nINSERT INTO admin_audit_logs(id,actor_ref,action,target_ref,reason,before_state,after_state,created_at) VALUES(\n CASE WHEN (${state})=${quote(raw)} AND ${timeGuard.join(' AND ')} THEN ${revision} ELSE NULL END,\n 'local-operator',${quote(o.action)},${quote(ref)},${quote(o.reason)},${quote(JSON.stringify(before))},${quote(JSON.stringify(after))},${clock});\n${mutation};\nSELECT CASE WHEN changes()=1 THEN 1 ELSE json('unexpected mutation count') END AS mutation_checked;\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const {values:o, positionals:[mode,...extra]} = parseArgs({allowPositionals:true,options:Object.fromEntries('env db account action reason expires-at info snapshot confirm proof out'.split(' ').map(k=>[k,{type:'string'}]))});
    check(!extra.length && ['lookup','review','publish'].includes(mode), 'Choose lookup, review or publish.');
    check((mode==='lookup') === !o.snapshot && (mode==='publish' ? o.confirm && o.proof && o.out : !o.confirm && !o.proof && !o.out), 'Missing or unexpected confirmation, snapshot, or output.');
    const json = f => JSON.parse(readFileSync(f,'utf8').replace(/^\uFEFF/,''));
    const result = workflow(o,json(o.info),o.snapshot ? json(o.snapshot) : undefined);
    if (mode==='publish') { check(typeof result==='string' && result.startsWith('--'), 'Publication not confirmed.'); writeFileSync(o.out,result,{flag:'wx',mode:0o600}); }
    else console.log(typeof result==='string' ? result : JSON.stringify(result,null,2));
  } catch (e) { console.error(e instanceof SyntaxError ? 'Malformed JSON input.' : e.message); process.exitCode=1; }
}
