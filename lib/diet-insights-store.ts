import { EFFECTIVE_PLUS_SQL } from './entitlements.ts';
import { insights, shiftDay, type HistoricalTarget, type reportWindow } from './diet-insights.ts';
import type { DietLog } from './diet-log.ts';
import type { FitnessPlan } from './fitness.ts';
import { macroKeys } from './nutrition-engine.ts';
import { ApiError } from './server-helpers.ts';
import type {Planned} from './insights-evidence.ts';
import type {Weight} from './weight-records.ts';
import {civilDay} from './diet-insights.ts';

type LogRow={id:string;version:number;updated_at:string;log_date:string;meal:DietLog['meal'];payload:string;result:string};
type Snapshot={id:string;seq:number;created_at:string;formula_version:string;start:string;result:string};
const gate=`SELECT id FROM auth_accounts a WHERE a.id=? AND ${EFFECTIVE_PLUS_SQL}`;
// A saved plan's original version is its baseline. A log may explicitly select a later immutable version.
// Resolve the small set of referenced keys first; never scan every revision or fetch full envelopes into JS.
const planRows=`WITH relevant(id) AS (
 SELECT rowid FROM meal_versions WHERE account_id=(${gate}) AND version=1 AND json_extract(snapshot,'$.data.startDate') BETWEEN ? AND ?
 UNION SELECT v.rowid FROM dietary_logs l JOIN meal_versions v ON v.account_id=l.account_id AND v.plan_id=json_extract(l.payload,'$.planRef.id') AND v.version=json_extract(l.payload,'$.planRef.version') WHERE l.account_id=(${gate}) AND l.log_date BETWEEN ? AND ?
) SELECT v.plan_id AS plan,v.version,v.created_at AS created,date(json_extract(v.snapshot,'$.data.startDate'),printf('+%d days',json_extract(s.value,'$.day'))) AS date,
 json_extract(s.value,'$.meal') meal,json_extract(s.value,'$.id') slot,json_extract(s.value,'$.recipe.id') recipeId,json_extract(s.value,'$.recipe.servings') servings,json_extract(s.value,'$.recipe.ingredients') ingredients
 FROM relevant JOIN meal_versions v ON v.rowid=relevant.id CROSS JOIN json_each(v.snapshot,'$.data.slots') s LIMIT 501`;
async function periodData(db:D1Database,account:string,w:ReturnType<typeof reportWindow>,now:string,advanced:boolean){
  // One transactional read: no raw data is read for a downgraded or missing owner.
  const [owner,logs,snapshots,plans,weights]=await db.batch([
    db.prepare(gate).bind(account),
    db.prepare(`SELECT id,version,updated_at,log_date,meal,payload,result FROM dietary_logs WHERE account_id=(${gate}) AND log_date BETWEEN ? AND ? ORDER BY log_date,rowid LIMIT 501`).bind(account,w.start,w.end),
    db.prepare(`SELECT id,seq,created_at,formula_version,json_extract(input,'$.startDate') AS start,result FROM nutrition_snapshots WHERE account_id=(${gate}) AND json_extract(input,'$.startDate') BETWEEN ? AND ? AND json_extract(input,'$.confirmed')=1 LIMIT 201`).bind(account,shiftDay(w.start,-6),w.end),
    ...(advanced?[
    db.prepare(planRows).bind(account,shiftDay(w.start,-6),w.end,account,w.start,w.end),
    db.prepare(`SELECT date,value,unit FROM weight_records WHERE account_id=(${gate}) AND date BETWEEN ? AND ? ORDER BY date`).bind(account,shiftDay(w.start,-6),w.end),
    ]:[]),
  ]);
  if(![owner,logs,snapshots,...(advanced?[plans,weights]:[])].every(r=>r.success))throw new ApiError('洞察暂不可用，请重试。',503);
  if(!owner.results.length)throw new ApiError('跨日期饮食洞察属于 Plus；原始打卡与导出仍可使用。',403,'PLUS_REQUIRED');
  if(logs.results.length>500||snapshots.results.length>200||(advanced&&plans.results.length>500))throw new ApiError('区间记录过多，请缩短区间。',422,'INSIGHTS_CAPACITY');
  const records=(logs.results as unknown as LogRow[]).map(r=>({id:r.id,version:r.version,updatedAt:r.updated_at,date:r.log_date,meal:r.meal,payload:JSON.parse(r.payload) as DietLog['payload'],result:JSON.parse(r.result)}));
  const targets:HistoricalTarget[]=[];
  for(const s of snapshots.results as unknown as Snapshot[]){
    if(!Number.isFinite(Date.parse(s.created_at))||Date.parse(s.created_at)>Date.parse(now))continue;
    // Only the confirmed, server-calculated profile ledger, never meal_versions or client reports.
    const stored=JSON.parse(s.result) as FitnessPlan & {confirmedCivilDate?:string};
    // Legacy clients did not record their zone. UTC+14 is the latest possible civil date at confirmation.
    const earliest=stored.confirmedCivilDate??new Date(Date.parse(s.created_at)+14*3600_000).toISOString().slice(0,10);
    for(const d of stored.days??[]){
      if(d.date<earliest||d.date<w.start||d.date>w.end||d.day<0||d.day>6||shiftDay(s.start,d.day)!==d.date||!macroKeys.every(k=>Number.isFinite(d.target?.[k])&&d.target[k]>0))continue;
      targets.push({date:d.date,target:d.target,training:d.training,snapshotId:s.id,revision:s.seq,formula:s.formula_version,confirmedAt:s.created_at,source:'confirmed_fit'});
    }
  }
  const rows=(plans?.results??[]) as unknown as (Omit<Planned,'recipe'>&{recipeId:string;servings:number;ingredients:string})[];
  const historical=rows.filter(p=>p.created<=now&&p.date>=w.start&&p.date<=w.end&&civilDay(p.created,w.zone)<=p.date&&(p.version===1||records.some(r=>r.date===p.date&&r.meal===p.meal&&r.updatedAt>=p.created&&r.payload.planRef?.id===p.plan&&r.payload.planRef.version===p.version&&r.payload.planRef.slot===p.slot))).map(p=>({...p,recipe:{id:p.recipeId,servings:p.servings,ingredients:JSON.parse(p.ingredients)}}));
  return {records,targets,historical,weights:(weights?.results??[]) as unknown as Weight[]};
}
export async function readConfirmedPeriod(db:D1Database,account:string,w:ReturnType<typeof reportWindow>,now=new Date().toISOString()){
  const {records,targets}=await periodData(db,account,w,now,false);return {records,targets};
}
export async function readInsights(db:D1Database,account:string,w:ReturnType<typeof reportWindow>,now:string){
  const {records,targets,historical,weights}=await periodData(db,account,w,now,true);
  return insights(w,records,targets,now,historical,weights);
}
