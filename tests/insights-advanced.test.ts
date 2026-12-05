import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {insights,reportWindow,shiftDay,type HistoricalTarget} from '../lib/diet-insights.ts';
import {comparePlans,type Planned} from '../lib/insights-evidence.ts';
import {readInsights} from '../lib/diet-insights-store.ts';
import {writeWeight,readWeights} from '../lib/weight-records.ts';
import {accountNutrition,type LogPayload} from '../lib/diet-log.ts';
import {exportLines,weeklyFacts,weeklyVersion} from '../lib/insights-presentation.ts';
function fixture(){const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
 sql.exec("INSERT INTO auth_accounts(id,issuer,subject,email,membership) VALUES('owner','local','owner','private@fixture.invalid','plus'),('stranger','local','stranger','other@fixture.invalid','free')");
 const db={prepare:(s:string)=>({bind:(...a:SQLInputValue[])=>({run:()=>({success:true,meta:sql.prepare(s).run(...a)}),first:()=>sql.prepare(s).get(...a)??null,all:()=>({success:true,results:sql.prepare(s).all(...a)})})}),batch:(ss:{all:()=>unknown}[])=>ss.map(s=>s.all())} as unknown as D1Database;return {db,sql};}
const date=new Date().toISOString().slice(0,10),now=new Date().toISOString(),start=shiftDay(date,-89),w=reportWindow(new URLSearchParams({start,end:date}),now);
const ingredient={name:'去皮柠檬',quantity:100,unit:'g',category:'蔬菜水果' as const};
const secret='private-note-sentinel',plan=crypto.randomUUID();
function payload():LogPayload{return {source:'planned',title:'private-meal',recipeId:'recipe',planRef:{id:plan,version:1,slot:'slot'},status:'consumed',ingredients:[ingredient]};}
function save(sql:DatabaseSync,date:string,p:LogPayload,meal='早餐'){sql.prepare('INSERT INTO dietary_logs VALUES(?,?,?,?,?,?,?,?)').run('owner',crypto.randomUUID(),date,meal,1,JSON.stringify(p),JSON.stringify(accountNutrition(p)),now);}
test('migrated 90-day report: pinned original servings, ambiguous links, diet structure, mobile export privacy; indexed performance',async t=>{
 const {db,sql}=fixture();t.after(()=>sql.close());const p=payload();const slot={day:0,id:'slot',meal:'早餐',recipe:{id:'recipe',servings:2,ingredients:[{...ingredient,quantity:200}]}};
 const put=(id:string,owner:string,n:number,quantity:number)=>sql.prepare('INSERT INTO meal_versions VALUES(?,?,?,?,?)').run(owner,id,n,JSON.stringify({data:{startDate:start,slots:[{...slot,recipe:{...slot.recipe,ingredients:[{...ingredient,quantity}]}}]}}),start+'T00:00:00Z');
 for(const [id,owner] of [[plan,'owner'],['other-plan','stranger']]){sql.prepare('INSERT INTO meal_history VALUES(?,?,?,?,?,?,?,?,?)').run(owner,id,'t','manual','ordinary',2,0,start,start);put(id,owner,1,200);put(id,owner,2,400);}
 for(let i=0;i<90;i++)for(const meal of ['早餐','午餐','晚餐'])save(sql,shiftDay(start,i),p,meal);
 const tick=performance.now();const r=await readInsights(db,'owner',w,now),ms=performance.now()-tick;t.diagnostic(`90 days / 270 meals / two versions: ${ms.toFixed(1)} ms`);assert.ok(ms<2500);assert.equal(r.recordedDays,90);assert.equal(r.execution.rows.length,1);assert.equal(r.execution.rows[0].status,'按计划食用');assert.equal(r.execution.rows[0].version,1);assert.equal(r.execution.rows[0].plannedMacros.kcal,29);assert.equal(r.training[2].known,90);assert.equal(r.training[2].proteinDifference,null);
 assert.deepEqual(r.structure.categories,[['水果',270]]);assert.equal(r.structure.diversity,1);assert.ok(r.structure.nutrients[0].knownSum!>0);assert.equal(r.comparableDays,0);
 const lines=exportLines(r).join('');for(const text of [date,plan,'private-meal','去皮柠檬','kcal'])assert.ok(!lines.includes(text));assert.match(exportLines(r,true).join(''),/kcal/);
 sql.prepare("UPDATE dietary_logs SET payload=json_remove(payload,'$.planRef') WHERE log_date=?").run(start);const legacy=await readInsights(db,'owner',w,now);assert.equal(legacy.execution.rows[0].status,'无法可靠匹配');assert.equal(legacy.execution.rows[0].actualMacros,null);
 assert.match(JSON.stringify(sql.prepare("EXPLAIN QUERY PLAN SELECT version FROM meal_versions WHERE account_id=? AND json_extract(snapshot,'$.data.startDate') BETWEEN ? AND ?").all('owner',start,date)),/meal_versions_insights_start/);
});
test('free weight CRUD, CAS isolation, kg/lb, rolling window lookback, future dates and erasure',async t=>{const {db,sql}=fixture();t.after(()=>sql.close());const save={action:'save',date:start,unit:'lb',value:100,note:secret,expected:null,zone:'UTC'};const list=(id:string)=>readWeights(db,id,shiftDay(start,-6),date);await writeWeight(db,'stranger',save,now);assert.equal((await list('owner')).length,0);const expected=(await list('stranger'))[0].revision;await assert.rejects(writeWeight(db,'owner',{...save,expected},now),{status:409});await writeWeight(db,'stranger',{...save,expected,value:110},now);await assert.rejects(writeWeight(db,'stranger',{action:'delete',date:start,zone:'UTC',expected},now),{status:409});await writeWeight(db,'stranger',{action:'delete',date:start,zone:'UTC',expected:(await list('stranger'))[0].revision},now);assert.deepEqual(await list('stranger'),[]);
 await assert.rejects(writeWeight(db,'owner',{...save,date:shiftDay(date,1)},now));await assert.rejects(writeWeight(db,'owner',{...save,value:0},now));await writeWeight(db,'owner',save,now);await writeWeight(db,'owner',{...save,date:shiftDay(start,-6),value:60,unit:'kg'},now);
 const r=await readInsights(db,'owner',w,now);assert.ok(Math.abs(r.days[0].weight.sevenDayMean!-(60+45.359237)/2)<1e-6);assert.deepEqual(r.days[7].weight,{kg:null,n:0,sevenDayMean:null});assert.ok(!JSON.stringify(r).includes(secret));sql.exec("DELETE FROM auth_accounts WHERE id='owner'");assert.deepEqual(await list('owner'),[]);
});
test('AI route: real auth, opt-in/kill switch, atomic admission, measured settle, no raw identity or free text, offline fallback',async t=>{const {db,sql}=fixture();t.after(()=>sql.close());save(sql,date,payload());const token='bc'.repeat(32),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(hash,'owner',Date.now()+60000);
 const env={DB:db,DEEPSEEK_API_KEY:'local-only',INSIGHTS_AI_ENABLED:'false'};Object.assign(globalThis,{advancedFixture:env});t.after(()=>Reflect.deleteProperty(globalThis,'advancedFixture'));
 const b=await build({entryPoints:['app/api/diet-insights/explain/route.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const env=globalThis.advancedFixture;'}));}}]});
 const {POST}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'));const rid=crypto.randomUUID();const request=(consent=true,requestId:string=rid,owner='owner')=>POST(new Request('https://unit.invalid/api/diet-insights/explain',{method:'POST',headers:{'X-Shike-Expected-Account':owner,'content-type':'application/json',origin:'https://unit.invalid',cookie:'__Host-shike_session='+token},body:JSON.stringify({requestId,consent,version:weeklyVersion(weekly),zone:'UTC',end:date})}));
 let sends=0,unsafe=false;const weekly=await readInsights(db,'owner',reportWindow(new URLSearchParams({end:date}),now),now);t.mock.method(globalThis,'fetch',async(_url:string,opts:RequestInit)=>{sends++;const body=JSON.parse(String(opts.body));assert.deepEqual(JSON.parse(body.messages[1].content),weeklyFacts(weekly));return Response.json({choices:[{message:{content:JSON.stringify({focus:unsafe?['diagnosis']:['coverage']})}}],usage:{total_tokens:42}});});
 assert.equal((await request()).status,503);env.INSIGHTS_AI_ENABLED='true';assert.equal((await request(false)).status,400);assert.equal((await request(true,rid,'stranger')).status,401);assert.equal(sends,0);
 const success=await request();assert.equal(success.status,200);assert.equal((await success.json()).explanation,weeklyFacts(weekly).coverage);assert.equal((await request()).status,409);unsafe=true;assert.equal((await request(true,crypto.randomUUID())).status,502);assert.equal(sends,2);assert.deepEqual(sql.prepare('SELECT operation,billing_status,total_tokens FROM ai_usage ORDER BY rowid').all().map(Object.values),[['insights.generate.sent','charged',42],['insights.generate.sent','released',42]]);assert.equal((await readInsights(db,'owner',w,now)).recordedDays,1);
});
test('explicit plan outcomes and unknown training status stay separate from historical comparisons',()=>{
 const p:Planned={date,meal:'早餐',slot:'slot',version:1,plan,created:start+'T00:00:00Z',recipe:{id:'recipe',servings:1,ingredients:[ingredient]}};
 const make=(payload:LogPayload,meal:'早餐'|'午餐'|'晚餐'|'加餐'='早餐')=>({date,meal,updatedAt:now,payload,result:accountNutrition(payload)});
 const base=payload(),actual=make(base),skip=make({...base,status:'skipped',ingredients:[]});
 const status=(a:typeof actual)=>comparePlans([p],[a]).rows[0].status;
 assert.equal(status(make({...base,ingredients:[{...ingredient,quantity:25}]})),'份量或称重已修改');assert.equal(status(make({...base,source:'manual'})),'替换餐食');assert.equal(status(skip),'明确跳过');assert.equal(status({...actual,updatedAt:shiftDay(start,-1)}),'无法可靠匹配');
 assert.equal(comparePlans([p],[]).rows[0].status,'尚未记录');assert.equal(comparePlans([p,{...p,plan:'other'}],[make({...base,planRef:undefined})]).identifiable,0);assert.equal(comparePlans([],[make(base,'加餐')]).snacks,1);
 const target:HistoricalTarget={date,training:true,snapshotId:'mine',revision:1,formula:'v1',confirmedAt:now,source:'confirmed_fit',target:{kcal:100,protein:10,carbs:20,fat:5}};
 const week=reportWindow(new URLSearchParams({end:date}),now);const r=insights(week,[actual,{...skip,meal:'午餐'},{...skip,meal:'晚餐'},{...actual,date:shiftDay(date,-1)}],[target,{...target,date:shiftDay(date,-1),training:false}],now);
 const [training,rest,unknown]=r.training;assert.equal(training.compared,1);assert.equal(training.proteinDifference,actual.result!.perServing.protein!-10);assert.equal(rest.known,1);assert.equal(rest.compared,0);assert.equal(unknown.days,5);assert.equal(unknown.kcalMean,null);
 const onlyTitle=make({...base,source:'manual',ingredients:[]});const low=insights(week,[actual,onlyTitle],[],now);assert.equal(low.structure.nutrients[0].knownSum,null);assert.equal(low.structure.nutrients[0].n,1);assert.equal(low.structure.nutrients[0].total,2);
});
