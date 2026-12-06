'use client';
import {useState,type FormEvent} from 'react';
import type {PriceSnapshot} from '@/lib/procurement-snapshot';
import type {AdvancedInput,AdvancedResult} from '@/lib/advanced-procurement';
import {advancedMessages,advancedResultLabel} from '@/locales/procurement/advanced';
import {snapshotMessages} from '@/locales/procurement/snapshot';
import {ingredientLabel,unitLabel} from '@/locales/procurement/display';
import {useI18n} from './i18n-provider';
import styles from './price-snapshot.module.css';
export type MenuContext={minutes:number,repeats:number,restricted:boolean};
type AdvancedError=keyof typeof advancedMessages.en.errors;
export function AdvancedProcurement({snapshot:s,account,menu}:{snapshot:PriceSnapshot,account:string,menu:MenuContext}){
  const {locale}=useI18n(), m=advancedMessages[locale], snapshotCopy=snapshotMessages[locale];
  const fmt=(n:number|null)=>n===null?m.unknown:Number(n.toFixed(2)).toString();
  const name=(value:string)=>ingredientLabel(value,locale);
  const resultLabel=(value:string)=>advancedResultLabel(value,locale);
  const labels=(values:string[])=>values.map(resultLabel).join(' / ');
  const [lots,setLots]=useState<AdvancedInput['lots']>([]),[ix,select]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<AdvancedError|''>('');
  const [output,setOutput]=useState<AdvancedResult|null>(null),[last,setLast]=useState<AdvancedInput|null>(null),[strategy,choose]=useState(0);
  const today=new Date(Date.parse(s.generatedAt)+8*3600000).toISOString().slice(0,10),lot=lots.find(l=>l.row===ix),proposal=output?.proposal;
  const money=(n:number|null)=>n===null?m.unknown:`${s.currency} ${(n/100).toFixed(2)}`;
  function record(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)||'');
    if(Number(str('used'))>Number(str('quantity'))||(str('purchased')&&str('expiry')&&str('purchased')>str('expiry'))){setError('lot');return;}
    setLots([...lots.filter(l=>l.row!==ix),{row:ix,quantity:Number(str('quantity')),unit:str('unit'),used:Number(str('used')),loss:Number(str('loss')),purchased:str('purchased')||undefined,expiry:str('expiry')||undefined,confirmed:true}]);setOutput(null);setError('');}
  async function run(input:AdvancedInput){setBusy(true);setError('');setOutput(null);try{
    const res=await fetch('/api/procurement/advanced',{method:'POST',headers:{'Content-Type':'application/json','x-shike-expected-account':account},body:JSON.stringify(input),signal:AbortSignal.timeout(22000)});
    if(!res.ok){setError(res.status===409?'changed':res.status===403?'plus':res.status===401?'signIn':'invalid');return;}
    setOutput(await res.json());setLast(input);choose(0);
  }catch{setError('failed');}finally{setBusy(false);}}
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);
    void run({basket:{region:s.region,lines:s.rows.map(r=>r.line)},id:s.snapshotId,generatedAt:s.generatedAt,lots,
      useBy:String(f.get('useBy')),budgetMinor:f.get('budget')?Math.round(Number(f.get('budget'))*100):undefined,extraStopMinor:Math.round(Number(f.get('extra'))*100),
      sideDish:f.get('side')?Number(f.get('side')):undefined,planRestricted:menu.restricted});}
  const plan=output?.strategies[strategy]?.plan;
  return <details className={styles.panel}><summary>{m.title}</summary>
    <p>{m.note}</p>
    <form onSubmit={record}><fieldset disabled={busy} className={styles.fields}><legend>{m.inventory}</legend>
      <label>{m.ingredient}<select value={ix} onChange={e=>select(Number(e.target.value))}>{s.rows.map((r,i)=><option key={i} value={i}>{name(r.line.name)}</option>)}</select></label>
      <fieldset key={ix} className={styles.fields}><label>{m.quantity}<input name="quantity" type="number" min="0" max="1000000" step="any" required defaultValue={lot?.quantity}/></label>
      <label>{m.unit}<input name="unit" defaultValue={lot?.unit??s.rows[ix].line.unit} required maxLength={20}/></label>
      <label>{m.used}<input name="used" type="number" min="0" max="1000000" step="any" defaultValue={lot?.used??0}/></label><label>{m.loss}<input name="loss" type="number" min="0" max="100" step="any" defaultValue={lot?.loss??0}/></label>
      <label>{m.purchased}<input name="purchased" type="date" defaultValue={lot?.purchased}/></label><label>{m.expiry}<input name="expiry" type="date" defaultValue={lot?.expiry}/></label></fieldset>
      <button className="secondary">{m.confirmLot}</button></fieldset></form>
    <p>{m.confirmed(lots.map(l=>`${name(s.rows[l.row].line.name)} ${snapshotCopy.quantity(l.quantity,unitLabel(l.unit,l.quantity,locale))}`))}</p>
    <form onSubmit={submit} onChange={()=>setOutput(null)}><fieldset disabled={busy} className={styles.fields}><legend>{m.settings}</legend>
      <label>{m.useBy}<input name="useBy" type="date" min={today} defaultValue={today} required/></label>
      <label>{m.weeklyBudget(s.currency)}<input name="budget" type="number" min="0" max="1000000" step="0.01" placeholder={m.unset}/></label>
      <label>{m.extra(s.currency)}<input name="extra" type="number" min="0" max="10000" step="0.01" defaultValue="0"/></label>
      <label>{m.unrestricted}<select name="side" disabled={menu.restricted}><option value="">{m.noSwap}</option>{s.rows.map((r,i)=>['fdc-170379','fdc-170393'].includes(r.ingredientId)&&<option key={i} value={i}>{name(r.line.name)}</option>)}</select></label>
      <button className="primary">{m.compare}</button></fieldset></form>
    {busy&&<p role="status">{m.loading}</p>}{error&&<p role="alert">{m.errors[error]}</p>}
    {output&&plan&&<section aria-label={m.results}><h3>{m.sameBasket}</h3>
      <p>{m.baseline(money(output.baseline),output.baselineCoverage,plan.total)}</p>
      {output.strategies.length>1&&<ul>{output.strategies.map(x=><li key={x.labels[0]}>{m.strategyLine(labels(x.labels),money(x.plan.subtotal),x.plan.coverage,x.plan.total,x.plan.stores.length)}</li>)}</ul>}
      <label>{m.strategy}<select value={strategy} onChange={e=>choose(Number(e.target.value))}>{output.strategies.map((x,i)=><option key={i} value={i}>{labels(x.labels)} · {money(x.plan.subtotal)}</option>)}</select></label>
      <p>{m.coverage(money(plan.subtotal),plan.coverage,plan.total,resultLabel(plan.budget),plan.stores.length,output.singleAvailable)}</p>
      <p>{m.menu(menu.minutes,menu.repeats,plan.rows.filter(r=>r.gross!==0).length)}</p>
      {plan.stores.map(id=>{const group=plan.rows.filter(r=>r.buy?.store===id);return <p key={id}>{m.store(id,group[0].buy?.place,group.map(r=>name(r.name)),money(group.reduce((n,r)=>n+r.buy!.minor,0)))}</p>;})}
      {plan.rows.map((r,i)=><details key={i} className={styles.row}><summary>{name(r.name)} · {m.net} {fmt(r.net)} {unitLabel(r.unit,r.net??0,locale)} · {r.buy?money(r.buy.minor):r.net===0?m.noBuy:m.noPrice}</summary>
        <p>{m.balance(fmt(r.gross),resultLabel(r.reason),fmt(r.used),fmt(r.loss),fmt(r.remaining),unitLabel(r.unit,r.remaining,locale))}</p>
        {r.buy&&<p>{r.buy.product??name(r.name)} · {r.buy.spec} · {r.buy.packs===null?snapshotCopy.bulk:snapshotCopy.packs(r.buy.packs)} · {m.buy(fmt(r.buy.purchased),fmt(r.buy.leftover),unitLabel(r.unit,r.buy.leftover,locale))}<br/>{r.buy.source==='user'?m.userPrice:`PriceCatcher #${r.buy.store} ${r.buy.place}`} · {r.buy.date} {r.buy.address&&<a href={'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:[r.buy.place,r.buy.address,r.buy.district,r.buy.state,'Malaysia'].join(', ')})} target="_blank" rel="noreferrer">{m.map}</a>}</p>}</details>)}
      {proposal?<><h4>{output.applied?m.applied:m.pendingSwap}</h4><p>{m.proposal(name(proposal.from),fmt(proposal.grams),name(proposal.to),fmt(proposal.added),money(proposal.before),money(proposal.after))}</p>
        <p>{m.delta(proposal.delta,proposal.databaseVersion)}</p>
        <p>{proposal.quotes.map(q=>`${q.source==='user'?m.proposalUserSource:q.source} ${q.date} ${money(q.minor)}/${q.spec}`).join(' → ')}</p>{!output.applied&&last&&<button className="secondary" onClick={()=>void run({...last,confirm:proposal.token})}>{m.confirmSwap}</button>}</>:<p>{m.noProposal}</p>}
    </section>}
  </details>;
}
