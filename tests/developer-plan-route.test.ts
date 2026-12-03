import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';
import {openLocal} from '../scripts/procurement-my.mjs';

// Real route + auth session + atomic local D1 ledger. Only the provider transport is fake.
test('hosted route dispatches exactly once in developer pool; revoke while in flight keeps attribution',async t=>{
 const dir=await mkdtemp(join(process.env.PI_SCRATCH_DIR||tmpdir(),'plan-route-'));
 execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB','--local','--config','scripts/procurement-local.json','--persist-to',dir],{stdio:'pipe',timeout:60000,env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'}});
 const proxy=await openLocal(dir);const db=proxy.env.DB as D1Database;
 t.after(async()=>{await proxy.dispose();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
 const id=crypto.randomUUID(),token='af'.repeat(32),planId=crypto.randomUUID();
 await db.batch([db.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').bind(id,'fixture',id,'fixture@example.invalid'),
 db.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),id,Date.now()+100000)]);
 const env={DB:db,DEEPSEEK_API_KEY:'mock-deepseek',DASHSCOPE_API_KEY:'mock-qwen',AI_DEVELOPER_POOL_ENABLED:'true',AI_DAILY_REQUEST_LIMIT:'0',AI_DEVELOPER_DAILY_REQUEST_LIMIT:'2',AI_MAX_CNY_E8_PER_TOKEN:'1'};
 const g=globalThis as typeof globalThis & {developerRouteEnv?:typeof env};g.developerRouteEnv=env;t.after(()=>{delete g.developerRouteEnv});
 const b=await build({entryPoints:['app/api/plan/route.ts'],bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'local-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env=globalThis.developerRouteEnv;'}));}}]});
 const {POST}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64')) as {POST:(r:Request)=>Promise<Response>};
 let calls=0;const seen:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
  calls++;assert(['https://api.deepseek.com/chat/completions','https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'].includes(String(url)));seen.push(String(url));
  if(calls===2)await db.prepare('UPDATE account_capability_grants SET revoked_at=? WHERE account_id=?').bind(Date.now(),id).run();
  const msg=JSON.parse(String(init.body)).messages[1].content;const item=JSON.parse(msg).catalog.find((r:{meals:string[]})=>r.meals.includes('晚餐'));assert(item);
  return Response.json({model:'mock',usage:{prompt_tokens:19,completion_tokens:8,total_tokens:27},choices:[{message:{content:JSON.stringify({schedule:[{day:0,meal:'晚餐',recipeId:item.id}],explanation:'模拟供应商返回'})}}]});
 });
 const call=(requestId:string,provider='deepseek',extra={})=>POST(new Request('https://unit.invalid/api/plan',{method:'POST',headers:{origin:'https://unit.invalid','Content-Type':'application/json',cookie:'__Host-shike_session='+token,'x-shike-expected-account':id},body:JSON.stringify({requestId,planId,provider,preferences:{people:1,days:1,maxMinutes:45,budget:90,diet:'balanced',meals:['晚餐'],avoid:[]},...extra})}));
 const denied=await call(crypto.randomUUID(),'deepseek',{isDeveloper:true,role:'admin'});assert.equal((await denied.json() as {code:string}).code,'AI_CONSUMER_POOL_LIMIT');assert.equal(calls,0);
 await db.prepare("INSERT INTO account_capability_grants(account_id,capability,starts_at) VALUES(?,'developer_access',0)").bind(id).run();
 const first=crypto.randomUUID();assert.equal((await call(first)).status,200);assert.equal((await call(first)).status,409);assert.equal(calls,1);
 assert.equal((await call(crypto.randomUUID(),'qwen')).status,200);assert.equal(new Set(seen).size,2);
 const after=await call(crypto.randomUUID());assert.equal((await after.json() as {code:string}).code,'AI_CONSUMER_POOL_LIMIT');assert.equal(calls,2);
 const records=await db.prepare('SELECT usage_pool,quota_exempt,subscription_tier,total_tokens,billing_status FROM ai_usage WHERE account_id=?').bind(id).all();assert.equal(records.results.length,2);
 for(const row of records.results)assert.deepEqual(row,{usage_pool:'developer',quota_exempt:1,subscription_tier:'free',total_tokens:27,billing_status:'charged'});
});
