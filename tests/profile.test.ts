import assert from 'node:assert/strict';
import { before, beforeEach, afterEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import type { ProfileData } from '../lib/profile-types';

let sql:DatabaseSync;
const migration = (name:string) => readFileSync(new URL(`../drizzle/${name}.sql`,import.meta.url),'utf8');
const DB = {
  prepare(q:string) { return { bind(...args:SQLInputValue[]) { const stmt = sql.prepare(q); return {
    first: () => stmt.get(...args) ?? null,
    run: () => /^SELECT/i.test(q) ? {success:true,results:stmt.all(...args)} : {success:true,results:[],meta:stmt.run(...args)},
  }; } }; },
  batch(stmts:{run():unknown}[]) {
    sql.exec('BEGIN'); try { const r=stmts.map(s=>s.run()); sql.exec('COMMIT'); return r; } catch(e) { sql.exec('ROLLBACK'); throw e; }
  },
};
const g = globalThis as typeof globalThis & { profileEnv?:{DB:typeof DB} };
let api:typeof import('../app/api/profile/route') & typeof import('../lib/profile-store');
before(async () => {
  const b = await build({stdin:{resolveDir:process.cwd(),contents:`export * from './app/api/profile/route'; export * from './lib/profile-store';`},
    bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'d1',setup(b){
      b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'d1'}));
      b.onLoad({filter:/.*/,namespace:'d1'},()=>({contents:'export const env={get DB(){return globalThis.profileEnv.DB}}'}));
    }}]});
  api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));
});
const token=(id:string)=>id.repeat(64);
const journal=JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json',import.meta.url),'utf8')) as {entries:{idx:number;tag:string}[]};
const migrations=journal.entries.filter(e=>e.idx<=18);
beforeEach(()=>{
  g.profileEnv={DB}; sql=new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  for(const {tag} of migrations)sql.exec(migration(tag));
  for(const id of ['a','b']) {
    sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(id,'provider',id,id+'@test.local');
    sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(token(id)).digest('hex'),id,Date.now()+60_000);
  }
});
afterEach(()=>{sql.close();delete g.profileEnv;});
const origin='https://shike.test', url=origin+'/api/profile?accountId=b';
function req(id:string,method:string,body?:string,extra:Record<string,string>={}) {
  return new Request(url,{method,headers:{cookie:id?'__Host-shike_session='+token(id):'','x-account-id':'b',origin,'content-type':'application/json',...extra},body});
}
const get=(id:string)=>api.GET(req(id,'GET'));
const put=(id:string,p:unknown,extra?:Record<string,string>)=>api.PUT(req(id,'PUT',JSON.stringify(p),extra));
async function data(r:Response):Promise<ProfileData> { assert.equal(r.status,200); return r.json() as Promise<ProfileData>; }
const empty={nickname:'',mapMode:null,dietary:null,fitness:null,updatedAt:null,current:null,history:[]};
const dietary={defaults:{people:2,days:3,meals:['午餐'],diet:'balanced',avoid:[],maxMinutes:30,budget:20},
  hard:{allergies:['虾'],exclusions:[],dietaryPattern:'omnivore',lactoseFree:false},
  soft:{liked:[],disliked:[],pantry:[],cuisines:[],equipment:[],methods:[],flavors:[],skill:''}};
const fitness={age:35,heightCm:173,weightKg:70,sex:'male',activity:'light',goal:'maintain',trainingDays:[2,4],
  trainingCalories:300,startDate:'2026-01-01',periodSupport:false,confirmed:true,exclusions:['花生']};

test('profile API accepts omitted uniform calories for rest/auto, preserving auto on edits',async()=>{
  const base={...fitness,trainingCalories:undefined};
  assert.equal((await put('a',{fitness:base})).status,400);
  assert.equal((await data(await put('a',{fitness:{...base,trainingDays:[]}}))).fitness?.trainingCalories,0);
  const saved=(await data(await put('a',{fitness:{...base,trainingDays:[2],sessions:[{weekday:2,sport:'strength',minutes:30}]}}))).fitness!;
  assert.equal(saved.sessions?.[0].activeKcal,92);
  const edited=(await data(await put('a',{fitness:{...saved,weightKg:80}}))).fitness!;
  assert.equal(edited.sessions?.[0].mode,'auto');assert.equal(edited.sessions?.[0].activeKcal,105);
});
test('0003 preserves old accounts/sessions; new profile is empty; no identity from URL, headers or payload',async()=>{
  assert.equal((await get('')).status,401); assert.equal((await put('',{nickname:'x'})).status,401);
  assert.deepEqual(await data(await get('a')),empty);
  assert.equal((await put('a',{accountId:'b',nickname:'spoof'})).status,400);
  await Promise.all([put('a',{nickname:'A'}),put('a',{dietary}),put('a',{fitness})].map(async r=>data(await r)));
  const a=await data(await get('a')); assert.equal(a.nickname,'A'); assert.deepEqual(a.dietary,dietary);assert.deepEqual(a.fitness,fitness);
  assert.deepEqual(await api.getDietaryForAccount('a'),dietary);assert.equal(await api.getDietaryForAccount('b'),null);
  assert.deepEqual(await data(await get('b')),empty); assert.equal(await api.getNutritionSnapshotForAccount('b',a.current!.id),null);
});

test('dedupe canonical inputs even when interleaved; immutable links outlive latest-20 window',async()=>{
  const first=(await data(await put('a',{fitness}))).current!;
  assert.equal(first.result.bmr,1611);assert.ok(first.formulaVersion);assert.equal(first.result.days.length,7);
  for(const p of await Promise.all(Array.from({length:5},()=>put('a',{fitness:{...fitness,trainingDays:[4,2]}})))) {
    const d=await data(p);assert.deepEqual(d.history,[first]);
  }
  for(let i=1;i<=21;i++) await data(await put('a',{fitness:{...fitness,weightKg:70+i}}));
  const d=await data(await get('a'));assert.deepEqual(d.history.map(s=>s.input.weightKg),Array.from({length:20},(_,i)=>91-i));
  assert.deepEqual(d.current,d.history[0]);assert.deepEqual(await api.getNutritionSnapshotForAccount('a',first.id),first);
  sql.exec("CREATE TRIGGER fail_snapshot BEFORE INSERT ON nutrition_snapshots BEGIN SELECT RAISE(ABORT,'test'); END;");
  assert.equal((await put('a',{nickname:'rollback',fitness})).status,503);assert.deepEqual(await data(await get('a')),d);
});

test('stale profile changes cannot overwrite another device or append a snapshot',async()=>{
  const header='X-Shike-Profile-Version';const a=await data(await put('a',{fitness},{[header]:'empty'}));
  const b=await data(await put('a',{nickname:'second device'},{[header]:a.updatedAt!}));
  assert.notEqual(b.updatedAt,a.updatedAt);assert.equal((await put('a',{fitness:{...fitness,weightKg:75}},{[header]:a.updatedAt!})).status,409);
  assert.deepEqual(await data(await get('a')),b);
});

test('strict same-origin JSON, byte limit, engine gates, all nested keys and bounds',async()=>{
  assert.equal((await api.PUT(new Request(url,{method:'PUT',headers:{cookie:'__Host-shike_session='+token('a')}}))).status,403);
  assert.equal((await put('a',{}, {origin:'https://evil.test'})).status,403);
  assert.equal((await put('a',{}, {'sec-fetch-site':'same-site'})).status,403);
  assert.equal((await put('a',{}, {'content-type':'text/application/json'})).status,415);
  assert.equal((await api.PUT(req('a','PUT','{'))).status,400);
  assert.equal((await put('a',{nickname:'食'.repeat(11_000)})).status,413);
  for(const patch of [{},[],{current:{}},{nickname:'x'.repeat(41)},{fitness:null},
    ...[{age:18},{confirmed:false},{weightKg:300},{trainingCalories:-1},{bmr:1600},{dietaryPattern:'bogus'},
      {sessions:[{weekday:2,sport:'running',minutes:10,activeKcal:60,kcal:60}]},{exclusions:['x'.repeat(41)]}].map(p=>({fitness:{...fitness,...p}})),
    ...[{defaults:{...dietary.defaults,people:9}},{defaults:{...dietary.defaults,bmr:123}},{hard:{}},
      {hard:{...dietary.hard,allergies:Array(21).fill('x')}},{hard:{...dietary.hard,id:'fake'}},
      {soft:{...dietary.soft,pantry:['']}},{soft:{...dietary.soft,liked:Array(21).fill('x')}},{soft:{...dietary.soft,result:{}}}].map(p=>({dietary:{...dietary,...p}}))]) {
    assert.equal((await put('a',patch)).status,400,JSON.stringify(patch));
  }
  assert.deepEqual(await data(await get('a')),empty);
});

test('defaults create a complete dietary profile for absent and null dietary rows',async()=>{
  await data(await put('b',{nickname:'B',fitness}));
  for (const id of ['a','b']) {
    const p=await data(await put(id,{defaults:dietary.defaults,softPatch:{liked:['梨']}}));
    assert.deepEqual(p.dietary,{...dietary,hard:{...dietary.hard,allergies:[]},soft:{...dietary.soft,liked:['梨']}});
    assert.equal(p.nickname,id==='a'?'':'B'); assert.equal(p.history.length,id==='a'?0:1);
  }
});

test('concurrent defaults saves merge only the supplied soft keys against the live row',async()=>{
  const saved=await data(await put('a',{nickname:'A',fitness,dietary:{...dietary,soft:{...dietary.soft,pantry:['米']}}}));
  const defaults={...dietary.defaults,people:3};
  await Promise.all([{liked:['梨']},{cuisines:['粤菜']},{skill:'入门'},{}].map(async softPatch=>data(await put('a',{defaults,softPatch}))));
  const final=await data(await put('a',{defaults}));
  assert.deepEqual(final.dietary,{...dietary,defaults,soft:{...saved.dietary!.soft,liked:['梨'],cuisines:['粤菜'],skill:'入门'}});
  assert.equal(final.nickname,'A');assert.deepEqual(final.history,saved.history);
  for(const body of [{softPatch:{}},{defaults,fitness},{defaults,dietary},{defaults,nickname:'X'},{defaults,softPatch:{allergies:[]}},
    {defaults,softPatch:{skill:null}},{defaults,softPatch:{pantry:Array(21).fill('米')}},{defaults:{...defaults,days:8}}]) {
    assert.equal((await put('a',body)).status,400);
  }
  assert.deepEqual(await data(await get('a')),final);
});

test('expected-account header guards stale tabs but cannot establish identity',async()=>{
  const headers={'X-Shike-Expected-Account':'a'};
  for(const id of ['b','']) for(const r of [await api.GET(req(id,'GET',undefined,headers)),await put(id,{nickname:'stale'},headers)]) {
    assert.equal(r.status,401);assert.equal(((await r.json()) as {code:string}).code,'AUTH_REQUIRED');
  }
  assert.deepEqual(await data(await get('b')),empty);assert.deepEqual(await data(await get('a')),empty);
  const p=await data(await put('a',{nickname:'valid'},headers));assert.equal(p.nickname,'valid');
  assert.deepEqual(await data(await api.GET(req('a','GET',undefined,headers))),p);
});

test('map-mode opt-in is enum-only, versioned and scoped to the authenticated session',async()=>{
  const headers={'X-Shike-Expected-Account':'a','X-Shike-Profile-Version':'empty'};
  assert.equal((await put('a',{mapMode:'google'})).status,401);
  assert.equal((await put('a',{mapMode:'google'},{'X-Shike-Expected-Account':'a'})).status,409);
  for(const patch of [{mapMode:'Google Maps'},{mapMode:null},{mapMode:{provider:'amap'}},
    ...['lng','lat','country','address','source','gps','resolvedProvider','accountId','nickname'].map(key=>({mapMode:'auto',[key]:'private'}))]) {
    assert.equal((await put('a',patch,headers)).status,400);
  }
  assert.equal((await put('b',{mapMode:'amap'},headers)).status,401);
  for(const mode of ['auto','amap','google']){
    const a=await data(await put('a',{mapMode:mode},headers));assert.equal(a.mapMode,mode);
    assert.equal((await put('a',{mapMode:'auto'},headers)).status,409);headers['X-Shike-Profile-Version']=a.updatedAt!;
  }
  assert.equal((await data(await put('a',{nickname:'Alice'}))).mapMode,'google');
  assert.deepEqual(await data(await get('b')),empty);
  sql.prepare('DELETE FROM auth_sessions WHERE account_id=?').run('a');
  assert.equal((await get('a')).status,401);assert.equal((await put('a',{mapMode:'amap'},headers)).status,401);
});

test('live date-free defaults: guarded update/delete, consent, cross-device reload and immutable journal',async()=>{
  const first=await data(await put('a',{nickname:'A',dietary,fitness}));
  const {startDate,periodSupport,...input}=fitness;void startDate;void periodSupport;
  const change={fitnessDefaults:{input:{...input,trainingDays:[1,2],sessions:[{weekday:1,sport:'strength',minutes:30,mode:'auto'},{weekday:2,sport:'strength',minutes:30,mode:'manual',manualKcal:211}]},sensitiveConsent:false}};
  const headers={'X-Shike-Profile-Version':first.updatedAt!,'X-Shike-Expected-Account':'a'};
  assert.equal((await put('a',change)).status,401);assert.equal((await put('a',change,{'X-Shike-Expected-Account':'a'})).status,409);
  for(const extra of [{startDate:'2025-01-01'},{periodSupport:true},{weightKg:999},{note:'test'}])assert.equal((await put('a',{fitnessDefaults:{...change.fitnessDefaults,input:{...change.fitnessDefaults.input,...extra}}},headers)).status,400);
  const saved=await data(await put('a',change,headers));assert.deepEqual(saved.history,first.history);
  assert.equal(saved.fitnessDefaults?.input.sessions?.[1].activeKcal,211);
  assert.ok(!('periodSupport' in saved.fitnessDefaults!.input)&&!('startDate' in saved.fitnessDefaults!.input));
  assert.deepEqual(await data(await get('a')),saved);assert.deepEqual(await data(await get('b')),empty);
  assert.equal((await put('b',change,headers)).status,401);assert.equal((await put('a',{fitnessDefaults:null},headers)).status,409);
  headers['X-Shike-Profile-Version']=saved.updatedAt!;
  const opted=await data(await put('a',{fitnessDefaults:{input:{...change.fitnessDefaults.input,periodSupport:true},sensitiveConsent:true}},headers));assert.equal(opted.fitnessDefaults?.input.periodSupport,true);
  headers['X-Shike-Profile-Version']=opted.updatedAt!;
  const deleted=await data(await put('a',{fitnessDefaults:null},headers));assert.equal(deleted.fitness,null);assert.equal(deleted.fitnessDefaults,undefined);
  assert.deepEqual(deleted.history,first.history);assert.deepEqual(deleted.dietary,dietary);assert.equal(deleted.nickname,'A');
  assert.equal(await api.getSavedFitnessConstraints('a'),null);assert.equal((await data(await get('a'))).fitness,null);
});

test('0017 → 0018 preserves legacy input/history and actual logs; live constraints stop at deletion',async()=>{
  sql.close();sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
  assert.equal(migrations.at(-1)?.tag,'0018_fitness_defaults');
  for(const {idx,tag} of migrations)if(idx<18)sql.exec(migration(tag));
  sql.exec(`INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('a','fixture','a','a@test.local'),('b','fixture','b','b@test.local');
    INSERT INTO account_profiles(account_id,nickname,updated_at) VALUES('a','Legacy','2025-01-01T00:00:00.000Z');
    INSERT INTO dietary_logs(account_id,id,log_date,meal,version,payload,result,updated_at) VALUES('a','actual','2026-01-01','晚餐',1,'{}','{}','v17');`);
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(token('a')).digest('hex'),'a',Date.now()+60_000);
  const snap=sql.prepare('INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result) VALUES(?,?,?,?,?,?)');
  for(const [id,weightKg] of [['older',65],['latest',72]])snap.run(id,'a','v17','legacy',JSON.stringify({...fitness,weightKg}),'{}');
  const retained=()=>['nutrition_snapshots','dietary_logs','auth_sessions'].map(t=>sql.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
  const before=retained();sql.exec(migration(migrations.at(-1)!.tag));
  const legacy=await data(await get('a'));assert.equal(legacy.fitness?.weightKg,72);assert.equal(legacy.fitnessDefaults,undefined);
  assert.deepEqual((await api.getSavedFitnessConstraints('a'))?.exclusions,['花生']);assert.equal(await api.getSavedFitnessConstraints('b'),null);
  const {startDate,periodSupport,...body}=fitness;void startDate;void periodSupport;
  const headers={'X-Shike-Expected-Account':'a','X-Shike-Profile-Version':legacy.updatedAt!};
  const saved=await data(await put('a',{fitnessDefaults:{input:{...body,exclusions:['虾']},sensitiveConsent:false}},headers));
  assert.deepEqual((await api.getSavedFitnessConstraints('a'))?.exclusions,['虾']);assert.equal((await put('a',{fitnessDefaults:null},headers)).status,409);
  const cleared=await data(await put('a',{fitnessDefaults:null},{...headers,'X-Shike-Profile-Version':saved.updatedAt!}));
  assert.equal(cleared.fitness,null);assert.equal(cleared.nickname,'Legacy');assert.equal(await api.getSavedFitnessConstraints('a'),null);assert.deepEqual(cleared.history,legacy.history);
  assert.deepEqual(retained(),before);assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.throws(()=>sql.exec("INSERT INTO account_profiles(account_id,updated_at) VALUES('unknown','v18')"),/FOREIGN KEY/);
});
