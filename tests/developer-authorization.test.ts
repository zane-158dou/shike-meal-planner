import { afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { operate } from '../scripts/admin-bootstrap.mjs';
import { eraseLocal } from '../lib/account-data-store.ts';

let sql: DatabaseSync, api: typeof import('../lib/authorization-boundary');
const token = 'a'.repeat(64), subject = 'fixture-subject', id = 'fixture-user';
const globalEnv = globalThis as typeof globalThis & { stage2Env?: {DB: D1Database} };
before(async () => {
  const result = await build({entryPoints:['lib/authorization-boundary.ts'], platform:'node', format:'esm', bundle:true, write:false, plugins:[{
    name:'local-db', setup(b) {
      b.onResolve({filter:/^cloudflare:workers$/}, () => ({path:'env',namespace:'local'}));
      b.onLoad({filter:/.*/,namespace:'local'}, () => ({contents:'export const env = new Proxy({}, {get:(_,k)=>globalThis.stage2Env[k]})'}));
    },
  }]});
  api = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
});
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  for (const f of readdirSync('drizzle').filter(f => /^\d+.*\.sql$/.test(f)).sort()) sql.exec(readFileSync(`drizzle/${f}`, 'utf8'));
  for (const a of ['owner', id]) sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(a, 'fixture', subject+a, a+'@example.test');
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+60000);
  const db = {prepare(q:string) { return {bind(...args:SQLInputValue[]) { const s=sql.prepare(q); return {first:()=>s.get(...args)??null,run:()=>s.columns().length?({success:true,results:s.all(...args),meta:{}}):({success:true,results:[],meta:s.run(...args)})}; }}; },
    batch(stmts:{run():unknown}[]) { sql.exec('BEGIN'); try { const r=stmts.map(s=>s.run()); sql.exec('COMMIT'); return r; } catch(e) { sql.exec('ROLLBACK'); throw e; } }};
  globalEnv.stage2Env = {DB: db as unknown as D1Database};
});
afterEach(() => { sql.close(); delete globalEnv.stage2Env; });
const preview = (action:string, account=id, opts={}) => operate(sql,'local',action,{account,reason:'approved-testing',...opts});
function apply(action:string, account=id, opts={}) {
  const {proof} = preview(action,account,opts);
  return preview(action,account,{...opts,apply:true,confirm:account,proof});
}
const bootstrap = () => apply('bootstrap','owner');
const request = (authenticated=true) => new Request('https://fixture.test/test', {headers:{cookie:authenticated?'__Host-shike_session='+token:'', 'x-role':'admin','x-is-developer':'true'}});
const auditCount = () => sql.prepare('SELECT count(*) n FROM admin_audit_logs').get()?.n;

test('existing account only; bootstrap once; proof bound to identity, action and target revision', () => {
  assert.throws(() => preview('bootstrap','missing'));
  const p = preview('bootstrap','owner'); assert.equal(auditCount(),0);
  assert.throws(() => preview('bootstrap','owner',{apply:true,confirm:id,proof:p.proof}));
  assert.throws(() => preview('bootstrap','owner',{reason:'private@example.test'}));
  sql.exec("UPDATE auth_accounts SET email='changed@example.test' WHERE id='owner'");
  assert.throws(() => preview('bootstrap','owner',{apply:true,confirm:'owner',proof:p.proof}));
  bootstrap(); assert.equal(bootstrap().changed,false); assert.equal(auditCount(),1);
  assert.throws(() => preview('bootstrap',id)); assert.throws(() => preview('demote-admin','owner'));
  const proof=preview('grant-developer').proof;
  apply('grant-developer'); assert.equal(apply('grant-developer').changed,false); apply('revoke-developer');
  assert.throws(() => preview('grant-developer',id,{apply:true,confirm:id,proof}));
  apply('promote-admin'); apply('demote-admin','owner'); assert.throws(() => preview('demote-admin'));
  const log=JSON.stringify(sql.prepare('SELECT * FROM admin_audit_logs').all());
  assert.doesNotMatch(log,/fixture-user|example\.test|fixture-subject/);
});

test('server session and current D1 grants only; commercial tier and admin remain independent', async () => {
  await assert.rejects(api.requireAdmin(request(false)),{code:'AUTH_REQUIRED'});
  const stale=request();stale.headers.set('x-shike-expected-account','old-account');
  await assert.rejects(api.getAccountCapabilities(stale),{code:'AUTH_REQUIRED'});
  const foreign=request();foreign.headers.set('sec-fetch-site','cross-site');
  await assert.rejects(api.getAccountCapabilities(foreign),{code:'ORIGIN_MISMATCH'});
  await assert.rejects(api.requireDeveloper(request()),{code:'FORBIDDEN'});
  bootstrap(); apply('grant-plus-test');
  assert.deepEqual((await api.getAccountCapabilities(request())).capabilities,['plus_testing_access']);
  apply('revoke-plus-test'); apply('grant-developer',id,{starts:String(Date.now()+60000)});
  await assert.rejects(api.requireDeveloper(request()),{code:'FORBIDDEN'});
  apply('grant-developer'); const {capabilities,account}=await api.requireDeveloper(request());
  assert.ok(capabilities.includes('ai_quota_exempt') && capabilities.includes('plus_testing_access')); assert.equal(account.membership,'free');
  await assert.rejects(api.requireAdmin(request()),{code:'FORBIDDEN'});
  sql.prepare('UPDATE account_capability_grants SET starts_at=1,expires_at=2 WHERE account_id=? AND capability=?').run(id,'developer_access');
  await assert.rejects(api.requireDeveloper(request()),{code:'FORBIDDEN'});
  apply('grant-developer'); apply('revoke-developer'); apply('promote-admin');
  assert.ok(!(await api.requireAdmin(request())).capabilities.includes('plus_testing_access'));
  await assert.rejects(api.requireDeveloper(request()),{code:'FORBIDDEN'});
  apply('grant-developer'); assert.ok((await api.requireAdmin(request())).capabilities.includes('ai_quota_exempt'));
  sql.exec('DROP TABLE account_capability_grants');
  await assert.rejects(api.requireDeveloper(request()),{code:'AUTH_UNAVAILABLE'});
});

test('audit insert failure rolls back role and grant writes, including on revoke', () => {
  const fail=()=>sql.exec("CREATE TRIGGER fail BEFORE INSERT ON admin_audit_logs BEGIN SELECT RAISE(ABORT,'unavailable'); END");
  fail(); assert.throws(bootstrap); assert.equal(sql.prepare("SELECT role FROM auth_accounts WHERE id='owner'").get()?.role,'user');
  sql.exec('DROP TRIGGER fail'); bootstrap(); fail(); assert.throws(()=>apply('grant-developer'));
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM account_capability_grants').get()?.n,0);
  sql.exec('DROP TRIGGER fail'); apply('grant-developer'); fail(); assert.throws(()=>apply('revoke-developer'));
  assert.equal(sql.prepare('SELECT revoked_at FROM account_capability_grants').get()?.revoked_at,null);
});

test('last-admin erasure has no partial side effects; after handoff grants cascade and unlinkable-to-email audit survives', async () => {
  apply('bootstrap',id); apply('grant-developer');
  sql.prepare("INSERT INTO ai_usage(id,day,started_at,model,status,account_id) VALUES('use','d','t','m','ok',?)").run(id);
  const erase=()=>eraseLocal(globalEnv.stage2Env!.DB,id,{issuer:'fixture',subject:subject+id,email:id+'@example.test'});
  await assert.rejects(erase(),{code:'ERASURE_CONFLICT'});
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM provider_erasure_queue').get()?.n,0);
  assert.equal(sql.prepare('SELECT account_id FROM ai_usage').get()?.account_id,id);
  assert.equal(sql.prepare('SELECT count(*) n FROM auth_sessions').get()?.n,1);
  apply('promote-admin','owner'); await erase();
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM account_capability_grants').get()?.n,0);
  assert.equal(sql.prepare('SELECT account_id FROM ai_usage').get()?.account_id,null); assert.equal(auditCount(),3);
});

test('offline CLI: explicit local file, masked read-only preview, exact idempotent retry', () => {
  const dir=mkdtempSync(join(tmpdir(),'shike-operator-'));
  try {
    const file=join(dir,'fixture.sqlite');
    sql.prepare('VACUUM INTO ?').run(file);
    const args=['scripts/admin-bootstrap.mjs','bootstrap','--db',file,'--account',id,'--reason','owner-initialization'];
    const run=(...extra:string[])=>spawnSync(process.execPath,[...args,...extra],{encoding:'utf8'});
    const result=run(); assert.equal(result.status,0,result.stderr); assert.doesNotMatch(result.stdout,/example\.test|fixture-subject/);
    assert.equal(run('--remote').status,1); assert.equal(run('--apply').status,1);
    const check=new DatabaseSync(file,{readOnly:true});
    try {
      assert.equal(check.prepare('SELECT COUNT(*) n FROM admin_audit_logs').get()?.n,0);
      const confirm=['--confirm',id,'--proof',JSON.parse(result.stdout).proof,'--apply'];
      const first=run(...confirm), second=run(...confirm); assert.equal(first.status,0,first.stderr); assert.equal(second.status,0,second.stderr);
      assert.equal(JSON.parse(second.stdout).changed,false); assert.equal(JSON.parse(first.stdout).auditId,JSON.parse(second.stdout).auditId);
      assert.equal(check.prepare('SELECT COUNT(*) n FROM admin_audit_logs').get()?.n,1);
    } finally {check.close();}
  } finally {rmSync(dir,{recursive:true,force:true});}
});
