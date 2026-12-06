'use client';
import {useEffect,useRef,useState} from 'react';
import type {Proposal} from '@/lib/next-cycle';
import type {WeeklyOptions} from '@/lib/weekly-options';
import {selectedOptions} from '@/lib/next-cycle-options';
import {useI18n} from '@/components/i18n-provider';
import {nextCycleCopy,nextCycleError,nextCycleEvidence} from '@/lib/weekly-panel-copy';

type Props={sourcePeriod?:{days:number;end:string};account:string;current:()=>boolean;options:WeeklyOptions;avoid:string[];accept:(o:WeeklyOptions)=>void};
type Notice='kept'|'incomplete'|'changed'|'failure'|{error?:string;code?:string}|null;
export function NextCyclePanel({sourcePeriod,account,current,options,avoid,accept}:Props){
  const {locale}=useI18n(),copy=nextCycleCopy(locale);
  const [days,period]=useState(String(sourcePeriod?.days??7)),[report,show]=useState<Proposal|null>(null),[ids,select]=useState<string[]>([]);
  const [busy,wait]=useState(false),[notice,tell]=useState<Notice>(null),flight=useRef<AbortController|null>(null);
  useEffect(()=>()=>flight.current?.abort(),[]);
  const choices=report?.candidates.filter(c=>{
    const after=selectedOptions(options,[c],[c.id],avoid);
    return after.likes.length!==options.likes.length||after.weights.efficiency!==options.weights.efficiency;
  })??[];
  async function load(confirm=false){
    if(!current()||flight.current||(confirm&&!ids.length))return;
    const c=new AbortController();flight.current=c;wait(true);tell(null);
    const reject=(notice:Notice)=>{show(null);select([]);tell(notice);};
    try{
      const q=new URLSearchParams({days,zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
      if(sourcePeriod)q.set('end',sourcePeriod.end);
      const res=await fetch('/api/next-cycle?'+q,{cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'error',signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),headers:{'X-Shike-Expected-Account':account,...(confirm&&report?{'X-Shike-Suggestion-Version':report.version}:{})}});
      const data=await res.json() as Proposal & {error?:string;code?:string};if(c.signal.aborted||!current())return;
      if(!res.ok)return reject({error:data?.error,code:data?.code});
      if(!data?.coverage||data.window?.length!==Number(days)||!Array.isArray(data.candidates)||typeof data.version!=='string')return reject('incomplete');
      if(confirm){if(data.version!==report?.version)return reject('changed');accept(selectedOptions(options,data.candidates,ids,avoid));}
      else show(data);
      select([]);
    }catch{if(!c.signal.aborted&&current())reject('failure');}
    finally{if(flight.current===c){flight.current=null;if(!c.signal.aborted&&current())wait(false);}}
  }
  return <section aria-label={copy.region}><h4>{copy.heading}</h4><p>{copy.help}</p>
    <label>{copy.interval} <select disabled={busy} value={days} onChange={e=>{period(e.target.value);show(null);select([]);tell(null);}}><option value="7">{copy.last7}</option><option value="30">{copy.last30}</option></select></label>{' '}
    <button type="button" className="secondary" disabled={busy} onClick={()=>void load()}>{copy.load}</button>
    {busy&&<p role="status">{copy.checking}</p>}{notice&&<p role="alert">{typeof notice==='string'?copy[notice]:nextCycleError(locale,notice.error,notice.code)}</p>}
    {report&&<><p>{copy.coverage(report,days)}</p>
    {!choices.length?<p role="status">{!report.coverage.recordedDays?copy.noRecords:copy.noChoices}{copy.continue}</p>:<><fieldset disabled={busy}><legend>{copy.select}</legend>{choices.map(c=><label key={c.id} style={{display:'block'}}><input type="checkbox" checked={ids.includes(c.id)} disabled={!ids.includes(c.id)&&c.change.kind==='like'&&selectedOptions(options,choices,ids,avoid).likes.length>=24} onChange={e=>select(e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/>{copy.choice(c,options.weights.efficiency)}<small style={{display:'block'}}>{nextCycleEvidence(locale,c)}</small></label>)}</fieldset>
    <button type="button" className="secondary" disabled={busy||!ids.length} onClick={()=>void load(true)}>{copy.confirm}</button></>}
    <button type="button" className="secondary" disabled={busy} onClick={()=>{show(null);select([]);tell('kept');}}>{copy.keep}</button></>}
  </section>;
}
