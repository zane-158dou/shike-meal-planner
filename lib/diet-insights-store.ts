import { EFFECTIVE_PLUS_SQL } from './entitlements.ts';
import { insights, shiftDay, type HistoricalTarget, type reportWindow } from './diet-insights.ts';
import type { DietLog } from './diet-log.ts';
import type { FitnessPlan } from './fitness.ts';
import { macroKeys } from './nutrition-engine.ts';
import { ApiError } from './server-helpers.ts';

type LogRow={id:string;version:number;updated_at:string;log_date:string;meal:DietLog['meal'];payload:string;result:string};
type Snapshot={id:string;seq:number;created_at:string;formula_version:string;start:string;result:string};
const gate=`SELECT id FROM auth_accounts a WHERE a.id=? AND ${EFFECTIVE_PLUS_SQL}`;
export async function readConfirmedPeriod(db:D1Database,account:string,w:ReturnType<typeof reportWindow>){
  // One transactional read: no raw data is read for a downgraded or missing owner.
  const [owner,logs,snapshots]=await db.batch([
    db.prepare(gate).bind(account),
    db.prepare(`SELECT id,version,updated_at,log_date,meal,payload,result FROM dietary_logs WHERE account_id=(${gate}) AND log_date BETWEEN ? AND ? ORDER BY log_date,rowid LIMIT 501`).bind(account,w.start,w.end),
    db.prepare(`SELECT id,seq,created_at,formula_version,json_extract(input,'$.startDate') AS start,result FROM nutrition_snapshots WHERE account_id=(${gate}) AND json_extract(input,'$.startDate') BETWEEN ? AND ? AND json_extract(input,'$.confirmed')=1 LIMIT 201`).bind(account,shiftDay(w.start,-6),w.end),
  ]);
  if(!owner.success||!logs.success||!snapshots.success)throw new ApiError('洞察暂不可用，请重试。',503);
  if(!owner.results.length)throw new ApiError('跨日期饮食洞察属于 Plus；原始打卡与导出仍可使用。',403,'PLUS_REQUIRED');
  if(logs.results.length>500||snapshots.results.length>200)throw new ApiError('区间记录过多，请缩短区间。',422,'INSIGHTS_CAPACITY');
  const records=(logs.results as unknown as LogRow[]).map(r=>({id:r.id,version:r.version,updatedAt:r.updated_at,date:r.log_date,meal:r.meal,payload:JSON.parse(r.payload),result:JSON.parse(r.result)}));
  const targets:HistoricalTarget[]=[];
  for(const s of snapshots.results as unknown as Snapshot[]){
    // Only the confirmed, server-calculated profile ledger, never meal_versions or client reports.
    const stored=JSON.parse(s.result) as FitnessPlan & {confirmedCivilDate?:string};
    // Legacy clients did not record their zone. UTC+14 is the latest possible civil date at confirmation.
    const earliest=stored.confirmedCivilDate??new Date(Date.parse(s.created_at)+14*3600_000).toISOString().slice(0,10);
    for(const d of stored.days??[]){
      if(d.date<earliest||d.date<w.start||d.date>w.end||d.day<0||d.day>6||shiftDay(s.start,d.day)!==d.date||!macroKeys.every(k=>Number.isFinite(d.target?.[k])&&d.target[k]>0))continue;
      targets.push({date:d.date,target:d.target,training:d.training,snapshotId:s.id,revision:s.seq,formula:s.formula_version,confirmedAt:s.created_at,source:'confirmed_fit'});
    }
  }
  return {records,targets};
}
export async function readInsights(db:D1Database,account:string,w:ReturnType<typeof reportWindow>,now:string){
  const {records,targets}=await readConfirmedPeriod(db,account,w);
  return insights(w,records,targets,now);
}
