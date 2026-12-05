import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Worker } from 'node:worker_threads';
import { getDeveloperPoolPolicy } from '../lib/ai-pool-policy.ts';
import { build } from 'esbuild';
import { readTokenUsage, estimateDeepSeekCost, planTokenBudget } from '../lib/ai-usage.ts';

const sql = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function migrated(filename=':memory:') {
  const db = new DatabaseSync(filename);
  for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(f=>f.endsWith('.sql')).sort()) db.exec(sql(`drizzle/${file}`));
  return db;
}

test('preflight budget rejects long UTF-8 inputs and caps combined allowance', () => {
  assert.equal(planTokenBudget([{role:'user',content:'饭'.repeat(12000)}]),null);
  const budget = planTokenBudget([{role:'user',content:'饭'.repeat(10000)}])!;
  assert.equal(budget.inputAllowance + budget.maxOutputTokens,40000);
  assert.equal(planTokenBudget([{role:'user',content:'饭'}])!.maxOutputTokens,16000);
});

test('actual fields only: partial, missing, cache, zero and inconsistent usage', () => {
  assert.equal(readTokenUsage(undefined), null);
  assert.equal(readTokenUsage({ prompt_tokens: -1, total_tokens: '0' }), null);
  assert.deepEqual(readTokenUsage({ prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 0 } }), {
    inputTokens: 100, outputTokens: null, totalTokens: null, cacheHitTokens: 0, cacheMissTokens: null, reasoningTokens: null,
  });
  assert.equal(readTokenUsage({prompt_tokens: 2, completion_tokens: 3, total_tokens: 6}), null);
  assert.equal(readTokenUsage({prompt_tokens: 2, prompt_cache_hit_tokens: 3})?.cacheHitTokens, null);
  assert.deepEqual(estimateDeepSeekCost(), {estimatedCostCnyE8: null, pricingVersion: null});
});

async function fixture(filename=':memory:', write?: (stmt:string,args:SQLInputValue[])=>Promise<unknown>) {
  const db = migrated(filename);
  const hooks: {beforeWrite?:()=>void} = {};
  const d1 = { prepare: (stmt: string) => ({ bind: (...args: SQLInputValue[]) => ({
    run: () => { hooks.beforeWrite?.(); return write ? write(stmt,args) : {meta: db.prepare(stmt).run(...args)}; },
    first: (key?: string) => { const row = db.prepare(stmt).get(...args); return key ? row?.[key] : row; },
  }) }) };
  const g = globalThis as typeof globalThis & { auditTestDb?: typeof d1 };
  g.auditTestDb = d1;
  db.exec("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('user','fixture','one','one@fixture.invalid'),('other','fixture','two','two@fixture.invalid')");
    const bundle = await build({entryPoints:['lib/ai-usage-store.ts'], bundle:true, write:false, platform:'node', format:'esm', plugins:[{
      name:'local-d1', setup(b) {
        b.onResolve({filter:/^cloudflare:workers$/}, () => ({path:'worker',namespace:'local'}));
        b.onLoad({filter:/.*/, namespace:'local'}, () => ({contents:'export const env = { get DB() { return globalThis.auditTestDb; } };'}));
      },
    }]});
    const store: typeof import('../lib/ai-usage-store') = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
    const reserve = (ctx: Partial<Parameters<typeof store.reserveSharedCall>[0]> = {}) => store.reserveSharedCall({accountId:'user', provider:'deepseek', model:'deepseek-flash', tokens:100, ...ctx});
    return {db, hooks, reserve, settle:store.settleSharedCall, close:()=>{delete g.auditTestDb;db.close();}};
}

test('reservation deduplicates, limits each plan and keeps failure usage exactly once', async t => {
    const {reserve, settle, db, close} = await fixture(); t.after(close);
    const planId = crypto.randomUUID(), requestId = crypto.randomUUID();
    const entry = await reserve({planId, requestId, operation:'replace'});
    await assert.rejects(reserve({planId, requestId}), {code:'AI_DUPLICATE_REQUEST'});
    await settle(entry, {id:'completion-id', model:'returned-model'}, readTokenUsage({total_tokens:100}), 'AI_INVALID_JSON');
    await assert.rejects(settle(entry, undefined, null, 'ok'));
    await assert.rejects(reserve({requestId:requestId.toUpperCase()}), {code:'AI_DUPLICATE_REQUEST'});
    const row = db.prepare('SELECT * FROM ai_usage').get()!;
    assert.equal(row.id, requestId); assert.equal(row.plan_id, planId); assert.equal(row.operation,'replace');
    assert.equal(row.provider_model,'returned-model'); assert.equal(row.status,'AI_INVALID_JSON');
    assert.ok(typeof row.latency_ms === 'number' && row.latency_ms >= 0);
    assert.equal(row.total_tokens,100); assert.equal(row.input_tokens,null); assert.equal(row.estimated_cost_cny_e8,null);
    assert.equal(row.billing_status,'released');
    for(let i=1; i<4; i++) await settle(await reserve({planId}), undefined, null, 'AI_INVALID_JSON');
    await assert.rejects(reserve({planId}), {code:'AI_PLAN_LIMIT'});
});

test('reports distinguish partial subtotals, failed charges and successful plan totals', () => {
  const db = migrated();
  try {
    const put = db.prepare(`INSERT INTO ai_usage(id,plan_id,operation,status,estimated_cost_cny_e8,pricing_version,started_at,model,day) VALUES(?,?,?,?,?,?,'t','m','d')`);
    put.run('r1','p1','generate','ok',10,'test-rate'); put.run('r2','p1','replace','invalid',3,'test-rate');
    put.run('r3','p2','generate','ok',null,null); put.run('r4','p2','replace','pending',null,null);
    const rows = db.prepare(sql('db/ai-usage-report.sql')).all();
    const metric = (m:string) => rows.find(r => r.metric === m)!;
    assert.equal(metric('successful_plan').samples,2); assert.equal(metric('successful_plan').unknown_samples,1);
    assert.equal(metric('successful_plan').known_subtotal_cny_e8,13); assert.equal(metric('successful_plan').average_cny_e8,null);
    assert.equal(metric('daily_generation').total_cny_e8,null); assert.equal(metric('failed_request').total_cny_e8,3);
    assert.equal(metric('pending_request').known_subtotal_cny_e8,null);
    assert.equal(rows.filter(r=>r.metric === 'replace_request').length,2);
  } finally { db.close(); }
});

test('shared providers compete for the last daily and monthly unit; China month rollover resets the allowance', async t => {
  const {reserve, settle, db, close} = await fixture(); t.after(close);
  let clock = Date.parse('2026-02-24T16:00:00Z');
  db.function('date',(instant, offset) => {
    assert.equal(instant,'now'); assert.equal(offset,'+8 hours');
    return new Date(clock+8*3600_000).toISOString().slice(0,10);
  });
  const charge = async (provider:'qwen'|'deepseek'='deepseek') => settle(await reserve({provider}),undefined,null,'ok');
  for(let d=0; d<3; d++) {
    await charge(); await charge('qwen');
    const pair = await Promise.allSettled([charge(),charge('qwen')]);
    assert.equal(pair.filter(p=>p.status==='fulfilled').length,1);
    await assert.rejects(charge(),{code:'AI_DAILY_LIMIT'});
    clock += 86400_000;
  }
  const monthlyPair=await Promise.allSettled([charge(),charge('qwen')]);
  assert.equal(monthlyPair.filter(p=>p.status==='fulfilled').length,1);
  await assert.rejects(charge('qwen'),{code:'AI_MONTHLY_LIMIT'});
  clock = Date.parse('2026-02-28T15:59:59.999Z');
  await assert.rejects(charge(),{code:'AI_MONTHLY_LIMIT'});
  clock++; await charge();
  const latest=db.prepare('SELECT * FROM ai_usage ORDER BY rowid DESC LIMIT 1').get()!;
  assert.equal(latest.day,'2026-03-01'); assert.equal(latest.quota_period,'2026-03');
});

test('subscription precedence at admission: invalid, expired, future, cancelled, active, manual grant and unknown account',async t=>{
  const {reserve,settle,db,close}=await fixture(); t.after(close);
  await assert.rejects(reserve({accountId:'missing'}),{code:'AUTH_REQUIRED'});
  db.exec("UPDATE auth_accounts SET membership='plus' WHERE id='user'");
  const now=Date.now();
  const subscription=db.prepare(`INSERT OR REPLACE INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES('user',?,?,?,?,?)`);
  for(const [tier,state,start,end,expected] of [
    ['bogus','active',now-10000,now+60000,'free'],['plus','active',0,1,'free'],
    ['plus','active',now+60000,now+120000,'free'],['plus','cancelled',0,now+60000,'free'],
    ['plus','trialing',0,now+60000,'plus'],['plus','active',0,now+60000,'plus'],
  ] as const){
    subscription.run(tier,state,start,end,now);
    const e=await reserve(); assert.equal(db.prepare('SELECT subscription_tier AS tier FROM ai_usage WHERE id=?').get(e.id)?.tier,expected);
    await settle(e,undefined,null,'failure');
  }
  db.exec("INSERT INTO payment_orders VALUES('fixture-paid','user','test','plus',1,'CNY','paid',1,2,NULL,1); UPDATE subscriptions SET source_order_id='fixture-paid' WHERE account_id='user'");
  for(const [orderStatus,tier] of [['paid','plus'],['refunded','free']]){
    db.prepare("UPDATE payment_orders SET status=? WHERE id='fixture-paid'").run(orderStatus);
    const e=await reserve();assert.equal(db.prepare('SELECT subscription_tier AS tier FROM ai_usage WHERE id=?').get(e.id)?.tier,tier);await settle(e,undefined,null,'failure');
  }
  db.exec('DELETE FROM subscriptions');
  const many=await Promise.allSettled(Array.from({length:4},()=>reserve()));
  assert.equal(many.filter(r=>r.status==='fulfilled').length,3);
  assert.equal(db.prepare("SELECT count(*) n FROM ai_usage WHERE billing_status='reserved' AND subscription_tier='plus'").get()?.n,3);
});

test('global money guard is atomic across accounts; unknown exposure survives failures and expiry; zero is distinct',async t=>{
  const {reserve,settle,db,close}=await fixture(); t.after(close);
  process.env.AI_DAILY_BUDGET_CNY_E8='200'; delete process.env.AI_MAX_CNY_E8_PER_TOKEN;
  t.after(()=>{delete process.env.AI_DAILY_BUDGET_CNY_E8;delete process.env.AI_MAX_CNY_E8_PER_TOKEN;});
  await assert.rejects(reserve(),{code:'AI_USAGE_UNAVAILABLE'});
  process.env.AI_MAX_CNY_E8_PER_TOKEN='2';
  const pair=await Promise.allSettled([reserve(),reserve({accountId:'other',provider:'qwen'})]);
  const winners=pair.filter(r=>r.status==='fulfilled'); assert.equal(winners.length,1);
  const e=winners[0].value;
  db.exec('UPDATE ai_usage SET lease_until=0');
  await assert.rejects(reserve(),{code:'AI_COST_BUDGET_LIMIT'});
  await assert.rejects(settle(e,undefined,readTokenUsage({total_tokens:0}),'ok'),{code:'AI_USAGE_UNAVAILABLE'});
  assert.equal(db.prepare('SELECT billing_status FROM ai_usage').get()?.billing_status,'released');
  await settle(await reserve(),undefined,readTokenUsage({total_tokens:5}),'invalid');
  await assert.rejects(reserve(),{code:'AI_COST_BUDGET_LIMIT'});
  const next=await reserve({tokens:95});
  await settle(next,undefined,null,'timeout');
  const rows=db.prepare('SELECT reserved_cost_e8, estimated_cost_cny_e8 FROM ai_usage ORDER BY rowid').all();
  assert.deepEqual(rows.map(r=>r.reserved_cost_e8),[0,10,190]); assert.ok(rows.every(r=>r.estimated_cost_cny_e8===null));
  await assert.rejects(reserve({tokens:1}),{code:'AI_COST_BUDGET_LIMIT'});
});

test('stale lease frees consumer concurrency without allowing a late charge', async t=>{
  const {reserve,settle,db,close}=await fixture();t.after(close);
  const stale=await reserve(); await assert.rejects(reserve(),{code:'AI_CONCURRENT_LIMIT'});
  db.exec('UPDATE ai_usage SET lease_until=0'); const fresh=await reserve();
  await assert.rejects(settle(stale,undefined,readTokenUsage({total_tokens:19}),'ok'));
  await settle(fresh,undefined,null,'ok');
  assert.deepEqual(db.prepare('SELECT billing_status FROM ai_usage ORDER BY rowid').all().map(r=>r.billing_status),['released','charged']);
  assert.equal(db.prepare('SELECT total_tokens FROM ai_usage WHERE id=?').get(stale.id)?.total_tokens,19);
});

test('Plus enforces 20 per day and 100 per month, including simultaneous reservations before settlement',async t=>{
  const {reserve,settle,db,close}=await fixture(); t.after(close);
  db.exec("UPDATE auth_accounts SET membership='plus' WHERE id='user'");
  for(let day=1; day<=5; day++) {
    for(let i=0; i<19; i++) await settle(await reserve(),undefined,null,'ok');
    const pair=await Promise.allSettled([reserve(),reserve({provider:'qwen'})]);
    const admitted=pair.filter(r=>r.status==='fulfilled'); assert.equal(admitted.length,1);
    await settle(admitted[0].value,undefined,null,'ok');
    // Advance existing rows to previous days; the month remains unchanged.
    db.exec(`UPDATE ai_usage SET day='previous-day-${day}' WHERE day=date('now','+8 hours')`);
  }
  await assert.rejects(reserve(),{code:'AI_MONTHLY_LIMIT'});
});

const grant = (db:DatabaseSync, accountId='user') => db.prepare("INSERT INTO account_capability_grants(account_id,capability,starts_at) VALUES(?,'developer_access',0)").run(accountId);

test('developer privilege is an immutable admission snapshot, not a commercial charge',async t=>{
  const {db,hooks,reserve,settle,close}=await fixture(); t.after(close);
  process.env.AI_DAILY_REQUEST_LIMIT='3';
  t.after(()=>{delete process.env.AI_DEVELOPER_POOL_ENABLED;delete process.env.AI_DAILY_REQUEST_LIMIT;});
  const planId=crypto.randomUUID();
  const finish=(e:Awaited<ReturnType<typeof reserve>>)=>settle(e,undefined,readTokenUsage({total_tokens:8}),'ok');
  for(let i=0;i<3;i++) await finish(await reserve({planId}));
  await assert.rejects(reserve(),{code:'AI_DAILY_LIMIT'});
  await assert.rejects(reserve({accountId:'other'}),{code:'AI_CONSUMER_POOL_LIMIT'});
  process.env.AI_DEVELOPER_POOL_ENABLED='false';
  grant(db); await assert.rejects(reserve(),{code:'AI_DEVELOPER_POOL_DISABLED'});
  process.env.AI_DEVELOPER_POOL_ENABLED='true';
  const three=await Promise.all(Array.from({length:3},()=>reserve({planId})));
  await assert.rejects(reserve(),{code:'AI_CONCURRENT_LIMIT'});
  await Promise.all(three.slice(1).map(finish));
  // Revoke after request arrival but immediately before the conditional INSERT executes.
  hooks.beforeWrite=()=>{db.exec("UPDATE account_capability_grants SET revoked_at=1");delete hooks.beforeWrite;};
  await assert.rejects(reserve(),{code:'AI_CONCURRENT_LIMIT'});
  await finish(three[0]); await assert.rejects(finish(three[0]));
  await assert.rejects(reserve({requestId:three[0].id}),{code:'AI_DUPLICATE_REQUEST'});
  await assert.rejects(reserve(),{code:'AI_DAILY_LIMIT'});
  const rows=db.prepare('SELECT usage_pool,entitlement_source,quota_exempt, count(*) n,sum(total_tokens) tokens FROM ai_usage GROUP BY usage_pool ORDER BY usage_pool').all();
  assert.deepEqual(rows.map(Object.values),[['consumer','subscription',0,3,24],['developer','developer_access',1,3,24]]);
  // Continue as Free: only the earlier consumer rows count against the same plan/month.
  db.exec("UPDATE ai_usage SET day='yesterday' WHERE usage_pool='consumer'");
  await finish(await reserve({planId})); await assert.rejects(reserve({planId}),{code:'AI_PLAN_LIMIT'});
});

test('two independent SQLite writers compete for one global / developer slot across accounts and models',async t=>{
  const dir=mkdtempSync(join(process.env.PI_SCRATCH_DIR || tmpdir(),'ai-race-')), filename=join(dir,'race.db');
  const write=(stmt:string,args:SQLInputValue[])=>new Promise((resolve,reject)=>{
    const worker=new Worker(`const {parentPort,workerData:w}=require('node:worker_threads');
      const db=new(require('node:sqlite').DatabaseSync)(w.filename); db.exec('PRAGMA busy_timeout=5000');
      const meta=db.prepare(w.stmt).run(...w.args); db.close(); parentPort.postMessage({meta});`,
      {eval:true,workerData:{filename,stmt,args}});
    worker.once('message',resolve);worker.once('error',reject);
  });
  const {db,reserve,close}=await fixture(filename,write);
  t.after(()=>{close();rmSync(dir,{recursive:true,force:true});for(const key of ['AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT','AI_DEVELOPER_POOL_ENABLED','AI_DEVELOPER_DAILY_REQUEST_LIMIT'])delete process.env[key];});
  grant(db);process.env.AI_DEVELOPER_POOL_ENABLED='true';process.env.AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT='1';
  const race=async(code:string)=>{
    const results=await Promise.allSettled([reserve(),reserve({accountId:'other',provider:'qwen',model:'qwen-plus'})]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.deepEqual(results.filter(r=>r.status==='rejected').map(r=>r.reason.code),[code]);
    assert.equal(db.prepare('SELECT count(*) n FROM ai_usage').get()?.n,1);
  };
  await race('AI_GLOBAL_LIMIT'); db.exec('DELETE FROM ai_usage');grant(db,'other');
  delete process.env.AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT;process.env.AI_DEVELOPER_DAILY_REQUEST_LIMIT='1';
  await race('AI_DEVELOPER_POOL_LIMIT');
});

test('developer exposure is bounded separately and also charged to global guard; missing D1 fails closed',async t=>{
  const {db,reserve,settle,close}=await fixture(); t.after(close);
  Object.assign(process.env,{AI_DEVELOPER_POOL_ENABLED:'true',AI_DEVELOPER_DAILY_BUDGET_CNY_E8:'100',AI_DAILY_BUDGET_CNY_E8:'200',AI_MAX_CNY_E8_PER_TOKEN:'1'});
  t.after(()=>{for(const k of ['AI_DEVELOPER_POOL_ENABLED','AI_DEVELOPER_DAILY_BUDGET_CNY_E8','AI_DAILY_BUDGET_CNY_E8','AI_MAX_CNY_E8_PER_TOKEN'])delete process.env[k];});
  grant(db);await settle(await reserve(),undefined,null,'AI_PROVIDER_TIMEOUT');
  await assert.rejects(reserve({tokens:1}),{code:'AI_COST_BUDGET_LIMIT'});
  await settle(await reserve({accountId:'other'}),undefined,null,'ok');
  await assert.rejects(reserve({accountId:'other',tokens:1}),{code:'AI_COST_BUDGET_LIMIT'});
  delete (globalThis as {auditTestDb?:unknown}).auditTestDb;
  await assert.rejects(reserve(),{code:'AI_USAGE_UNAVAILABLE'});
});

test('configuration fails closed on non-decimal, empty, unsafe arithmetic and missing rates',()=>{
  for(const raw of ['',' 5','+5','2e3','0.5','-1',null,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>getDeveloperPoolPolicy({AI_DAILY_REQUEST_LIMIT:raw}),{code:'AI_USAGE_UNAVAILABLE'});
  for(const bindings of [{AI_DEVELOPER_POOL_ENABLED:'yes'}, {AI_DEVELOPER_POOL_ENABLED:true,AI_DAILY_REQUEST_LIMIT:Number.MAX_SAFE_INTEGER},
    {AI_DEVELOPER_DAILY_BUDGET_CNY_E8:'1'},{AI_MAX_CNY_E8_PER_TOKEN:Number.MAX_SAFE_INTEGER}])
    assert.throws(()=>getDeveloperPoolPolicy(bindings),{code:'AI_USAGE_UNAVAILABLE'});
  const defaults=getDeveloperPoolPolicy({});
  assert.deepEqual([defaults.enabled,defaults.daily,defaults.concurrent,defaults.consumer,defaults.global],[false,50,3,100,150]);
  for(const flag of [true,'true',false,'false'])assert.equal(getDeveloperPoolPolicy({AI_DEVELOPER_POOL_ENABLED:flag}).enabled,flag===true||flag==='true');
  for(const flag of ['',1,'1','TRUE',' true ',null])assert.throws(()=>getDeveloperPoolPolicy({AI_DEVELOPER_POOL_ENABLED:flag}),{code:'AI_USAGE_UNAVAILABLE'});
  assert.equal(getDeveloperPoolPolicy({AI_DEVELOPER_DAILY_REQUEST_LIMIT:'100'}).global,150);
});

test('impossible totals and unsafe measured spend never release money as zero',async t=>{
  assert.equal(readTokenUsage({prompt_cache_hit_tokens:2,total_tokens:0}),null);
  assert.equal(readTokenUsage({completion_tokens_details:{reasoning_tokens:1},total_tokens:0}),null);
  const {db,reserve,settle,close}=await fixture(); t.after(close);
  process.env.AI_DAILY_BUDGET_CNY_E8='200';process.env.AI_MAX_CNY_E8_PER_TOKEN='2';
  t.after(()=>{delete process.env.AI_DAILY_BUDGET_CNY_E8;delete process.env.AI_MAX_CNY_E8_PER_TOKEN;});
  await settle(await reserve(),undefined,readTokenUsage({total_tokens:Number.MAX_SAFE_INTEGER}),'AI_INVALID_PLAN');
  assert.equal(db.prepare('SELECT reserved_cost_e8 FROM ai_usage').get()?.reserved_cost_e8,null);
  await assert.rejects(reserve({tokens:1}),{code:'AI_COST_BUDGET_LIMIT'});
});

test('consumer floors protect Free and Plus in both directions without raising shared capacity',async t=>{
 const {db,reserve,settle,close}=await fixture();t.after(close);
 const config={AI_DAILY_REQUEST_LIMIT:'4',AI_FREE_RESERVED_DAILY_REQUESTS:'1',AI_PLUS_RESERVED_DAILY_REQUESTS:'1'};
 Object.assign(process.env,config);t.after(()=>{for(const k of Object.keys(config))delete process.env[k]});
 db.prepare("INSERT INTO subscriptions VALUES('other','plus','active',1,?,NULL,1)").run(Date.now()+3600000);
 for(const [busy,protectedId] of [['other','user'],['user','other']]){
   for(let i=0;i<3;i++)await settle(await reserve({accountId:busy}),undefined,null,'failed');
   await assert.rejects(reserve({accountId:busy}),{code:'AI_TIER_CAPACITY_LIMIT'});
   await settle(await reserve({accountId:protectedId}),undefined,null,'ok');
   await assert.rejects(reserve({accountId:protectedId}),{code:'AI_CONSUMER_POOL_LIMIT'});
   db.exec('DELETE FROM ai_usage');
 }
 // A cancelled subscription does not retain priority; a test Plus grant alone is not a paid tier either.
 db.exec("UPDATE subscriptions SET status='cancelled';INSERT INTO account_capability_grants VALUES('other','plus_testing_access',0,NULL,NULL)");
 for(let i=0;i<3;i++)await settle(await reserve(),undefined,null,'failed');
 await assert.rejects(reserve({accountId:'other'}),{code:'AI_TIER_CAPACITY_LIMIT'});
 assert.throws(()=>getDeveloperPoolPolicy({AI_DAILY_REQUEST_LIMIT:'3',AI_FREE_RESERVED_DAILY_REQUESTS:'3',AI_PLUS_RESERVED_DAILY_REQUESTS:'1'}),{code:'AI_USAGE_UNAVAILABLE'});
});

test('platform concurrency spans pools and providers, expires with lease; per-provider cap permits manual fallback',async t=>{
 const {db,reserve,settle,close}=await fixture();t.after(close);
 const config={AI_DEVELOPER_POOL_ENABLED:'true',AI_GLOBAL_CONCURRENT_LIMIT:'1',AI_DEEPSEEK_DAILY_REQUEST_LIMIT:'1'};
 Object.assign(process.env,config);t.after(()=>{for(const k of Object.keys(config))delete process.env[k]});
 grant(db,'other');await reserve();
 await assert.rejects(reserve({accountId:'other',provider:'qwen'}),{code:'AI_GLOBAL_CONCURRENT_LIMIT'});
 db.exec('UPDATE ai_usage SET lease_until=0');
 await assert.rejects(reserve({accountId:'other'}),{code:'AI_PROVIDER_POOL_LIMIT'});
 await settle(await reserve({accountId:'other',provider:'qwen'}),undefined,null,'ok');
 process.env.AI_GLOBAL_CONCURRENT_LIMIT='0';await assert.rejects(reserve({provider:'qwen'}),{code:'AI_GLOBAL_CONCURRENT_LIMIT'});
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_usage').get()?.n,2);
});

test('Developer attempts require opt-in and stop at 50 even with consumer capacity left',async t=>{
  const {db,reserve,settle,close}=await fixture();t.after(close);
  grant(db);
  delete process.env.AI_DEVELOPER_POOL_ENABLED;
  await assert.rejects(reserve(),{code:'AI_DEVELOPER_POOL_DISABLED'});
  assert.equal(db.prepare('SELECT count(*) n FROM ai_usage').get()?.n,0);
  process.env.AI_DEVELOPER_POOL_ENABLED='true';t.after(()=>{delete process.env.AI_DEVELOPER_POOL_ENABLED;});
  for(let i=0;i<50;i++)await settle(await reserve({provider:i%2?'qwen':'deepseek'}),undefined,null,'AI_PROVIDER_TIMEOUT');
  await assert.rejects(reserve(),{code:'AI_DEVELOPER_POOL_LIMIT'});
  assert.equal(db.prepare("SELECT count(*) n FROM ai_usage WHERE usage_pool='consumer'").get()?.n,0);
  await settle(await reserve({accountId:'other'}),undefined,null,'ok');
  assert.equal(db.prepare("SELECT count(*) n FROM ai_usage WHERE usage_pool='consumer'").get()?.n,1);
});
