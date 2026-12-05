'use client';
import {useEffect,useRef,useState} from 'react';
import type {Proposal} from '@/lib/next-cycle';
import type {WeeklyOptions} from '@/lib/weekly-options';
import {selectedOptions} from '@/lib/next-cycle-options';

type Props={sourcePeriod?:{days:number;end:string};account:string;current:()=>boolean;options:WeeklyOptions;avoid:string[];accept:(o:WeeklyOptions)=>void};
export function NextCyclePanel({sourcePeriod,account,current,options,avoid,accept}:Props){
  const [days,period]=useState(String(sourcePeriod?.days??7)),[report,show]=useState<Proposal|null>(null),[ids,select]=useState<string[]>([]);
  const [busy,wait]=useState(false),[message,tell]=useState(''),flight=useRef<AbortController|null>(null);
  useEffect(()=>()=>flight.current?.abort(),[]);
  const choices=report?.candidates.filter(c=>{
    const after=selectedOptions(options,[c],[c.id],avoid);
    return after.likes.length!==options.likes.length||after.weights.efficiency!==options.weights.efficiency;
  })??[];
  async function load(confirm=false){
    if(!current()||flight.current||(confirm&&!ids.length))return;
    const c=new AbortController();flight.current=c;wait(true);tell('');
    try{
      const q=new URLSearchParams({days,zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
      if(sourcePeriod)q.set('end',sourcePeriod.end);
      const res=await fetch('/api/next-cycle?'+q,{cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'error',signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),headers:{'X-Shike-Expected-Account':account,...(confirm&&report?{'X-Shike-Suggestion-Version':report.version}:{})}});
      const data=await res.json() as Proposal & {error?:string};if(c.signal.aborted||!current())return;
      if(!res.ok)throw Error(data?.error||'建议暂不可用。');
      if(!data?.coverage||data.window?.length!==Number(days)||!Array.isArray(data.candidates)||typeof data.version!=='string')throw Error('建议数据不完整。');
      if(confirm){if(data.version!==report?.version)throw Error('记录已变化，请重新读取。');accept(selectedOptions(options,data.candidates,ids,avoid));}
      else show(data);
      select([]);
    }catch(e){if(!c.signal.aborted&&current()){show(null);select([]);tell(e instanceof Error&&!(e instanceof TypeError)&&e.name!=='TimeoutError'?e.message:'建议读取失败，请重试。');}}
    finally{if(flight.current===c){flight.current=null;if(!c.signal.aborted&&current())wait(false);}}
  }
  return <section aria-label="下一周期建议"><h4>基于实际记录规划下周</h4><p>仅调整本次优化偏好，不改变身体档案、营养目标或安全限制。未记录不表示不喜欢，摄入少也不代表需求低。</p>
    <label>近期记录区间 <select disabled={busy} value={days} onChange={e=>{period(e.target.value);show(null);select([]);tell('');}}><option value="7">最近 7 天</option><option value="30">最近 30 天</option></select></label>{' '}
    <button type="button" className="secondary" disabled={busy} onClick={()=>void load()}>读取本周期建议</button>
    {busy&&<p role="status">正在核对记录与权益…</p>}{message&&<p role="alert">{message}</p>}
    {report&&<><p>{report.window.start} 至 {report.window.end} · 完整三餐 {report.coverage.fullDays}/{days} 天（至少 {report.coverage.requiredDays} 天） · 已知营养覆盖 {report.coverage.nutrition===null?'无样本':Math.round(report.coverage.nutrition*100)+'%'}（至少 75%） · 有效历史目标 {report.coverage.targetDays} 天。</p>
    {!choices.length?<p role="status">{!report.coverage.recordedDays?'本周期没有饮食打卡。':'样本不足或没有适用的参数调整。'}可保留当前参数继续预览。</p>:<><fieldset disabled={busy}><legend>只勾选愿意试用的调整；其余不采纳</legend>{choices.map(c=><label key={c.id} style={{display:'block'}}><input type="checkbox" checked={ids.includes(c.id)} disabled={!ids.includes(c.id)&&c.change.kind==='like'&&selectedOptions(options,choices,ids,avoid).likes.length>=24} onChange={e=>select(e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/>{c.change.kind==='like'?`${c.change.name}：未优先 → 本周期优先`:`烹饪效率权重：${options.weights.efficiency} → ${c.change.value}`}（信心：{c.confidence}）<small style={{display:'block'}}>{c.evidence}</small></label>)}</fieldset>
    <button type="button" className="secondary" disabled={busy||!ids.length} onClick={()=>void load(true)}>采用所选参数</button></>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{show(null);select([]);tell('已保留当前参数。');}}>保留当前参数</button></>}
  </section>;
}
