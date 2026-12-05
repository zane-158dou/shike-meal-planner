import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {build} from 'esbuild';
import {membershipView} from '../lib/entitlements.ts';

const sql=new DatabaseSync(':memory:');
const db={prepare(q:string){return {bind(...p:SQLInputValue[]){return {first:async()=>sql.prepare(q).get(...p)??null};}}}};
const g=globalThis as typeof globalThis & {membershipDB?:typeof db};
let get:(req:Request)=>Promise<Response>;
const files=readdirSync('drizzle').filter(n=>/^\d+.*\.sql$/.test(n)).sort();
const migration=(n:string)=>readFileSync('drizzle/'+n,'utf8');
const token='ab'.repeat(32);
before(async()=>{
  for(const file of files)sql.exec(migration(file));
  g.membershipDB=db;
  const b=await build({entryPoints:['app/api/membership/route.ts'],write:false,bundle:true,format:'esm',platform:'node',plugins:[{name:'test-d1',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const env={DB:globalThis.membershipDB}'}));}}]});
  ({GET:get}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64')));
  for(const id of ['a','b'])sql.prepare('INSERT INTO auth_accounts(id,email,issuer,subject) VALUES(?,?,?,?)').run(id,id+'@example.invalid','fixture',id);
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),'a',Date.now()+86400000);
});
after(()=>{delete g.membershipDB;sql.close();});

// Query via the same API that powers the billing page, not a client-side tier calculation.
const req=(headers:Record<string,string>={})=>get(new Request('https://shike.test/api/membership?accountId=b&tier=plus',{headers}));
test('entitlements are session-scoped; effective periods override stale grants; UI uses settled monthly units',async()=>{
  assert.equal((await req()).status,401);
  const cookie='__Host-shike_session='+token;
  assert.equal((await req({cookie,'X-Shike-Expected-Account':'b'})).status,401);
  const now=Date.now(),period=new Date(now+28800000).toISOString().slice(0,7);
  const put=(id:string,a:string,status:string,until:number)=>sql.prepare('INSERT INTO ai_usage(id,account_id,day,started_at,model,status,quota_period,billing_status,lease_until) VALUES(?,?,?,?,?,?,?,?,?)').run(id,a,'t','t','model','ok',period,status,until);
  put('paid','a','charged',0);put('active','a','reserved',now+60000);put('stale','a','reserved',0);put('released','a','released',0);put('legacy','a','legacy',0);put('other','b','charged',0);
  const view=async()=>{const r=await req({cookie,'X-Shike-Expected-Account':'a'});assert.equal(r.status,200);assert.match(r.headers.get('cache-control')??'',/no-store/);return await r.json() as Awaited<ReturnType<typeof membershipView>>;};
  const free=await view();assert.equal(free.tier,'free');assert.deepEqual([free.quota.used,free.quota.reserved,free.quota.remaining],[1,1,8]);assert.equal(free.purchaseAvailable,false);assert.ok(free.plans.every(p=>p.priceMinor===null));
  try {process.env.AI_DAILY_REQUEST_LIMIT='1';process.env.AI_PLUS_RESERVED_DAILY_REQUESTS='1';
    const protectedPool=await view();assert.equal(protectedPool.ai.poolState,'exhausted');assert.equal(protectedPool.quota.remaining,8);
  }finally{delete process.env.AI_DAILY_REQUEST_LIMIT;delete process.env.AI_PLUS_RESERVED_DAILY_REQUESTS;}
  sql.prepare("INSERT INTO account_capability_grants(account_id,capability,starts_at) VALUES('a','developer_access',0)").run();
  const dev=await view();assert.equal(dev.tier,'free');assert.equal(dev.ai.concurrent.used,1);assert.equal(dev.ai.monthly.used,0);assert.equal(dev.ai.monthly.remaining,null);
  sql.exec("DELETE FROM account_capability_grants WHERE account_id='a'");
  sql.exec("UPDATE auth_accounts SET membership='plus' WHERE id='a'");assert.equal((await view()).source,'grant');
  sql.prepare("INSERT INTO subscriptions VALUES('a','plus','trialing',?,?,NULL,?)").run(now-1000,now+86400000,now);assert.equal((await view()).status,'trialing');assert.equal((await view()).quota.monthly,100);
  sql.prepare("UPDATE subscriptions SET starts_at=?,ends_at=? WHERE account_id='a'").run(now-2000,now-1);assert.equal((await view()).tier,'free');assert.equal((await view()).status,'expired');
  sql.exec("UPDATE subscriptions SET status='cancelled' WHERE account_id='a'");assert.equal((await view()).status,'cancelled');
});

test('0006 upgrades populated 0005 safely and must only be applied once',()=>{
  const old=new DatabaseSync(':memory:');try{
    for(const file of files.filter(n=>n<'0006'))old.exec(migration(file));
    old.exec("INSERT INTO ai_usage(id,day,started_at,model,status,total_tokens) VALUES('historical','d','t','old','bad_json',42)");
    const script=migration('0006_billing.sql');
    old.exec('BEGIN');old.exec('CREATE TABLE subscriptions(test INTEGER)');assert.throws(()=>old.exec(script));old.exec('ROLLBACK');
    assert.equal(old.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='payment_orders'").get()?.n,0);
    old.exec(script);const r=old.prepare('SELECT * FROM ai_usage WHERE id=?').get('historical')!;
    assert.equal(r.total_tokens,42);assert.equal(r.status,'bad_json');assert.equal(r.account_id,null);assert.equal(r.estimated_cost_cny_e8,null);assert.equal(r.billing_status,'legacy');assert.equal(r.subscription_tier,null);assert.equal(r.quota_period,null);
    assert.throws(()=>old.exec(script));assert.equal(old.prepare('SELECT COUNT(*) n FROM ai_usage').get()?.n,1);assert.deepEqual(old.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{old.close();}
});
