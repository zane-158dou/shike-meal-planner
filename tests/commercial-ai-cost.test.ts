import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { measuredEstimate, modelRateSnapshot } from '../lib/ai-model-cost.ts';
import { readTokenUsage } from '../lib/ai-usage.ts';

// Synthetic units, not vendor prices.
const row={version:'fixture-A',provider:'deepseek',model:'fixture-model',currency:'CNY',from:'2020-01-01T00:00:00.000Z',until:'2040-01-01T00:00:00.000Z',cacheHit:500000,cacheMiss:1000000,output:2000000};
const usage={prompt_tokens:10,completion_tokens:4,prompt_tokens_details:{cached_tokens:3},completion_tokens_details:{reasoning_tokens:2},total_tokens:14};
const snapshot=(...cards:unknown[])=>modelRateSnapshot(JSON.stringify(cards));
test('exact dated card only; split input and inclusive output; round once; unknown is not zero',()=>{
  const now=Date.parse(row.from), measured=readTokenUsage(usage);
  const calc=(cards=snapshot(row),u=measured,ts=now,model:unknown=row.model)=>measuredEstimate(cards,row.provider,model,ts,u).estimatedCostCnyE8;
  assert.equal(calc(),17);assert.equal(calc(snapshot(row),measured,Date.parse(row.until)),null);
  assert.equal(calc(snapshot(row,{...row,version:'other'})),null);assert.equal(calc(snapshot(row),measured,now,'alias'),null);
  for(const change of [{currency:'USD'},{provider:'qwen'},{output:-1},{output:Number.MAX_SAFE_INTEGER+1},{from:'bad'}]) assert.equal(calc(snapshot({...row,...change})),null);
  assert.equal(calc(snapshot(row),readTokenUsage({total_tokens:0})),null);
  assert.equal(calc(snapshot(row),readTokenUsage({prompt_tokens:5,completion_tokens:0})),null);
  assert.equal(calc(snapshot(row),readTokenUsage({prompt_tokens:0,completion_tokens:0,prompt_cache_hit_tokens:0})),0);
  assert.equal(calc(snapshot({...row,output:Number.MAX_SAFE_INTEGER}),readTokenUsage({prompt_tokens:0,completion_tokens:1000001,prompt_cache_hit_tokens:0})),null);
  assert.equal(calc(modelRateSnapshot('{')),null);
});

test('mock hosted dispatch: failed product result still estimates; rollback never reprices settled or pending rows',async t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
  const token='ab'.repeat(32), tokenHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
  db.exec("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('fixture','test','user','user@example.invalid')");
  db.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(tokenHash,'fixture',Date.now()+60000);
  const env={DB:{prepare:(s:string)=>({bind:(...a:SQLInputValue[])=>({run:()=>({meta:db.prepare(s).run(...a)}),first:()=>db.prepare(s).get(...a)??null,all:()=>({results:db.prepare(s).all(...a)})})})},DEEPSEEK_API_KEY:'fixture',AI_MODEL_RATE_CARDS_JSON:JSON.stringify([row])};
  const g=globalThis as typeof globalThis & {costFixture?:typeof env};g.costFixture=env;t.after(()=>{delete g.costFixture});
  const b=await build({entryPoints:['app/api/plan/route.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'local',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env=globalThis.costFixture;'}));}}]});
  const {POST}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
  const id=crypto.randomUUID();let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;env.AI_MODEL_RATE_CARDS_JSON='[]';return Response.json({model:row.model,usage,error:{code:'other'}},{status:502});});
  const post=(requestId:string)=>POST(new Request('https://unit.invalid/api/plan',{method:'POST',headers:{'content-type':'application/json',cookie:'__Host-shike_session='+token},body:JSON.stringify({requestId,preferences:{people:1,days:1,maxMinutes:45,budget:90,diet:'balanced',meals:['晚餐'],avoid:[]}})}));
  assert.equal((await post(id)).status,502);assert.equal((await post(id)).status,409);assert.equal((await post(crypto.randomUUID())).status,502);assert.equal(calls,2);
  const saved=db.prepare('SELECT estimated_cost_cny_e8,pricing_version,operation FROM ai_usage ORDER BY rowid').all();
  assert.deepEqual(saved.map(Object.values),[[17,row.version,'plan.generate.sent'],[null,null,'plan.generate.sent']]);
  db.exec("INSERT INTO ai_usage(id,day,started_at,model,status,billing_status,operation) VALUES('private-id','old','t','old-model','pending','reserved','generate')");
  const stats=db.prepare(readFileSync('db/ai-operator-report.sql','utf8')).all();
  assert.equal(stats.length,2);const modern=stats.find(r=>r.feature==='plan')!,legacy=stats.find(r=>r.feature===null)!;
  assert.equal(modern.dispatched_calls,2);assert.equal(modern.product_quota_charges,0);assert.equal(modern.with_provider_usage,2);assert.equal(modern.known_estimate_cny_e8,'17');assert.equal(modern.unknown_estimate,1);assert.equal(modern.complete_estimate_cny_e8,null);
  assert.equal(legacy.unknown_dispatch,1);assert.equal(legacy.unknown_usage,1);assert.equal(legacy.known_estimate_cny_e8,null);
  assert.ok(!JSON.stringify(stats).includes(id)&&!JSON.stringify(stats).includes('private-id'));
});
