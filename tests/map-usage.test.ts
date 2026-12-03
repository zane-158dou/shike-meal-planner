import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

const migration = (name: string) => readFileSync(new URL(`../drizzle/${name}.sql`,import.meta.url),'utf8');
const origin = 'https://test.invalid';
const address = 'private test address';
const g = globalThis as typeof globalThis & {mapEnv:Record<string,unknown>};
let api: typeof import('../lib/map-usage') & typeof import('../lib/map-usage-store') & typeof import('../lib/map-usage-identity');
before(async () => {
  const b = await build({stdin:{contents:`export * from './lib/map-usage'; export * from './lib/map-usage-store'; export * from './lib/map-usage-identity';`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'mock-env',setup(p){
    p.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'fixture'}));
    p.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env = new Proxy({}, {get:(_,k)=>globalThis.mapEnv[k]});'}));
  }}]});
  api = await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
});
function setup() {
  const db = new DatabaseSync(':memory:'); db.exec(migration('0007_map_api_usage'));
  const DB = {prepare(q:string){return {bind(...args:SQLInputValue[]){const stmt=db.prepare(q);
    return {first:()=>stmt.get(...args) || null, run:()=>({success:true,meta:q.includes('?1') ? stmt.run(Object.fromEntries(args.map((v,i)=>[i+1,v]))) : stmt.run(...args)})};}};}};
  g.mapEnv = {DB,AUTH_RATE_SECRET:'unit-test-only-secret-32-characters',GOOGLE_MAPS_SERVER_KEY:'mock-key'};
  return db;
}
function req(body:unknown={method:'geocoding',address},headers:Record<string,string>={},signal?:AbortSignal) {
  return new Request(origin+'/unused',{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body),signal});
}

test('boundary never sends on invalid input, reservation failure, uncertain dispatch acknowledgement or pre-send cancellation',async t=>{
  const db=setup();t.after(()=>db.close());
  const f=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected');});
  for(const r of [req({}, {origin:'https://other.test'}),req({method:'geocoding',address,userId:'forged'}),req({method:'text',latitude:95,longitude:0,query:'q'}),req(undefined,{'content-type':'text/plain'})]) await assert.rejects(api.protectedGoogleCall(r));
  await assert.rejects(api.protectedGoogleCall(req(undefined,{},AbortSignal.abort())),{code:'MAP_USAGE_UNAVAILABLE'});
  assert.deepEqual({...db.prepare('SELECT status,request_count FROM map_api_usage').get()},{status:'unsent',request_count:0});
  for (const raw of ['-1','bogus','',0]) {g.mapEnv.GOOGLE_GEOCODING_DAILY_LIMIT=raw;await assert.rejects(api.protectedGoogleCall(req()),{code:raw===0?'MAP_QUOTA_LIMIT':'MAP_USAGE_UNAVAILABLE'});}
  delete g.mapEnv.GOOGLE_GEOCODING_DAILY_LIMIT;
  const dbApi = g.mapEnv.DB as {prepare(sql:string):{bind(...args:SQLInputValue[]):{run():unknown}}};
  g.mapEnv.DB={prepare(q:string){const s=dbApi.prepare(q);return {bind(...args:SQLInputValue[]){return {run(){const result=s.bind(...args).run();return q.includes("SET status='unknown'") ? {success:false}: result;}};}};}};
  await assert.rejects(api.protectedGoogleCall(req()),{code:'MAP_USAGE_UNAVAILABLE'});
  assert.equal(db.prepare("SELECT sum(request_count) n FROM map_api_usage").get()?.n,1);
  g.mapEnv.DB=null;await assert.rejects(api.protectedGoogleCall(req()),{code:'MAP_USAGE_UNAVAILABLE'});
  assert.equal(f.mock.callCount(),0);
});

test('one fetch per admission; retries, redirects, timeouts and missing settlement remain exposed',async t=>{
  const db=setup();t.after(()=>db.close());
  let n=0;
  t.mock.method(globalThis,'fetch',(request:Request)=>{
    assert.equal(request.redirect,'manual');
    assert.equal(db.prepare("SELECT count(*) n FROM map_api_usage WHERE status='unknown' AND completed_at IS NULL AND request_count=1").get()?.n,1);
    n++; if(n===2)return Response.redirect('https://other.invalid/'); if(n===3)throw new Error(address);
    if(n===4) db.exec("CREATE TRIGGER fail_settle BEFORE UPDATE OF completed_at ON map_api_usage BEGIN SELECT RAISE(ABORT,'unavailable'); END");
    return Response.json({status:'ZERO_RESULTS',results:[]});
  });
  const first=await api.protectedGoogleCall(req());assert.ok(first.setCookie);
  const cookie=first.setCookie.split(';')[0];
  for(let i=0;i<3;i++) await assert.rejects(api.protectedGoogleCall(req(undefined,{cookie})),{code:i===2?'MAP_USAGE_UNAVAILABLE':'MAP_UPSTREAM'});
  g.mapEnv.GOOGLE_GEOCODING_DAILY_LIMIT=4;await assert.rejects(api.protectedGoogleCall(req()),{code:'MAP_QUOTA_LIMIT'});
  assert.equal(n,4);
  const rows=db.prepare('SELECT * FROM map_api_usage ORDER BY rowid').all();
  assert.deepEqual(rows.map(r=>r.status),['ok','failed','unknown','unknown']);
  assert.deepEqual(rows.map(r=>r.estimated_cost_micros),[5000,5000,5000,5000]);
  assert.ok(rows.every(r=>r.principal===rows[0].principal && r.request_count===1 && r.billing_status==='exposed'));
  assert.equal(rows[3].completed_at,null);assert.doesNotMatch(JSON.stringify(rows),/private test address|mock-key|__Host/);
});

test('signed guests and verified accounts use separate private scopes; cookie churn cannot change network cap',async t=>{
  const db=setup();t.after(()=>db.close());
  const a=await api.mapIdentity(req()); const cookie=a.setCookie!.split(';')[0];
  const b=await api.mapIdentity(req(undefined,{cookie,'x-account-id':'bogus','x-forwarded-for':'bogus','cf-connecting-ip':'spoof'}));
  assert.deepEqual(b,{...a,setCookie:null});
  const forged=await api.mapIdentity(req(undefined,{cookie:cookie.replace(/.$/,c=>c==='0'?'1':'0')}));
  assert.notEqual(forged.principal,a.principal);assert.equal(forged.network,a.network);
  for(const m of ['0000_ai_usage','0001_ai_usage_audit','0002_auth_sessions','0003_account_profiles','0004_history_sync_memory','0005_deletion_guards','0006_billing'])db.exec(migration(m));
  db.exec("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('account','provider','sub','test@example.invalid')");
  const token='a'.repeat(64);db.prepare('INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),'account',Date.now()+60000);
  const account=await api.mapIdentity(req(undefined,{cookie:'__Host-shike_session='+token}));
  assert.match(account.principal,/^[a-f0-9]{64}$/);assert.equal(account.network,null);assert.notEqual(account.principal,a.principal);
  await assert.rejects(api.mapIdentity(req(undefined,{cookie:'__Host-shike_session=forged'})),{code:'AUTH_REQUIRED'});
});

// Simultaneous writers on independent connections sharing a real WAL file; no mock locks or JS counter.
// The barrier starts statements only after every thread has opened its own connection.
test('D1 admission SQL serializes competing writers on every quota dimension',async()=>{
  for (const [mode,cap] of [['day',3],['minute',5],['principal',2],['network',4],['dailyPrincipal',3]] as const) {
    const dir=mkdtempSync(join(tmpdir(),'map-race-')), path=join(dir,'race.db'); const db=new DatabaseSync(path);
    const threads:Worker[]=[];
    try {
      db.exec('PRAGMA journal_mode=WAL;'+migration('0007_map_api_usage'));
      const gate=new Int32Array(new SharedArrayBuffer(4));
      const jobs=Array.from({length:12},(_,i)=>new Promise<number>((resolve,reject)=>{
        const w=new Worker(`const {workerData:d,parentPort:p}=require('node:worker_threads'); const db=new(require('node:sqlite').DatabaseSync)(d.path);
          db.exec('PRAGMA busy_timeout=10000'); db.function('unixepoch',arg=>arg==='now'?1800000000:null); p.postMessage('ready');Atomics.wait(d.gate,0,0);
          const n=db.prepare(d.sql).run(d.args).changes;
          if(d.finish&&n)db.prepare("UPDATE map_api_usage SET status='ok',billing_status='exposed',request_count=1,completed_at=started_at WHERE id=?").run(d.id);
          db.close();p.postMessage(n);`,{eval:true,workerData:{path,gate,sql:api.RESERVE_SQL,id:String(i),finish:mode==='dailyPrincipal',args:{1:String(i),2:'r'+i,3:mode==='minute'?['nearby','text','geocoding'][i%3]:'nearby',4:'sku',5:mode==='principal'||mode==='dailyPrincipal'?'same':'p'+i,6:mode==='network'?'nat':null,7:'version',8:mode==='day'?cap:99,9:mode==='minute'?cap:99,10:mode==='dailyPrincipal'?cap:99}}});
        threads.push(w);w.on('error',reject);w.on('message',v=>{if(v==='ready'){if(++ready===12){Atomics.store(gate,0,1);Atomics.notify(gate,0);}}else resolve(Number(v));});
      }));
      let ready=0;
      const accepted=(await Promise.all(jobs)).reduce((a,b)=>a+b,0);
      // The separate concurrency cap may transiently reject more than the per-day cap.
      if(mode==='dailyPrincipal')assert.ok(accepted>=2 && accepted<=cap);else assert.equal(accepted,cap,mode);
      assert.equal(db.prepare('SELECT count(*) n FROM map_api_usage').get()?.n,accepted);
    } finally {await Promise.all(threads.map(w=>w.terminate()));db.close();rmSync(dir,{recursive:true,force:true});}
  }
});

test('default SKU budgets, UTC+8 day/month reset, and expiring an unsent permit', async t=>{
  const db=setup(), clock=new DatabaseSync(':memory:');t.after(()=>{db.close();clock.close();});
  // Delegate to real SQLite date functions, substituting a controlled UTC instant for now.
  let instant='2026-12-31T15:59:50.000Z';
  db.function('date',(_now,modifier)=>clock.prepare('SELECT date(?,?) v').get(instant,modifier)!.v);
  db.function('unixepoch',arg=>{assert.equal(arg,'now');return Math.floor(Date.parse(instant)/1000);});
  db.function('strftime',(fmt,arg)=>{assert.equal(arg,'now');return clock.prepare('SELECT strftime(?,?) v').get(fmt,instant)!.v;});
  g.mapEnv.GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE=500;
  for (const [method,cap] of [['nearby',50],['text',50],['geocoding',100]] as const) {
    for(let i=0;i<cap;i++) {
      const e=await api.reserve(method,method+i,null);await api.markDispatch(e);await api.settle(e,'ok',null);
    }
    await assert.rejects(api.reserve(method,'next',null),{code:'MAP_QUOTA_LIMIT'});
  }
  instant='2026-12-31T16:00:00.000Z';
  const e=await api.reserve('nearby','next',null);
  assert.deepEqual({...db.prepare('SELECT day,month FROM map_api_usage WHERE id=?').get(e.id)},{day:'2027-01-01',month:'2027-01'});
  instant='2026-12-31T16:00:11.000Z';await assert.rejects(api.markDispatch(e),{code:'MAP_USAGE_UNAVAILABLE'});
  assert.deepEqual({...db.prepare('SELECT status,request_count FROM map_api_usage WHERE id=?').get(e.id)},{status:'unsent',request_count:0});
});

test('shared minute limit stops fetch across methods; fixed Places mask and retry budget',async t=>{
  const db=setup();t.after(()=>db.close());db.function('unixepoch',arg=>{assert.equal(arg,'now');return 1800000000;});
  g.mapEnv.GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE=2;
  const f=t.mock.method(globalThis,'fetch',async (r:Request)=>{
    assert.match(r.url,/^https:\/\/places\.googleapis\.com\/v1\/places:search(Nearby|Text)$/);
    assert.equal(r.headers.get('X-Goog-FieldMask'),'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.attributions');
    return Response.json({places:[]});
  });
  await api.protectedGoogleCall(req({method:'nearby',latitude:1,longitude:2,type:'supermarket'}));
  await api.protectedGoogleCall(req({method:'text',latitude:1,longitude:2,query:'Asian grocery'}));
  await assert.rejects(api.protectedGoogleCall(req()),{code:'MAP_QUOTA_LIMIT'});
  assert.equal(f.mock.callCount(),2);
});
