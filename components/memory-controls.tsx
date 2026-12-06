'use client';
import {useState,useEffect,useCallback,useRef} from 'react';
import type {MemoryView} from '@/lib/food-memory';
import {ingredientDisplay} from '@/lib/ingredient-i18n';
import {accountControlError,memoryMessages} from '@/locales/account-controls/messages';
import {useI18n} from './i18n-provider';

export function MemoryControls({accountId}:{accountId:string}) {
  const {locale}=useI18n(),m=memoryMessages[locale];
  const [view,setView]=useState<MemoryView|null>(null),[error,setError]=useState<{kind:'read'}|{kind:'request';error:unknown}|null>(null),[busy,setBusy]=useState(false),[name,setName]=useState('');
  const ctrl=useRef<AbortController|null>(null);
  const update=useCallback(async(body?:Record<string,unknown>)=>{
    ctrl.current?.abort();const c=new AbortController();ctrl.current=c;
    const options={credentials:'same-origin',mode:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':accountId,'Content-Type':'application/json'},signal:AbortSignal.any([c.signal,AbortSignal.timeout(12000)])} as const;
    try {setBusy(true);setError(null);if(body){const r=await fetch('/api/memory',{...options,method:'POST',body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json() as {error:string}).error);}
      const r=await fetch('/api/memory',options);if(!r.ok){if(!c.signal.aborted)setError({kind:'read'});return;}const v=await r.json() as MemoryView;if(!c.signal.aborted){setView(v);if(body)setName('');}
    }catch(error){if(!c.signal.aborted)setError({kind:'request',error});}finally{if(!c.signal.aborted)setBusy(false);}
  },[accountId]);
  useEffect(()=>{const t=setTimeout(()=>void update(),0);return()=>{clearTimeout(t);ctrl.current?.abort();};},[update]);
  return <section className="memory-notes" aria-label={m.title}><h3>{m.title}</h3><p>{m.description}</p>
    {view?<><button className="secondary" disabled={busy} aria-pressed={view.enabled} onClick={()=>void update({action:'enable',enabled:!view.enabled})}>{view.enabled?m.disable:m.enable}</button>
    {view.enabled&&<div className="field"><label>{m.ingredient}<input maxLength={24} value={name} onChange={e=>setName(e.target.value)} placeholder={m.placeholder}/></label>{(['like','dislike'] as const).map(v=><button key={v} className="secondary" disabled={busy||!name.trim()} onClick={()=>void update({action:'confirm',ingredient:name,value:v})}>{m[v]}</button>)}</div>}
    {!view.items.length?<p>{m.empty}</p>:<ul>{view.items.map(x=><li key={x.ingredient}><strong>{locale==='en'?ingredientDisplay(x.ingredient,locale):x.ingredient}</strong> · {x.confirmed?(x.confirmed==='like'?m.liked:m.disliked):m.swaps(x.swaps)}{view.enabled&&x.swaps>=3&&!x.confirmed&&<button className="text-link" disabled={busy} onClick={()=>void update({action:'confirm',ingredient:x.ingredient,value:'dislike'})}>{m.confirmDislike}</button>} <button className="text-link" disabled={busy} onClick={()=>void update({action:'forget',ingredient:x.ingredient})}>{m.forget}</button></li>)}</ul>}
    {view.items.length>0&&<button className="text-link" disabled={busy} onClick={()=>{if(window.confirm(m.clearPrompt))void update({action:'clear'});}}>{m.clear}</button>}</>:<button className="text-link" disabled={busy} onClick={()=>void update()}>{m.load}</button>}{error&&<p role="alert">{error.kind==='read'?m.readError:accountControlError(error.error,locale,m.error)}</p>}</section>;
}
