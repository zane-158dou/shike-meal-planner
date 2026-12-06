'use client';
import {useEffect,useState} from 'react';
import type {Weight} from '@/lib/weight-records';
import {useI18n} from '@/components/i18n-provider';
import {weightMessages} from '@/locales/diet-messages';
const today=()=>new Date().toLocaleDateString('sv-SE');
export function Weights({account,onChange}:{account:string;onChange:()=>void}){
 const {locale}=useI18n(),copy=weightMessages[locale];
 const [open,setOpen]=useState(false),[end,setEnd]=useState(today),[revision,refresh]=useState(0);
 return <section><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{copy.title}</button>{open&&<><p>{copy.privacy}</p><label>{copy.historyEnd}<input type="date" value={end} max={today()} onChange={e=>setEnd(e.target.value)}/></label>{end&&end<=today()&&<History key={account+end+revision} account={account} end={end} done={()=>{refresh(i=>i+1);onChange();}}/>}</>}</section>;
}
function History({account,end,done}:{account:string;end:string;done:()=>void}){
 const {locale}=useI18n(),copy=weightMessages[locale];
 const [rows,setRows]=useState<Weight[]>(),[msg,setMsg]=useState<{key:'loadFailed'|'saveFailed'}|{text:string}>(),[busy,setBusy]=useState(false),[chosen,choose]=useState(end);
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone,start=new Date(Date.parse(end)-29*86400000).toISOString().slice(0,10);
 useEffect(()=>{const c=new AbortController();fetch('/api/weight-records?'+new URLSearchParams({start,end,zone}),{headers:{'X-Shike-Expected-Account':account},cache:'no-store',signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)])}).then(async r=>{if(!r.ok)throw Error();const v=await r.json() as {records:Weight[]};if(!c.signal.aborted)setRows(v.records);}).catch(()=>{if(!c.signal.aborted)setMsg({key:'loadFailed'});});return()=>c.abort();},[account,start,end,zone]);
 const row=rows?.find(w=>w.date===chosen);
 async function submit(form:FormData|null){if(busy||!rows||(!form&&(!row||!window.confirm(copy.deleteConfirm))))return;setBusy(true);try{const r=await fetch('/api/weight-records',{method:'POST',headers:{'Content-Type':'application/json','X-Shike-Expected-Account':account},body:JSON.stringify({date:chosen,zone,expected:row?.revision??null,...(form?{action:'save',value:Number(form.get('value')),unit:form.get('unit'),note:form.get('note')}:{action:'delete'})}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(((await r.json()) as {error?:string}).error);done();}catch(e){setMsg(e instanceof Error&&e.message?{text:e.message}:{key:'saveFailed'});}finally{setBusy(false);}}
 return <><p role="status">{msg&&('key' in msg?copy[msg.key]:msg.text)}</p>{rows&&<><h4>{copy.history(rows.length)}</h4>{rows.map(w=><button className="subtle" key={w.date} type="button" onClick={()=>choose(w.date)}>{w.date} · {w.value} {w.unit}</button>)}<label>{copy.date}<input type="date" min={start} max={end} value={chosen} onChange={e=>choose(e.target.value)}/></label>{chosen>=start&&chosen<=end&&<form key={chosen} onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget));}}><fieldset disabled={busy}><legend>{row?copy.edit:copy.add}</legend><label>{copy.weight}<input name="value" required type="number" min="0.01" max="1500" step="any" defaultValue={row?.value}/></label><label>{copy.unit}<select name="unit" defaultValue={row?.unit??'kg'}><option>kg</option><option>lb</option></select></label><label>{copy.note}<input name="note" maxLength={200} defaultValue={row?.note}/></label>{row&&<small>{copy.conversion((row.value*(row.unit==='kg'?1/0.45359237:0.45359237)).toFixed(2),row.unit==='kg'?'lb':'kg',row.updated_at)}</small>}<button type="submit">{copy.save}</button>{row&&<button type="button" onClick={()=>void submit(null)}>{copy.delete}</button>}</fieldset></form>}</>}</>;
}
