import { test,before,beforeEach,afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync,type SQLInputValue } from 'node:sqlite';
import { createHash,randomUUID } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { defaultWeeklyOptions as options } from '../lib/weekly-options.ts';
import { weeklyDigest } from '../lib/weekly-proof.ts';
import { membershipView } from '../lib/entitlements.ts';
import { getDeveloperPoolPolicy } from '../lib/ai-pool-policy.ts';
import type { optimizeWeek } from '../lib/weekly-optimizer';

let sql:DatabaseSync,failWrite='',api:typeof import('../app/api/weekly-optimization/route') & typeof import('../lib/weekly-usage') & typeof import('../lib/account-data-store') & {membership:typeof import('../app/api/membership/route').GET;save:typeof import('../app/api/history/route').POST;history:typeof import('../app/api/history/route').GET};
const binding={prepare(q:string){return {bind(...args:SQLInputValue[]){const stmt=sql.prepare(q);return {
  first:()=>sql.prepare(q).get(...args)??null,all:()=>({success:true,results:sql.prepare(q).all(...args)}),
  run:()=>failWrite && q.startsWith(failWrite)?{success:false,meta:{changes:0}}:stmt.columns().length?{success:true,results:stmt.all(...args),meta:{}}:{success:true,results:[],meta:stmt.run(...args)},
};}};},batch(stmts:{run():unknown}[]){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const g=globalThis as typeof globalThis & {weeklyTestDB?:typeof binding},db=binding as unknown as D1Database;
const files=readdirSync('drizzle').filter(s=>/^\d{4}.*\.sql$/.test(s)).sort();
const migrate=(f:string)=>sql.exec(readFileSync('drizzle/'+f,'utf8'));
before(async()=>{
  const b=await build({stdin:{contents:`export * from './app/api/weekly-optimization/route';export * from './lib/weekly-usage';export * from './lib/account-data-store';export {GET as membership} from './app/api/membership/route';export {POST as save,GET as history} from './app/api/history/route';`,resolveDir:process.cwd()},platform:'node',bundle:true,format:'esm',write:false,plugins:[{name:'d1',setup(b){
    b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const env={get DB(){return globalThis.weeklyTestDB}}'}));
  }}]});api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
});
beforeEach(()=>{
  sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');files.filter(f=>f<'0011').forEach(migrate);
  for(const a of ['a','b']){
    sql.prepare('INSERT INTO auth_accounts(id,email,issuer,subject) VALUES(?,?,?,?)').run(a,a+'@example.invalid','test',a);
    sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(a.repeat(64)).digest('hex'),a,Date.now()+86_400_000);
  }
  files.filter(f=>f>='0011').forEach(migrate);g.weeklyTestDB=binding;failWrite='';
});
afterEach(()=>{delete g.weeklyTestDB;sql.close();});
const fitness={age:25,heightCm:175,weightKg:70,sex:'male',activity:'sedentary',goal:'maintain',trainingDays:[],trainingCalories:0,startDate:'2026-12-01',periodSupport:false,confirmed:true};
const preferences={days:7,people:1,meals:['午餐' as const],maxMinutes:60,diet:'balanced' as const,budget:200,avoid:[]};
const body=()=>({requestId:randomUUID(),preferences,fitness,options});
const origin='https://weekly.test';
function post(payload:unknown=body(),a='a',overrides:Record<string,string|null>={},signal?:AbortSignal){
  const headers=new Headers({origin,'content-type':'application/json',cookie:'__Host-shike_session='+a.repeat(64),'x-shike-expected-account':a});
  for(const [k,v] of Object.entries(overrides)){if(v===null)headers.delete(k);else headers.set(k,v);}
  return api.POST(new Request(origin+'/api/weekly-optimization?tier=plus',{method:'POST',headers,body:JSON.stringify(payload),signal}));
}
const grant=()=>sql.exec("UPDATE auth_accounts SET membership='plus' WHERE id='a'");
async function expectError(r:Promise<Response>,status:number,code?:string){const res=await r;const data=await res.json() as {code:string};assert.equal(res.status,status,JSON.stringify(data));if(code)assert.equal(data.code,code);}
const count=(table:string)=>sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n;

test('real session, origin, expected owner, subscription windows, grant, role, BYOK and refunded order',async()=>{
  await expectError(post(body(),'a',{cookie:null}),401,'AUTH_REQUIRED');
  await expectError(post(body(),'a',{'x-shike-expected-account':null}),401,'AUTH_REQUIRED');
  grant();await expectError(post(body(),'b',{'x-shike-expected-account':'a'}),401,'AUTH_REQUIRED');
  await expectError(post(body(),'a',{origin:'https://other.test'}),403,'ORIGIN_MISMATCH');
  await expectError(post({...body(),tier:'plus',apiKey:'not-an-entitlement'},'b'),403,'PLUS_REQUIRED');
  sql.exec("UPDATE auth_accounts SET role='admin' WHERE id='b'");await expectError(post(body(),'b'),403,'PLUS_REQUIRED');
  const n=Date.now();const sub=(s:string,start:number,end:number,order:string|null=null)=>sql.prepare("INSERT OR REPLACE INTO subscriptions VALUES('a','plus',?,?,?,?,?)").run(s,start,end,order,n);
  for(const [s,start,end] of [['active',n-2000,n-1000],['active',n+50000,n+100000],['cancelled',n-1000,n+100000],['expired',n-1000,n+100000]] as const){sub(s,start,end);await expectError(post(),403,'PLUS_REQUIRED');}
  sql.exec("INSERT INTO payment_orders VALUES('refund','a','test','plus',100,'CNY','refunded',1,2,NULL,2)");
  sub('active',n-1000,n+100000,'refund');await expectError(post(),403,'PLUS_REQUIRED');assert.equal(count('weekly_compute_usage'),0);
  for(const valid of ['active','trialing']){sub(valid,n-1000,n+100000);const r=await post();assert.equal(r.status,200,await r.clone().text());}
});

test('strict size, shape and confirmed profile; no client targets or baseline accepted',async()=>{
  grant();for(const p of [{tier:'plus'},{isPlus:true},{apiKey:'test'},{requestId:'bad'},{baseline:{}},{options:{...options,baseline:{}}},{fitness:{...fitness,confirmed:false}},{fitness:{...fitness,bmr:1234}},{fitness:{...fitness,age:10}},{preferences:{...preferences,days:8}}])await expectError(post({...body(),...p}),400);
  await expectError(post({...body(),padding:'x'.repeat(25000)}),413);await expectError(post(body(),'a',{'content-type':'text/plain'}),415);
  await expectError(post(body(),'a',{},AbortSignal.abort()),408);assert.equal(count('weekly_compute_usage'),0);
});

test('priced Developer preview rejects duplicate ingredient aliases before admission, then deduplicates a valid retry',async()=>{
  sql.exec("INSERT INTO account_capability_grants VALUES('a','developer_access',0,NULL,NULL)");
  const p={...body(),pricing:{region:{country:'CN',maxAgeDays:14},budgetMinor:10000,mode:'soft',adjustments:[{name:'番茄'},{name:'西红柿'}]}};
  await expectError(post(p),422,'DUPLICATE_REFERENCE');assert.equal(count('weekly_compute_usage'),0);
  p.pricing.adjustments.pop();const r=await post(p);assert.equal(r.status,200,await r.clone().text());
  assert.equal((await r.json() as ReturnType<typeof optimizeWeek>).weeklyReport.pricing?.currency,'CNY');
  await expectError(post(p),409,'WEEKLY_DUPLICATE');assert.equal(count('weekly_compute_usage'),1);
  assert.equal(sql.prepare('SELECT usage_pool FROM weekly_compute_usage').get()!.usage_pool,'developer');
});

test('duplicate race computes once; actual seven meals, reports, receipt, saved constraints and enabled confirmed memory',async(t)=>{
  grant();sql.prepare('INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result) VALUES(?,?,?,?,?,?)').run('snapshot','a','t','v',JSON.stringify({...fitness,allergies:['鱼']}),'{}');
  sql.exec("INSERT INTO account_memory_settings VALUES('a',1);INSERT INTO food_memory VALUES('a','番茄',1,0,0,'like','t');INSERT INTO food_memory VALUES('a','苹果',1,0,0,NULL,'t')");
  const calls=t.mock.method(globalThis,'fetch',()=>{throw Error('outbound calls forbidden');});
  const p=body();const race=await Promise.all([post(p),post(p)]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409],JSON.stringify(await Promise.all(race.map(r=>r.clone().json()))));
  const result=await race.find(r=>r.ok)!.json() as ReturnType<typeof optimizeWeek>;
  assert.deepEqual(result.slots.map(s=>[s.day,s.meal]),Array.from({length:7},(_,d)=>[d,'午餐']));
  for(const s of result.slots){assert.ok(!s.recipe.ingredients.some(i=>/鱼/.test(i.name)));assert.equal(result.nutritionReports[s.recipe.id].coverage,1);}
  assert.ok(result.weeklyReport.options.likes.includes('番茄'));assert.ok(!result.weeklyReport.options.likes.includes('苹果'));
  const row=sql.prepare('SELECT * FROM weekly_compute_usage').get()!;assert.equal(row.request_id,p.requestId);assert.equal(row.status,'ok');assert.equal(row.slot_count,7);assert.ok(Number(row.finished_at)>=Number(row.started_at));assert.equal(row.report_digest,await weeklyDigest(preferences,result.slots,result.fitnessPlan,result.weeklyReport));
  assert.equal(count('weekly_compute_usage'),1);assert.equal(count('ai_usage'),0);assert.equal(count('map_api_usage'),0);assert.equal(calls.mock.callCount(),0);
});

test('rate, leases, failed computation and D1 admission/settlement faults fail closed',async()=>{
  grant();failWrite='INSERT INTO weekly_compute_usage';await expectError(post(),503,'WEEKLY_UNAVAILABLE');assert.equal(count('weekly_compute_usage'),0);failWrite='';
  const seed=(id:string,start:number,lease:number,live:boolean)=>sql.prepare('INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,finished_at,status) VALUES(?,?,?,?,?,?,?)').run('a',id,7,start,lease,live?null:start,live?'running':'failed');
  const n=Date.now();seed('running',n,n+30000,true);await expectError(post(),429,'WEEKLY_ACCOUNT_CONCURRENT');
  sql.exec('UPDATE weekly_compute_usage SET lease_until=0');const bad={...body(),options:{...options,equipment:['不适用设备']}};
  await expectError(post(bad),422,'NO_WEEKLY_PLAN');assert.equal(sql.prepare('SELECT status FROM weekly_compute_usage WHERE request_id=?').get(bad.requestId)!.status,'failed');await expectError(post(bad),409,'WEEKLY_DUPLICATE');
  for(let i=0;i<12;i++)seed('old'+i,n,n,false);assert.equal((await post()).status,200); // failed attempts aren't product successes
  sql.exec("UPDATE weekly_compute_usage SET status='ok',report_digest='test' WHERE request_id LIKE 'old%'");
  const hour=await post();assert.ok(Number(hour.headers.get('Retry-After'))>3500);await expectError(Promise.resolve(hour),429,'WEEKLY_HOUR');
  sql.exec('UPDATE weekly_compute_usage SET started_at=started_at-7200000');for(let i=0;i<37;i++)seed('day'+i,n-7200000,n,false);
  sql.exec("UPDATE weekly_compute_usage SET status='ok',report_digest='test' WHERE request_id LIKE 'day%'");await expectError(post(),429,'WEEKLY_DAY');
  sql.exec('DELETE FROM weekly_compute_usage');failWrite='UPDATE weekly_compute_usage SET status=?';await expectError(post(),503,'WEEKLY_UNAVAILABLE');assert.equal(sql.prepare('SELECT status FROM weekly_compute_usage').get()!.status,'running');assert.equal(count('ai_usage'),0);
});

test('0011 owner-scoped export and account deletion preserve another account with the same request ID',async()=>{
  const id=randomUUID();for(const a of ['a','b'])sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status) VALUES(?,?,7,0,0,'running')").run(a,id);
  let cursor:string|null=null;let exported=0;do{const page=await api.exportPage(db,'a',cursor);if(page.table==='weekly_compute_usage'){assert.deepEqual(page.rows.map(r=>r.request_id),[id]);exported+=page.rows.length;}cursor=page.next;}while(cursor);assert.equal(exported,1);
  await api.eraseLocal(db,'a',{issuer:'test',subject:'a',email:'a@example.invalid'});assert.deepEqual(sql.prepare('SELECT account_id FROM weekly_compute_usage').all().map(r=>r.account_id),['b']);assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('global live-job ceiling and compute timeout; failed work gets no receipt',async(t)=>{
  grant();for(let i=0;i<8;i++)sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status) VALUES('b',?,7,0,?,'running')").run('other'+i,Date.now()+30000);
  await expectError(post(),429,'WEEKLY_GLOBAL_CONCURRENT');sql.exec('UPDATE weekly_compute_usage SET lease_until=0');
  let clock=0;t.mock.method(performance,'now',()=>clock+=3000);
  await expectError(post(),503,'WEEKLY_TIMEOUT');const row=sql.prepare("SELECT status,timeout_reason,report_digest FROM weekly_compute_usage WHERE account_id='a'").get()!;
  assert.deepEqual([row.status,row.timeout_reason,row.report_digest],['timeout','compute_deadline',null]);assert.equal(count('ai_usage'),0);
});

test('independent weekly pools, developer exemption, races, cancellation, hard attempts and late completion',async(t)=>{
  const sets=['PLUS_POOL_ENABLED','DEVELOPER_POOL_ENABLED','ACCOUNT_HARD_ATTEMPTS_24H','DEVELOPER_POOL_HARD_ATTEMPTS_24H','GLOBAL_HARD_ATTEMPTS_24H','DEVELOPER_POOL_CONCURRENT'];
  const prior=sets.map(k=>process.env['WEEKLY_'+k]);t.after(()=>sets.forEach((k,i)=>{if(prior[i]===undefined)delete process.env['WEEKLY_'+k];else process.env['WEEKLY_'+k]=prior[i]}));
  sql.exec("UPDATE auth_accounts SET membership='plus'; INSERT INTO account_capability_grants VALUES('a','developer_access',0,NULL,NULL)");
  const reserve=(id:string,a='a')=>api.reserveWeekly(db,a,id,7);
  process.env.WEEKLY_PLUS_POOL_ENABLED='false';await expectError(post(body(),'b'),503,'WEEKLY_POOL_DISABLED');
  process.env.WEEKLY_DEVELOPER_POOL_ENABLED='false';await expectError(post(),503,'WEEKLY_POOL_DISABLED');
  process.env.WEEKLY_DEVELOPER_POOL_ENABLED='true';process.env.WEEKLY_PLUS_POOL_ENABLED='true';
  const plus=await Promise.allSettled(['x','y'].map(id=>reserve(id,'b')));assert.equal(plus.filter(r=>r.status==='fulfilled').length,1);
  for(let i=0;i<51;i++)sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,usage_pool,started_at,lease_until,finished_at,status,report_digest) VALUES('a',?,7,'developer',?,0,?,'ok','receipt')").run('prior'+i,Date.now(),Date.now());
  const race=await Promise.allSettled(['one','two','three'].map(id=>reserve(id)));assert.deepEqual(race.map(r=>r.status),['fulfilled','fulfilled','rejected']);assert.equal(race[2].status==='rejected'&&race[2].reason.code,'WEEKLY_ACCOUNT_CONCURRENT');
  await api.finishWeekly(db,'a','one','cancelled',null);process.env.WEEKLY_DEVELOPER_POOL_CONCURRENT='1';await expectError(post(),429,'WEEKLY_POOL_CONCURRENT');
  sql.exec("UPDATE weekly_compute_usage SET lease_until=0 WHERE request_id='two'");await assert.rejects(api.finishWeekly(db,'a','two','ok','late'),{code:'WEEKLY_LEASE_EXPIRED'});
  assert.deepEqual(sql.prepare("SELECT status,timeout_reason,report_digest FROM weekly_compute_usage WHERE request_id IN ('one','two') ORDER BY request_id").all().map(r=>[r.status,r.timeout_reason,r.report_digest]),[['cancelled',null,null],['timeout','lease_expired',null]]);
  process.env.WEEKLY_ACCOUNT_HARD_ATTEMPTS_24H='53';await expectError(post(),429,'WEEKLY_ACCOUNT_ATTEMPTS');delete process.env.WEEKLY_ACCOUNT_HARD_ATTEMPTS_24H;
  process.env.WEEKLY_DEVELOPER_POOL_HARD_ATTEMPTS_24H='53';await expectError(post(),429,'WEEKLY_POOL_ATTEMPTS');delete process.env.WEEKLY_DEVELOPER_POOL_HARD_ATTEMPTS_24H;
  process.env.WEEKLY_GLOBAL_HARD_ATTEMPTS_24H='54';await expectError(post(),429,'WEEKLY_GLOBAL_ATTEMPTS');assert.equal(count('ai_usage'),0);
});

test('personal weekly overrides apply to admission, messages and retry timing',async(t)=>{
  const settings={WEEKLY_PLUS_HOURLY_LIMIT:'2',WEEKLY_PLUS_DAILY_LIMIT:'3',WEEKLY_PLUS_ACCOUNT_CONCURRENT:'3',WEEKLY_DEVELOPER_ACCOUNT_CONCURRENT:'1'};
  for(const [key,value] of Object.entries(settings)){const previous=process.env[key];process.env[key]=value;t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous});}
  grant();const deny=async(a:string,code:string,number:string,timed:boolean)=>{const r=await post(body(),a);assert.equal(r.status,429);const d=await r.json() as {code:string;error:string};assert.equal(d.code,'WEEKLY_'+code);assert.ok(d.error.includes(number),d.error);assert.equal(r.headers.has('Retry-After'),timed);};
  await api.reserveWeekly(db,'a','x',7);await api.reserveWeekly(db,'a','y',7);
  await deny('a','HOUR','2 次',false); // live jobs might fail; no accurate retry time
  await api.finishWeekly(db,'a','x','ok','digest-x');await api.finishWeekly(db,'a','y','ok','digest-y');await deny('a','HOUR','2 次',true);
  sql.exec('UPDATE weekly_compute_usage SET started_at=started_at-7200000');assert.equal((await post()).status,200);await deny('a','DAY','3 次',true);
  sql.exec('DELETE FROM weekly_compute_usage');process.env.WEEKLY_PLUS_HOURLY_LIMIT='9';process.env.WEEKLY_PLUS_DAILY_LIMIT='9';
  await Promise.all(['r1','r2','r3'].map(id=>api.reserveWeekly(db,'a',id,7)));await deny('a','ACCOUNT_CONCURRENT','3 个任务',false);
  sql.exec("INSERT INTO account_capability_grants VALUES('b','developer_access',0,NULL,NULL)");await api.reserveWeekly(db,'b','d',7);await deny('b','ACCOUNT_CONCURRENT','1 个任务',false);
});

test('aborting after admission records cancellation, not a failed or timed out computation',async(t)=>{
  grant();const c=new AbortController(),p=body();const original=binding.batch.bind(binding);
  t.mock.method(binding,'batch',(stmts:{run():unknown}[])=>{const r=original(stmts);if(!c.signal.aborted)c.abort();return r});
  await expectError(post(p,'a',{},c.signal),408,'WEEKLY_CANCELLED');
  const row=sql.prepare('SELECT status,timeout_reason,report_digest FROM weekly_compute_usage WHERE request_id=?').get(p.requestId)!;
  assert.deepEqual([row.status,row.timeout_reason,row.report_digest],['cancelled',null,null]);
});

const sessionHeaders={origin,'content-type':'application/json',cookie:'__Host-shike_session='+'a'.repeat(64),'x-shike-expected-account':'a'};
const member=async()=>{const r=await api.membership(new Request(origin+'/api/membership',{headers:sessionHeaders}));assert.equal(r.status,200,await r.clone().text());return r.json() as Promise<Awaited<ReturnType<typeof import('../lib/entitlements').membershipView>>>;};
test('session membership separates commercial, test, and developer features; accounting follows UTC+8, actual leases and pool',async()=>{
  const insert=(pool:string,status:string,day:string,period:string,until:number)=>sql.prepare(`INSERT INTO ai_usage(id,account_id,day,quota_period,usage_pool,quota_exempt,started_at,model,status,billing_status,lease_until) VALUES(?,'a',?,?,?,?, 't','m','ok',?,?)`).run(randomUUID(),day,period,pool,Number(pool==='developer'),status,until);
  const day=new Date(Date.now()+28800000).toISOString().slice(0,10),period=day.slice(0,7),until=Date.now()+60000;
  insert('consumer','charged',day,period,0);insert('developer','charged',day,period,0);insert('consumer','reserved',day,period,until);insert('consumer','reserved',day,period,0);insert('consumer','released',day,period,0);insert('developer','reserved','2000-01-01','2000-01',until);
  sql.exec("UPDATE auth_accounts SET role='admin' WHERE id='a'");let m=await member();assert.equal(m.plusFeaturesEnabled,false);assert.equal(m.role,'admin');assert.equal(m.ai.unlimited,false);
  assert.deepEqual([m.ai.daily.used,m.ai.daily.reserved,m.ai.daily.remaining,m.ai.monthly.remaining,m.ai.concurrent.used],[1,1,1,8,2]);
  assert.equal(m.ai.daily.resetAt,new Date(Date.parse(day+'T16:00:00Z')).toISOString());assert.equal(m.ai.monthly.resetAt,m.quota.resetAt);assert.ok(m.ai.monthly.resetAt.endsWith('T16:00:00.000Z'));
  sql.exec("INSERT INTO account_capability_grants VALUES('a','plus_testing_access',0,NULL,NULL)");m=await member();assert.equal(m.plusFeatureSource,'test_grant');assert.deepEqual([m.tier,m.ai.mode,m.ai.daily.limit],['free','consumer',3]);
  sql.exec("INSERT INTO account_capability_grants VALUES('a','developer_access',0,NULL,NULL)");m=await member();assert.equal(m.plusFeatureSource,'developer_grant');assert.equal(m.ai.poolState,'disabled');assert.deepEqual([m.tier,m.ai.mode,m.ai.daily.used,m.ai.daily.remaining,m.ai.monthly.limit,m.ai.concurrent.used],['free','developer',1,null,null,2]);
  sql.exec("UPDATE account_capability_grants SET revoked_at=1 WHERE capability='developer_access';UPDATE account_capability_grants SET expires_at=1 WHERE capability='plus_testing_access'");m=await member();assert.equal(m.plusFeaturesEnabled,false);assert.equal(m.ai.daily.remaining,1);
});

for(const cap of ['developer_access','plus_testing_access'])test(`${cap}: actual weekly preview, revocation, confirmation and shopping history`,async()=>{
  sql.prepare("INSERT INTO account_capability_grants VALUES('a',?,0,NULL,NULL)").run(cap);
  const preview=await post();assert.equal(preview.status,200,await preview.clone().text());const r=await preview.json() as Awaited<ReturnType<typeof optimizeWeek>>;
  const id=randomUUID(),payload={action:'save',id,title:'weekly',expectedVersion:0,snapshot:{preferences,slots:r.slots,startDate:fitness.startDate,checked:[],extras:[],method:'fitness',mode:'fitness',fitnessPlan:r.fitnessPlan,weeklyReport:r.weeklyReport,reports:r.nutritionReports}};
  const confirm=()=>api.save(new Request(origin+'/api/history',{headers:sessionHeaders,method:'POST',body:JSON.stringify(payload)}));
  sql.exec('UPDATE account_capability_grants SET revoked_at=1');await expectError(confirm(),403,'PLUS_REQUIRED');assert.equal(count('meal_history'),0);
  sql.exec('UPDATE account_capability_grants SET revoked_at=NULL');const saved=await confirm();assert.equal(saved.status,200,await saved.clone().text());
  sql.exec('UPDATE account_capability_grants SET revoked_at=1');await expectError(post(),403,'PLUS_REQUIRED');
  const read=(q='')=>api.history(new Request(origin+'/api/history'+q,{headers:sessionHeaders}));
  const list=await (await read()).json() as {items:{id:string}[]};assert.deepEqual(list.items.map(i=>i.id),[id]);
  const detail=await (await read('?id='+id)).json() as {snapshot:{shopping:{quantity:number}[];weeklyReport:unknown}};assert.deepEqual(detail.snapshot.weeklyReport,r.weeklyReport);assert.ok(detail.snapshot.shopping.length&&detail.snapshot.shopping.every(i=>i.quantity>0));assert.equal(count('ai_usage'),0);
});

test('Developer sees the actual grant expiry, own attempts and reported tokens without other accounts’ usage',async()=>{
  const expiry=Date.now()+90*86400000;
  sql.prepare("INSERT INTO account_capability_grants VALUES('a','developer_access',0,?,NULL)").run(expiry);
  const insert=sql.prepare("INSERT INTO ai_usage(id,account_id,day,quota_period,usage_pool,quota_exempt,started_at,model,status,billing_status,total_tokens,input_tokens,output_tokens,reserved_cost_e8) VALUES(?,?,date('now','+8 hours'),strftime('%Y-%m','now','+8 hours'),'developer',1,'t','m','ok','released',?,?,?,?)");
  insert.run(randomUUID(),'a',560,null,null,560);
  insert.run(randomUUID(),'a',null,200,40,240);
  insert.run(randomUUID(),'a',null,null,null,100);
  insert.run(randomUUID(),'b',99999,null,null,99999);
  const m=await member();
  assert.equal(m.tier,'free');
  assert.equal(m.ai.developer?.expiresAt,new Date(expiry).toISOString());
  assert.equal(m.ai.developer?.todayAttempts,3);
  assert.equal(m.ai.developer?.knownTokens,800);
  assert.equal(m.ai.developer?.unknownTokenAttempts,1);
  assert.equal(m.ai.developer?.remainingShared,46);
  assert.equal(m.ai.developer?.lastFailure,null);
  sql.exec("UPDATE ai_usage SET status='AI_PROVIDER_RATE_LIMIT',provider='qwen' WHERE account_id='a'; UPDATE ai_usage SET status='AI_PROVIDER_AUTH_ERROR',started_at='z' WHERE account_id='b'");
  assert.deepEqual((await member()).ai.developer?.lastFailure,{provider:'qwen',reason:'rate_limit'});
  sql.exec("UPDATE ai_usage SET status='private raw text',provider='legacy-private-model' WHERE account_id='a'");
  const masked=await member();assert.deepEqual(masked.ai.developer?.lastFailure,{provider:null,reason:'unknown'});assert.doesNotMatch(JSON.stringify(masked),/private/);
  const reason=async(settings:Record<string,string>)=>(await membershipView(db,'a',getDeveloperPoolPolicy({
    AI_DEVELOPER_POOL_ENABLED:'true',...settings}))).ai.developer?.limitReason;
  assert.equal(await reason({AI_DEVELOPER_POOL_ENABLED:'false'}),'pool_disabled');
  assert.equal(await reason({AI_DEVELOPER_DAILY_REQUEST_LIMIT:'4'}),'shared_limit');
  assert.equal(await reason({AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT:'4'}),'global_limit');
  assert.equal(await reason({AI_DEVELOPER_DAILY_BUDGET_CNY_E8:'8000',AI_MAX_CNY_E8_PER_TOKEN:'1'}),'cost_budget');
  assert.equal(await reason({}),null);
  assert.equal(m.role,'user');
  sql.exec("UPDATE account_capability_grants SET revoked_at=unixepoch()*1000 WHERE account_id='a'");
  assert.equal((await member()).ai.developer,null);
});
