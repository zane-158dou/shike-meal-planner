'use client';
import {useState,type FormEvent} from 'react';
import {brandsForState,malaysiaDistricts,malaysiaStates} from '@/lib/malaysia-brands';
import {aggregateDemand,type Basket,type Line} from '@/lib/procurement-basket';
import type {PriceSnapshot} from '@/lib/procurement-snapshot';
import styles from './price-snapshot.module.css';
import {AdvancedProcurement,type MenuContext} from './advanced-procurement';
import {useI18n} from './i18n-provider';
import {snapshotMessages} from '@/locales/procurement/snapshot';
import {ingredientLabel,unitLabel} from '@/locales/procurement/display';

type SnapshotError=keyof typeof snapshotMessages.en.errors;
const options=(values:readonly string[])=>values.map(v=><option key={v}>{v}</option>);
const val=(f:FormData,key:string)=>String(f.get(key)??'').trim();
function save(snapshot:PriceSnapshot){const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`shike-prices-${snapshot.snapshotId.slice(0,12)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function PriceSnapshotPanel({lines:raw,account,menu}:{lines:Line[],account:string|null|undefined,menu:MenuContext}){
  const {locale}=useI18n(), m=snapshotMessages[locale];
  const modeSelect=<label>{m.mode}<select name="mode"><option value="pack">{m.packMode}</option><option value="bulk">{m.bulkMode}</option></select></label>;
  const yieldInput=<label>{m.yield}<input name="yield" type="number" min="1" max="100" step="any" placeholder={m.yieldHint}/></label>;
  const lines=aggregateDemand(raw);
  const [country,setCountry]=useState<'MY'|'CN'>('MY'),[state,setState]=useState('');
  const [snapshot,setSnapshot]=useState<PriceSnapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<SnapshotError|''>('');
  const money=(minor:number)=>`${snapshot?.currency} ${(minor/100).toFixed(2)}`;
  async function run(region:Basket['region'],items:Line[]){
    if(busy||!account)return;setBusy(true);setError('');
    try{const res=await fetch('/api/procurement/snapshot',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-shike-expected-account':account},body:JSON.stringify({region,lines:items}),signal:AbortSignal.timeout(22000)});
      if(!res.ok){setSnapshot(null);setError(res.status===403?'plus':res.status===401?'signIn':'invalid');return;}setSnapshot(await res.json());
    }catch{setError('failed');}finally{setBusy(false);}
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
  return <details className={styles.panel}><summary>{m.title}</summary>
    <p>{m.note}</p>
    {!account?<p>{m.signIn}</p>:<><form onSubmit={regionSubmit}><fieldset disabled={busy} className={styles.fields}>
      <label>{m.region}<select value={country} onChange={e=>{setCountry(e.target.value as typeof country);setState('');}}><option value="MY">{m.malaysia}</option><option value="CN">{m.china}</option></select></label>
      {country==='MY'?<><label>{m.state}<select name="state" value={state} onChange={e=>setState(e.target.value)}><option value="">{m.allMalaysia}</option>{options(malaysiaStates)}</select></label>
      <label>{m.district}<select key={state} name="district"><option value="">{m.any}</option>{options(malaysiaDistricts(state))}</select></label>
      <label>{m.area}<select name="area"><option value="">{m.any}</option>{options(['Sepang','Kota Warisan','Cyberjaya','Nilai'])}</select></label>
      <label>{m.brand}<select name="brand"><option value="">{m.any}</option>{brandsForState(state).map(b=><option key={b.id} value={b.id}>{b.displayName}</option>)}</select></label>
      <label>{m.premise}<input name="premise" type="number" min="1" max="999999999" placeholder={m.premiseHint}/></label></>:<><label>{m.province}<input name="state" maxLength={80}/></label><label>{m.city}<input name="district" maxLength={80}/></label></>}
      <label>{m.age}<input name="days" type="number" min="1" max="62" defaultValue="14" required/></label>
      <button className="primary" disabled={!lines.length||lines.length>96}>{m.reprice}</button></fieldset></form>
      <p>{m.limit(lines.length)}</p></>}
    {busy&&<p role="status">{m.loading}</p>}{error&&<p role="alert">{m.errors[error]}</p>}
    {snapshot&&<section aria-label={m.results}><h3>{m.coverage(snapshot.coverage.priced,snapshot.coverage.total)}</h3>
      <p>{snapshot.knownSubtotalMinor===null?m.noSubtotal:m.subtotal(money(snapshot.knownSubtotalMinor))} · {m.official(snapshot.coverage.official)}</p>
      <p>{[snapshot.region.country,snapshot.region.state,snapshot.region.district,snapshot.region.area,snapshot.region.brand,snapshot.region.premise].filter(Boolean).join(' / ')} · {m.resultNote(snapshot.region.maxAgeDays)}</p>
      <details><summary>{m.version}</summary><p>{snapshot.generatedAt} · {snapshot.snapshotId}<br/>{m.dataset(snapshot.dataVersion??m.noVersion)} · {snapshot.mappingVersion}</p><button className="secondary" onClick={()=>save(snapshot)}>{m.download}</button></details>
      {snapshot.rows.map((r,i)=><details key={i} className={styles.row}><summary>{ingredientLabel(r.line.name,locale)} · {m.quantity(r.line.quantity,unitLabel(r.line.unit,r.line.quantity,locale))} — {r.calculation?money(r.calculation.costMinor):m.status[r.status]}</summary>
        <p>{m.status[r.status]} · {r.ingredientId} · {m.match[r.match.method]}</p>
        {r.quote&&<p>{r.quote.url?<a href={r.quote.url} target="_blank" rel="noreferrer">PriceCatcher · KPDN / DOSM</a>:m.userPrice} · {r.quote.date} · {money(r.quote.minor)} / {r.quote.spec}<br/>{r.quote.item&&`#${r.quote.item.item_code} ${r.quote.item.name}`} {r.quote.store&&` · #${r.quote.store.premise_code} ${r.quote.store.premise_name} (${r.quote.store.district})`}</p>}
        {r.calculation&&<p>{m.gross} {+r.calculation.gross.toFixed(2)} {unitLabel(r.calculation.unit,r.calculation.gross,locale)} · {r.calculation.packs===null?m.bulk:m.packs(r.calculation.packs)} · {m.bought} {+r.calculation.purchased.toFixed(2)} {unitLabel(r.calculation.unit,r.calculation.purchased,locale)}</p>}
        {!!r.match.candidates.length&&<form onSubmit={e=>update(e,i,false)}><fieldset disabled={busy} className={styles.fields}><legend>{m.checkSpec}</legend>
          <label>{m.officialItem}<select name="item" required defaultValue=""><option value="" disabled>{m.selectSpec}</option>{r.match.candidates.map(p=><option key={p.item_code} value={p.item_code}>#{p.item_code} {p.name} · {p.unit}</option>)}</select></label>{modeSelect}{yieldInput}<button className="secondary">{m.confirmSpec}</button></fieldset></form>}
        <form onSubmit={e=>update(e,i,true)}><fieldset disabled={busy} className={styles.fields}><legend>{m.ownPrice}</legend><label>{m.amount(snapshot.currency)}<input name="amount" type="number" min="0.01" max="100000" step="0.01" required/></label>
          <label>{m.spec}<input name="spec" placeholder={m.specExample} maxLength={80} required/></label><label>{m.date}<input name="date" type="date" required/></label>{modeSelect}{yieldInput}<button className="secondary">{m.usePrice}</button></fieldset></form>
      </details>)}</section>}
    {snapshot&&account&&!busy&&<AdvancedProcurement key={snapshot.snapshotId} snapshot={snapshot} account={account} menu={menu}/>}
  </details>;
}
