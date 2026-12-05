'use client';
import {useState,type FormEvent} from 'react';
import type {PriceSnapshot} from '@/lib/procurement-snapshot';
import type {AdvancedInput,AdvancedResult} from '@/lib/advanced-procurement';
import styles from './price-snapshot.module.css';
export type MenuContext={minutes:number,repeats:number,restricted:boolean};
const fmt=(n:number|null)=>n===null?'未知':Number(n.toFixed(2)).toString();
export function AdvancedProcurement({snapshot:s,account,menu}:{snapshot:PriceSnapshot,account:string,menu:MenuContext}){
  const [lots,setLots]=useState<AdvancedInput['lots']>([]),[ix,select]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [output,setOutput]=useState<AdvancedResult|null>(null),[last,setLast]=useState<AdvancedInput|null>(null),[strategy,choose]=useState(0);
  const today=new Date(Date.parse(s.generatedAt)+8*3600000).toISOString().slice(0,10),lot=lots.find(l=>l.row===ix),proposal=output?.proposal;
  const money=(n:number|null)=>n===null?'未知':`${s.currency} ${(n/100).toFixed(2)}`;
  function record(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget),str=(k:string)=>String(f.get(k)||'');
    if(Number(str('used'))>Number(str('quantity'))||(str('purchased')&&str('expiry')&&str('purchased')>str('expiry'))){setError('已用量或日期不合理。');return;}
    setLots([...lots.filter(l=>l.row!==ix),{row:ix,quantity:Number(str('quantity')),unit:str('unit'),used:Number(str('used')),loss:Number(str('loss')),purchased:str('purchased')||undefined,expiry:str('expiry')||undefined,confirmed:true}]);setOutput(null);setError('');}
  async function run(input:AdvancedInput){setBusy(true);setError('');setOutput(null);try{
    const res=await fetch('/api/procurement/advanced',{method:'POST',headers:{'Content-Type':'application/json','x-shike-expected-account':account},body:JSON.stringify(input),signal:AbortSignal.timeout(22000)});
    if(!res.ok)throw Error(res.status===409?'快照或替换条件已变化，请重新核价。':res.status===403?'需要有效 Plus 权益。':res.status===401?'请重新登录。':'请核对输入后重试。');
    setOutput(await res.json());setLast(input);choose(0);
  }catch(e){setError(e instanceof Error?e.message:'请求失败');}finally{setBusy(false);}}
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);
    void run({basket:{region:s.region,lines:s.rows.map(r=>r.line)},id:s.snapshotId,generatedAt:s.generatedAt,lots,
      useBy:String(f.get('useBy')),budgetMinor:f.get('budget')?Math.round(Number(f.get('budget'))*100):undefined,extraStopMinor:Math.round(Number(f.get('extra'))*100),
      sideDish:f.get('side')?Number(f.get('side')):undefined,planRestricted:menu.restricted});}
  const plan=output?.strategies[strategy]?.plan;
  return <details className={styles.panel}><summary>高级采购 · 库存与方案比较</summary>
    <p>以本次确认的未勾选清单模拟，包括已应用的七天方案。不会改动真实库存、餐单或打卡。</p>
    <form onSubmit={record}><fieldset disabled={busy} className={styles.fields}><legend>本人盘点 · 每项一批，不要重复分配同一库存</legend>
      <label>库存食材<select value={ix} onChange={e=>select(Number(e.target.value))}>{s.rows.map((r,i)=><option key={i} value={i}>{r.line.name}</option>)}</select></label>
      <fieldset key={ix} className={styles.fields}><label>盘点原量<input name="quantity" type="number" min="0" max="1000000" step="any" required defaultValue={lot?.quantity}/></label>
      <label>库存单位<input name="unit" defaultValue={lot?.unit??s.rows[ix].line.unit} required maxLength={20}/></label>
      <label>盘点后已用量<input name="used" type="number" min="0" max="1000000" step="any" defaultValue={lot?.used??0}/></label><label>预计损耗 %<input name="loss" type="number" min="0" max="100" step="any" defaultValue={lot?.loss??0}/></label>
      <label>购买日期（可选）<input name="purchased" type="date" defaultValue={lot?.purchased}/></label><label>到期日期（可选）<input name="expiry" type="date" defaultValue={lot?.expiry}/></label></fieldset>
      <button className="secondary">确认这批库存</button></fieldset></form>
    <p>已确认 {lots.length} 批：{lots.map(l=>`${s.rows[l.row].line.name} ${l.quantity}${l.unit}`).join('、')||'无'}。用量和损耗仅用于本次估算。</p>
    <form onSubmit={submit} onChange={()=>setOutput(null)}><fieldset disabled={busy} className={styles.fields}><legend>方案设置</legend>
      <label>预计最晚使用日期<input name="useBy" type="date" min={today} defaultValue={today} required/></label>
      <label>周采购预算（{s.currency}）<input name="budget" type="number" min="0" max="1000000" step="0.01" placeholder="未设置"/></label>
      <label>多跑一店至少想省（{s.currency}，非车费）<input name="extra" type="number" min="0" max="10000" step="0.01" defaultValue="0"/></label>
      <label>确认所有用餐者无限制、原食材均为可互换清蒸配菜<select name="side" disabled={menu.restricted}><option value="">不替换（默认）</option>{s.rows.map((r,i)=>['fdc-170379','fdc-170393'].includes(r.ingredientId)&&<option key={i} value={i}>{r.line.name}</option>)}</select></label>
      <button className="primary">按当前快照比较方案</button></fieldset></form>
    {busy&&<p role="status">正在复核快照…</p>}{error&&<p role="alert">{error}</p>}
    {output&&plan&&<section aria-label="高级采购结果"><h3>同一清单 · 同一快照</h3>
      <p>不扣库存的基础小计 {money(output.baseline)}（{output.baselineCoverage}/{plan.total}）。门店策略只比较同一批有报价的食材；用户参考价不归入任何门店。</p>
      {output.strategies.length>1&&<ul>{output.strategies.map(x=><li key={x.labels[0]}>{x.labels.join(' / ')}：{money(x.plan.subtotal)} · {x.plan.coverage}/{x.plan.total} · 官方 {x.plan.stores.length} 店</li>)}</ul>}
      <label>查看采购策略<select value={strategy} onChange={e=>choose(Number(e.target.value))}>{output.strategies.map((x,i)=><option key={i} value={i}>{x.labels.join(' / ')} · {money(x.plan.subtotal)}</option>)}</select></label>
      <p>已覆盖小计 {money(plan.subtotal)} · {plan.coverage}/{plan.total} 项可核算（含库存足量） · {plan.budget}。官方报价涉及 {plan.stores.length} 店；{output.singleAvailable?'有同覆盖单店报价':'无同覆盖单店报价'}。不保证到店有货，不含出行成本。</p>
      <p>同一菜单，原计划烹饪合计约 {menu.minutes} 分钟，重复餐次 {menu.repeats}，清单 {plan.rows.filter(r=>r.gross!==0).length} 项。采购策略不改变菜谱营养；不另造营养或时间优先菜单。</p>
      {plan.stores.map(id=>{const group=plan.rows.filter(r=>r.buy?.store===id);return <p key={id}>#{id} {group[0].buy?.place}：{group.map(r=>r.name).join('、')} · 该店小计 {money(group.reduce((n,r)=>n+r.buy!.minor,0))}</p>;})}
      {plan.rows.map((r,i)=><details key={i} className={styles.row}><summary>{r.name} · 净购 {fmt(r.net)} {r.unit} · {r.buy?money(r.buy.minor):r.net===0?'无需购买':'缺价'}</summary>
        <p>需求 {fmt(r.gross)}；库存：{r.reason}，模拟使用 {fmt(r.used)}，预计损耗 {fmt(r.loss)}，库内预计剩余 {fmt(r.remaining)}（{r.unit}）。</p>
        {r.buy&&<p>{r.buy.product??r.name} · {r.buy.spec} · {r.buy.packs===null?'散装':`${r.buy.packs} 包`} · 实购 {fmt(r.buy.purchased)}，新购预计剩余 {fmt(r.buy.leftover)} {r.unit}<br/>{r.buy.source==='user'?'用户参考价（非门店）':`PriceCatcher #${r.buy.store} ${r.buy.place}`} · {r.buy.date} {r.buy.address&&<a href={'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:[r.buy.place,r.buy.address,r.buy.district,r.buy.state,'Malaysia'].join(', ')})} target="_blank" rel="noreferrer">地图核对并导航</a>}</p>}</details>)}
      {proposal?<><h4>{output.applied?'已应用至本次模拟':'待确认 · 清蒸配菜替换'}</h4><p>{proposal.from} {fmt(proposal.grams)}g → {proposal.to} {fmt(proposal.added)}g。按能量接近调整份量；同覆盖小计 {money(proposal.before)} → {money(proposal.after)}。</p>
        <p>预计变化：能量 {proposal.delta.kcal} kcal，蛋白质 {proposal.delta.protein} g，脂肪 {proposal.delta.fat} g，碳水 {proposal.delta.carbs} g，纤维 {proposal.delta.fiber} g。{proposal.databaseVersion}</p>
        <p>{proposal.quotes.map(q=>`${q.source} ${q.date} ${money(q.minor)}/${q.spec}`).join(' → ')}</p>{!output.applied&&last&&<button className="secondary" onClick={()=>void run({...last,confirm:proposal.token})}>确认替换，仅应用本次采购</button>}</>:<p>未应用替换。仅对清单内已分别核价、可食率明确为 100% 的生西兰花与胡萝卜清蒸配菜检查；有过敏、排除项、报价不可比或无节省时不推荐。</p>}
    </section>}
  </details>;
}
