'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {MapPin,Search,ExternalLink,Store} from 'lucide-react';
import {malaysiaAdapter as my} from '@/lib/procurement-adapters';
import {directoryBrands,directoryPath,exactDirectoryChoice,malaysiaMap,type DirectoryFilters} from '@/lib/malaysia-directory';
import MalaysiaPrices from './malaysia-prices';
import './malaysia-directory.css';

type StoreRow={id:string;name:string;address:string|null;state:string|null;district:string|null;category:string|null;brandId:string|null;sourcePremiseCode:number;source:'pricecatcher'};
type Page={stores:StoreRow[];nextCursor:string|null;updatedAt:string|null;sourceUpdatedAt?:string|null;dataSource?:'d1'|'static'|'worker';status:'ok'|'not-imported'};
const away={target:'_blank',rel:'noopener noreferrer'};
const brands=directoryBrands('');
const quick=['supermarket','wet-market','mini-market','seafood','wholesale','premium','organic','halal'];
const channels=[...my.intents,
  {id:'convenience',category:'convenience',labels:{zh:'便利店',ms:'Kedai Serbaneka'}},
  {id:'other',category:'other',labels:{zh:'其他采购门店',ms:'Kedai Runcit'}}];
function StoreCard({store:s}:{store:StoreRow}) {
  const [notice,setNotice]=useState('');const parts=[s.name,s.address,s.district,s.state];
  const category=s.category==='other'?'其他采购门店':s.category==='convenience'?'便利店':my.intents.find(i=>i.category===s.category)?.labels.zh??s.category;
  const tags=[brands.find(b=>b.id===s.brandId)?.displayName,category].filter(Boolean);
  return <article className="my-store"><small>PriceCatcher · {s.sourcePremiseCode}</small><h3>{s.name}</h3>{!!tags.length&&<p>{tags.join(' · ')}</p>}
    <p>{[s.district,s.state].filter(Boolean).join(' · ')}</p>{s.address&&<p className="my-address">{s.address}</p>}
    <div className="button-row"><a className="secondary" href={malaysiaMap(parts)} {...away}>查看地图</a>{s.address&&<><a className="subtle" href={malaysiaMap(parts,'driving')} {...away}>驾车导航</a><a className="subtle" href={malaysiaMap(parts,'walking')} {...away}>步行导航</a><button className="subtle" onClick={async()=>{try{await navigator.clipboard.writeText(s.address!);setNotice('已复制地址。');}catch{setNotice('无法自动复制，请选中上方地址复制。');}}}>复制地址</button></>}</div>{notice&&<small role="status">{notice}</small>}</article>;
}
function Results({path,title,filterLabel,mapUrl}:{path:string;title:string;filterLabel:string;mapUrl:string}) {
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
  return <section className="my-results" aria-label="该地区的采购门店"><div className="my-kicker"><Store size={16}/> 门店名录</div><h2>{title}</h2><p className="fine-print">{filterLabel} · 按地区检索，不按距离排序。</p>
    <div className="button-row"><a className="text-link" href={mapUrl} {...away}><ExternalLink size={16}/>在 Google Maps 搜索该地区</a><button className="subtle" onClick={()=>document.getElementById('my-live-search')?.focus()}>转到地图实时搜索</button></div>
    <div aria-busy={phase==='loading'} className="my-cards">{rows.map(s=><StoreCard key={s.id} store={s}/>)}</div>
    {phase==='loading'?<p role="status" className="my-feedback">正在读取门店名录…</p>:phase==='error'?<div className="my-feedback" role="alert">门店数据库暂时无法访问，可在地图继续搜索。 <button className="subtle" onClick={()=>{setPhase('loading');retry(a=>a+1);}}>重试门店查询</button></div>:meta?.status==='not-imported'?<p role="status" className="my-feedback">PriceCatcher 门店数据尚未导入。可使用品牌快捷入口在地图搜索。</p>:!rows.length?<p role="status" className="my-feedback">没有找到匹配的门店。试试其他关键词、扩大地区范围或在地图搜索。</p>:<p role="status" className="fine-print">已显示 {rows.length} 条门店记录。</p>}
    {phase==='ok'&&meta?.nextCursor&&<button className="secondary" onClick={()=>{setPhase('loading');setCursor(meta.nextCursor!);}}>加载更多门店</button>}
    <footer className="my-credit"><b>采购数据说明</b><p><a {...away} href={my.source}>PriceCatcher 官方开放门店数据</a>（KPDN / DOSM），按 <a {...away} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> 整理。{meta?.sourceUpdatedAt?`官方数据更新时间：${meta.sourceUpdatedAt.slice(0,10)}。`:meta?.updatedAt&&`${meta.dataSource==='static'?'快照获取日期':'名录导入日期'}：${meta.updatedAt.slice(0,10)}。`}</p><p>{my.disclaimer} 导航前请核对地图目的地；匹配不准确时，可复制地址搜索。</p></footer>
  </section>;
}
export default function MalaysiaDirectory({initialIntent,children,onAddIngredient}:{initialIntent:string;children:ReactNode;onAddIngredient:(name:string)=>void}) {
  const [state,setState]=useState(''),[district,setDistrict]=useState(''),[brand,setBrand]=useState(''),[intent,setIntent]=useState(initialIntent),[input,setInput]=useState(''),[term,setTerm]=useState(''),[more,setMore]=useState(false);
  const [allChannels,setAllChannels]=useState(false);
  const [mode,setMode]=useState<'stores'|'prices'|'compare'>('stores');
  const selected=channels.find(i=>i.id===intent),ordered=directoryBrands(state),brandName=brands.find(b=>b.id===brand)?.displayName;
  const filters:DirectoryFilters={state,district,category:selected?.category??'',brand,q:term||(intent==='halal'?'halal':'')};
  const path=directoryPath(filters),region=[district,state,'Malaysia'].filter(Boolean).join(' · ');
  const choose=(kind:'brand'|'intent',id:string)=>{if(kind==='brand')setBrand(brand===id?'':id);else setIntent(intent===id?'':id);setInput('');setTerm('');};
  const suggestions=input.trim()&&input.trim()!==term?my.searchLocal(input,state).slice(0,5):[];
  return <section className="my-directory" aria-label="马来西亚采购"><details className="my-settings"><summary aria-label="地图与采购设置"><MapPin size={17}/>{region}<span>地图与采购设置</span></summary><div className="my-settings-body">{children}</div></details>
    <nav className="my-chips my-procurement-nav" aria-label="采购功能">
      <button type="button" aria-pressed={mode==='stores'} onClick={()=>setMode('stores')}>找商超</button>
      <button type="button" aria-pressed={mode==='prices'} onClick={()=>setMode('prices')}>查食材</button>
      <button type="button" aria-pressed={mode==='compare'} onClick={()=>setMode('compare')}>跨店比价</button>
    </nav>
    {mode!=='stores'&&<MalaysiaPrices key={mode} mode={mode} initialRegion={state} initialDistrict={district} onAddIngredient={onAddIngredient}/>}
    <div className="my-columns" hidden={mode!=='stores'}><section className="my-finder" aria-label="本地采购筛选"><h2>查找采购门店</h2>
    <div className="my-section-heading"><h3>热门商超</h3>{ordered.length>9&&<button className="subtle" aria-expanded={more} onClick={()=>setMore(!more)}>{more?'收起品牌':'更多品牌'}</button>}</div>
    <div className="my-brands" role="group" aria-label="品牌筛选">{ordered.filter((b,i)=>more||i<9||b.id===brand).map(b=><button key={b.id} aria-pressed={b.id===brand} onClick={()=>choose('brand',b.id)}>{b.displayName}</button>)}</div>
    <p className="fine-print">品牌为搜索入口{state?'，优先列出有该州记录的品牌':''}，不代表已找到门店。</p>
    <div className="my-section-heading"><h3>采购分类</h3><button className="subtle" aria-expanded={allChannels} onClick={()=>setAllChannels(!allChannels)}>{allChannels?'收起分类':'更多分类'}</button></div>
    <div className="my-chips" role="group" aria-label="采购分类">{channels.filter(i=>allChannels||quick.includes(i.id)||i.id===intent).map(i=><button key={i.id} aria-pressed={intent===i.id} onClick={()=>choose('intent',i.id)}>{i.labels.zh}</button>)}</div>
    {initialIntent&&intent===initialIntent&&<p className="fine-print">已按待买食材预选采购渠道，不代表门店有货。</p>}
    {intent==='halal'&&<p className="fine-print">仅搜索名称或地址中的 Halal 关键词，不代表认证。</p>}
    <div className="map-selectors">
      <label>州属<select aria-label="州属" value={state} onChange={e=>{setState(e.target.value);setDistrict('');setBrand('');setMore(false);}}><option value="">全部州属</option>{my.states.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>行政区<select aria-label="行政区" value={district} disabled={!state} onChange={e=>setDistrict(e.target.value)}><option value="">全部行政区</option>{my.districts(state).map(d=><option key={d}>{d}</option>)}</select></label>
    </div>
    <form className="my-form" onSubmit={e=>{e.preventDefault();const exact=exactDirectoryChoice(input);if(exact){if(exact.kind==='intent')setIntent(exact.id);else setBrand(exact.id);setTerm('');setInput('');}else setTerm(input.trim());}}><input type="search" aria-label="门店名称或地址" placeholder="例如 Lotus’s、Kota Warisan" maxLength={80} value={input} onChange={e=>setInput(e.target.value)}/><button className="primary" aria-label="搜索本地门店"><Search size={18}/>搜索</button></form>
    {!!suggestions.length&&<div className="my-suggestions" role="group" aria-label="本地搜索建议">{suggestions.map(s=><button className="subtle" key={s.kind+s.id} onClick={()=>choose(s.kind,s.id)}>{s.label} · {s.kind==='brand'?'品牌':'分类'}</button>)}</div>}
    {(term||intent||brand)&&<button className="text-link" onClick={()=>{setInput('');setTerm('');setIntent('');setBrand('');}}>清除搜索筛选</button>}
    </section><Results key={path} path={path} title={term?'名称或地址匹配的门店':district||state?`${district||state} 地区门店`:'该地区的采购门店'} filterLabel={[region,brandName,selected?.labels.zh,term].filter(Boolean).join(' / ')} mapUrl={malaysiaMap([brandName,selected?.labels.ms,term||(!brand&&!intent?'Pasar Raya':''),district,state])}/></div></section>;
}
