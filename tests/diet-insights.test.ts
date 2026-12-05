import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync, type SQLInputValue} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {reportWindow,insights, type HistoricalTarget} from '../lib/diet-insights.ts';
import {readInsights} from '../lib/diet-insights-store.ts';
import {accountNutrition,type DietLog,type LogPayload} from '../lib/diet-log.ts';

const now='2024-03-10T07:30:00.000Z',date='2024-03-09',w=reportWindow(new URLSearchParams('zone=America/Los_Angeles'),now);
const macro={kcal:200,protein:10,carbs:30,fat:4};
const target:HistoricalTarget={date,source:'confirmed_fit',revision:1,formula:'v1',snapshotId:'mine',training:false,confirmedAt:now,target:macro};
function log(day:string,meal:DietLog['meal'],kind:'skip'|'label'|'unknown'){
  const payload:LogPayload={title:'synthetic',status:kind==='skip'?'skipped':'consumed',source:'manual',ingredients:kind==='label'?[{name:'synthetic',category:'主食杂粮',quantity:100,unit:'g',labelPer100g:macro}]:[]};
  return {date:day,meal,payload,result:accountNutrition(payload)};
}
test('local civil days, IANA aliases and DST boundaries; strict bounded range',()=>{
  assert.equal(w.end,date);assert.equal(w.start,'2024-03-03');assert.equal(reportWindow(new URLSearchParams('zone=US/Pacific'),now).end,date);
  assert.equal(reportWindow(new URLSearchParams('zone=Pacific/Kiritimati'),now).end,'2024-03-10');
  assert.equal(reportWindow(new URLSearchParams('start=2024-02-10&end=2024-03-10'),now).length,30);
  for(const q of ['end=2024-02-30','zone=unknown','start=2023-12-10','start=2024-03-11','end=2024-03-11','end=2024-03-01&end=2024-03-02','account=b','tier=plus'])assert.throws(()=>reportWindow(new URLSearchParams(q),now));
});
test('known means include known partial subtotals, never absent/unknown; snacks do not fill main slots',()=>{
  const rows=[log(date,'早餐','label'),log(date,'午餐','skip'),log(date,'晚餐','skip'),log('2024-03-08','加餐','label'),log('2024-03-08','早餐','unknown'),log('2024-03-07','早餐','unknown')];
  const r=insights(w,rows,[target,{...target,revision:2,target:{...macro,kcal:250}}],now);
  assert.equal(r.recordedDays,3);assert.equal(r.metrics.kcal.count,2);assert.equal(r.metrics.kcal.knownMean,200);assert.equal(r.nutritionCoverage,.5);assert.equal(r.comparableDays,1);assert.equal(r.metrics.kcal.rate,0);assert.equal(r.metrics.protein.rate,1);
  assert.deepEqual(r.days.at(-1)?.comparison?.kcal,{absolute:50,difference:-50,relative:-.2,within:false});assert.equal(r.days.at(-2)?.unrecorded,2);assert.equal(r.days.at(-3)?.totals.kcal,null);assert.equal(r.days[0].totals.kcal,null);
  const skip=insights(w,[log(date,'早餐','skip')],[target],now);assert.equal(skip.nutritionCoverage,null);assert.equal(skip.days.at(-1)?.totals.kcal,0);assert.equal(skip.metrics.kcal.rate,null);
  const aliases=insights(w,[log(date,'breakfast' as DietLog['meal'],'skip'),log(date,'早餐','skip'),log(date,'加餐','skip')],[target],now);assert.equal(aliases.days.at(-1)?.unrecorded,2);
});
test('migrated SQLite: real effective grants/orders, historical overlap, anti-backdating, ownership, cascade',async()=>{
  const sql=new DatabaseSync(':memory:');try{
    sql.exec('PRAGMA foreign_keys=ON');for(const f of readdirSync('drizzle').filter(s=>s.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
    const db={prepare(q:string){return {bind(...args:SQLInputValue[]){return ()=>({success:true,results:sql.prepare(q).all(...args)});}};},batch(statements:(()=>unknown)[]){return statements.map(s=>s());}} as unknown as D1Database;
    sql.exec("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('a','i','a','a@example.invalid'),('b','i','b','b@example.invalid');");
    const report=(id='a')=>readInsights(db,id,w,now),deny=()=>assert.rejects(report(),{code:'PLUS_REQUIRED'});
    await deny();for(const cap of ['developer_access','plus_testing_access']){sql.prepare('INSERT INTO account_capability_grants VALUES(?,?,1,NULL,NULL)').run('a',cap);assert.equal((await report()).targetDays,0);sql.exec('UPDATE account_capability_grants SET revoked_at=1');await deny();sql.exec('DELETE FROM account_capability_grants');}
    sql.exec("INSERT INTO subscriptions VALUES('a','plus','active',1,9999999999999,'bill',1); INSERT INTO payment_orders VALUES('bill','b','local','plus',1,'CNY','paid',1,9999999999999,'fixture',1);");await deny();sql.exec("UPDATE payment_orders SET account_id='a'");await report();sql.exec("UPDATE payment_orders SET status='refunded'");await deny();sql.exec("UPDATE payment_orders SET status='paid';UPDATE subscriptions SET ends_at=2");await deny();sql.exec("UPDATE subscriptions SET ends_at=9999999999999");
    function save(owner:string,id:string,created:string,kcal:number){sql.prepare('INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result) VALUES(?,?,?,?,?,?)').run(id,owner,created,'v1',JSON.stringify({confirmed:true,startDate:date}),JSON.stringify({days:[{date,day:0,training:false,target:{...macro,kcal}}]}));}
    save('a','older','2024-03-08T00:00:00Z',1800);save('a','newer','2024-03-09T01:00:00Z',1900);save('a','tooLate','2024-03-09T20:00:00Z',2400);save('b','other','2024-03-08T00:00:00Z',2200);
    const r=await report();assert.equal(r.days.at(-1)?.target?.snapshotId,'newer');assert.equal(r.days.at(-1)?.target?.target.kcal,1900);assert.equal(r.targetDays,1);assert.equal(r.comparableDays,0);
    assert.match(JSON.stringify(sql.prepare("EXPLAIN QUERY PLAN SELECT id FROM nutrition_snapshots WHERE account_id=? AND json_extract(input,'$.startDate') BETWEEN ? AND ?").all('a',date,date)),/nutrition_dated_start/);
    const logStmt=sql.prepare('INSERT INTO dietary_logs VALUES(?,?,?,?,?,?,?,?)');for(let i=0;i<=500;i++)logStmt.run('a',String(i),date,'加餐',1,'{}','null',now);
    await assert.rejects(report(),{code:'INSIGHTS_CAPACITY'});sql.exec("DELETE FROM auth_accounts WHERE id='a'");assert.equal(sql.prepare('SELECT count(*) n FROM dietary_logs').get()?.n,0);assert.equal(sql.prepare('SELECT count(*) n FROM nutrition_snapshots').get()?.n,1);assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{sql.close();}
});
