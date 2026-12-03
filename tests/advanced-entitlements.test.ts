import { test,before,beforeEach,afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync,type SQLInputValue } from 'node:sqlite';
import { createHash,randomUUID } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { defaultWeeklyOptions as options } from '../lib/weekly-options.ts';
import { weeklyDigest } from '../lib/weekly-proof.ts';
import type { optimizeWeek } from '../lib/weekly-optimizer';

let sql:DatabaseSync,failWrite='',api:typeof import('../app/api/weekly-optimization/route') & typeof import('../lib/account-data-store');
const binding={prepare(q:string){return {bind(...args:SQLInputValue[]){return {
  first:()=>sql.prepare(q).get(...args)??null,all:()=>({success:true,results:sql.prepare(q).all(...args)}),
  run:()=>failWrite && q.startsWith(failWrite)?{success:false,meta:{changes:0}}:{success:true,meta:sql.prepare(q).run(...args)},
};}};},batch(stmts:{run():unknown}[]){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const g=globalThis as typeof globalThis & {weeklyTestDB?:typeof binding},db=binding as unknown as D1Database;
const files=readdirSync('drizzle').filter(s=>/^\d{4}.*\.sql$/.test(s)).sort();
const migrate=(f:string)=>sql.exec(readFileSync('drizzle/'+f,'utf8'));
before(async()=>{
  const b=await build({stdin:{contents:`export * from './app/api/weekly-optimization/route';export * from './lib/account-data-store';`,resolveDir:process.cwd()},platform:'node',bundle:true,format:'esm',write:false,plugins:[{name:'d1',setup(b){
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
  const n=Date.now();seed('running',n,n+30000,true);await expectError(post(),429,'WEEKLY_LIMIT');
  sql.exec('UPDATE weekly_compute_usage SET lease_until=0');const bad={...body(),options:{...options,equipment:['不适用设备']}};
  await expectError(post(bad),422,'NO_WEEKLY_PLAN');assert.equal(sql.prepare('SELECT status FROM weekly_compute_usage WHERE request_id=?').get(bad.requestId)!.status,'failed');await expectError(post(bad),409,'WEEKLY_DUPLICATE');
  for(let i=0;i<4;i++)seed('old'+i,n,n,false);await expectError(post(),429,'WEEKLY_LIMIT');
  sql.exec('UPDATE weekly_compute_usage SET started_at=started_at-7200000');for(let i=0;i<18;i++)seed('day'+i,n-7200000,n,false);await expectError(post(),429,'WEEKLY_LIMIT');
  sql.exec('DELETE FROM weekly_compute_usage');failWrite='UPDATE weekly_compute_usage';await expectError(post(),503,'WEEKLY_UNAVAILABLE');assert.equal(sql.prepare('SELECT status FROM weekly_compute_usage').get()!.status,'running');assert.equal(count('ai_usage'),0);
});

test('0011 owner-scoped export and account deletion preserve another account with the same request ID',async()=>{
  const id=randomUUID();for(const a of ['a','b'])sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status) VALUES(?,?,7,0,0,'running')").run(a,id);
  let cursor:string|null=null;let exported=0;do{const page=await api.exportPage(db,'a',cursor);if(page.table==='weekly_compute_usage'){assert.deepEqual(page.rows.map(r=>r.request_id),[id]);exported+=page.rows.length;}cursor=page.next;}while(cursor);assert.equal(exported,1);
  await api.eraseLocal(db,'a',{issuer:'test',subject:'a',email:'a@example.invalid'});assert.deepEqual(sql.prepare('SELECT account_id FROM weekly_compute_usage').all().map(r=>r.account_id),['b']);assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('global live-job ceiling and compute timeout; failed work gets no receipt',async(t)=>{
  grant();for(let i=0;i<8;i++)sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status) VALUES('b',?,7,0,?,'running')").run('other'+i,Date.now()+30000);
  await expectError(post(),429,'WEEKLY_LIMIT');sql.exec('UPDATE weekly_compute_usage SET lease_until=0');
  let clock=0;t.mock.method(performance,'now',()=>clock+=3000);
  await expectError(post(),503,'WEEKLY_TIMEOUT');const row=sql.prepare("SELECT status,report_digest FROM weekly_compute_usage WHERE account_id='a'").get()!;
  assert.equal(row.status,'timeout');assert.equal(row.report_digest,null);assert.equal(count('ai_usage'),0);
});
