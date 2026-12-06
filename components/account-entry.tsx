"use client";

import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { CircleUserRound, LoaderCircle, Mail, X } from 'lucide-react';
import { ShikeDialog } from './shike-dialog';
import styles from './account-entry.module.css';
import { PersonalCenter } from './personal-center';
import center from './personal-center.module.css';
import type { ProfileData } from '../lib/profile-types';

type Member = { id:string; email:string; role:'user'|'admin'; membership:'free'|'plus' };
export type AccountRetry = { label:string; run:()=>void };
type Action = 'otp'|'verify'|'logout';
const unavailable = '账户服务暂时不可用，请稍后重试。你仍可使用本地规划。';
function isMember(value:unknown): value is Member {
  if (!value || typeof value !== 'object') return false;
  const u = value as Partial<Member>;
  return typeof u.id==='string' && typeof u.email==='string' && (u.role==='user'||u.role==='admin') && (u.membership==='free'||u.membership==='plus');
}

export function AccountEntry({retry,clearRetry,notify,onMemberChange,profile,onProfileChange,onDietLog,trigger}:{trigger:Ref<HTMLButtonElement>;retry:AccountRetry|null;clearRetry:()=>void;notify:(message:string)=>void;onMemberChange:(id:string|null)=>void;profile:ProfileData|null;onProfileChange:(data:ProfileData)=>void;onDietLog:()=>void}) {
  const [user,setUser]=useState<Member|null>(null);
  const [open,setOpen]=useState(Boolean(retry));
  const [step,setStep]=useState<'email'|'code'>('email');
  const [email,setEmail]=useState('');
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState<Action|null>(null);
  const [error,setError]=useState('');
  const [sessionWarning,setSessionWarning]=useState('');
  const [notice,setNotice]=useState('');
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
      if(previous.current && !d.user)notify('登录状态已过期。设备上的计划已保留。');
      commitUser(d.user);setSessionWarning('');
    }catch{if(token===generation.current)setSessionWarning(unavailable);}
  },[commitUser,notify]);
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
    setOpen(false);setBusy(null);setEmail('');setCode('');setStep('email');setError('');setNotice('');clearRetry();
  }
  async function submit(action:Action){
    if(active.current)return;
    const request=new AbortController();active.current=request;generation.current++;
    setBusy(action);setError('');setNotice('');
    try {
      const body=action==='logout'?{}:action==='otp'?{email:email.trim()}:{email:email.trim(),code};
      const r=await fetch(`/api/auth/${action}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.any([request.signal,AbortSignal.timeout(20000)])});
      const d=await r.json().catch(()=>null) as {ok?:unknown;user?:unknown;error?:unknown}|null;
      if(request.signal.aborted)return;
      if(!r.ok)throw Error(r.status>=500?unavailable:typeof d?.error==='string'?d.error:'请求失败，请重试。');
      if(action!=='verify' && d?.ok!==true)throw Error(unavailable);
      setSessionWarning('');
      if(action==='otp'){setEmail(email.trim());setCode('');setStep('code');setNotice(step==='code'?'新验证码已发送，请使用最新邮件中的验证码。':'验证码已发送，请查看邮箱。');requestAnimationFrame(()=>input.current?.focus());}
      if(action==='verify'){if(!isMember(d?.user))throw Error(unavailable);commitUser(d.user);setCode('');setEmail('');setStep('email');setNotice('登录成功。');if(!retry){dismiss();notify('已登录食刻。');}}
      if(action==='logout'){commitUser(null);dismiss();notify('已退出登录，设备上的计划已保留。');}
      if(action==='verify'||action==='logout')sessionChanges.current?.postMessage('refresh');
    }catch(e){if(!request.signal.aborted)setError(e instanceof Error && !(e instanceof TypeError) && e.name!=='TimeoutError'?e.message:unavailable);}
    finally{if(active.current===request){active.current=null;setBusy(null);}}
  }
  const title=user?(retry?'我的账户':'我的食刻'):step==='code'?'验证邮箱':'登录食刻';
  return <>
    <button ref={trigger} id="shike-account-entry" className={`secondary ${styles.trigger}`} aria-haspopup="dialog" onClick={()=>{setOpen(true);void restore();}}><CircleUserRound size={18} aria-hidden="true"/>{user?'账户':'登录'}</button>
    {open&&<ShikeDialog titleId="account-title" className={user&&!retry?center.dialog:styles.dialog} onDismiss={dismiss}>
      <div className="modal-heading"><h2 id="account-title">{title}</h2><button className="icon-button" aria-label="关闭账户窗口" onClick={dismiss}><X size={20}/></button></div>
      <div className={styles.body}>
        {sessionWarning&&!error&&<p className="inline-error" role="status">{sessionWarning}</p>}
        {user?<>
          {retry?<><div className={styles.identity}><CircleUserRound size={28} aria-hidden="true"/><div><strong>{user.email}</strong><small>{user.membership==='plus'?'Plus 会员':'免费账户'} · {user.role==='admin'?'管理员':'普通用户'}</small></div></div>
          <p className={styles.note}>已登录。是否按刚才的选择重新生成{retry.label}？</p></>:<PersonalCenter key={user.id} member={user} profile={profile} isCurrent={()=>previous.current?.id===user.id} onProfileChange={onProfileChange} onExpired={()=>{cancelRequests();commitUser(null);setNotice('登录状态已过期，请重新登录。');}}/>}
          {!retry&&<button type="button" className="secondary" onClick={()=>{dismiss();onDietLog();}}>查看我的饮食打卡</button>}
          {retry?<><button ref={resumeButton} className="primary" onClick={()=>{if(consumed.current)return;consumed.current=true;dismiss();retry.run();}}>重新生成{retry.label}</button><button className="secondary" onClick={dismiss}>暂不生成</button></>:<button className="secondary" disabled={!!busy} onClick={()=>void submit('logout')}>{busy?'正在退出…':'退出登录'}</button>}
        </>:<form className={styles.form} onSubmit={e=>{e.preventDefault();void submit(step==='email'?'otp':'verify');}}>
          <p className={styles.note}>{step==='code'?<>验证码已发往 <strong>{email}</strong>。请检查收件箱或垃圾邮件。</>:retry?`使用共享模型生成${retry.label}需要登录。刚才的选择已保留。`:'通过邮箱验证码登录，即可使用共享模型。本地菜谱规划无需登录。'}</p>
          <div className="field"><label htmlFor="account-input">{step==='email'?'邮箱地址':'邮箱验证码'}</label>
            {step==='email'?<input key="email" ref={input} id="account-input" type="email" autoComplete="email" required maxLength={254} readOnly={!!busy} placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)}/>:<input key="code" ref={input} id="account-input" type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" title="请输入 6 至 10 位数字" maxLength={10} readOnly={!!busy} placeholder="6 至 10 位数字" value={code} onChange={e=>setCode(e.target.value)}/>}
          </div>
          <button className="primary" disabled={!!busy}>{busy?<LoaderCircle size={17} className="spin"/>:<Mail size={17}/>} {busy==='otp'?'正在发送…':busy==='verify'?'正在验证…':step==='email'?'发送验证码':'验证并登录'}</button>
          <div className={styles.links}>{step==='code'&&<><button type="button" className="text-link" disabled={!!busy} onClick={()=>{setStep('email');setCode('');setError('');setNotice('');}}>更换邮箱</button><button type="button" className="text-link" disabled={!!busy} onClick={()=>void submit('otp')}>重新发送</button></>}<button type="button" className="subtle" onClick={dismiss}>取消</button></div>
        </form>}
        <div role="status" className={styles.status}>{notice}</div>
        {error&&<p className="inline-error" role="alert">{error}</p>}
      </div>
    </ShikeDialog>}
  </>;
}
