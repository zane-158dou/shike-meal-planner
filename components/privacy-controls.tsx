'use client';
import {useEffect,useRef,useState} from 'react';
import {accountData} from '../lib/account-data-client';
import {clearTemplates} from '../lib/training-templates';
import {accountControlError,accountDeletionConfirmation,importStatus,privacyMessages} from '@/locales/account-controls/messages';
import {useI18n} from './i18n-provider';

type Props={accountId:string;onDeleted:()=>void};
type Notice={kind:'partExported'|'exported'|'checkEmail'}|{kind:'counts';counts:{status:string;count:number}[]}|{kind:'error';error:unknown};
export function PrivacyControls(props:Props){return <Controls key={props.accountId} {...props}/>;}
function Controls({accountId,onDeleted}:Props){
  const {locale}=useI18n(),m=privacyMessages[locale];
  const ctrl=useRef<AbortController|null>(null);useEffect(()=>{const c=new AbortController();ctrl.current=c;return ()=>c.abort();},[]);
  const [busy,setBusy]=useState(false),[notice,tell]=useState<Notice|null>(null),[code,setCode]=useState(''),[phrase,setPhrase]=useState(''),[cursor,setCursor]=useState<string|null>(null),[part,setPart]=useState(1);
  async function run(fn:(signal:AbortSignal)=>Promise<void>){const s=ctrl.current?.signal;if(!s||busy)return;setBusy(true);try{await fn(s);}catch(error){if(!s.aborted)tell({kind:'error',error});}finally{if(!s.aborted)setBusy(false);}}
  async function download(s:AbortSignal){let next=cursor;const pages:unknown[]=[],enc=new TextEncoder();let bytes=0;
    do{const p:{table:string;rows:unknown[];next:string|null}=await accountData(accountId,s,'?view=export'+(next?'&cursor='+encodeURIComponent(next):''));pages.push({table:p.table,rows:p.rows});bytes+=enc.encode(JSON.stringify(p)).length;next=p.next;}while(next&&bytes<6*1024*1024&&pages.length<100);
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'shike-account-v1',accountId,part,pages,next},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`shike-account-${part}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    setPart(next?part+1:1);setCursor(next);tell({kind:next?'partExported':'exported'});}
  const confirmation=accountDeletionConfirmation(locale,phrase),canDelete=confirmation!==null&&/^\d{6,10}$/.test(code);
  const status=!notice?'':notice.kind==='counts'?importStatus(locale,notice.counts):notice.kind==='error'?accountControlError(notice.error,locale,m.error):m[notice.kind];
  return <section aria-label={m.label}><h3>{m.title}</h3><p>{m.exportDescription}</p>
    <button disabled={busy} onClick={()=>run(download)}>{cursor?m.next:m.export}</button> <button disabled={busy} onClick={()=>run(async s=>{const {counts}=await accountData<{counts:{status:string;count:number}[]}>(accountId,s,'?view=status');tell({kind:'counts',counts});})}>{m.status}</button>
    <details><summary>{m.delete}</summary><p>{m.deleteDescription}</p><button disabled={busy} onClick={()=>run(async s=>{await accountData(accountId,s,'',{action:'delete-otp'});tell({kind:'checkEmail'});})}>{m.sendCode}</button>
    <label>{m.code}<input autoComplete="one-time-code" inputMode="numeric" maxLength={10} value={code} onChange={e=>setCode(e.target.value)}/></label><label>{m.enterPhrase(m.phrase)}<input value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
    <button disabled={busy||!canDelete} onClick={()=>{if(!canDelete)return;void run(async s=>{const r=await accountData<{providerPending:boolean}>(accountId,s,'',{action:'delete',confirmation,code});try{clearTemplates(accountId);}catch{window.alert(m.localFailure);}if(r.providerPending)window.alert(m.providerPending);onDeleted();});}}>{m.confirmDelete}</button></details><p role="status">{status}</p></section>;
}
