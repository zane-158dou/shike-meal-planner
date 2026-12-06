'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {MapPin,Search,ExternalLink,Store} from 'lucide-react';
import {malaysiaAdapter as my} from '@/lib/procurement-adapters';
import {directoryBrands,directoryPath,exactDirectoryChoice,malaysiaMap,type DirectoryFilters} from '@/lib/malaysia-directory';
import {useI18n} from './i18n-provider';
import {directoryMessages} from '@/locales/procurement/directory';
import MalaysiaPrices from './malaysia-prices';
import './malaysia-directory.css';

type StoreRow={id:string;name:string;address:string|null;state:string|null;district:string|null;category:string|null;brandId:string|null;sourcePremiseCode:number;source:'pricecatcher'};
type Page={stores:StoreRow[];nextCursor:string|null;updatedAt:string|null;sourceUpdatedAt?:string|null;dataSource?:'d1'|'static'|'worker';status:'ok'|'not-imported'};
const away={target:'_blank',rel:'noopener noreferrer'};
const brands=directoryBrands('');
const quick=['supermarket','wet-market','mini-market','seafood','wholesale','premium','organic','halal'];
const channels=[...my.intents,
  {id:'convenience',category:'convenience',labels:{zh:directoryMessages['zh-CN'].convenience,en:directoryMessages.en.convenience,ms:'Kedai Serbaneka'}},
  {id:'other',category:'other',labels:{zh:directoryMessages['zh-CN'].other,en:directoryMessages.en.other,ms:'Kedai Runcit'}}];
function StoreCard({store:s}:{store:StoreRow}) {
  const {locale}=useI18n(), m=directoryMessages[locale];
  const [notice,setNotice]=useState<'copied'|'copyFailed'|''>('');const parts=[s.name,s.address,s.district,s.state];
  const category=s.category==='other'?m.other:s.category==='convenience'?m.convenience:my.intents.find(i=>i.category===s.category)?.labels[locale==='en'?'en':'zh']??s.category;
  const tags=[brands.find(b=>b.id===s.brandId)?.displayName,category].filter(Boolean);
  return <article className="my-store"><small>PriceCatcher · {s.sourcePremiseCode}</small><h3>{s.name}</h3>{!!tags.length&&<p>{tags.join(' · ')}</p>}
    <p>{[s.district,s.state].filter(Boolean).join(' · ')}</p>{s.address&&<p className="my-address">{s.address}</p>}
    <div className="button-row"><a className="secondary" href={malaysiaMap(parts)} {...away}>{m.map}</a>{s.address&&<><a className="subtle" href={malaysiaMap(parts,'driving')} {...away}>{m.driving}</a><a className="subtle" href={malaysiaMap(parts,'walking')} {...away}>{m.walking}</a><button className="subtle" onClick={async()=>{try{await navigator.clipboard.writeText(s.address!);setNotice('copied');}catch{setNotice('copyFailed');}}}>{m.copy}</button></>}</div>{notice&&<small role="status">{m[notice]}</small>}</article>;
}
function Results({path,title,filterLabel,mapUrl}:{path:string;title:string;filterLabel:string;mapUrl:string}) {
  const {locale}=useI18n(), m=directoryMessages[locale];
  const [rows,setRows]=useState<StoreRow[]>([]),[meta,setMeta]=useState<Omit<Page,'stores'>|null>(null),[cursor,setCursor]=useState(''),[attempt,retry]=useState(0),[phase,setPhase]=useState<'loading'|'ok'|'error'>('loading');
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    const timeout=window.setTimeout(()=>controller.abort(),12000);
    async function load(){try{
      const response=await fetch(path+(cursor?'&'+new URLSearchParams({cursor}):''),{signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'});
      if(!response.ok){
        const error=await response.json().catch(()=>null);
        if(active&&cursor&&response.status===400&&error&&typeof error==='object'&&'code' in error&&error.code==='STALE_CURSOR'){
          setRows([]);setMeta(null);setCursor('');
          return;
        }
        throw Error();
      }
      const page:Page=await response.json();
      if(!Array.isArray(page.stores)||!['ok','not-imported'].includes(page.status))throw Error();
      if(!active)return;
      setRows(old=>[...new Map([...(cursor?old:[]),...page.stores].map(s=>[s.id,s])).values()]);
      setMeta({status:page.status,nextCursor:page.nextCursor,updatedAt:page.updatedAt,sourceUpdatedAt:page.sourceUpdatedAt,dataSource:page.dataSource});setPhase('ok');
    }catch{if(active)setPhase('error');}finally{clearTimeout(timeout);}}
    void load();return ()=>{active=false;clearTimeout(timeout);controller.abort();};
  },[path,cursor,attempt]);
  return <section className="my-results" aria-label={m.results}><div className="my-kicker"><Store size={16}/> {m.title}</div><h2>{title}</h2><p className="fine-print">{filterLabel} · {m.orderNote}</p>
    <div className="button-row"><a className="text-link" href={mapUrl} {...away}><ExternalLink size={16}/>{m.searchMaps}</a><button className="subtle" onClick={()=>document.getElementById('my-live-search')?.focus()}>{m.live}</button></div>
    <div aria-busy={phase==='loading'} className="my-cards">{rows.map(s=><StoreCard key={s.id} store={s}/>)}</div>
    {phase==='loading'?<p role="status" className="my-feedback">{m.loading}</p>:phase==='error'?<div className="my-feedback" role="alert">{m.unavailable} <button className="subtle" onClick={()=>{setPhase('loading');retry(a=>a+1);}}>{m.retry}</button></div>:meta?.status==='not-imported'?<p role="status" className="my-feedback">{m.missing}</p>:!rows.length?<p role="status" className="my-feedback">{m.empty}</p>:<p role="status" className="fine-print">{m.count(rows.length)}</p>}
    {phase==='ok'&&meta?.nextCursor&&<button className="secondary" onClick={()=>{setPhase('loading');setCursor(meta.nextCursor!);}}>{m.loadMore}</button>}
    <footer className="my-credit"><b>{m.credit}</b><p><a {...away} href={my.source}>{m.official}</a>{m.licenseIntro}<a {...away} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>{m.licenseEnd}{meta?.sourceUpdatedAt?m.updated(meta.sourceUpdatedAt.slice(0,10)):meta?.updatedAt&&m.imported(meta.updatedAt.slice(0,10),meta.dataSource==='static')}</p><p>{m.disclaimer} {m.mapNote}</p></footer>
  </section>;
}
export default function MalaysiaDirectory({initialIntent,children,onAddIngredient}:{initialIntent:string;children:ReactNode;onAddIngredient:(name:string)=>void}) {
  const {locale}=useI18n(), m=directoryMessages[locale], language=locale==='en'?'en':'zh';
  const [state,setState]=useState(''),[district,setDistrict]=useState(''),[brand,setBrand]=useState(''),[intent,setIntent]=useState(initialIntent),[input,setInput]=useState(''),[term,setTerm]=useState(''),[more,setMore]=useState(false);
  const [allChannels,setAllChannels]=useState(false);
  const [mode,setMode]=useState<'stores'|'prices'|'compare'>('stores');
  const selected=channels.find(i=>i.id===intent),ordered=directoryBrands(state),brandName=brands.find(b=>b.id===brand)?.displayName;
  const filters:DirectoryFilters={state,district,category:selected?.category??'',brand,q:term||(intent==='halal'?'halal':'')};
  const path=directoryPath(filters),region=[district,state,'Malaysia'].filter(Boolean).join(' · ');
  const choose=(kind:'brand'|'intent',id:string)=>{if(kind==='brand')setBrand(brand===id?'':id);else setIntent(intent===id?'':id);setInput('');setTerm('');};
  const suggestions=input.trim()&&input.trim()!==term?my.searchLocal(input,state).slice(0,5):[];
  return <section className="my-directory" aria-label={m.directory}><details className="my-settings"><summary aria-label={m.settings}><MapPin size={17}/>{region}<span>{m.settings}</span></summary><div className="my-settings-body">{children}</div></details>
    <nav className="my-chips my-procurement-nav" aria-label={m.features}>
      <button type="button" aria-pressed={mode==='stores'} onClick={()=>setMode('stores')}>{m.stores}</button>
      <button type="button" aria-pressed={mode==='prices'} onClick={()=>setMode('prices')}>{m.prices}</button>
      <button type="button" aria-pressed={mode==='compare'} onClick={()=>setMode('compare')}>{m.compare}</button>
    </nav>
    {mode!=='stores'&&<MalaysiaPrices key={mode} mode={mode} initialRegion={state} initialDistrict={district} onAddIngredient={onAddIngredient}/>}
    <div className="my-columns" hidden={mode!=='stores'}><section className="my-finder" aria-label={m.localFilters}><h2>{m.finder}</h2>
    <div className="my-section-heading"><h3>{m.popular}</h3>{ordered.length>9&&<button className="subtle" aria-expanded={more} onClick={()=>setMore(!more)}>{more?m.fewerBrands:m.moreBrands}</button>}</div>
    <div className="my-brands" role="group" aria-label={m.brandFilters}>{ordered.filter((b,i)=>more||i<9||b.id===brand).map(b=><button key={b.id} aria-pressed={b.id===brand} onClick={()=>choose('brand',b.id)}>{b.displayName}</button>)}</div>
    <p className="fine-print">{m.brandNote(state)}</p>
    <div className="my-section-heading"><h3>{m.categories}</h3><button className="subtle" aria-expanded={allChannels} onClick={()=>setAllChannels(!allChannels)}>{allChannels?m.fewerCategories:m.moreCategories}</button></div>
    <div className="my-chips" role="group" aria-label={m.categories}>{channels.filter(i=>allChannels||quick.includes(i.id)||i.id===intent).map(i=><button key={i.id} aria-pressed={intent===i.id} onClick={()=>choose('intent',i.id)}>{i.labels[language]}</button>)}</div>
    {initialIntent&&intent===initialIntent&&<p className="fine-print">{m.selectedIntent}</p>}
    {intent==='halal'&&<p className="fine-print">{m.halalNote}</p>}
    <div className="map-selectors">
      <label>{m.state}<select aria-label={m.state} value={state} onChange={e=>{setState(e.target.value);setDistrict('');setBrand('');setMore(false);}}><option value="">{m.allStates}</option>{my.states.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>{m.district}<select aria-label={m.district} value={district} disabled={!state} onChange={e=>setDistrict(e.target.value)}><option value="">{m.allDistricts}</option>{my.districts(state).map(d=><option key={d}>{d}</option>)}</select></label>
    </div>
    <form className="my-form" onSubmit={e=>{e.preventDefault();const exact=exactDirectoryChoice(input);if(exact){if(exact.kind==='intent')setIntent(exact.id);else setBrand(exact.id);setTerm('');setInput('');}else setTerm(input.trim());}}><input type="search" aria-label={m.nameOrAddress} placeholder={m.searchExample} maxLength={80} value={input} onChange={e=>setInput(e.target.value)}/><button className="primary" aria-label={m.searchLocal}><Search size={18}/>{m.search}</button></form>
    {!!suggestions.length&&<div className="my-suggestions" role="group" aria-label={m.suggestions}>{suggestions.map(s=><button className="subtle" key={s.kind+s.id} onClick={()=>choose(s.kind,s.id)}>{s.kind==='intent'&&locale==='en'?channels.find(i=>i.id===s.id)?.labels.en??s.label:s.label} · {s.kind==='brand'?m.brand:m.category}</button>)}</div>}
    {(term||intent||brand)&&<button className="text-link" onClick={()=>{setInput('');setTerm('');setIntent('');setBrand('');}}>{m.clear}</button>}
    </section><Results key={path} path={path} title={term?m.matching:district||state?m.regionStores(district||state):m.results} filterLabel={[region,brandName,selected?.labels[language],term].filter(Boolean).join(' / ')} mapUrl={malaysiaMap([brandName,selected?.labels.ms,term||(!brand&&!intent?'Pasar Raya':''),district,state])}/></div></section>;
}
