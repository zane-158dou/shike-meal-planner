"use client";

import {useEffect, useEffectEvent, useId, useRef, useState, type ReactNode} from 'react';
import {z} from 'zod';
import {Check, ChevronDown, Crown, Layers, Sprout} from 'lucide-react';
import s from './membership-panel.module.css';
import {MembershipCheckout} from './membership-checkout';
import {useI18n} from './i18n-provider';
import {membershipCopy, membershipDate, membershipNumber, type MembershipNotice} from '@/lib/membership-copy';
import {membershipCheckoutMessages} from '@/locales/membership-checkout-messages';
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
    {data.isDeveloper&&<p>{copy.concurrency(number(ai.concurrent.used),number(ai.concurrent.limit),copy.pool[ai.mode],copy.poolState[ai.poolState])}</p>}
    {ai.developer?.limitReason&&<p role="status">{copy.limitReason[ai.developer.limitReason]}</p>}
  </div>;
}
type Plan = Membership['plans'][number];

function PlanCard({plan, data, locale, children, id}: {id?: string; plan: Plan; data: Membership; locale: Locale; children?: ReactNode}) {
  const copy = membershipCopy[locale];
  const current = data.tier === plan.tier;
  const plus = plan.tier === 'plus';
  const liveQuota = current && !data.isDeveloper;
  const expires = current && plus && (data.status === 'active' || data.status === 'trialing') && data.validUntil;
  const benefits = copy.benefits[plan.tier];
  const Icon = plus ? Crown : Sprout;
  return <article className={`${s.planCard} ${plus ? s.plus : s.free}`} id={id} aria-label={plan.name} tabIndex={-1}>
    <header className={s.planHeader}>
      <div className={s.planName}><Icon size={21} aria-hidden="true"/><span>SHIKE {plan.name.toUpperCase()}</span></div>
      {current && <span className={s.pill}>{copy.currentPlan}</span>}
    </header>
    <h3 className={s.planTitle}>{plus ? (plan.priceMinor === null ? copy.plusPlan : membershipCheckoutMessages[locale].price(plan.priceMinor)) : copy.status.free}</h3>
    {expires && <p className={s.expiry}>{copy.validUntil} <Time value={expires} locale={locale}/></p>}
    {current && data.status === 'trialing' && <small>{copy.status.trialing}</small>}
    {current && data.plusFeatureSource === 'test_grant' && <p className={s.expiry}>{copy.testFeatures}</p>}
    <div className={s.quotas}>
      {(['daily','monthly'] as const).map(interval => {
        const label = interval === 'daily' ? copy.dayQuota : copy.monthQuota;
        const period = data.ai[interval];
        const total = liveQuota ? period.limit : plan[interval];
        const remaining = period.remaining;
        const value = (n: number) => membershipNumber(locale,n);
        return <div className={s.quotaRow} key={interval}>
          <div className={s.quotaHeading}><span>{label}</span>
            {liveQuota && remaining !== null && total !== null
              ? <span className={s.quotaValue}>{copy.remaining} <b>{value(remaining)}</b> / {value(total)}</span>
              : <span className={s.quotaValue}>{total === null ? (data.ai.unlimited ? copy.unlimitedCount : copy.quotaUnavailableShort) : copy.attempts(value(total))}</span>}
          </div>
          {liveQuota && <>
            {remaining !== null && total !== null && total > 0 &&
              <progress className={s.progress} aria-label={label} max={total} value={remaining}
                aria-valuetext={`${copy.remaining} ${value(remaining)} / ${value(total)}`}/>}
            <p className={s.reset}>{copy.reset} <Time value={period.resetAt} locale={locale}/></p>
          </>}
        </div>;
      })}
    </div>
    <ul className={s.benefits}>{benefits.map(benefit => <li key={benefit}><Check size={15} aria-hidden="true"/>{benefit}</li>)}</ul>
    {children}
  </article>;
}

function PlanComparison({data, locale}: {data: Membership; locale: Locale}) {
  const copy = membershipCopy[locale];
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const sizeChanged = () => { if (ref.current) ref.current.open = desktop.matches; };
    sizeChanged();
    desktop.addEventListener('change',sizeChanged);
    return () => desktop.removeEventListener('change',sizeChanged);
  }, []);
  return <details ref={ref} className={s.disclosure}>
    <summary><Layers size={18} aria-hidden="true"/>{data.isDeveloper ? copy.compareCommercial : copy.compare}<ChevronDown size={17} aria-hidden="true"/></summary>
    <div className={s.disclosureBody}>
      <table className={s.table} aria-label={copy.limitsTable}>
        <thead><tr><th scope="col">{copy.plan}</th><th scope="col">{copy.dailyLimit}</th><th scope="col">{copy.monthlyLimit}</th></tr></thead>
        <tbody>{[...data.plans].sort((a,b) => a.tier.localeCompare(b.tier)).map(plan =>
          <tr key={plan.tier}><th scope="row">{plan.name}</th>
            <td>{copy.attempts(membershipNumber(locale,plan.daily))}</td>
            <td>{copy.attempts(membershipNumber(locale,plan.monthly))}</td></tr>)}</tbody>
      </table>
      <p className={s.hint}>{copy.comparisonHint}</p>
    </div>
  </details>;
}
export function MembershipPanel({accountId,isCurrent,onExpired,compact=false,hint}:{accountId:string;isCurrent:()=>boolean;onExpired:()=>void;compact?:boolean;hint?:(data:Membership)=>React.ReactNode}) {
  const {locale}=useI18n();
  const copy=membershipCopy[locale];
  const plusId = useId();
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
  const data = state.data;
  const {ai, isDeveloper, plans} = data;
  const developer = isDeveloper ? ai.developer : null;
  const currentPlan = plans.find(plan => plan.tier === data.tier)!;
  const number = (v: number) => membershipNumber(locale, v);
  return <section className={s.panel} aria-label={copy.overview}>
    {isDeveloper && <header className={s.developerHeader}>
      <h3>{copy.internalPlus}</h3><span>{copy.testGrant}</span>
      <p>{copy.unlimited}</p>
      {developer?.limitReason && <p role="status">{copy.limitReason[developer.limitReason]}</p>}
    </header>}
    <div className={s.planGrid}>
      {[...plans].sort((a,b) => a.tier.localeCompare(b.tier)).map(plan => <PlanCard key={plan.tier} id={plan.tier === 'plus' ? plusId : undefined} plan={plan} data={data} locale={locale}>
        {plan.tier === 'free' && <button type="button" className={s.learn} aria-controls={plusId} onClick={()=>{
          const plusCard = document.getElementById(plusId);
          if (plusCard instanceof HTMLElement) { plusCard.scrollIntoView({block:'start'}); plusCard.focus({preventScroll:true}); }
        }}>{copy.learnPlus}</button>}
        {plan.tier === 'plus' && !isDeveloper && <div className={s.checkout}>
          {data.purchaseAvailable && plan.priceMinor !== null
            ? <MembershipCheckout key={accountId} accountId={accountId} isCurrent={isCurrent} canPurchase={data.tier === 'free'} locale={locale}/>
            : <p>{copy.purchaseUnavailable}</p>}
        </div>}
      </PlanCard>)}
    </div>
    <PlanComparison data={data} locale={locale}/>
    <details className={s.disclosure}>
      <summary>{isDeveloper ? copy.developerDetails : copy.technical}<ChevronDown size={17} aria-hidden="true"/></summary>
      <div className={s.disclosureBody}>
        <p>{copy.concurrency(number(ai.concurrent.used),number(ai.concurrent.limit),copy.pool[ai.mode],copy.poolState[ai.poolState])}</p>
        <dl className={s.metrics}>
          <div><dt>{copy.dailyUsed}</dt><dd>{number(ai.daily.used)} / {number(ai.daily.reserved)}</dd></div>
          <div><dt>{copy.monthlyUsed}</dt><dd>{number(ai.monthly.used)} / {number(ai.monthly.reserved)}</dd></div>
          {isDeveloper && <>
            <div><dt>{copy.accountRole}</dt><dd>{copy.developerRole}</dd></div>
            {developer && <div><dt>{copy.grantExpiry}</dt><dd>{developer.expiresAt ? <Time value={developer.expiresAt} locale={locale}/> : copy.indefinite}</dd></div>}
            <div><dt>{copy.commercialSource}</dt><dd>{copy.source[data.source]}</dd></div>
          </>}
          {developer && <>
            <div><dt>{copy.todayAttempts}</dt><dd>{copy.attempts(number(developer.todayAttempts))}</dd></div>
            <div><dt>{copy.sharedRemaining}</dt><dd>{number(developer.remainingShared)} / {number(developer.dailySharedLimit)}</dd></div>
            <div><dt>{copy.todayTokens}</dt><dd>{developer.knownTokens === null ? (developer.todayAttempts === 0 ? number(0) : developer.unknownTokenAttempts > 0 ? copy.unreported : copy.pending) : number(developer.knownTokens)}</dd></div>
            {developer.unknownTokenAttempts > 0 && <div><dt>{copy.unreportedAttempts}</dt><dd>{copy.attempts(number(developer.unknownTokenAttempts))}</dd></div>}
            <div><dt>{copy.lastFailure}</dt><dd>{developer.lastFailure
              ? <>{developer.lastFailure.provider && `${copy.provider[developer.lastFailure.provider]} · `}{copy.failureReason[developer.lastFailure.reason]}</>
              : copy.noFailure}</dd></div>
            <div><dt>{copy.dailyReset}</dt><dd><Time value={ai.daily.resetAt} locale={locale}/></dd></div>
            <div><dt>{copy.monthlyReset}</dt><dd><Time value={ai.monthly.resetAt} locale={locale}/></dd></div>
          </>}
        </dl>
        {isDeveloper && <p>{copy.commercialPlan(currentPlan.name,data.plusFeaturesEnabled,data.plusFeatureSource === 'developer_grant' || data.plusFeatureSource === 'test_grant')}</p>}
      </div>
    </details>
  </section>;
}
