import {before,beforeEach,afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {previewGuest} from '../lib/account-data-guest.ts';
import {buildRecipeExport} from '../lib/recipe-export.ts';
import {RECIPES} from '../lib/meal-engine.ts';
let sql:DatabaseSync,api:typeof import('../app/api/account-data/route');
const subject=randomUUID(),url='https://mock.test',origin='https://app.test';
const DB={prepare(q:string){return {bind(...args:SQLInputValue[]){const s=sql.prepare(q);return {first:()=>s.get(...args)??null,all:()=>({success:true,results:s.all(...args)}),run:()=>s.columns().length?({success:true,results:s.all(...args),meta:{}}):({success:true,results:[],meta:s.run(...args)})};}};},batch(ss:{run():unknown}[]){sql.exec('BEGIN');try{const rows=ss.map(s=>s.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const g=globalThis as typeof globalThis & {phase5env?:Record<string,unknown>};
before(async()=>{const r=await build({entryPoints:['app/api/account-data/route.ts'],platform:'node',bundle:true,write:false,format:'esm',plugins:[{name:'local',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const env=globalThis.phase5env'}));}}]});g.phase5env={DB,SUPABASE_URL:url,SUPABASE_SECRET_KEY:'sb_secret_mock',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_mock',AUTH_RATE_SECRET:'x'.repeat(32)};api=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].contents).toString('base64'));});
beforeEach(()=>{sql=new DatabaseSync(':memory:');for(const file of readdirSync('drizzle').filter(s=>/^\d+.*\.sql$/.test(s)).sort())sql.exec(readFileSync(`drizzle/${file}`,'utf8'));for(const a of ['a','b']){sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(a,url+'/auth/v1',a==='a'?subject:randomUUID(),a+'@example.com');sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(a.repeat(64)).digest('hex'),a,Date.now()+60000);}});
afterEach(()=>sql.close());
function req(a:string,body?:unknown,q='',expected=a){return new Request(origin+'/api/account-data'+q,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json','x-shike-expected-account':expected,cookie:'__Host-shike_session='+a.repeat(64)},body:body?JSON.stringify(body):undefined});}
const post=(item:unknown,a='a',consent=true)=>api.POST(req(a,{action:'import',consent,item}));
const recipe={...RECIPES[0],sourceUrl:'https://secret.test/?token=SECRET',apiKey:'SECRET'},slots=[{id:'s',day:0,meal:'午餐',recipe}],startDate='2026-02-15';
const extras=[{...recipe.ingredients[0],id:'extra',recipes:['手动添加']}];
const workspace={version:1,preferences:{days:1,people:2,diet:'balanced',maxMinutes:60,meals:['午餐'],budget:40,avoid:[]},startDate,slots,checked:['extra'],extras,explanation:'SECRET',customRecipes:[recipe],location:'SECRET'};
function preview(){const model=buildRecipeExport({slots,startDate,scope:{kind:'recipe',slotId:'s'},people:2}),values:Record<string,string>={'shike.workspace.v1':JSON.stringify(workspace),'shike.share.favorites.v1':JSON.stringify([{id:'aa-bb-classic',model,style:'classic',offlineText:'SECRET'}]),'shike.share.checks.v1.aa-bb':'["extra"]','unrelated.private':'SECRET'};
 const reads:string[]=[];const items=previewGuest({length:4,key:(i:number)=>Object.keys(values)[i],getItem:(k:string)=>{reads.push(k);return values[k];}} as Storage);assert(!reads.includes('unrelated.private'));assert(!JSON.stringify(items).includes('SECRET'));return items;}
const count=(table:string,a='a')=>sql.prepare(`SELECT count(*) n FROM ${table} WHERE account_id=?`).get(a)?.n;
test('preview only, opt-in, nested projection, idempotent materialization and durable retry',async()=>{
  const items=preview();assert.equal(count('account_imports'),0);assert.equal((await post(items[0],'a',false)).status,403);assert.equal((await post({kind:'workspace',workspace:{...workspace,startDate:'bad'}})).status,400);
  sql.exec("CREATE TRIGGER fail BEFORE INSERT ON meal_versions BEGIN SELECT RAISE(ABORT,'fail'); END");assert.equal((await post({kind:'workspace',workspace})).ok,false);assert.equal(sql.prepare('SELECT status FROM account_imports').get()?.status,'pending');sql.exec('DROP TRIGGER fail');
  for(const item of items){assert.equal((await post(item)).status,200);assert.equal((await post(item)).status,200);}assert.equal(count('account_imports'),4);assert.equal(count('meal_versions'),1);assert.equal(count('cloud_favorites'),2);assert.equal(count('nutrition_snapshots'),0);assert.deepEqual(JSON.parse(String(sql.prepare("SELECT dietary FROM account_profiles WHERE account_id='a'").get()?.dietary)).defaults,workspace.preferences);
  const snapshot=JSON.parse(String(sql.prepare('SELECT snapshot FROM meal_versions').get()?.snapshot));assert.equal(snapshot.data.method,'manual');assert.deepEqual(snapshot.data.checked,['extra']);assert.deepEqual(snapshot.data.extras,extras);
  assert.equal((await post(items[0],'b')).status,200);assert.equal(sql.prepare('SELECT count(DISTINCT id) n FROM meal_history').get()?.n,2);
  assert.equal((await api.GET(req('a',undefined,'?view=status','b'))).status,401);assert.equal((await api.GET(req('x',undefined,'?view=export'))).status,401);
  type Page={table:string;rows:unknown[];next:string|null};let next:string|null=null;const pages:Page[]=[];do{const p:Page=await (await api.GET(req('a',undefined,'?view=export'+(next?'&cursor='+next:'')))).json() as Page;assert(Array.isArray(p.rows)&&p.rows.length<=2);pages.push(p);next=p.next;}while(next);const serialized=JSON.stringify(pages);assert(!/SECRET|b@example|token_hash|auth_sessions|issuer|subject/.test(serialized));assert.equal(pages.filter(p=>p.table==='account_imports').flatMap(p=>p.rows).length,4);assert(serialized.includes('aa-bb-classic')&&serialized.includes('partial'));
});
test('fresh OTP proof, origin, confirmation, identity, provider failures and all-session revocation',async t=>{
  let verified=0,deleted=0,wrong=true;
  t.mock.method(globalThis,'fetch',async (input:string,init:RequestInit)=>{if(input===url+'/auth/v1/verify'){verified++;return Response.json({access_token:'secret',user:{id:wrong?randomUUID():subject,email:'a@example.com',email_confirmed_at:'yes'}});}assert.equal(input,url+'/auth/v1/admin/users/'+subject);assert.equal(init.method,'DELETE');deleted++;return new Response(null,{status:200});});
  const body={action:'delete',confirmation:'永久注销我的账号',code:'123456'};const badOrigin=req('a',body);badOrigin.headers.set('origin','https://foreign.test');assert.equal((await api.POST(badOrigin)).status,403);assert.equal((await api.POST(req('a',{...body,confirmation:''}))).status,400);assert.equal(verified,0);
  assert.equal((await api.POST(req('a',body))).status,403);assert.equal(deleted,0);wrong=false;sql.exec("CREATE TRIGGER fail BEFORE DELETE ON auth_accounts BEGIN SELECT RAISE(ABORT,'fail'); END");assert.equal((await api.POST(req('a',body))).ok,false);assert.equal(count('auth_sessions'),1);assert.equal(deleted,0);sql.exec('DROP TRIGGER fail');
  for(const item of preview())assert.equal((await post(item)).status,200);sql.exec("INSERT INTO account_memory_settings VALUES('a',1);INSERT INTO food_memory(account_id,ingredient,updated_at) VALUES('a','盐','now');INSERT INTO ai_usage(id,account_id,day,started_at,model,status) VALUES('use','a','today','now','local','ok')");
  for(const id of ['a','b']) {
    sql.prepare("INSERT INTO payment_orders(id,account_id,provider,product_id,amount_minor,currency,status,created_at,expires_at,transaction_id,updated_at) VALUES(?,?,'fixture','fixture-product',1,'CNY','paid',1,10,?,1)").run('order-'+id,id,'private-transaction-'+id);
    sql.prepare("INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES(?,'plus','active',1,10,1)").run(id);
  }
  let cursor:string|null=null;const billingRows:unknown[]=[];
  do{const response=await api.GET(req('a',undefined,'?view=export'+(cursor?'&cursor='+cursor:'')));const pg=await response.json() as {table:string;rows:unknown[];next:string|null};if(['subscriptions','payment_orders'].includes(pg.table))billingRows.push(...pg.rows);cursor=pg.next;}while(cursor);
  assert.equal(billingRows.length,2);assert.match(JSON.stringify(billingRows),/order-a/);assert.doesNotMatch(JSON.stringify(billingRows),/order-b|private-transaction/);
  const ok=await api.POST(req('a',body));assert.equal(ok.status,200);assert.match(ok.headers.get('set-cookie')??'',/Max-Age=0/);for(const table of ['auth_sessions','account_imports','cloud_favorites','meal_history','meal_versions','food_memory','ai_usage','account_memory_settings'])assert.equal(count(table),0);assert.equal(count('auth_sessions','b'),1);assert.equal((await api.GET(req('a',undefined,'?view=export'))).status,401);assert.equal(verified,3);assert.equal(deleted,1);assert.equal(sql.prepare('SELECT count(*) n FROM provider_erasure_queue').get()?.n,0);
});
test('erasure detaches platform budget exposure without resetting the global spend ceiling',async t=>{
  t.mock.method(globalThis,'fetch',async(input:string)=>input.endsWith('/verify')?Response.json({access_token:'fixture',user:{id:subject,email:'a@example.com',email_confirmed_at:'yes'}}):new Response(null,{status:200}));
  sql.exec("INSERT INTO ai_usage(id,day,started_at,model,status,account_id,plan_id,provider_id,subscription_tier,reserved_cost_e8) VALUES('audit','day','now','m','ok','a','plan','provider-ref','plus',500)");
  const r=await api.POST(req('a',{action:'delete',confirmation:'永久注销我的账号',code:'012345'}));assert.equal(r.status,200);
  const row=sql.prepare("SELECT account_id,plan_id,provider_id,subscription_tier,reserved_cost_e8 FROM ai_usage WHERE id='audit'").get()!;
  assert.deepEqual(Object.values(row),[null,null,null,null,500]);assert.equal(count('auth_sessions','b'),1);
});

test('upstream outage leaves durable reconciliation request, no remaining D1 session',async t=>{
  t.mock.method(globalThis,'fetch',async(input:string)=>input.endsWith('/verify')?Response.json({access_token:'secret',user:{id:subject,email:'a@example.com',email_confirmed_at:'yes'}}):new Response(null,{status:503}));
  const r=await api.POST(req('a',{action:'delete',confirmation:'永久注销我的账号',code:'012345'}));assert.equal(r.status,202);assert.deepEqual(await r.json(),{deleted:true,providerPending:true});assert.equal(count('auth_sessions'),0);assert.equal(sql.prepare('SELECT subject FROM provider_erasure_queue').get()?.subject,subject);
});
test('conflicting old plan is recoverable without rewriting a newer profile or claiming health data',async()=>{
  const profile=JSON.stringify({defaults:workspace.preferences,hard:{allergies:['番茄'],exclusions:[],dietaryPattern:'omnivore',lactoseFree:false},soft:{}});
  sql.prepare('INSERT INTO account_profiles(account_id,dietary,updated_at) VALUES(?,?,?)').run('a',profile,'new');
  const r=await post({kind:'workspace',workspace});assert.equal(r.status,200);assert.equal((await r.json() as {status:string}).status,'archive-only');
  assert.equal(count('account_imports'),1);assert.equal(count('meal_versions'),0);assert.equal(count('nutrition_snapshots'),0);assert.equal(sql.prepare('SELECT dietary FROM account_profiles').get()?.dietary,profile);
  const archived=JSON.parse(String(sql.prepare('SELECT archive FROM account_imports').get()?.archive));assert.deepEqual(archived.workspace.extras,extras);assert(!('location' in archived.workspace));
});
test('deletion OTP delivery is bound to the session email and reserves the shared rate limit',async t=>{
  let sent=0;t.mock.method(globalThis,'fetch',async(input:string,init:RequestInit)=>{assert.equal(input,url+'/auth/v1/otp');assert.equal(JSON.parse(String(init.body)).email,'a@example.com');sent++;return Response.json({});});
  for(let n=0;n<4;n++){const r=await api.POST(req('a',{action:'delete-otp',email:'b@example.com'}));assert.equal(r.status,n===3?429:200);}assert.equal(sent,3);assert.equal(count('auth_sessions'),1);
});
