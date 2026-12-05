import { test,before,beforeEach,afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync,type SQLInputValue } from 'node:sqlite';
import { createHash,randomUUID } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { weeklyDigest } from '../lib/weekly-proof.ts';

let sql:DatabaseSync,api:typeof import('../app/api/history/route') & typeof import('../lib/history-store');
let beforeBatch:(()=>void)|undefined;
const DB={prepare(q:string){return {bind(...params:SQLInputValue[]){const stmt=sql.prepare(q);return {
  first:()=>stmt.get(...params)??null,all:()=>({results:stmt.all(...params),success:true}),run:()=>/^SELECT\b/i.test(q)?{results:stmt.all(...params),success:true}:{success:true,results:[],meta:stmt.run(...params)}};}};},
  batch(stmts:{run():unknown}[]){beforeBatch?.();beforeBatch=undefined;sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const g=globalThis as typeof globalThis & {historyDB?:typeof DB};
before(async()=>{const r=await build({stdin:{contents:`export * from './lib/history-store'; export * from './app/api/history/route'`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'db',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'d1'}));b.onLoad({filter:/.*/,namespace:'d1'},()=>({contents:'export const env={get DB(){return globalThis.historyDB}}'}));}}]});api=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'));});
beforeEach(()=>{sql=new DatabaseSync(':memory:');g.historyDB=DB;const migrations=new URL('../drizzle/',import.meta.url);for(const name of readdirSync(migrations).filter(n=>/^\d{4}_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(name,migrations),'utf8'));
  for(const a of ['a','b']){sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(a,'issuer',a,a+'@example.com');sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(a.repeat(64)).digest('hex'),a,Date.now()+60000);}});
afterEach(()=>{sql.close();delete g.historyDB;beforeBatch=undefined;});
const id=randomUUID(),origin='https://history.test';
const preferences={people:2,days:1,meals:['午餐'],avoid:[],diet:'balanced',maxMinutes:30,budget:20};
const recipe={id:'r',title:'番茄',description:'炒番茄',servings:1,minutes:10,tags:[],ingredients:[{name:'番茄',unit:'g',quantity:100,category:'蔬菜水果'}],steps:['翻炒番茄'],tone:'green',emoji:'🍅'};
const snapshot={preferences,slots:[{id:'s',day:0,meal:'午餐',recipe}],startDate:'2026-02-15',checked:['forged'],extras:[],method:'local',mode:'ordinary',shopping:[{name:'forged'}]};
const save={action:'save',title:'First plan',id,expectedVersion:0,snapshot};
function req(a:string,body?:unknown,query='',headers:Record<string,string>={}){return new Request(origin+'/api/history'+query,{method:body?'POST':'GET',headers:{cookie:'__Host-shike_session='+a.repeat(64),'content-type':'application/json',origin,'x-shike-expected-account':a,...headers},body:body?JSON.stringify(body):undefined});}
const post=(body:unknown,a='a')=>api.POST(req(a,body));const get=(q:string,a='a')=>api.GET(req(a,undefined,q));
type Wire={version:number;items:{id:string;version:number;payload:unknown;days:number;dishTitles:string[];nutritionKcal:number|null}[];snapshot:typeof snapshot & {weeklyReport?:unknown;model?:string;usageId?:string;provenance:string;shopping:{quantity:number}[]};nextCursor:string};
async function ok(r:Promise<Response>){const res=await r;assert.equal(res.status,200,await res.clone().text());return res.json() as Promise<Wire>;}

test('snapshots, atomic CAS/replay, immutable original, rollback, copy and cascading delete',async()=>{
  assert.deepEqual(await Promise.all([ok(post(save)),ok(post(save))]),[{id,version:1},{id,version:1}]);
  const first=await ok(get('?id='+id));assert.deepEqual(first.snapshot.checked,[]);assert.equal(first.snapshot.shopping[0].quantity,200);
  const rename={action:'rename',id,expectedVersion:1,title:'Next'},star={action:'star',id,expectedVersion:1,starred:true};
  const statuses=await Promise.all([post(rename),post(star)]);assert.deepEqual(statuses.map(r=>r.status).sort(),[200,409]);
  const winner=statuses[0].ok?rename:star;assert.deepEqual(await ok(post(winner)),{id,version:2});assert.deepEqual(await ok(get('?id='+id+'&version=1')),first);
  sql.exec("CREATE TRIGGER fail BEFORE INSERT ON meal_versions BEGIN SELECT RAISE(ABORT,'fail'); END;");assert.equal((await post({...save,expectedVersion:2})).ok,false);assert.equal((await ok(get(''))).items[0].version,2);sql.exec('DROP TRIGGER fail');
  const newId=randomUUID(),copy={action:'copy',id,newId};await ok(post(copy));const copied=await ok(get('?id='+newId));assert.equal(copied.snapshot.provenance,'copied');assert.equal(copied.snapshot.method,'manual');
  assert.equal((await post({action:'delete',id,expectedVersion:1})).status,409);await ok(post({action:'delete',id,expectedVersion:2}));assert.equal((await get('?id='+id+'&version=1')).status,404);await ok(post(copy));
});
test('strict account/origin boundary, quantities, exact coverage, nutrition/usage ownership and racing dietary changes',async()=>{
  assert.equal((await api.POST(req('a',save,'',{origin:''}))).status,403);assert.equal((await api.POST(req('a',save,'',{'x-shike-expected-account':'b'}))).status,401);
  for(const change of [{preferences:{...preferences,days:2}},{slots:[...snapshot.slots,...snapshot.slots]},{extras:[{...recipe.ingredients[0],quantity:0,id:'bad',recipes:[]}]},{nutritionSnapshotId:randomUUID()},{startDate:'2026-02-30'}])assert.equal((await post({...save,snapshot:{...snapshot,...change}})).status,400);
  const usageId=randomUUID();sql.prepare("INSERT INTO ai_usage(id,account_id,plan_id,day,started_at,model,status,total_tokens) VALUES(?,?,?,'d','t','ledger-model','ok',NULL)").run(usageId,'b',id);
  const ai={...save,snapshot:{...snapshot,usageId,method:'ai',model:'fake'}};assert.equal((await post(ai)).status,400);await ok(post(ai,'b'));assert.equal((await ok(get('?id='+id,'b'))).snapshot.model,'ledger-model');assert.equal((await get('?id='+id)).status,404);
  assert.equal((await ok(get('?id='+id,'b'))).snapshot.usageId,usageId);
  const external=randomUUID();await ok(post({...save,id:external,snapshot:{...snapshot,method:'ai',model:'  byok/test-model  '}}));const byok=(await ok(get('?id='+external))).snapshot;assert.equal(byok.model,'byok/test-model');assert.equal(byok.provenance,'unverified');assert.equal(byok.usageId,undefined);
  const changed=()=>sql.prepare('INSERT INTO account_profiles(account_id,dietary,updated_at) VALUES(?,?,?)').run('a',JSON.stringify({defaults:preferences,hard:{allergies:['番茄'],exclusions:[],lactoseFree:false,dietaryPattern:'omnivore'},soft:{}}),'now');beforeBatch=changed;
  assert.equal((await post(save)).status,409);assert.equal((await post(save)).status,422);assert.equal((await get('?id='+id)).status,404);
});
test('portable favorites, tied ordering/cursor, filters, import idempotence',async()=>{
  const fav={action:'favorite',id,kind:'combo',title:'Portable',payload:{slots:snapshot.slots}};await ok(post(fav));await ok(post(fav));assert.deepEqual((await ok(get('?favorites=1'))).items[0].payload,fav.payload);assert.deepEqual((await ok(get('?favorites=1','b'))).items,[]);
  assert.equal((await post({...fav,title:'collision'})).status,409);await ok(post({action:'unfavorite',id}));
  await api.saveHistory('a',id,'imported',0,snapshot);await api.saveHistory('a',id,'imported',0,snapshot);assert.equal((await ok(get('?id='+id))).snapshot.provenance,'imported');
  for(let i=0;i<23;i++)await ok(post({...save,id:randomUUID()}));sql.exec("UPDATE meal_history SET created_at='2026-01-01T00:00:00.000Z'");const q='?q=first&method=local&mode=ordinary';const p1=await ok(get(q));const p2=await ok(get(q+'&cursor='+encodeURIComponent(p1.nextCursor)));assert.equal(p1.items.length,20);assert.equal(p2.items.length,3);assert.equal(p2.nextCursor,null);assert.equal(new Set([...p1.items,...p2.items].map(x=>x.id)).size,23);assert.equal((await get('?cursor=bad')).status,400);
});
test('fitness: owned snapshot references, effective Fit restrictions and independently recalculated report',async()=>{
  const nutritionSnapshotId=randomUUID(),target={kcal:300,protein:15,carbs:30,fat:10};
  const fitnessPlan={bmr:1500,averageTdee:2000,restTdee:1800,trainingTdee:2200,rest:target,training:target,periodSupport:false,days:[{day:0,date:snapshot.startDate,training:false,target,meals:[{meal:'午餐',target}]}]};
  const reports={r:{after:{kcal:99999},ingredients:[{originalName:'番茄',unit:'g',quantity:100,originalQuantity:80}]}};
  const body={...save,snapshot:{...snapshot,method:'fitness',mode:'fitness',fitnessPlan,reports,nutritionSnapshotId}};
  const ins=sql.prepare('INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result) VALUES(?,?,?,?,?,?)');
  ins.run(nutritionSnapshotId,'a','now','v1',JSON.stringify({exclusions:['牛肉']}),'{}');
  assert.equal((await post(body,'b')).status,400);await ok(post(body));
  const got=await (await get('?id='+id)).json() as {snapshot:{reports:{r:{after:{kcal:number};ingredients:{originalQuantity:number}[]}};dietarySnapshot:{hard:{exclusions:string[]}}}};
  assert.deepEqual(got.snapshot.dietarySnapshot.hard.exclusions,['牛肉']);assert.notEqual(got.snapshot.reports.r.after.kcal,99999);assert.equal(got.snapshot.reports.r.ingredients[0].originalQuantity,80);
  assert.equal((await ok(get(''))).items[0].nutritionKcal,Math.round(got.snapshot.reports.r.after.kcal));
  ins.run(randomUUID(),'a','now','v1',JSON.stringify({allergies:['番茄']}),'{}');assert.equal((await post({...body,expectedVersion:1})).status,422);
});
test('delete atomically reserves only existing IDs and stale creates cannot resurrect them',async()=>{
  const del={action:'delete',id,expectedVersion:1};const count=()=>sql.prepare('SELECT count(*) n FROM meal_tombstones').get()!.n;
  await ok(post(del));assert.equal(count(),0);await ok(post(save));assert.equal((await post({...del,expectedVersion:2})).status,409);assert.equal(count(),0);
  sql.exec("CREATE TRIGGER fail_marker BEFORE INSERT ON meal_tombstones BEGIN SELECT RAISE(ABORT,'fail'); END;");assert.equal((await post(del)).ok,false);assert.equal((await ok(get('?id='+id))).version,1);assert.equal(count(),0);sql.exec('DROP TRIGGER fail_marker');
  await ok(post(del));await ok(post(del));assert.equal(count(),1);assert.equal((await post(save)).status,409);assert.equal((await get('?id='+id)).status,404);
  await ok(post(save,'b'));const another=randomUUID();await ok(post({...save,id:another}));assert.equal((await post({action:'copy',id:another,newId:id})).status,409);
  // Simulate a competing transaction acquiring the durable marker after the initial read.
  const race=randomUUID();beforeBatch=()=>{sql.prepare('INSERT INTO meal_tombstones VALUES(?,?,?)').run('a',race,new Date().toISOString());};assert.equal((await post({...save,id:race})).status,409);assert.equal((await get('?id='+race)).status,404);
  sql.prepare('DELETE FROM auth_accounts WHERE id=?').run('a');assert.equal(count(),0);
});
test('summaries project only the current version, at most three slot titles, and no snapshot body',async()=>{
  await ok(post(save));const slots=Array.from({length:4},(_,day)=>({...snapshot.slots[0],day,id:`s${day}`,recipe:{...recipe,title:`菜${day}`}}));
  await ok(post({...save,expectedVersion:1,snapshot:{...snapshot,preferences:{...preferences,days:4},slots}}));const item=(await ok(get(''))).items[0];assert.equal(item.days,4);assert.deepEqual(item.dishTitles,['菜0','菜1','菜2']);assert.equal(item.nutritionKcal,null);assert.equal('snapshot' in item,false);
});

test('weekly history accepts only matching server-issued report for this account, readable after expiry',async()=>{
  const p={...preferences,days:7,people:1}, target={kcal:300,protein:15,carbs:30,fat:10};
  const days=Array.from({length:7},(_,day)=>({day,date:`2026-02-${15+day}`,training:false,target,meals:[{meal:'午餐',target}]}));
  const f={bmr:1500,averageTdee:2000,restTdee:2000,trainingTdee:2000,rest:target,training:target,days,periodSupport:false};
  const s=days.map(({day})=>({id:`s${day}`,day,meal:'午餐',recipe:{...recipe,id:`r${day}`}}));
  const report={algorithmVersion:'fixture-v1',optimized:{objective:0.35}};
  const body={...snapshot,preferences:p,slots:s,mode:'fitness',method:'fitness',fitnessPlan:f,weeklyReport:report};
  const digest=await weeklyDigest(p,s,f,report);
  sql.prepare("INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,finished_at,status,report_digest) VALUES(?,?,7,1,3,2,'ok',?)").run('a',randomUUID(),digest);
  sql.exec("UPDATE auth_accounts SET membership='plus' WHERE id='a'");
  beforeBatch=()=>sql.exec("UPDATE auth_accounts SET membership='free' WHERE id='a'");
  assert.equal((await post({...save,snapshot:body})).status,403);assert.equal((await get('?id='+id)).status,404);
  sql.exec("UPDATE auth_accounts SET membership='plus' WHERE id='a'");
  await ok(post({...save,snapshot:body}));
  sql.exec("UPDATE auth_accounts SET membership='free' WHERE id='a'");
  // Read/save checkmarks do not require an active subscription or a second compute reservation.
  assert.deepEqual((await ok(get('?id='+id))).snapshot.weeklyReport,report);
  await ok(post({...save,expectedVersion:1,snapshot:{...body,checked:[]}}));
  assert.equal((await post({...save,snapshot:body},'b')).status,422);
  for(const change of [{weeklyReport:{...report,optimized:{objective:0}}},{slots:s.map(v=>({...v,recipe:{...v.recipe,ingredients:[{...v.recipe.ingredients[0],quantity:75}]}}))}]){
    const r=await post({...save,expectedVersion:2,snapshot:{...body,...change}});assert.equal(r.status,422);assert.match(await r.text(),/"code":"STALE_WEEKLY_REPORT"/);
  }
  const modified={...body,weeklyReport:undefined,slots:s.map(v=>({...v,recipe:{...v.recipe,ingredients:[{...v.recipe.ingredients[0],quantity:75}]}}))};
  await ok(post({...save,expectedVersion:2,snapshot:modified}));assert.equal((await ok(get('?id='+id))).snapshot.weeklyReport,undefined);
});

test('reuse preview reports menu and optional extra conflicts separately, without a write',async()=>{
  const m={action:'checkReuse',id,preferences:{...preferences,avoid:['番茄']},slots:snapshot.slots,extras:[recipe.ingredients[0]]};
  const response=await post(m);assert.equal(response.status,200);const data=await response.json() as {menu:string[];extras:string[]};
  for(const list of [data.menu,data.extras])assert.match(list.join(''),/番茄.*限制/);
  assert.equal((await ok(get(''))).items.length,0);assert.equal(sql.prepare('SELECT count(*) n FROM ai_usage').get()?.n,0);
});
test('reuse copies, date validation, scaled convertible units, separate packs and repeat-safe extras',async()=>{
  const r=await build({entryPoints:['components/history-client.ts'],bundle:true,write:false,platform:'node',format:'esm'});
  const {shoppingImport,reuseSnapshot}=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64')) as typeof import('../components/history-client');
  const e=(unit:string,quantity:number)=>({id:'custom-'+unit,unit,name:'番茄',quantity,category:'蔬菜水果',recipes:['手动添加']});
  const s={...snapshot,extras:[e('kg',1),e('袋',2)],checked:['custom-袋']} as unknown as import('../components/history-client').Snapshot;
  const frozen=JSON.stringify(s),opts={date:'2028-02-29',keepExtras:false,resetChecks:true,keepWeekly:false};const copy=reuseSnapshot(s,opts);
  assert.deepEqual(copy.checked,[]);assert.deepEqual(copy.extras,[]);assert.equal(copy.startDate,opts.date);assert.throws(()=>reuseSnapshot(s,{...opts,date:'2026-02-29'}));
  const record={id,title:'菜单',version:2,snapshot:s},first=shoppingImport(record,[e('g',100)],[e('斤',1)]);
  assert.deepEqual(first.after.map(i=>[i.unit,i.quantity]),[['g',1800],['袋',2]]);assert.equal(first.after[0].id,'custom-g');
  const again=shoppingImport(record,[e('g',100)],first.next);assert.deepEqual(again.next,first.next);assert.deepEqual(again.after,first.after);assert.equal(JSON.stringify(s),frozen);
});
