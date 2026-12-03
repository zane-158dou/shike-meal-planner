"use client";

import {useEffect, useEffectEvent, useState} from 'react';
import {z} from 'zod';
import {CalendarClock, Layers, LockKeyhole} from 'lucide-react';
import s from './membership-panel.module.css';

const tier = z.enum(['free','plus']);
const count = z.number().int().safe().nonnegative();
const timestamp = z.string().refine(v => Number.isFinite(Date.parse(v)));
const snapshot = z.object({
  tier, status:z.enum(['free','active','trialing','expired','cancelled']),
  validUntil:timestamp.nullable(), source:z.enum(['subscription','grant','default']),
  quota:z.object({used:count, reserved:count, remaining:count, monthly:count, daily:count, resetAt:timestamp}),
  plans:z.array(z.object({tier, name:z.string().trim().min(1), daily:count, monthly:count, priceMinor:z.null()}))
    .length(2).refine(plans=>new Set(plans.map(plan=>plan.tier)).size===2), purchaseAvailable:z.literal(false)
});
export const membershipSchema=snapshot;
type Membership = z.infer<typeof snapshot>;
type State = {kind:'loading'} | {kind:'notice';message:string} | {kind:'ready';data:Membership};
const statusLabel = {free:'免费方案',active:'生效中',trialing:'试用中',expired:'已到期',cancelled:'已取消'};
const sourceLabel = {subscription:'订阅',grant:'账户授权',default:'默认方案'};
const dateFormat = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai',hour12:false});
function Time({value}:{value:string}) {return <time dateTime={value}>{dateFormat.format(new Date(value))}（北京时间）</time>;}
const number = (v:number)=>v.toLocaleString('zh-CN');

export function MembershipPanel({accountId,isCurrent,onExpired}:{accountId:string;isCurrent:()=>boolean;onExpired:()=>void}) {
  const [state,setState] = useState<State>({kind:'loading'});
  const [attempt,retry] = useState(0);
  const current = useEffectEvent(isCurrent);
  const expired = useEffectEvent(onExpired);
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
        const deadline = Math.min(Date.parse(data.quota.resetAt),data.tier==='plus'&&data.validUntil?Date.parse(data.validUntil):Infinity);
        // Never present an old period or a lapsed entitlement as current. No polling.
        function armExpiry(){
          const left=deadline-Date.now();
          if(left<=0){notice('方案有效期或额度周期已更新，请重新读取。');return false;}
          timer=setTimeout(armExpiry,Math.min(left,2147483647));return true;
        }
        if(armExpiry())setState({kind:'ready',data});
      } catch(e){notice(e instanceof SyntaxError?'会员资料不完整，请重新读取。':'无法连接会员服务，请检查网络后重试。');}
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[accountId,attempt]);
  if(state.kind!=='ready')return <section className={s.card}><h3>会员与额度</h3><p role="status">{state.kind==='loading'?'正在读取会员与额度…':state.message}</p>{state.kind==='notice'&&<button type="button" className="secondary" onClick={()=>{setState({kind:'loading'});retry(n=>n+1);}}>重新读取会员信息</button>}</section>;
  const {tier:level,status,source,validUntil,quota,plans}=state.data;
  const name=plans.find(plan=>plan.tier===level)!.name;
  return <div className={s.panel}>
    <section className={s.card} aria-label="会员与额度概览">
      <header className={s.top}><div><span className={s.eyebrow}>当前方案</span><h3>{name}</h3></div><span className={s.pill}>{statusLabel[status]}</span></header>
      <dl className={s.details}><div><dt>方案来源</dt><dd>{sourceLabel[source]}</dd></div><div><dt>有效期至</dt><dd>{validUntil?<Time value={validUntil}/>:level==='free'?'不适用':'未设置到期日'}</dd></div></dl>
      <div className={s.balance}><span>本月剩余额度</span><div><strong>{number(quota.remaining)}</strong> 次</div><p>每月 {number(quota.monthly)} 次 · 每日上限 {number(quota.daily)} 次</p></div>
      <dl className={s.metrics}><div><dt>本月已用</dt><dd>{number(quota.used)} 次</dd></div><div><dt>已预留</dt><dd>{number(quota.reserved)} 次</dd></div></dl>
      <p className={s.iconLine}><CalendarClock size={16} aria-hidden="true"/><span>下次重置：<Time value={quota.resetAt}/></span></p>
    </section>
    <section className={s.card}><h3 className={s.title}><Layers size={18} aria-hidden="true"/>方案对比</h3>
      <p className={s.hint}>基础 Fit 1–7 天规划对所有人免费。Plus 可生成七天联合优化餐单；Free 可查看参数和预设。高级计算不消耗托管 AI 次数。</p>
      <table className={s.table} aria-label="各方案的托管 AI 调用上限"><thead><tr><th scope="col">方案</th><th scope="col">每日上限</th><th scope="col">每月上限</th></tr></thead><tbody>{[...plans].sort((a,b)=>a.tier.localeCompare(b.tier)).map(p=><tr key={p.tier}><th scope="row">{p.name}{level===p.tier&&<small>当前方案</small>}</th><td>{number(p.daily)} 次</td><td>{number(p.monthly)} 次</td></tr>)}</tbody></table>
    </section>
    <section className={s.management}><LockKeyhole size={18} aria-hidden="true"/><div><h3>订阅管理</h3><p>Plus 购买暂未开放</p><small>尚未开放付费购买</small></div></section>
  </div>;
}
