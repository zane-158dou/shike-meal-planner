import { afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { build } from 'esbuild';
import type { DietLog } from '../lib/diet-log.ts';

let sql:DatabaseSync, api:typeof import('../app/api/diet-logs/route') & typeof import('../lib/account-data-store');
let failDiet=false;
const binding={
  prepare(q:string){return {bind(...args:SQLInputValue[]){const stmt=sql.prepare(q);return {
    first:()=>stmt.get(...args)??null,
    all:()=>failDiet&&q.includes('dietary_logs')?{success:false,results:[]}:{success:true,results:stmt.all(...args)},
    run:()=>failDiet&&q.includes('dietary_log')?{success:false,meta:{changes:0}}:stmt.columns().length?{success:true,results:stmt.all(...args),meta:{}}:{success:true,results:[],meta:stmt.run(...args)},
  };}};},
  batch(stmts:{run():{success:boolean}}[]){sql.exec('BEGIN');try{const rows=stmts.map(s=>s.run());sql.exec(rows.every(r=>r.success)?'COMMIT':'ROLLBACK');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}},
};
const db=binding as unknown as D1Database;
const globalEnv=globalThis as typeof globalThis & {dietTestDB?:typeof binding};
before(async()=>{
  const bundle=await build({stdin:{contents:`export * from './app/api/diet-logs/route';export * from './lib/account-data-store';`,resolveDir:process.cwd()},platform:'node',bundle:true,format:'esm',write:false,plugins:[{name:'d1',setup(b){
    b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'worker',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const env={get DB(){return globalThis.dietTestDB}}'}));
  }}]});api=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
});
const files=readdirSync('drizzle').filter(n=>/^\d{4}_.*\.sql$/.test(n)).sort();
function migrate(from:number,to:number){for(const f of files.filter(n=>+n.slice(0,4)>=from&&+n.slice(0,4)<=to))sql.exec(readFileSync(`drizzle/${f}`,'utf8'));}
beforeEach(()=>{sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');globalEnv.dietTestDB=binding;failDiet=false;});
afterEach(()=>{delete globalEnv.dietTestDB;sql.close();});
function accounts(){for(const a of ['a','b']){
  sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(a,'issuer',a,a+'@test.com');
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(a.repeat(64)).digest('hex'),a,Date.now()+86_400_000);
}}
const date='2020-03-04',origin='https://diet.test', payload={title:'米饭',status:'consumed',source:'manual',ingredients:[{name:'大米',quantity:100,unit:'g',category:'主食杂粮'}]};
const save=(meal='午餐',id:string=randomUUID())=>({id,date,meal,expectedVersion:0,action:'save',payload});
const del=(id:string,meal='午餐',expectedVersion=1)=>({action:'delete',id,date,meal,expectedVersion});
function request(account:string,body?:unknown,query='',headers:Record<string,string>={}){
  return new Request(origin+'/api/diet-logs'+query,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',cookie:'__Host-shike_session='+account.repeat(64),'x-shike-expected-account':account,...headers},body:body?JSON.stringify(body):undefined});
}
const post=(body:unknown,a='a',headers?:Record<string,string>)=>api.POST(request(a,body,'',headers));
async function list(a='a',day=date){const r=await api.GET(request(a,undefined,'?date='+day));assert.equal(r.status,200);return ((await r.json()) as {records:DietLog[]}).records;}
async function status(r:Promise<Response>,n:number){const response=await r;assert.equal(response.status,n,await response.clone().text());return response;}

test('0009 to 0010 preserves two accounts, revisions, historical results, rowids and old sessions',async()=>{
  migrate(0,9);accounts();const historical=JSON.stringify({databaseVersion:'old',perServing:{kcal:123}});
  for(const a of ['a','b'])sql.prepare('INSERT INTO dietary_logs VALUES(?,?,?,?,?,?,?)').run(a,date,'午餐',7,JSON.stringify(payload),historical,'2020-03-04T12:00:00Z');
  const before=sql.prepare('SELECT rowid,* FROM dietary_logs ORDER BY rowid').all();migrate(10,10);
  assert.deepEqual(sql.prepare('SELECT rowid,account_id,log_date,meal,version,payload,result,updated_at FROM dietary_logs ORDER BY rowid').all(),before);
  const [a]=await list(),[b]=await list('b');assert.match(a.id!,/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);assert.notEqual(a.id,b.id);assert.deepEqual(a.result,JSON.parse(historical));
  await status(post({...save('午餐',a.id!),expectedVersion:7}),200);assert.equal((await list())[0].version,8);assert.equal((await list('b'))[0].version,7);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('legacy main-meal clients can edit and delete before a record identity is retired',async()=>{
  migrate(0,10);accounts();const legacy={...save(),id:undefined};
  await status(post(legacy),200);await status(post({...legacy,expectedVersion:1}),200);
  await status(post({...legacy,expectedVersion:1}),409);
  await status(post({action:'delete',date,meal:'午餐',expectedVersion:2}),200);
  await status(post(save()),200);await status(post({...legacy,expectedVersion:1}),400);
  assert.equal((await list())[0].version,1);
});

test('fresh migrations: independent snacks, CAS, duplicate clicks, deletion/recreation and stale replay',async()=>{
  migrate(0,10);accounts();const main=save(),s1=save('加餐'),s2=save('加餐');
  await status(post({...main,id:undefined}),200);const old=(await list())[0].id!;
  await status(post(main),409);await status(post({...s1,id:undefined}),400);
  assert.deepEqual((await Promise.all([post(s1),post(s1),post(s2)])).map(r=>r.status).sort(),[200,200,409]);
  assert.equal((await list()).length,3);assert.equal((await list('a','2020-03-05')).length,0);
  const edit={...s1,expectedVersion:1};assert.deepEqual((await Promise.all([post(edit),post(edit)])).map(r=>r.status).sort(),[200,409]);
  await status(post(del(s1.id,'加餐')),409);await status(post(del(s1.id,'加餐',2)),200);
  await status(post(s1),409);await status(post(edit),409);assert.equal((await list()).filter(r=>r.meal==='加餐')[0].id,s2.id);
  await status(post(del(old)),200);await status(post({...main,id:undefined}),409);await status(post(main),200);
  await status(post({...main,id:old,expectedVersion:1}),409);await status(post(del(old)),409);
  await status(post({...main,id:undefined,expectedVersion:1}),400);assert.equal((await list()).find(r=>r.meal==='午餐')?.id,main.id);
});

test('route: account/session/origin and body validation, export pagination and actual account erasure',async()=>{
  migrate(0,10);accounts();const main=save(),other=save(),spent=save('加餐');
  await status(post(main),200);await status(post(other,'b'),200);await status(post({...main,expectedVersion:1},'b'),409);await status(post(del(main.id),'b'),409);
  await status(post({...save(),account_id:'b'}),400);await status(post(main,'z'),401);await status(post(main,'a',{'x-shike-expected-account':'b'}),401);
  await status(post(main,'a',{origin:'https://elsewhere.test'}),403);await status(post({...main,padding:'x'.repeat(33000)}),413);
  await status(api.GET(request('a',undefined,'?date=2020-02-30')),400);
  for(const s of [spent,save('加餐'),save('加餐')])await status(post(s),200);await status(post(del(spent.id,'加餐')),200);
  const rows:Record<string,unknown>[]=[];let cursor:string|null=null;
  do{const page=await api.exportPage(db,'a',cursor);if(page.table==='dietary_logs')rows.push(...page.rows);cursor=page.next;}while(cursor);
  assert.equal(rows.length,3);assert.deepEqual(new Set(rows.map(r=>r.id)),new Set((await list()).map(r=>r.id)));assert.deepEqual(rows[0].payload,payload);assert.deepEqual(rows[0].result,(await list()).find(r=>r.id===rows[0].id)?.result);
  await api.eraseLocal(db,'a',{issuer:'issuer',subject:'a',email:'a@test.com'});assert.equal(sql.prepare('SELECT count(*) n FROM dietary_log_tombstones').get()?.n,0);assert.equal(sql.prepare('SELECT count(*) n FROM dietary_logs').get()?.n,1);assert.equal((await list('b'))[0].id,other.id);await status(api.GET(request('a',undefined,'?date='+date)),401);
});

test('route: local today uses signed offset; UTC fallback and offset bounds',async(t)=>{
  migrate(0,10);accounts();t.mock.method(Date,'now',()=>Date.parse('2020-03-04T11:00:00Z'));
  const snack=save('加餐');await status(post({...snack,date:'2020-03-05',timezoneOffsetMinutes:-840}),200);
  await status(post({...save('加餐'),date:'2020-03-05'}),400);await status(post({...save('加餐'),timezoneOffsetMinutes:720}),400);
  await status(post({...save('加餐'),date:'2020-03-03',timezoneOffsetMinutes:720}),200);
  for(const offset of [-841,721,1.5])await status(post({...save('加餐'),timezoneOffsetMinutes:offset}),400);
});

test('D1 rejected and unsuccessful writes, reads, and failed delete transactions are not CAS conflicts',async()=>{
  migrate(0,10);accounts();const meal=save();await status(post(meal),200);failDiet=true;
  await status(post({...meal,expectedVersion:1}),503);await status(post(del(meal.id)),503);await status(api.GET(request('a',undefined,'?date='+date)),503);failDiet=false;
  sql.exec("CREATE TRIGGER reject_delete BEFORE DELETE ON dietary_logs BEGIN SELECT RAISE(ABORT,'internal-test-secret'); END");
  const r=await status(post(del(meal.id)),503);assert.doesNotMatch(await r.text(),/internal-test-secret/);assert.equal((await list()).length,1);assert.equal(sql.prepare('SELECT count(*) n FROM dietary_log_tombstones').get()?.n,0);
});
