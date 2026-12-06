'use client';
import {useEffect,useRef,useState} from 'react';
import {previewGuest,type GuestItem} from '../lib/account-data-guest';
import {accountData} from '../lib/account-data-client';
import {accountControlError,guestImportMessages,privacyMessages} from '@/locales/account-controls/messages';
import {useI18n} from './i18n-provider';

type Notice={kind:'lastComplete'|'previewError'|'laterNotice'|'skipNotice'}|{kind:'progress';n:number;total:number}|{kind:'completed';n:number;archived:number}|{kind:'paused';n:number;error:unknown};
export function GuestImportPrompt({accountId}:{accountId:string}){return <Prompt key={accountId} account={accountId}/>;}
function Prompt({account}:{account:string}){
  const {locale}=useI18n(),m=guestImportMessages[locale];
  const key='shike.account.import.choice.'+account,ctrl=useRef<AbortController|null>(null);
  const [items,setItems]=useState<GuestItem[]>([]),[collapsed,collapse]=useState(false),[busy,setBusy]=useState(false),[notice,tell]=useState<Notice|null>(null);
  useEffect(()=>{const abort=new AbortController();ctrl.current=abort;
    queueMicrotask(()=>{if(abort.signal.aborted)return;try{setItems(previewGuest(localStorage));const choice=localStorage.getItem(key);collapse(!!choice);if(choice==='done')tell({kind:'lastComplete'});}catch{tell({kind:'previewError'});}});
    return ()=>abort.abort();},[key]);
  function remember(value:string){try{localStorage.setItem(key,value);}catch{/* Only a prompt preference. */}}
  async function start(){const signal=ctrl.current?.signal;if(!signal||busy)return;setBusy(true);let n=0,archived=0;
    try{for(const item of items){tell({kind:'progress',n:n+1,total:items.length});const r=await accountData<{status:string}>(account,signal,'',{action:'import',consent:true,item});n++;if(r.status==='archive-only')archived++;}
      tell({kind:'completed',n,archived});remember('done');collapse(true);
    }catch(error){if(!signal.aborted)tell({kind:'paused',n:n+1,error});}finally{if(!signal.aborted)setBusy(false);}}
  const message=!notice?'':notice.kind==='progress'?m.progress(notice.n,notice.total):notice.kind==='completed'?m.completed(notice.n,notice.archived):notice.kind==='paused'?m.paused(notice.n,accountControlError(notice.error,locale,privacyMessages[locale].error)):m[notice.kind];
  const status=message?<p className="fine-print" role="status">{message}</p>:null;
  if(!items.length)return status;
  return (
    <section className="guest-import" aria-label={m.label}>
      <h2>{m.title}</h2>
      {status}
      {collapsed ? (
        <button type="button" className="secondary" onClick={()=>collapse(false)}>{m.openPreview}</button>
      ) : (
        <>
          <p className="fine-print">{m.description}</p>
          <details>
            <summary>{m.preview(items.length)}</summary>
            <ul>{items.map((v,i)=><li key={i}>{v.kind==='workspace'?m.workspace(v.workspace.startDate,v.workspace.slots.length,v.workspace.extras.length,v.workspace.checked.length):v.kind==='favorite'?m.favorite(v.favorite.model.title):v.kind==='custom'?m.custom(v.recipe.title):m.checked(v.checked.length)}</li>)}</ul>
          </details>
          <div className="button-row guest-import-actions">
            <button type="button" className="primary" disabled={busy} onClick={start}>{m.agree}</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>{collapse(true);tell({kind:'laterNotice'});}}>{m.later}</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>{remember('skip');collapse(true);tell({kind:'skipNotice'});}}>{m.skip}</button>
          </div>
        </>
      )}
    </section>
  );
}
