'use client';
import {useEffect,useState} from 'react';
import type {InsightsReport} from '@/lib/diet-insights';
import s from './insights-panel.module.css';
import {Advanced,WeeklyCacheScope} from './insights-advanced';
import {Weights} from './insights-weights';

const labels={kcal:'热量',protein:'蛋白质',carbs:'碳水',fat:'脂肪'},keys=['kcal','protein','carbs','fat'] as const;
const fmt=(v:number|null|undefined,unit='')=>v==null?'未知':`${Number(v.toFixed(1))}${unit}`;
const states={complete:'正餐已齐',partial:'部分记录',missing:'未记录'};
function Report({data:r}:{data:InsightsReport}){
  const [k,setK]=useState<typeof keys[number]>('kcal');
  const unit=k==='kcal'?' kcal':' g',m=r.metrics[k];
  const max=Math.max(1,...r.days.flatMap(d=>[d.totals[k]??0,d.target?.target[k]??0]));
  return <><header><small>SHIKE INSIGHTS / 记录覆盖</small><h3>{r.window.start} 至 {r.window.end}</h3><p>打卡 {r.recordedDays}/{r.window.length} 天 · 有历史目标 {r.targetDays} 天 · 可比较 {r.comparableDays} 天</p><p>已知营养覆盖：{r.nutritionCoverage===null?'无样本':Math.round(r.nutritionCoverage*100)+'%'}（{r.knownObservations}/{r.observationCount} 个摄入观察）</p></header>
    {r.recordedDays===0?<p role="status">这段时间尚未打卡。请先在「饮食打卡」记录实际餐食；未记录不等于零摄入。</p>:<div className={s.cards}>{keys.map(key=><div key={key}><small>日均已知{labels[key]}</small><strong>{fmt(r.metrics[key].knownMean,key==='kcal'?' kcal':' g')}</strong><small>有数值 {r.metrics[key].count} 天</small></div>)}</div>}
    <p>已知摄入不等于全天摄入。仅三餐均已记录（含明确跳过）、营养核算完整且有当日确认目标时比较。没有快照时不使用当前目标补算。</p>
    <label>趋势指标 <select value={k} onChange={e=>setK(e.target.value as typeof k)}>{keys.map(key=><option key={key} value={key}>{labels[key]}</option>)}</select></label>
    <p>目标范围 ±{100*m.tolerance}%：低于 {m.below} 天 / 范围内 {m.within} 天 / 高于 {m.above} 天。{r.comparableDays?`范围内占 ${Math.round(m.rate!*100)}%（${m.within}/${r.comparableDays}）`:'有效样本不足，不计算达成率。'}</p>
    {m.weekday.mean!==null&&m.weekend.mean!==null&&<p>正餐已齐的工作日：{fmt(m.weekday.mean,unit)}（{m.weekday.n} 天），周末：{fmt(m.weekend.mean,unit)}（{m.weekend.n} 天）。</p>}
    <h4>{labels[k]} · 每日趋势与打卡日历</h4><p>绿色：已知摄入；灰色：历史目标。点选日期查看数值与来源。</p>
    <div className={s.history}>{r.days.map(d=><details key={d.date}><summary><span>{d.date.slice(5)} · {states[d.state]}</span><span className={s.plot} aria-hidden="true">{[d.totals[k],d.target?.target[k]].map((n,i)=><i key={i} style={{width:`${(n??0)/max*100}%`,visibility:n==null?'hidden':undefined}}/>)}</span><span>{fmt(d.totals[k],unit)}</span></summary>
      <p>{d.date}：记录 {d.recorded} 餐，食用 {d.consumed} 餐，跳过 {d.skipped} 餐，未记录正餐 {d.unrecorded} 餐。</p><table><caption>已知摄入与历史目标</caption><thead><tr><th>指标</th><th>摄入</th><th>目标</th><th>差值</th></tr></thead><tbody>{keys.map(key=><tr key={key}><th>{labels[key]} ({key==='kcal'?'kcal':'g'})</th><td>{fmt(d.totals[key])}</td><td>{fmt(d.target?.target[key])}</td><td>{d.comparison?`${fmt(d.comparison[key].difference)} (${fmt(d.comparison[key].relative*100,'%')})`:'—'}</td></tr>)}</tbody></table>
      <p>体重 {fmt(d.weight.kg,' kg')} · 七天移动平均 {fmt(d.weight.sevenDayMean,' kg')}（实测 {d.weight.n}/7 天）</p>
      {d.target?<p>已确认 Fit 快照 #{d.target.revision} · {d.target.formula} · {d.target.confirmedAt}</p>:<p>无当日有效历史目标。</p>}</details>)}</div><small>生成于 {new Date(r.generatedAt).toLocaleString()} · {r.window.zone} · 不消耗 AI 额度</small></>;
}
function Load({account,end,n}:{account:string;end:string;n:number}){
  const [data,setData]=useState<InsightsReport|null>(null),[message,setMessage]=useState('');
  useEffect(()=>{const c=new AbortController();
    const start=new Date(Date.parse(end)-(n-1)*86400000).toISOString().slice(0,10),q=new URLSearchParams({start,end,zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
    (async()=>{try{const res=await fetch('/api/diet-insights?'+q,{credentials:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':account},signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)])});if(!res.ok){const error=await res.json() as {error?:string};throw Error(error.error||'洞察读取失败。');}const report=await res.json() as InsightsReport;if(!Array.isArray(report.days)||report.days.length!==n)throw Error('洞察数据不完整，请刷新。');if(!c.signal.aborted)setData(report);}catch(e){if(!c.signal.aborted)setMessage(e instanceof Error&&!(e instanceof TypeError)&&e.name!=='TimeoutError'?e.message:'暂时无法读取洞察，请重试。');}})();return ()=>c.abort();},[account,end,n]);
  return data?<><Report data={data}/><Advanced r={data} account={account}/></>:<p role="status">{message||'正在读取实际饮食记录…'}</p>;
}
type PanelProps={account?:string|null;onNextCycle:(days:7|30,end:string)=>void};
export function InsightsPanel(props:PanelProps){return <WeeklyCacheScope key={props.account??'guest'}><Panel {...props}/></WeeklyCacheScope>;}
function Panel({account,onNextCycle}:PanelProps){
  const [open,setOpen]=useState(false),[n,setN]=useState(7),[end,setEnd]=useState(''),[retry,setRetry]=useState(0);
  const today=()=>new Date().toLocaleDateString('sv-SE');
  const valid=!!end&&end<=today()&&Number.isInteger(n)&&n>=1&&n<=90;
  return <section className={s.panel} aria-label="饮食洞察"><button type="button" className="secondary" aria-expanded={open} onClick={()=>{if(!open)setEnd(today());setOpen(!open);}}>饮食洞察 · SHIKE Insights</button>{open&&<><h2>饮食洞察</h2>{!account?<p>登录后可查看 Plus 专属的跨日期分析。基础饮食打卡不需要 Plus。</p>:<>
    <Weights key={account} account={account} onChange={()=>setRetry(i=>i+1)}/><div className={s.controls}>{[7,30,90].map(v=><button type="button" key={v} className="secondary" aria-pressed={v===n} onClick={()=>setN(v)}>{v} 天</button>)}<label>自定义天数<input type="number" min="1" max="90" value={n||''} onChange={e=>setN(Number(e.target.value))}/></label><label>截至日期<input type="date" value={end} max={today()} onChange={e=>setEnd(e.target.value)}/></label><button type="button" className="secondary" onClick={()=>setRetry(i=>i+1)}>刷新洞察</button></div>
    {(n===7||n===30)?<button type="button" className="secondary" disabled={!valid} onClick={()=>onNextCycle(n,end)}>基于本周期记录生成下周规划</button>:<small>下周规划仅支持 7 或 30 天的记录区间。</small>}
    {valid?<Load key={`${account}:${end}:${n}:${retry}`} account={account} n={n} end={end}/>:<p>请选择不超过 90 天且不晚于今天的区间。</p>}</>}</>}</section>;
}
