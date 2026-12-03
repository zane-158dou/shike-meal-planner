import assert from 'node:assert/strict';
import { before, afterEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createHash, createHmac } from 'node:crypto';
import { build } from 'esbuild';
import type { Account } from '../lib/auth-session';

const migration = (name: string) => readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');
const origin = 'https://shike.test';
const email = 'member@example.test', code = '123456';
const secret = 'test-only-secret-at-least-32-characters';
const g = globalThis as typeof globalThis & { authFixture?: ReturnType<typeof fixture> };
function fixture() {
  const sql = new DatabaseSync(':memory:');
  for (const file of ['0000_ai_usage','0001_ai_usage_audit','0002_auth_sessions','0003_account_profiles','0004_history_sync_memory','0005_deletion_guards','0006_billing']) sql.exec(migration(file));
  const DB = {
    prepare(query: string) { return { bind(...args: SQLInputValue[]) {
      const stmt = sql.prepare(query);
      return {
        first: () => stmt.get(...args) ?? null,
        run: () => /^SELECT/i.test(query) ? { success:true, results:stmt.all(...args), meta:{changes:0} } : { success:true, results:[], meta:stmt.run(...args) },
      };
    } }; },
    batch(stmts: {run(): unknown}[]) {
      sql.exec('BEGIN');
      try { const result = stmts.map(s => s.run()); sql.exec('COMMIT'); return result; }
      catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
  return { sql, env:{ DB:DB as typeof DB | null, AUTH_RATE_SECRET:secret }, sends:0, checks:0, issuer:'provider', subject:'verified-subject', mismatch:false };
}
function fresh() { return (g.authFixture = fixture()); }
afterEach(() => { g.authFixture?.sql.close(); delete g.authFixture; });
type Route = (r:Request) => Promise<Response>;
let api: Record<'otp'|'verify'|'logout'|'session',Route> & Pick<typeof import('../lib/auth-session'), 'requireAccount'>;
before(async () => {
  const bundle = await build({stdin:{ contents:`
    export { POST as otp } from './app/api/auth/otp/route'; export { POST as verify } from './app/api/auth/verify/route';
    export { POST as logout } from './app/api/auth/logout/route'; export { GET as session } from './app/api/auth/session/route';
    export { requireAccount } from './lib/auth-session';`, resolveDir:process.cwd()}, bundle:true, write:false, platform:'node', format:'esm', plugins:[{
    name:'test-auth-boundaries', setup(b) {
      b.onResolve({filter:/^cloudflare:workers$/}, () => ({path:'worker',namespace:'fixture'}));
      b.onResolve({filter:/^\.\/auth-provider$/}, () => ({path:'provider',namespace:'fixture'}));
      b.onLoad({filter:/worker/,namespace:'fixture'}, () => ({contents:`export const env = new Proxy({}, {get:(_,p)=>globalThis.authFixture.env[p]});`}));
      b.onLoad({filter:/provider/,namespace:'fixture'}, () => ({ resolveDir:process.cwd(), contents:`import {ApiError} from './lib/server-helpers';
        export async function getAuthProvider(){ const f=globalThis.authFixture; return {
          requestOtp(){f.sends++},verifyOtp(email,code){f.checks++; if(code!=='123456')throw new ApiError('验证码无效。',401,'OTP_INVALID');
          return {email:f.mismatch?'other@example.test':email,issuer:f.issuer,subject:f.subject,role:'admin', membership:'plus',access_token:'never-persist'};
        }}}`}));
    },
  }]});
  api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
});
function post(path: 'otp'|'verify'|'logout', fields: unknown, headers: Record<string,string> = {}) {
  return api[path](new Request(`${origin}/api/auth/${path}`, {method:'POST', headers:{origin, 'content-type':'application/json', ...headers}, body:JSON.stringify(fields)}));
}
const get = (cookie = '') => new Request(`${origin}/api/auth/session`, {headers:{cookie, 'x-user-id':'forged','x-role':'admin'}});
async function login(cookie = '') {
  const res = await post('verify',{email, code},{cookie});
  assert.equal(res.status,200); const header = res.headers.get('set-cookie')!;
  assert.match(header,/^__Host-shike_session=[0-9a-f]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800$/);
  return {cookie:header.split(';')[0], user:((await res.json()) as {user:Account}).user};
}

test('generated migration adds only auth state and preserves an existing usage ledger row', () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(migration('0000_ai_usage')); sql.exec(migration('0001_ai_usage_audit'));
    sql.exec("INSERT INTO ai_usage(id,day,started_at,model,status,plan_id,total_tokens) VALUES('a','d','t','m','ok','p',42)");
    const before = sql.prepare('SELECT * FROM ai_usage').all();
    sql.exec(migration('0002_auth_sessions'));
    assert.deepEqual(sql.prepare('SELECT * FROM ai_usage').all(),before);
    assert.equal(sql.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name GLOB 'auth_*'").get()?.n,3);
  } finally { sql.close(); }
});

test('server-only identity, hash-only sessions, per-device rotation, revoke and absolute expiry', async () => {
  const f = fresh();
  const first = await login();
  assert.deepEqual(first.user,{id:first.user.id,email,role:'user',membership:'free'});
  const tokenHash = createHash('sha256').update(first.cookie.split('=')[1]).digest('hex');
  assert.equal(f.sql.prepare('SELECT token_hash FROM auth_sessions').get()?.token_hash,tokenHash);
  const replay = await api.session(get('__Host-shike_session=' + tokenHash)); assert.deepEqual(await replay.json(),{user:null});
  f.sql.prepare("UPDATE auth_accounts SET role='admin',membership='plus' WHERE id=?").run(first.user.id);
  const second = await login(); const rotated = await login(first.cookie);
  assert.notEqual(rotated.cookie,first.cookie); assert.equal(rotated.user.id,first.user.id); assert.equal(rotated.user.role,'admin');
  await assert.rejects(api.requireAccount(get(first.cookie)),{code:'AUTH_REQUIRED',status:401});
  // Same verified email and subject under a different issuer must not inherit the account.
  f.issuer = 'other-provider'; const other = await login();
  assert.notEqual(other.user.id,first.user.id); assert.equal(other.user.role,'user'); assert.equal(other.user.membership,'free');
  const logout = await post('logout',{}, {cookie:rotated.cookie}); assert.deepEqual(await logout.json(),{ok:true});
  assert.match(logout.headers.get('set-cookie')!,/Max-Age=0/);
  await assert.rejects(api.requireAccount(get(rotated.cookie)),{code:'AUTH_REQUIRED'});
  assert.equal((await api.requireAccount(get(second.cookie))).id,first.user.id);
  f.sql.prepare('UPDATE auth_sessions SET expires_at=? WHERE account_id=?').run(Date.now()-1,first.user.id);
  await assert.rejects(api.requireAccount(get(second.cookie)),{code:'AUTH_REQUIRED'});
  assert.deepEqual(await (await api.session(get(other.cookie))).json(),{user:other.user});
});

test('a pending provider erasure cannot recreate the local identity or issue a session',async()=>{
  const f=fresh();f.sql.prepare('INSERT INTO provider_erasure_queue VALUES(?,?,?)').run(f.issuer,f.subject,'now');
  const denied=await post('verify',{email,code});assert.equal(denied.status,503);assert.equal(denied.headers.get('set-cookie'),null);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM auth_accounts').get()?.n,0);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM auth_sessions').get()?.n,0);
});

test('strict origin, bounded JSON, protected fields, invalid verification and identity mismatch', async () => {
  const f = fresh();
  for (const path of ['otp','verify','logout'] as const) {
    assert.equal((await post(path,{}, {origin:'https://sibling.shike.test'})).status,403);
    assert.equal((await api[path](new Request(origin,{method:'POST'}))).status,403);
    assert.equal((await post(path,{}, {'sec-fetch-site':'cross-site'})).status,403);
    assert.equal((await post(path,{}, {'content-type':'text/plain'})).status,415);
    assert.equal((await post(path,{padding:'食'.repeat(1024)})).status,413);
  }
  assert.equal((await post('verify',{email,code,role:'admin',membership:'plus',id:'fake'})).status,400);
  assert.equal((await post('otp',{email:'bad'})).status,400);
  assert.equal((await post('verify',{email,code:'abc'})).status,400);
  assert.equal(f.checks,0); assert.equal(f.sends,0);
  assert.equal((await post('verify',{email,code:'654321'})).status,401);
  f.mismatch=true; const res = await post('verify',{email,code}); assert.equal(res.status,401); assert.equal(res.headers.get('set-cookie'),null);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM auth_accounts').get()?.n,0);
});

test('admission reserves both keyed dimensions before provider, even for racing or rejected attempts', async () => {
  const f = fresh();
  for (const path of ['otp','verify'] as const) {
    const fields = path==='otp' ? {} : {code:'654321'};
    const admitted = path==='otp' ? 200 : 401;
    const cap = path==='otp' ? 3 : 6, ipCap = path==='otp' ? 12 : 30;
    const many = await Promise.all(Array.from({length:cap+4},(_,i)=>post(path,{...fields,email:i%2?email:email.toUpperCase()}, {'cf-connecting-ip':`192.0.2.${i}`})));
    assert.equal(many.filter(r=>r.status===admitted).length,cap); assert.equal(many.filter(r=>r.status===429).length,4);
    const bucket = createHmac('sha256',secret).update(JSON.stringify([path,'mail',email])).digest('hex');
    assert.equal(f.sql.prepare('SELECT hits FROM auth_rate WHERE bucket=?').get(bucket)?.hits,cap);
    for(let i=0;i<ipCap+2;i++) assert.equal((await post(path,{...fields,email:`u${i}@example.test`},{'x-forwarded-for':`192.0.2.${i}`})).status,i<ipCap?admitted:429);
    assert.equal(path==='otp'?f.sends:f.checks,cap+ipCap);
  }
  f.sql.exec('UPDATE auth_rate SET expires_at=0'); assert.deepEqual(await (await post('otp',{email})).json(),{ok:true});
});

test('guest skips D1; outages and weak rate key fail closed', async () => {
  const f = fresh(); const { cookie } = await login();
  f.env.AUTH_RATE_SECRET='short'; assert.equal((await post('otp',{email})).status,503);
  f.env.AUTH_RATE_SECRET=secret; f.env.DB=null;
  assert.deepEqual(await (await api.session(get())).json(),{user:null});
  await assert.rejects(api.requireAccount(get()), {code:'AUTH_REQUIRED',status:401});
  assert.equal((await api.session(get(cookie))).status,503);
  assert.equal((await post('logout',{}, {cookie})).status,503);
  assert.equal((await post('otp',{email})).status,503); assert.equal(f.sends,0);
  assert.equal((await post('verify',{email,code})).status,503); assert.equal(f.checks,1);
});
