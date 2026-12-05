import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {nextCycleResponse,recentWindow,propose,type Proposal} from '../lib/next-cycle.ts';
import {selectedOptions} from '../lib/next-cycle-options.ts';
import {shiftDay} from '../lib/diet-insights.ts';
import {accountNutrition,type DietLog} from '../lib/diet-log.ts';
import {defaultWeeklyOptions as base} from '../lib/weekly-options.ts';
import {optimizeWeek} from '../lib/weekly-optimizer.ts';
const now='2026-05-04T01:00:00Z',windowFor=(n:number)=>recentWindow(new URLSearchParams({days:String(n)}),now);
function meals(n:number){return Array.from({length:n},(_,i)=>(['早餐','午餐','晚餐'] as const).map(meal=>{
  const skip=meal==='晚餐';const payload:DietLog['payload']={status:skip?'skipped':'consumed',source:'planned',title:'示例',ingredients:skip?[]:[{name:'鸡蛋',quantity:1,unit:'g',category:'肉蛋水产',labelPer100g:{kcal:150,protein:12,carbs:1,fat:10}},{name:'未吃食材',eaten:false,quantity:1,unit:'g',category:'肉蛋水产'}]};
  return {date:shiftDay(now.slice(0,10),-i),meal,payload,result:accountNutrition(payload)};
})).flat();}
for(const [days,min] of [[7,4],[30,17]])test(`${days} day thresholds, missing data never a dislike or negative target`,()=>{
  const compute=(rows:ReturnType<typeof meals>)=>propose(windowFor(days),rows,[],now);
  for(const rows of [[],meals(min-1),meals(min).map(r=>({...r,meal:'早餐' as const})),meals(min).map(r=>({...r,result:null}))])assert.deepEqual(compute(rows).candidates,[]);
  const rows=meals(min),r=compute(rows);assert.deepEqual(r.candidates.map(c=>c.id),['like:鸡蛋','efficiency']);assert.deepEqual(r,compute([...rows].reverse()));
  assert.equal(r.coverage.targetDays,0);assert.equal(r.coverage.nutrition,1);assert.ok(!JSON.stringify(r).includes('未吃食材'));
  assert.deepEqual(selectedOptions(base,r.candidates,[],[]),base);assert.deepEqual(selectedOptions(base,r.candidates,['like:鸡蛋'],['蛋']),base);
});
test('bounded request rejects owner overrides, arbitrary periods and duplicate keys',()=>{
  for(const q of ['account=b','end=2026-05-05','days=8','days=7&days=30','zone=not-a-zone'])assert.throws(()=>recentWindow(new URLSearchParams(q),now));
});
test('migrated DB → HTTP proposal + revision recheck → selected weekly optimizer inputs and real preview',async()=>{
 const sql=new DatabaseSync(':memory:');try{
  sql.exec('PRAGMA foreign_keys=ON');for(const file of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+file,'utf8'));
  const db={prepare(q:string){return {bind(...args:SQLInputValue[]){return ()=>({success:true,results:sql.prepare(q).all(...args)});}};},batch(q:(()=>unknown)[]){return q.map(f=>f());}} as unknown as D1Database;
  for(const id of ['a','b'])sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(id,'test',id,id+'@example.invalid');
  const route=(owner:string,header:string,version?:string)=>nextCycleResponse(new Request('https://fixture.invalid/api/next-cycle?days=7',{headers:{'X-Shike-Expected-Account':header,...version?{'X-Shike-Suggestion-Version':version}:{}}}),async()=>({id:owner}),async()=>db,now);
  assert.equal((await route('a','b')).status,401);assert.equal((await route('a','a')).status,403);
  sql.exec("INSERT INTO account_capability_grants VALUES('a','plus_testing_access',1,NULL,NULL),('b','developer_access',1,NULL,NULL)");
  const empty=await (await route('a','a')).json() as Proposal;assert.equal(empty.coverage.recordedDays,0);
  let i=0;for(const row of meals(5))sql.prepare('INSERT INTO dietary_logs VALUES(?,?,?,?,?,?,?,?)').run('a',String(i++),row.date,row.meal,1,JSON.stringify(row.payload),JSON.stringify(row.result),now);
  assert.equal((await route('a','a',empty.version)).status,409);
  const r=await (await route('a','a')).json() as Proposal,other=await (await route('b','b')).json() as Proposal;
  assert.deepEqual(other.candidates,[]);assert.equal((await route('b','b',r.version)).status,409);assert.equal((await route('a','a',r.version)).status,200);
  const options=selectedOptions(base,r.candidates,['efficiency'],[]);assert.deepEqual(options.likes,[]);assert.equal(options.weights.efficiency,85);
  sql.exec("UPDATE dietary_logs SET version=version+1 WHERE account_id='a' AND id='0'");assert.equal((await route('a','a',r.version)).status,409);
  const f={age:28,heightCm:172,weightKg:65,sex:'male',activity:'sedentary',goal:'maintain',trainingDays:[],trainingCalories:0,startDate:'2026-05-05',periodSupport:false,confirmed:true};
  const p={people:1,days:7,meals:['午餐'],diet:'balanced',avoid:[],maxMinutes:60,budget:0};
  const preview=optimizeWeek(p,f,options,null);assert.equal(preview.slots.length,7);assert.deepEqual(preview.weeklyReport.options.weights,options.weights);assert.deepEqual(preview.fitnessPlan.days,optimizeWeek(p,f,base,null).fitnessPlan.days);
  sql.exec("UPDATE account_capability_grants SET revoked_at=1 WHERE account_id='a'");assert.equal((await route('a','a',r.version)).status,403);
 }finally{sql.close();}
});
