"use client";

import {useEffect, useEffectEvent, useState} from 'react';
import {z} from 'zod';
import {CalendarClock, Layers, LockKeyhole} from 'lucide-react';
import s from './membership-panel.module.css';
import {MembershipCheckout} from './membership-checkout';
import {useI18n} from './i18n-provider';
import {membershipCopy, membershipDate, membershipNumber, type MembershipNotice} from '@/lib/membership-copy';
import type {Locale} from '@/lib/i18n';

const tier = z.enum(['free','plus']);
const count = z.number().int().safe().nonnegative();
const timestamp = z.string().refine(v => Number.isFinite(Date.parse(v)));
const period=z.object({used:count,reserved:count,limit:count.nullable(),remaining:count.nullable(),resetAt:timestamp});
const developerUsage=z.object({
  expiresAt:timestamp.nullable(),todayAttempts:count,knownTokens:count.nullable(),unknownTokenAttempts:count,
  dailySharedLimit:count,remainingShared:count,
  lastFailure:z.object({provider:z.enum(['deepseek','qwen']).nullable(),reason:z.enum(['balance','provider_quota','authentication','rate_limit','timeout','upstream','invalid_response','lease_expired','unknown'])}).nullable().optional(),
  limitReason:z.enum(['pool_disabled','concurrent','shared_limit','global_limit','cost_budget']).nullable()
});
const snapshot = z.object({
  tier, status:z.enum(['free','active','trialing','expired','cancelled']),
  validUntil:timestamp.nullable(), source:z.enum(['subscription','grant','default']),
  quota:z.object({used:count, reserved:count, remaining:count, monthly:count, daily:count, resetAt:timestamp}),
  role:z.enum(['user','admin']),isDeveloper:z.boolean(),capabilities:z.array(z.string()),plusFeaturesEnabled:z.boolean(),plusFeatureSource:z.enum(['commercial','developer_grant','test_grant','none']),refreshAt:timestamp,
  ai:z.object({mode:z.enum(['developer','consumer']),unlimited:z.boolean(),developer:developerUsage.nullable().optional(),poolState:z.enum(['enabled','disabled','exhausted']),daily:period,monthly:period,concurrent:z.object({used:count,limit:count})}),
  plans:z.array(z.object({tier, name:z.string().trim().min(1), daily:count, monthly:count, priceMinor:count.nullable()}))
    .length(2).refine(plans=>new Set(plans.map(plan=>plan.tier)).size===2), purchaseAvailable:z.boolean()
});
export const membershipSchema=snapshot;
type Membership = z.infer<typeof snapshot>;
type State = {kind:'loading'} | {kind:'notice';notice:MembershipNotice} | {kind:'ready';data:Membership};
function Time({value,locale}:{value:string;locale:Locale}) {return <time dateTime={value}>{membershipDate(locale,value)}</time>;}

export function refreshMembership(account:string){window.dispatchEvent(new CustomEvent('shike:quota',{detail:account}));}
function Quota({data,locale}:{data:Membership;locale:Locale}){
  const {ai}=data;
  const copy=membershipCopy[locale];
  const number=(v:number|null)=>membershipNumber(locale,v,false);
  return <div aria-label={copy.quota}>{data.isDeveloper&&<strong>{copy.developerMode}</strong>}
    {ai.unlimited?<p>{copy.unlimited}</p>:<><p>{copy.dailyRemaining}{number(ai.daily.remaining)} / {number(ai.daily.limit)}</p><p>{copy.monthlyRemaining}<strong>{number(ai.monthly.remaining)}</strong> / {number(ai.monthly.limit)}</p></>}
    <p>{copy.concurrency(number(ai.concurrent.used),number(ai.concurrent.limit),copy.pool[ai.mode],copy.poolState[ai.poolState])}</p>
    {ai.developer?.limitReason&&<p role="status">{copy.limitReason[ai.developer.limitReason]}</p>}
  </div>;
}
export function MembershipPanel({accountId,isCurrent,onExpired,compact=false,hint}:{accountId:string;isCurrent:()=>boolean;onExpired:()=>void;compact?:boolean;hint?:(data:Membership)=>React.ReactNode}) {
  const {locale}=useI18n();
  const copy=membershipCopy[locale];
  const [state,setState] = useState<State>({kind:'loading'});
  const [attempt,retry] = useState(0);
  const current = useEffectEvent(isCurrent);
  const expired = useEffectEvent(onExpired);
  // The compact planner scope changes when a profile refresh invalidates its in-flight reads.
  const plannerScope=compact?isCurrent:null;
  useEffect(()=>{
    const renew=()=>{if(current()){setState({kind:'loading'});retry(n=>n+1);}};
    const settled=(event:Event)=>{if((event as CustomEvent).detail===accountId)renew();};
    window.addEventListener('shike:quota',settled);window.addEventListener('focus',renew);
    return ()=>{window.removeEventListener('shike:quota',settled);window.removeEventListener('focus',renew);};
  },[accountId]);
  useEffect(()=>{
    const controller = new AbortController();
    let timer:ReturnType<typeof setTimeout> | undefined;
    const live = ()=>!controller.signal.aborted && current();
    const notice = (notice:MembershipNotice)=>{if(live())setState({kind:'notice',notice});};
    async function load() {
      try {
        const res = await fetch('/api/membership',{credentials:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':accountId},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
        if(!live())return;
        if(res.status===401){expired();return;}
        if(res.status===409){notice('accountChanged');return;}
        if(!res.ok){notice('unavailable');return;}
        const body = await res.text();
        if(!live())return;
        const raw:unknown = body.trim()?JSON.parse(body):null;
        if(raw===null){notice('missing');return;}
        const parsed = snapshot.safeParse(raw);
        if(!parsed.success){notice('invalid');return;}
        const data = parsed.data;
        const left=Date.parse(data.refreshAt)-Date.now();
        if(left<=0){notice('stale');return;}
        timer=setTimeout(()=>{if(live()){setState({kind:'loading'});retry(n=>n+1);}},left);
        setState({kind:'ready',data});
      } catch(e){notice(e instanceof SyntaxError?'invalid':'network');}
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[accountId,attempt,plannerScope]);
  if(compact)return state.kind==='ready'?<><Quota data={state.data} locale={locale}/>{hint?.(state.data)}</>:<p role="status">{state.kind==='loading'?copy.quotaLoading:<>{copy.quotaUnavailable}<button type="button" className="text-link" onClick={()=>retry(n=>n+1)}>{copy.quotaRetry}</button></>}</p>;
  if(state.kind!=='ready')return <section className={s.card}><h3>{copy.title}</h3><p role="status">{state.kind==='loading'?copy.loading:copy.notices[state.notice]}</p>{state.kind==='notice'&&<button type="button" className="secondary" onClick={()=>{setState({kind:'loading'});retry(n=>n+1);}}>{copy.retry}</button>}</section>;
  const {tier:level,status,source,validUntil,quota,plans,isDeveloper,ai}=state.data;
  const developer=isDeveloper ? ai.developer : null;
  const name=plans.find(plan=>plan.tier===level)!.name;
  const priceMinor=plans.find(plan=>plan.tier==='plus')?.priceMinor;
  const number=(v:number,groupInChinese=true)=>membershipNumber(locale,v,groupInChinese);
  return <div className={s.panel}>
    <section className={s.card} aria-label={copy.overview}>
      <header className={s.top}><div><span className={s.eyebrow}>{copy.currentPlan}</span><h3>{isDeveloper?copy.internalPlus:name}</h3></div><span className={s.pill}>{isDeveloper?copy.testGrant:copy.status[status]}</span></header>
      {isDeveloper&&<dl className={s.details}><div><dt>{copy.accountRole}</dt><dd>{copy.developerRole}</dd></div>
        {developer&&<div><dt>{copy.grantExpiry}</dt><dd>{developer.expiresAt?<Time value={developer.expiresAt} locale={locale}/>:copy.indefinite}</dd></div>}</dl>}
      <dl className={s.details}><div><dt>{isDeveloper?copy.commercialSource:copy.planSource}</dt><dd>{copy.source[source]}</dd></div><div><dt>{isDeveloper?copy.commercialExpiry:copy.validUntil}</dt><dd>{validUntil?<Time value={validUntil} locale={locale}/>:level==='free'?copy.notApplicable:copy.noExpiry}</dd></div></dl>
      <p>{copy.commercialPlan(name,state.data.plusFeaturesEnabled,state.data.plusFeatureSource==='test_grant'||state.data.plusFeatureSource==='developer_grant')}</p>
      <Quota data={state.data} locale={locale}/>
      {developer&&<dl className={s.metrics}>
        <div><dt>{copy.todayAttempts}</dt><dd>{copy.attempts(number(developer.todayAttempts))}</dd></div>
        <div><dt>{copy.sharedRemaining}</dt><dd>{number(developer.remainingShared)} / {number(developer.dailySharedLimit)}</dd></div>
        <div><dt>{copy.todayTokens}</dt><dd>{developer.knownTokens===null?(developer.todayAttempts===0?number(0):developer.unknownTokenAttempts>0?copy.unreported:copy.pending):number(developer.knownTokens)}</dd></div>
        {developer.unknownTokenAttempts>0&&<div><dt>{copy.unreportedAttempts}</dt><dd>{copy.attempts(number(developer.unknownTokenAttempts))}</dd></div>}
        <div><dt>{copy.lastFailure}</dt><dd>{developer.lastFailure ? <>{developer.lastFailure.provider?`${copy.provider[developer.lastFailure.provider]} · `:''}{copy.failureReason[developer.lastFailure.reason]}</> : copy.noFailure}</dd></div>
      </dl>}
      <dl className={s.metrics}><div><dt>{copy.dailyUsed}</dt><dd>{number(ai.daily.used,false)} / {number(ai.daily.reserved,false)}</dd></div><div><dt>{copy.monthlyUsed}</dt><dd>{number(ai.monthly.used,false)} / {number(ai.monthly.reserved,false)}</dd></div></dl>
      <p className={s.iconLine}><CalendarClock size={16} aria-hidden="true"/><span>{copy.dailyReset}<Time value={ai.daily.resetAt} locale={locale}/><br/>{copy.monthlyReset}<Time value={quota.resetAt} locale={locale}/></span></p>
    </section>
    <section className={s.card}><h3 className={s.title}><Layers size={18} aria-hidden="true"/>{isDeveloper?copy.compareCommercial:copy.compare}</h3>
      <p className={s.hint}>{copy.comparisonHint}</p>
      <table className={s.table} aria-label={copy.limitsTable}><thead><tr><th scope="col">{copy.plan}</th><th scope="col">{copy.dailyLimit}</th><th scope="col">{copy.monthlyLimit}</th></tr></thead><tbody>{[...plans].sort((a,b)=>a.tier.localeCompare(b.tier)).map(p=><tr key={p.tier}><th scope="row">{p.name}{level===p.tier&&<small>{copy.currentPlan}</small>}</th><td>{copy.attempts(number(p.daily))}</td><td>{copy.attempts(number(p.monthly))}</td></tr>)}</tbody></table>
    </section>
    {!isDeveloper&&<section className={s.management}><LockKeyhole size={18} aria-hidden="true"/>
      {state.data.purchaseAvailable && priceMinor != null
        ? <MembershipCheckout key={accountId} accountId={accountId} isCurrent={isCurrent} canPurchase={level==='free'} priceMinor={priceMinor} locale={locale}/>
        : <div><h3>{copy.purchase}</h3><p>{copy.purchaseUnavailable}</p></div>}
    </section>}
  </div>;
}
