'use client';
import {useEffect,useState} from 'react';
import type {InsightsReport} from '@/lib/diet-insights';
import s from './insights-panel.module.css';
import {Advanced,WeeklyCacheScope} from './insights-advanced';
import {Weights} from './insights-weights';
import {useI18n} from '@/components/i18n-provider';
import {insightsMessages} from '@/locales/diet-messages';

const keys=['kcal','protein','carbs','fat'] as const;
function Report({data:r}:{data:InsightsReport}){
  const {locale}=useI18n(),copy=insightsMessages[locale];
  const fmt=(v:number|null|undefined,unit='')=>v==null?copy.unknown:`${Number(v.toFixed(1))}${unit}`;
  const [k,setK]=useState<typeof keys[number]>('kcal');
  const unit=k==='kcal'?' kcal':' g',m=r.metrics[k];
  const max=Math.max(1,...r.days.flatMap(d=>[d.totals[k]??0,d.target?.target[k]??0]));
  return <><header><small>{copy.coverageTitle}</small><h3>{copy.window(r.window.start,r.window.end)}</h3><p>{copy.windowCounts(r.recordedDays,r.window.length,r.targetDays,r.comparableDays)}</p><p>{copy.nutritionCoverage(r.nutritionCoverage===null?copy.noSample:Math.round(r.nutritionCoverage*100)+'%',r.knownObservations,r.observationCount)}</p></header>
    {r.recordedDays===0?<p role="status">{copy.noRecords}</p>:<div className={s.cards}>{keys.map(key=><div key={key}><small>{copy.knownMean(copy.macros[key])}</small><strong>{fmt(r.metrics[key].knownMean,key==='kcal'?' kcal':' g')}</strong><small>{copy.daysWithValue(r.metrics[key].count)}</small></div>)}</div>}
    <p>{copy.comparisonRules}</p>
    <label>{copy.metric} <select value={k} onChange={e=>setK(e.target.value as typeof k)}>{keys.map(key=><option key={key} value={key}>{copy.macros[key]}</option>)}</select></label>
    <p>{copy.targetRange(100*m.tolerance,m.below,m.within,m.above)}{r.comparableDays?copy.rate(Math.round(m.rate!*100),m.within,r.comparableDays):copy.noRate}</p>
    {m.weekday.mean!==null&&m.weekend.mean!==null&&<p>{copy.weekdayWeekend(fmt(m.weekday.mean,unit),m.weekday.n,fmt(m.weekend.mean,unit),m.weekend.n)}</p>}
    <h4>{copy.trend(copy.macros[k])}</h4><p>{copy.legend}</p>
    <div className={s.history}>{r.days.map(d=><details key={d.date}><summary><span>{d.date.slice(5)} · {copy.states[d.state]}</span><span className={s.plot} aria-hidden="true">{[d.totals[k],d.target?.target[k]].map((n,i)=><i key={i} style={{width:`${(n??0)/max*100}%`,visibility:n==null?'hidden':undefined}}/>)}</span><span>{fmt(d.totals[k],unit)}</span></summary>
      <p>{copy.dayCounts(d.date,d.recorded,d.consumed,d.skipped,d.unrecorded)}</p><table><caption>{copy.table}</caption><thead><tr><th>{copy.indicator}</th><th>{copy.intake}</th><th>{copy.target}</th><th>{copy.difference}</th></tr></thead><tbody>{keys.map(key=><tr key={key}><th>{copy.macros[key]} ({key==='kcal'?'kcal':'g'})</th><td>{fmt(d.totals[key])}</td><td>{fmt(d.target?.target[key])}</td><td>{d.comparison?`${fmt(d.comparison[key].difference)} (${fmt(d.comparison[key].relative*100,'%')})`:'—'}</td></tr>)}</tbody></table>
      <p>{copy.weightTrend(fmt(d.weight.kg,' kg'),fmt(d.weight.sevenDayMean,' kg'),d.weight.n)}</p>
      {d.target?<p>{copy.snapshot(d.target.revision,d.target.formula,d.target.confirmedAt)}</p>:<p>{copy.noSnapshot}</p>}</details>)}</div><small>{copy.generated(new Date(r.generatedAt).toLocaleString(locale==='en'?'en':undefined),r.window.zone)}</small></>;
}
function Load({account,end,n}:{account:string;end:string;n:number}){
  const {locale}=useI18n(),copy=insightsMessages[locale];
  const [data,setData]=useState<InsightsReport|null>(null),[message,setMessage]=useState<{key:'failed'|'incomplete'|'unavailable'}|{text:string}>();
  useEffect(()=>{const c=new AbortController();
    const start=new Date(Date.parse(end)-(n-1)*86400000).toISOString().slice(0,10),q=new URLSearchParams({start,end,zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
    (async()=>{try{
      const res=await fetch('/api/diet-insights?'+q,{credentials:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':account},signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)])});
      if(!res.ok){const {error}=await res.json() as {error?:string};if(!c.signal.aborted)setMessage(error?{text:error}:{key:'failed'});return;}
      const report=await res.json() as InsightsReport;
      if(c.signal.aborted)return;
      if(!Array.isArray(report.days)||report.days.length!==n)setMessage({key:'incomplete'});
      else setData(report);
    }catch(e){if(!c.signal.aborted)setMessage(e instanceof Error&&!(e instanceof TypeError)&&e.name!=='TimeoutError'?{text:e.message}:{key:'unavailable'});}})();return ()=>c.abort();},[account,end,n]);
  return data?<><Report data={data}/><Advanced r={data} account={account}/></>:<p role="status">{message?('key' in message?copy[message.key]:message.text):copy.loading}</p>;
}
type PanelProps={account?:string|null;onLogin:()=>void;onNextCycle:(days:7|30,end:string)=>void};
export function InsightsPanel(props:PanelProps){return <WeeklyCacheScope key={props.account??'guest'}><Panel {...props}/></WeeklyCacheScope>;}
function Panel({account,onLogin,onNextCycle}:PanelProps){
  const {locale}=useI18n(),copy=insightsMessages[locale];
  const today=()=>new Date().toLocaleDateString('sv-SE');
  const [n,setN]=useState(7),[end,setEnd]=useState(today),[retry,setRetry]=useState(0);
  const valid=!!end&&end<=today()&&Number.isInteger(n)&&n>=1&&n<=90;
  return <section className={s.panel} aria-label={copy.title}><h1 data-tour={account?'diet-insights':undefined}>{copy.title}</h1>{!account?<><p>{copy.signInHint}</p><button type="button" className="secondary" onClick={onLogin}>{copy.signIn}</button></>:<>
    <Weights key={account} account={account} onChange={()=>setRetry(i=>i+1)}/><div className={s.controls}>{[7,30,90].map(v=><button type="button" key={v} className="secondary" aria-pressed={v===n} onClick={()=>setN(v)}>{copy.dayCount(v)}</button>)}<label>{copy.customDays}<input type="number" min="1" max="90" value={n||''} onChange={e=>setN(Number(e.target.value))}/></label><label>{copy.endDate}<input type="date" value={end} max={today()} onChange={e=>setEnd(e.target.value)}/></label><button type="button" className="secondary" onClick={()=>setRetry(i=>i+1)}>{copy.refresh}</button></div>
    {(n===7||n===30)?<button type="button" className="secondary" disabled={!valid} onClick={()=>onNextCycle(n,end)}>{copy.nextCycle}</button>:<small>{copy.nextCycleLimit}</small>}
    {valid?<Load key={`${account}:${end}:${n}:${retry}`} account={account} n={n} end={end}/>:<p>{copy.invalidWindow}</p>}</>}</section>;
}
