// Standalone: node tests/weekly-d1.mjs (local, ephemeral workerd/D1; no account or credentials).
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';

const built=await build({stdin:{resolveDir:process.cwd(),contents:`import {reserveWeekly,finishWeekly} from './lib/weekly-usage';
 export default {async fetch(request,env){const {owner,id,end}=await request.json();try{
 if(end)await finishWeekly(env.DB,owner,id,end,end==='ok'?'test-digest':null);else await reserveWeekly(env.DB,owner,id,7);
 return new Response('accepted');}catch(e){return new Response(e.code,{status:e.status||500});}}};`},bundle:true,platform:'browser',format:'esm',external:['cloudflare:workers'],write:false});
const mf=new Miniflare({modules:true,script:built.outputFiles[0].text,compatibilityDate:'2026-05-01',d1Databases:['DB'],d1Persist:false});
try{
 const db=await mf.getD1Database('DB');
 for(const file of readdirSync('drizzle').filter(n=>/^\d+.*\.sql$/.test(n)).sort()){
   // Seed the upstream weight-records schema before applying either weekly migration.
   if(file==='0016_weekly_pool_limits.sql'){
     await db.prepare("INSERT INTO auth_accounts(id,issuer,subject,email,membership) VALUES('p','test','p','p@invalid','plus'),('d','test','d','d@invalid','free')").run();
     await db.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,finished_at,status,report_digest) VALUES('p','legacy',7,0,1,1,'ok','legacy-receipt')").run();
     await db.prepare("INSERT INTO weight_records(account_id,date,value,unit,note,revision,updated_at) VALUES('p','2025-01-01',72.5,'kg','baseline','r1','then')").run();
   }
   for(const statement of readFileSync('drizzle/'+file,'utf8').replace(/--[^\n]*/g,'').split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();
 }
 assert.deepEqual(await db.prepare("SELECT usage_pool,report_digest FROM weekly_compute_usage WHERE request_id='legacy'").first(),{usage_pool:'plus',report_digest:'legacy-receipt'});
 assert.deepEqual(await db.prepare('SELECT * FROM weight_records').first(),{account_id:'p',date:'2025-01-01',value:72.5,unit:'kg',note:'baseline',revision:'r1',updated_at:'then'});
 await db.prepare("INSERT INTO account_capability_grants VALUES('d','developer_access',0,NULL,NULL)").run();
 const call=async(owner,id,end)=>{const r=await mf.dispatchFetch('http://local.test/',{method:'POST',body:JSON.stringify({owner,id,end})});return await r.text()};
 const repeats=await Promise.all(Array.from({length:8},()=>call('p','same')));assert.equal(repeats.filter(v=>v==='accepted').length,1);assert.equal(repeats.filter(v=>v==='WEEKLY_DUPLICATE').length,7);
 assert.equal(await call('p','other'),'WEEKLY_ACCOUNT_CONCURRENT');assert.equal(await call('p','same','failed'),'accepted');
 const dev=await Promise.all(Array.from({length:6},(_,i)=>call('d','dev'+i)));assert.equal(dev.filter(v=>v==='accepted').length,2);assert.equal(dev.filter(v=>v==='WEEKLY_ACCOUNT_CONCURRENT').length,4);
 await db.prepare("UPDATE weekly_compute_usage SET lease_until=0 WHERE status='running'").run();assert.equal(await call('d','dev'+dev.indexOf('accepted'),'ok'),'WEEKLY_LEASE_EXPIRED');
 assert.equal(await db.prepare("SELECT count(*) n FROM weekly_compute_usage WHERE status='timeout' AND timeout_reason='lease_expired' AND report_digest IS NULL").first('n'),2);
 assert.equal(await call('d','revoke'),'accepted');await db.prepare("UPDATE account_capability_grants SET revoked_at=1").run();
 assert.equal(await call('d','revoke','ok'),'WEEKLY_ACCESS_CHANGED');assert.deepEqual(await db.prepare("SELECT status,report_digest FROM weekly_compute_usage WHERE request_id='revoke'").first(),{status:'failed',report_digest:null});
 assert.equal(await db.prepare('SELECT count(*) n FROM ai_usage').first('n'),0);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 console.log('PASS local workerd/D1: incremental migration, duplicate race, distinct-ID concurrency, timeout, no AI usage.');
}finally{await mf.dispose()}
