'use client';
import {useState,type FormEvent} from 'react';
import {brandsForState,malaysiaDistricts,malaysiaStates} from '@/lib/malaysia-brands';
import {aggregateDemand,type Basket,type Line} from '@/lib/procurement-basket';
import type {PriceSnapshot} from '@/lib/procurement-snapshot';
import styles from './price-snapshot.module.css';
import {AdvancedProcurement,type MenuContext} from './advanced-procurement';

const status={priced:'已核价','unknown-unit':'规格不能精确换算','no-quote':'区域内无有效报价',confirm:'待确认商品规格',unavailable:'报价服务暂不可用',unmapped:'未匹配商品',stale:'采价超出有效期',limit:'达到本次查询上限'};
const options=(values:readonly string[])=>values.map(v=><option key={v}>{v}</option>);
const val=(f:FormData,key:string)=>String(f.get(key)??'').trim();
const modeSelect=<label>计价方式<select name="mode"><option value="pack">整包购买</option><option value="bulk">散装称量</option></select></label>;
const yieldInput=<label>可食率 %（可选）<input name="yield" type="number" min="1" max="100" step="any" placeholder="留空按清单毛量"/></label>;
function save(snapshot:PriceSnapshot){const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`shike-prices-${snapshot.snapshotId.slice(0,12)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function PriceSnapshotPanel({lines:raw,account,menu}:{lines:Line[],account:string|null|undefined,menu:MenuContext}){
  const lines=aggregateDemand(raw);
  const [country,setCountry]=useState<'MY'|'CN'>('MY'),[state,setState]=useState('');
  const [snapshot,setSnapshot]=useState<PriceSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const money=(minor:number)=>`${snapshot?.currency} ${(minor/100).toFixed(2)}`;
  async function run(region:Basket['region'],items:Line[]){
    if(busy||!account)return;setBusy(true);setError('');
    try{const res=await fetch('/api/procurement/snapshot',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-shike-expected-account':account},body:JSON.stringify({region,lines:items}),signal:AbortSignal.timeout(22000)});
      if(!res.ok){setSnapshot(null);throw Error(res.status===403?'此功能需要有效的 Plus 权益。':res.status===401?'请重新登录。':'查询失败，请核对输入后重试。');}setSnapshot(await res.json());
    }catch(e){setError(e instanceof Error?e.message:'查询失败');}finally{setBusy(false);}
  }
  function regionSubmit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget),r:Basket['region']={country,maxAgeDays:Number(f.get('days'))};
    for(const k of ['state','district','brand'] as const)if(val(f,k))r[k]=val(f,k);if(val(f,'area'))r.area=val(f,'area') as typeof r.area;if(val(f,'premise'))r.premise=Number(val(f,'premise'));
    void run(r,lines);
  }
  function update(e:FormEvent<HTMLFormElement>,i:number,manual:boolean){e.preventDefault();if(!snapshot)return;const f=new FormData(e.currentTarget),items=snapshot.rows.map(r=>({...r.line})),l=items[i];
    l.ediblePercent=val(f,'yield')?Number(val(f,'yield')):undefined;const mode=val(f,'mode')==='bulk'?'bulk':'pack';
    if(manual){l.confirmation=undefined;l.reference={currency:snapshot.currency,minor:Math.round(Number(val(f,'amount'))*100),spec:val(f,'spec'),mode,date:val(f,'date')};}
    else if(snapshot.dataVersion){l.reference=undefined;l.confirmation={code:Number(val(f,'item')),mode,version:snapshot.dataVersion};}
    void run(snapshot.region,items);
  }
  return <details className={styles.panel}><summary>Plus · 采购价格快照</summary>
    <p>仅核算未勾选食材，首次按清单上的待买毛量估算。若为可食净重，请展开该项填写可食率并重新核价。PriceCatcher 是官方采价记录，不是实时库存、收银价或全区最低价。</p>
    {!account?<p>登录 Plus 后可核价，基础清单和地图不受影响。</p>:<><form onSubmit={regionSubmit}><fieldset disabled={busy} className={styles.fields}>
      <label>采购地区<select value={country} onChange={e=>{setCountry(e.target.value as typeof country);setState('');}}><option value="MY">马来西亚 · MYR</option><option value="CN">中国大陆 · CNY（手动参考）</option></select></label>
      {country==='MY'?<><label>州属<select name="state" value={state} onChange={e=>setState(e.target.value)}><option value="">全马范围</option>{options(malaysiaStates)}</select></label>
      <label>行政区<select key={state} name="district"><option value="">不限</option>{options(malaysiaDistricts(state))}</select></label>
      <label>城市 / 采购区域<select name="area"><option value="">不限</option>{options(['Sepang','Kota Warisan','Cyberjaya','Nilai'])}</select></label>
      <label>品牌<select name="brand"><option value="">不限</option>{brandsForState(state).map(b=><option key={b.id} value={b.id}>{b.displayName}</option>)}</select></label>
      <label>门店编号<input name="premise" type="number" min="1" max="999999999" placeholder="可选，官方 premise_code"/></label></>:<><label>省份<input name="state" maxLength={80}/></label><label>城市 / 区<input name="district" maxLength={80}/></label></>}
      <label>报价有效天数<input name="days" type="number" min="1" max="62" defaultValue="14" required/></label>
      <button className="primary" disabled={!lines.length||lines.length>96}>确认地区，按清单重新核价</button></fieldset></form>
      <p>每次重新核价从当前清单开始，不沿用旧地区的手动价。最多 96 项，当前 {lines.length} 项。</p></>}
    {busy&&<p role="status">正在核对商品规格和采价日期…</p>}{error&&<p role="alert">{error}</p>}
    {snapshot&&<section aria-label="价格快照结果"><h3>已核价 {snapshot.coverage.priced} / {snapshot.coverage.total} 项</h3>
      <p>{snapshot.knownSubtotalMinor===null?'暂无可核算金额':`已覆盖小计 ${money(snapshot.knownSubtotalMinor)}`} · 官方 {snapshot.coverage.official} 项</p>
      <p>{[snapshot.region.country,snapshot.region.state,snapshot.region.district,snapshot.region.area,snapshot.region.brand,snapshot.region.premise].filter(Boolean).join(' / ')} · 最近 {snapshot.region.maxAgeDays} 天。缺价不计为零，可主动扩大地区、延长时效、填写参考价或继续按预算偏好规划。</p>
      <details><summary>快照来源与版本</summary><p>{snapshot.generatedAt} · {snapshot.snapshotId}<br/>数据集：{snapshot.dataVersion??'无官方版本'} · {snapshot.mappingVersion}</p><button className="secondary" onClick={()=>save(snapshot)}>下载完整快照 JSON</button></details>
      {snapshot.rows.map((r,i)=><details key={i} className={styles.row}><summary>{r.line.name} · {r.line.quantity}{r.line.unit} — {r.calculation?money(r.calculation.costMinor):status[r.status]}</summary>
        <p>{status[r.status]} · {r.ingredientId} · {({reviewed:'已核验映射',confirmed:'用户确认规格',manual:'手动参考',none:'未确认映射'})[r.match.method]}</p>
        {r.quote&&<p>{r.quote.url?<a href={r.quote.url} target="_blank" rel="noreferrer">PriceCatcher · KPDN / DOSM</a>:'用户参考价'} · {r.quote.date} · {money(r.quote.minor)} / {r.quote.spec}<br/>{r.quote.item&&`#${r.quote.item.item_code} ${r.quote.item.name}`} {r.quote.store&&` · #${r.quote.store.premise_code} ${r.quote.store.premise_name} (${r.quote.store.district})`}</p>}
        {r.calculation&&<p>需求毛量 {+r.calculation.gross.toFixed(2)} {r.calculation.unit} · {r.calculation.packs===null?'散装':`${r.calculation.packs} 包`} · 实购 {+r.calculation.purchased.toFixed(2)} {r.calculation.unit}</p>}
        {!!r.match.candidates.length&&<form onSubmit={e=>update(e,i,false)}><fieldset disabled={busy} className={styles.fields}><legend>核对生熟、品种、品牌及规格</legend>
          <label>官方商品<select name="item" required defaultValue=""><option value="" disabled>请选择匹配规格</option>{r.match.candidates.map(p=><option key={p.item_code} value={p.item_code}>#{p.item_code} {p.name} · {p.unit}</option>)}</select></label>{modeSelect}{yieldInput}<button className="secondary">确认此规格并核价</button></fieldset></form>}
        <form onSubmit={e=>update(e,i,true)}><fieldset disabled={busy} className={styles.fields}><legend>使用本人核实的参考价</legend><label>金额（{snapshot.currency}）<input name="amount" type="number" min="0.01" max="100000" step="0.01" required/></label>
          <label>每份规格<input name="spec" placeholder="如 500g、6个、1瓶" maxLength={80} required/></label><label>采价日期<input name="date" type="date" required/></label>{modeSelect}{yieldInput}<button className="secondary">使用参考价</button></fieldset></form>
      </details>)}</section>}
    {snapshot&&account&&!busy&&<AdvancedProcurement key={snapshot.snapshotId} snapshot={snapshot} account={account} menu={menu}/>}
  </details>;
}
