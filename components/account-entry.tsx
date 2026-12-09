"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { CircleUserRound, LoaderCircle, Mail, X } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { accountEntryCopy, accountErrorText, accountRetryLabel, type AccountNotice, type AccountResponseError } from '@/lib/account-entry-copy';
import { ShikeDialog } from './shike-dialog';
import styles from './account-entry.module.css';
import { PersonalCenter, type ProfileTab } from './personal-center';
import { MembershipPanel } from './membership-panel';
import { membershipCopy } from '@/lib/membership-copy';
import center from './personal-center.module.css';
import type { ProfileData } from '../lib/profile-types';

type Member = { id:string; email:string; role:'user'|'admin'; membership:'free'|'plus' };
export type AccountRetry = { label:string; run:()=>void };
export type AccountActions = { open: (section?:ProfileTab, opener?:HTMLElement) => void };
type Action = 'otp'|'verify'|'logout';
function isMember(value:unknown): value is Member {
  if (!value || typeof value !== 'object') return false;
  const u = value as Partial<Member>;
  return typeof u.id==='string' && typeof u.email==='string' && (u.role==='user'||u.role==='admin') && (u.membership==='free'||u.membership==='plus');
}

export function AccountEntry({retry,clearRetry,notify,onMemberChange,profile,onProfileChange,onDietLog,actions,refined=false}:{actions:Ref<AccountActions>;refined?:boolean;retry:AccountRetry|null;clearRetry:()=>void;notify:(message:string)=>void;onMemberChange:(id:string|null)=>void;profile:ProfileData|null;onProfileChange:(data:ProfileData)=>void;onDietLog:()=>void}) {
  const {locale}=useI18n();
  const copy=accountEntryCopy[locale];
  // Read the latest copy for async toasts without restarting session checks on locale changes.
  const latestCopy=useRef(copy);
  useEffect(()=>{latestCopy.current=copy;},[copy]);
  const [user,setUser]=useState<Member|null>(null);
  const [open,setOpen]=useState(Boolean(retry));
  const [section,setSection]=useState<ProfileTab>();
  const [opener,setOpener]=useState<HTMLElement|null>(null);
  const [step,setStep]=useState<'email'|'code'>('email');
  const [email,setEmail]=useState('');
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState<Action|null>(null);
  const [error,setError]=useState<AccountResponseError|'unavailable'|null>(null);
  const [sessionWarning,setSessionWarning]=useState(false);
  const [notice,setNotice]=useState<AccountNotice|null>(null);
  const active=useRef<AbortController|null>(null);
  const generation=useRef(0);
  const input=useRef<HTMLInputElement>(null);
  const resumeButton=useRef<HTMLButtonElement>(null);
  const consumed=useRef(false);
  const previous=useRef<Member|null>(null);
  const sessionChanges=useRef<BroadcastChannel|null>(null);
  const reported=useRef<string|null|undefined>(undefined);
  const commitUser=useCallback((u:Member|null)=>{previous.current=u;setUser(u);const id=u?.id??null;if(id!==reported.current){reported.current=id;onMemberChange(id);}},[onMemberChange]);
  const cancelRequests=useCallback(()=>{generation.current++;active.current?.abort();},[]);
  const restore=useCallback(async()=>{
    if(active.current)return;
    const token=++generation.current;
    try {
      const r=await fetch('/api/auth/session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(10000)});
      const d=await r.json() as {user?:unknown}|null;
      if(token!==generation.current)return;
      if(!r.ok || (d?.user!==null && !isMember(d?.user)))throw Error();
      if(previous.current && !d.user)notify(latestCopy.current.expiredToast);
      commitUser(d.user);setSessionWarning(false);
    }catch{if(token===generation.current)setSessionWarning(true);}
  },[commitUser,notify]);
  const openSection=useCallback((next?:ProfileTab, source?:HTMLElement)=>{
    setOpener(source??(document.activeElement instanceof HTMLElement?document.activeElement:null));
    setSection(next);setOpen(true);void restore();
  },[restore]);
  useImperativeHandle(actions,()=>({open:openSection}),[openSection]);
  useEffect(()=>{
    const check=()=>{if(!document.hidden)void restore();};
    const initial=setTimeout(check,0);
    // A sibling tab changed its cookie. The message is only an invalidation; identity comes from the server.
    const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('shike:session-changed'):null;
    sessionChanges.current=channel;if(channel)channel.onmessage=()=>void restore();
    window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);
    const timer=setInterval(check,60000);
    return ()=>{sessionChanges.current=null;channel?.close();clearTimeout(initial);clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);cancelRequests();};
  },[restore,cancelRequests]);
  useEffect(()=>{
    if(open){if(user && retry)resumeButton.current?.focus();else input.current?.focus();}
  },[open,step,user,retry]);

  function dismiss(){
    generation.current++;active.current?.abort();active.current=null;
    setOpen(false);setBusy(null);setEmail('');setCode('');setStep('email');setError(null);setNotice(null);clearRetry();
  }
  async function submit(action:Action){
    if(active.current)return;
    const request=new AbortController();active.current=request;generation.current++;
    setBusy(action);setError(null);setNotice(null);
    try {
      const body=action==='logout'?{}:action==='otp'?{email:email.trim()}:{email:email.trim(),code};
      const r=await fetch(`/api/auth/${action}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.any([request.signal,AbortSignal.timeout(20000)])});
      const d=await r.json().catch(()=>null) as {ok?:unknown;user?:unknown;error?:unknown;code?:unknown}|null;
      if(request.signal.aborted)return;
      if(!r.ok){setError({status:r.status,code:d?.code,error:d?.error});return;}
      if(action!=='verify' && d?.ok!==true)throw Error();
      setSessionWarning(false);
      if(action==='otp'){setEmail(email.trim());setCode('');setStep('code');setNotice(step==='code'?'codeResent':'codeSent');requestAnimationFrame(()=>input.current?.focus());}
      if(action==='verify'){if(!isMember(d?.user))throw Error();commitUser(d.user);setCode('');setEmail('');setStep('email');setNotice('signInSuccess');if(!retry&&!section){dismiss();notify(latestCopy.current.signedIn);}}
      if(action==='logout'){commitUser(null);dismiss();notify(latestCopy.current.signedOut);}
      if(action==='verify'||action==='logout')sessionChanges.current?.postMessage('refresh');
    }catch{if(!request.signal.aborted)setError('unavailable');}
    finally{if(active.current===request){active.current=null;setBusy(null);}}
  }
  const membershipOnly=!!user&&!retry&&section==='membership';
  const title=user?(retry?copy.myAccount:membershipOnly?membershipCopy[locale].title:copy.myShike):step==='code'?copy.verifyEmail:copy.signInTitle;
  const retryLabel=retry?accountRetryLabel(locale,retry.label):'';
  const errorText=error?accountErrorText(locale,error):'';
  return <>
    <button id="shike-account-entry" className={`secondary ${styles.trigger}`} aria-haspopup="dialog" onClick={event=>openSection(undefined,event.currentTarget)}><CircleUserRound size={18} aria-hidden="true"/>{user?copy.account:copy.signIn}</button>
    {open&&<ShikeDialog titleId="account-title" className={`${user&&!retry?center.dialog:styles.dialog} ${refined?styles.sheet:''}`} returnFocus={opener} onDismiss={dismiss}>
      <div className="modal-heading"><h2 id="account-title">{title}</h2><button className="icon-button" aria-label={copy.close} onClick={dismiss}><X size={20}/></button></div>
      <div className={styles.body}>
        {sessionWarning&&!errorText&&<p className="inline-error" role="status">{copy.unavailable}</p>}
        {user&&membershipOnly?<MembershipPanel key={user.id} accountId={user.id} isCurrent={()=>previous.current?.id===user.id} onExpired={()=>{cancelRequests();commitUser(null);setNotice('expiredNotice');}}/>:user?<>
          {retry?<><div className={styles.identity}><CircleUserRound size={28} aria-hidden="true"/><div><strong>{user.email}</strong><small>{user.membership==='plus'?copy.plus:copy.free} · {user.role==='admin'?copy.admin:copy.member}</small></div></div>
          <p className={styles.note}>{copy.resumeNote(retryLabel)}</p></>:<PersonalCenter key={user.id} initialTab={section} member={user} profile={profile} isCurrent={()=>previous.current?.id===user.id} onProfileChange={onProfileChange} onExpired={()=>{cancelRequests();commitUser(null);setNotice('expiredNotice');}}/>}
          {!retry&&<button type="button" className="secondary" onClick={()=>{dismiss();onDietLog();}}>{copy.dietLog}</button>}
          {retry?<><button ref={resumeButton} className="primary" onClick={()=>{if(consumed.current)return;consumed.current=true;dismiss();retry.run();}}>{copy.resume(accountRetryLabel(locale,retry.label,true))}</button><button className="secondary" onClick={dismiss}>{copy.skipResume}</button></>:<button className="secondary" disabled={!!busy} onClick={()=>void submit('logout')}>{busy?copy.signingOut:copy.signOut}</button>}
        </>:<form className={styles.form} onSubmit={e=>{e.preventDefault();void submit(step==='email'?'otp':'verify');}}>
          <p className={styles.note}>{step==='code'?<>{copy.checkEmailBefore}<strong>{email}</strong>{copy.checkEmailAfter}</>:retry?copy.retryNote(retryLabel):copy.signInNote}</p>
          <div className="field"><label htmlFor="account-input">{step==='email'?copy.email:copy.code}</label>
            {step==='email'?<input key="email" ref={input} id="account-input" type="email" autoComplete="email" required maxLength={254} readOnly={!!busy} placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)}/>:<input key="code" ref={input} id="account-input" type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" title={copy.codeTitle} maxLength={10} readOnly={!!busy} placeholder={copy.codePlaceholder} value={code} onChange={e=>setCode(e.target.value)}/>}
          </div>
          <button className="primary" disabled={!!busy}>{busy?<LoaderCircle size={17} className="spin"/>:<Mail size={17}/>} {busy==='otp'?copy.sending:busy==='verify'?copy.verifying:step==='email'?copy.sendCode:copy.verifyAndSignIn}</button>
          <div className={styles.links}>{step==='code'&&<><button type="button" className="text-link" disabled={!!busy} onClick={()=>{setStep('email');setCode('');setError(null);setNotice(null);}}>{copy.changeEmail}</button><button type="button" className="text-link" disabled={!!busy} onClick={()=>void submit('otp')}>{copy.resend}</button></>}<button type="button" className="subtle" onClick={dismiss}>{copy.cancel}</button></div>
        </form>}
        <div role="status" className={styles.status}>{notice?copy[notice]:null}</div>
        {errorText&&<p className="inline-error" role="alert">{errorText}</p>}
      </div>
    </ShikeDialog>}
  </>;
}
