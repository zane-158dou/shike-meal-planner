"use client";

import {useEffect, useEffectEvent, useState} from 'react';
import {z} from 'zod';
import {CalendarClock, Layers, LockKeyhole} from 'lucide-react';
import s from './membership-panel.module.css';
import {MembershipCheckout} from './membership-checkout';

const tier = z.enum(['free','plus']);
const count = z.number().int().safe().nonnegative();
const timestamp = z.string().refine(v => Number.isFinite(Date.parse(v)));
const period=z.object({used:count,reserved:count,limit:count.nullable(),remaining:count.nullable(),resetAt:timestamp});
const failureLabel={balance:'服务商余额不足',provider_quota:'服务商额度已用完',authentication:'服务商认证失败',rate_limit:'服务商限频',timeout:'服务商超时',upstream:'服务商暂不可用',invalid_response:'模型输出未通过校验',lease_expired:'请求预留已过期',unknown:'未能确定原因'};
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
type State = {kind:'loading'} | {kind:'notice';message:string} | {kind:'ready';data:Membership};
const statusLabel = {free:'免费方案',active:'生效中',trialing:'试用中',expired:'已到期',cancelled:'已取消'};
const sourceLabel = {subscription:'订阅',grant:'账户授权',default:'默认方案'};
const dateFormat = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai',hour12:false});
function Time({value}:{value:string}) {return <time dateTime={value}>{dateFormat.format(new Date(value))}（北京时间）</time>;}
const number = (v:number)=>v.toLocaleString('zh-CN');
const limitLabel = {
  pool_disabled:'开发者独立额度池尚未启用',
  concurrent:'已有请求在运行，当前并发已满',
  shared_limit:'开发者共享额度今日已用完',
  global_limit:'全站今日请求额度已用完',
  cost_budget:'达到成本保护上限',
};

export function refreshMembership(account:string){window.dispatchEvent(new CustomEvent('shike:quota',{detail:account}));}
function Quota({data}:{data:Membership}){
  const {ai}=data;
  return <div aria-label="托管 AI 额度">{data.isDeveloper&&<strong>Developer · 开发者模式</strong>}
    {ai.unlimited?<p>个人 AI 次数不限，仍受平台安全预算和并发限制。</p>:<><p>今日剩余 AI 次数：{ai.daily.remaining} / {ai.daily.limit}</p><p>本月剩余 AI 次数：<strong>{ai.monthly.remaining}</strong> / {ai.monthly.limit}</p></>}
    <p>当前并发：{ai.concurrent.used} / {ai.concurrent.limit} · {ai.mode==='developer'?'开发者独立额度池':'消费者共享池'}：{{enabled:'已启用',disabled:'未启用',exhausted:'今日已用完'}[ai.poolState]}</p>
    {ai.developer?.limitReason&&<p role="status">{limitLabel[ai.developer.limitReason]}</p>}
  </div>;
}
export function MembershipPanel({accountId,isCurrent,onExpired,compact=false}:{accountId:string;isCurrent:()=>boolean;onExpired:()=>void;compact?:boolean}) {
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
    const notice = (message:string)=>{if(live())setState({kind:'notice',message});};
    async function load() {
      try {
        const res = await fetch('/api/membership',{credentials:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':accountId},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])});
        if(!live())return;
        if(res.status===401){expired();return;}
        if(res.status===409){notice('当前账户已变更，请重新打开个人中心。');return;}
        if(!res.ok){notice('会员服务暂时不可用，请稍后重试。');return;}
        const body = await res.text();
        if(!live())return;
        const raw:unknown = body.trim()?JSON.parse(body):null;
        if(raw===null){notice('暂未收到会员记录，请重新读取。');return;}
        const parsed = snapshot.safeParse(raw);
        if(!parsed.success){notice('会员资料不完整，请重新读取。');return;}
        const data = parsed.data;
        const left=Date.parse(data.refreshAt)-Date.now();
        if(left<=0){notice('额度资料已过期，请重新读取。');return;}
        timer=setTimeout(()=>{if(live()){setState({kind:'loading'});retry(n=>n+1);}},left);
        setState({kind:'ready',data});
      } catch(e){notice(e instanceof SyntaxError?'会员资料不完整，请重新读取。':'无法连接会员服务，请检查网络后重试。');}
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[accountId,attempt,plannerScope]);
  if(compact)return state.kind==='ready'?<Quota data={state.data}/>:<p role="status">{state.kind==='loading'?'正在读取 AI 额度…':<>AI 额度暂不可用。<button type="button" className="text-link" onClick={()=>retry(n=>n+1)}>重新读取额度</button></>}</p>;
  if(state.kind!=='ready')return <section className={s.card}><h3>会员与额度</h3><p role="status">{state.kind==='loading'?'正在读取会员与额度…':state.message}</p>{state.kind==='notice'&&<button type="button" className="secondary" onClick={()=>{setState({kind:'loading'});retry(n=>n+1);}}>重新读取会员信息</button>}</section>;
  const {tier:level,status,source,validUntil,quota,plans,isDeveloper,ai}=state.data;
  const developer=isDeveloper ? ai.developer : null;
  const name=plans.find(plan=>plan.tier===level)!.name;
  const priceMinor=plans.find(plan=>plan.tier==='plus')?.priceMinor;
  return <div className={s.panel}>
    <section className={s.card} aria-label="会员与额度概览">
      <header className={s.top}><div><span className={s.eyebrow}>当前方案</span><h3>{isDeveloper?'Plus 内测会员':name}</h3></div><span className={s.pill}>{isDeveloper?'免费测试授权':statusLabel[status]}</span></header>
      {isDeveloper&&<dl className={s.details}><div><dt>账号身份</dt><dd>Developer</dd></div>
        {developer&&<div><dt>授权有效期</dt><dd>{developer.expiresAt?<Time value={developer.expiresAt}/>:'长期授权'}</dd></div>}</dl>}
      <dl className={s.details}><div><dt>{isDeveloper?'商业方案来源':'方案来源'}</dt><dd>{sourceLabel[source]}</dd></div><div><dt>{isDeveloper?'商业方案有效期':'有效期至'}</dt><dd>{validUntil?<Time value={validUntil}/>:level==='free'?'不适用':'未设置到期日'}</dd></div></dl>
      <p>商业套餐：{name} · Plus 功能：{state.data.plusFeaturesEnabled?'已启用':'未启用'}{state.data.plusFeatureSource==='test_grant'||state.data.plusFeatureSource==='developer_grant'?'（测试权限）':''}</p>
      <Quota data={state.data}/>
      {developer&&<dl className={s.metrics}>
        <div><dt>今日 AI 调用尝试</dt><dd>{number(developer.todayAttempts)} 次</dd></div>
        <div><dt>共享池剩余尝试数</dt><dd>{number(developer.remainingShared)} / {number(developer.dailySharedLimit)}</dd></div>
        <div><dt>今日已知 Token</dt><dd>{developer.knownTokens===null?(developer.todayAttempts===0?'0':developer.unknownTokenAttempts>0?'未报告':'待统计'):number(developer.knownTokens)}</dd></div>
        {developer.unknownTokenAttempts>0&&<div><dt>Token 未报告的尝试</dt><dd>{number(developer.unknownTokenAttempts)} 次</dd></div>}
        <div><dt>最近一次开发者调用失败</dt><dd>{developer.lastFailure ? <>{developer.lastFailure.provider==='deepseek'?'DeepSeek · ':developer.lastFailure.provider==='qwen'?'通义千问 · ':''}{failureLabel[developer.lastFailure.reason]}</> : '暂无已记录的失败'}</dd></div>
      </dl>}
      <dl className={s.metrics}><div><dt>今日已用 / 预留</dt><dd>{state.data.ai.daily.used} / {state.data.ai.daily.reserved}</dd></div><div><dt>本月已用 / 预留</dt><dd>{state.data.ai.monthly.used} / {state.data.ai.monthly.reserved}</dd></div></dl>
      <p className={s.iconLine}><CalendarClock size={16} aria-hidden="true"/><span>日额度重置：<Time value={state.data.ai.daily.resetAt}/><br/>月额度重置：<Time value={quota.resetAt}/></span></p>
    </section>
    <section className={s.card}><h3 className={s.title}><Layers size={18} aria-hidden="true"/>{isDeveloper?'商业方案对比':'方案对比'}</h3>
      <p className={s.hint}>基础 Fit 1–7 天规划对所有人免费。Plus 可生成七天联合优化餐单；Free 可查看参数和预设。高级计算不消耗托管 AI 次数。</p>
      <table className={s.table} aria-label="各方案的托管 AI 调用上限"><thead><tr><th scope="col">方案</th><th scope="col">每日上限</th><th scope="col">每月上限</th></tr></thead><tbody>{[...plans].sort((a,b)=>a.tier.localeCompare(b.tier)).map(p=><tr key={p.tier}><th scope="row">{p.name}{level===p.tier&&<small>当前方案</small>}</th><td>{number(p.daily)} 次</td><td>{number(p.monthly)} 次</td></tr>)}</tbody></table>
    </section>
    {!isDeveloper&&<section className={s.management}><LockKeyhole size={18} aria-hidden="true"/>
      {state.data.purchaseAvailable && priceMinor != null
        ? <MembershipCheckout key={accountId} accountId={accountId} isCurrent={isCurrent} canPurchase={level==='free'} priceMinor={priceMinor}/>
        : <div><h3>会员购买</h3><p>尚未开放付费购买</p></div>}
    </section>}
  </div>;
}
