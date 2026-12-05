import type { DietLog } from './diet-log.ts';
import { validDate } from './diet-log.ts';
import { summarizeDietDay } from './diet-day-summary.ts';
import { defaultTolerance, macroKeys } from './nutrition-engine.ts';
import type { NutritionTarget } from './fitness.ts';
import { ApiError } from './server-helpers.ts';

const dayMs=86_400_000;
export const shiftDay=(date:string,n:number)=>new Date(Date.parse(date)+n*dayMs).toISOString().slice(0,10);
export function civilDay(time:string,zone:string){
  try{if(!zone||zone.length>80)throw Error();return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));}
  catch{throw new ApiError('请选择有效时区。');}
}
export function reportWindow(q:URLSearchParams,now:string){
  const keys=[...q.keys()];if(new Set(keys).size!==keys.length||keys.some(k=>!['start','end','zone'].includes(k)))throw new ApiError('区间参数无效。');
  const zone=q.get('zone')??'UTC', today=civilDay(now,zone),end=q.get('end')??today;
  if(!validDate(end)||end>today||end<'0001-02-01')throw new ApiError('结束日期无效。');
  const start=q.get('start')??shiftDay(end,-6),length=(Date.parse(end)-Date.parse(start))/dayMs+1;
  if(!validDate(start)||length<1||length>30)throw new ApiError('请选择不超过 30 天的日期区间。');
  return {start,end,zone,length};
}
export type HistoricalTarget={date:string;target:NutritionTarget;training:boolean;snapshotId:string;revision:number;formula:string;confirmedAt:string;source:'confirmed_fit'};
const byMacro=<T>(fn:(k:keyof NutritionTarget)=>T)=>({kcal:fn('kcal'),protein:fn('protein'),carbs:fn('carbs'),fat:fn('fat')});
export function insights(window:ReturnType<typeof reportWindow>,logs:Pick<DietLog,'date'|'meal'|'payload'|'result'>[],targets:HistoricalTarget[],generatedAt:string){
  const days=Array.from({length:window.length},(_,i)=>{
    const date=shiftDay(window.start,i),records=logs.filter(r=>r.date===date),summary=summarizeDietDay(records);
    const target=targets.filter(t=>t.date===date).sort((a,b)=>b.revision-a.revision).at(0)??null;
    const complete=summary.unrecorded===0&&macroKeys.every(k=>summary.macroCoverage[k]===1&&summary.totals[k]!==null);
    const comparison=complete&&target?byMacro(k=>{const difference=summary.totals[k]!-target.target[k];return {difference,absolute:Math.abs(difference),relative:difference/target.target[k],within:Math.abs(difference)<=target.target[k]*defaultTolerance[k]+1e-9};}):null;
    return {date,...summary,target,comparison,state:!records.length?'missing':complete?'complete':'partial'} as const;
  });
  const comparableDays=days.filter(d=>d.comparison).length,recordedDays=days.filter(d=>d.recorded).length;
  const metrics=byMacro(k=>{
    const known=days.flatMap(d=>d.totals[k]===null?[]:[d.totals[k]]),count=known.length;
    const compared=days.flatMap(d=>d.comparison?[d.comparison[k]]:[]),within=compared.filter(c=>c.within).length;
    const split=(weekend:boolean)=>{const values=days.filter(d=>d.state==='complete'&&[0,6].includes(new Date(d.date).getUTCDay())===weekend).map(d=>d.totals[k]!);return {n:values.length,mean:values.length>=2?values.reduce((a,b)=>a+b,0)/values.length:null};};
    return {count,knownMean:count?known.reduce((a,b)=>a+b,0)/count:null,within,below:compared.filter(c=>!c.within&&c.difference<0).length,above:compared.filter(c=>!c.within&&c.difference>0).length,rate:comparableDays?within/comparableDays:null,tolerance:defaultTolerance[k],weekday:split(false),weekend:split(true)};
  });
  // Ingredient observations weight the full period (not an unweighted mean of daily percentages).
  const coverage=summarizeDietDay(logs);
  return {window,generatedAt,days,metrics,recordedDays,comparableDays,targetDays:days.filter(d=>d.target).length,knownObservations:coverage.knownObservations,observationCount:coverage.observationCount,nutritionCoverage:coverage.observationCount?coverage.coverage:null,macroCoverage:coverage.observationCount?coverage.macroCoverage:null};
}
export type InsightsReport=ReturnType<typeof insights>;
