'use client';

import { useId, useMemo, useState } from 'react';
import { Bookmark, BookOpen, Minus, Plus, ShoppingBasket, X } from 'lucide-react';
import { favoritesKey, checksPrefix } from '../lib/recipe-archive';
import { formatQuantity } from '../lib/meal-engine';
import { buildRecipeExport, recipeExportText, type RecipeExportInput, type RecipeExportModel, type RecipeExportScope, type RecipeExportStyle } from '../lib/recipe-export';
import { ShikeDialog } from './shike-dialog';
import { RecipeShareActions } from './recipe-share-actions';
import './recipe-share.css';

type Tab='recipe'|'shopping'|'favorites';
export type RecipeSharePlan=Omit<RecipeExportInput,'scope'>;
export type RecipeShareProps={plan:RecipeSharePlan;onClose:()=>void;initialScope?:RecipeExportScope;initialTab?:Tab;exportOnly?:boolean};
type Favorite={offlineText?:string;id:string;model:RecipeExportModel;style:RecipeExportStyle};

const themes={classic:{name:'详细版',paper:'#ebf1e6',ink:'#234638'},minimal:{name:'简洁版',paper:'#f2f2ec',ink:'#383b34'},warm:{name:'健身营养版',paper:'#fbecda',ink:'#873f29'}};
const scopes={recipe:'单道食谱',day:'单日计划',plan:'多日计划'};
function fingerprint(value:string){let h=2166136261,j=5381;for(let i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);j=Math.imul(j,33)^value.charCodeAt(i);}return `${(h>>>0).toString(36)}-${(j>>>0).toString(36)}`;}
function readFavorites():Favorite[]{
  const raw:unknown=JSON.parse(localStorage.getItem(favoritesKey)??'[]');if(!Array.isArray(raw))throw new Error();
  return raw.filter((v):v is Favorite=>{try{return !!v&&typeof v.id==='string'&&Object.hasOwn(themes,v.style)&&typeof v.model.title==='string'&&Array.isArray(v.model.meals)&&!!v.model.meals.length&&typeof recipeExportText(v.model)==='string';}catch{return false;}});
}
function Shopping({model,id,style,exportOnly}:{model:RecipeExportModel;id:string;style:RecipeExportStyle;exportOnly:boolean}){
  const key=checksPrefix+id;
  const [initial]=useState(()=>{if(exportOnly)return {items:[],message:''};try{const value:unknown=JSON.parse(localStorage.getItem(key)??'[]');return {items:Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[],message:''};}catch{return {items:[],message:'无法读取采购进度。本次仍可勾选。'};}});
  const [checked,setChecked]=useState<string[]>(initial.items),[warning,setWarning]=useState(initial.message);
  function toggle(ids:string[]){const next=checked.filter(x=>!ids.includes(x));if(!ids.every(x=>checked.includes(x)))next.push(...ids);setChecked(next);if(exportOnly)return;try{localStorage.setItem(key,JSON.stringify(next));}catch{setWarning('本次勾选已更新，但浏览器未能保存进度。');}}
  const text=[`${model.title} · 采购清单`,`${model.people} 人份 · ${model.meals.length} 餐`,...model.shopping.flatMap(g=>['',`【${g.category}】`,...g.items.map(i=>`${checked.includes(i.id)?'☑':'□'} ${i.name}　${formatQuantity(i.quantity,i.unit)}`)])].join('\n');
  const ids=model.shopping.flatMap(g=>g.items.map(i=>i.id));
  return <><RecipeShareActions model={model} style={style} text={text} shopping/><div className="rs-row between"><h3>分类采购</h3><span className="rs-meta">已购 {ids.filter(i=>checked.includes(i)).length} / {ids.length} 项</span></div>{warning&&<p role="status">{warning}</p>}{!ids.length&&<p>没有需要采购的食材。</p>}
    {model.shopping.map(g=>{const group=g.items.map(i=>i.id),some=group.some(i=>checked.includes(i)),all=group.every(i=>checked.includes(i));return <fieldset className="rs-group" key={g.category}><legend>{g.category} · {group.length}</legend><label className="rs-check"><input type="checkbox" ref={el=>{if(el)el.indeterminate=some&&!all;}} checked={all} onChange={()=>toggle(group)}/>全选{g.category}</label>{g.items.map(i=><label className="rs-item rs-check" key={i.id}><input type="checkbox" checked={checked.includes(i.id)} onChange={()=>toggle([i.id])}/><span>{i.name}</span><small>{formatQuantity(i.quantity,i.unit)}</small></label>)}</fieldset>;})}</>;
}

export function RecipeShare({plan,onClose,initialScope,initialTab='recipe',exportOnly=false}:RecipeShareProps){
  const heading=useId();const {slots,startDate,reports}=plan;
  const [scope,setScope]=useState<RecipeExportScope>(initialScope??(slots[0]?{kind:'recipe',slotId:slots[0].id}:{kind:'plan'}));
  const [people,setPeople]=useState(plan.people),[style,setStyle]=useState<RecipeExportStyle>('classic'),[tab,setTab]=useState<Tab>(exportOnly&&initialTab==='favorites'?'recipe':initialTab);
  const [initial]=useState(()=>{if(exportOnly)return {items:[],message:''};try{return {items:readFavorites(),message:''};}catch{return {items:[],message:'无法读取本机收藏。可继续导出当前食谱。'};}});
  const [favorites,setFavorites]=useState<Favorite[]>(initial.items),[saved,setSaved]=useState<Favorite|null>(null),[query,setQuery]=useState(''),[notice,setNotice]=useState(initial.message),[confirm,setConfirm]=useState('');

  const selection=useMemo(()=>{try{return {model:buildRecipeExport({slots,startDate,reports,people,scope}),error:''};}catch(e){return {model:null,error:(e as Error).message};}},[slots,startDate,reports,people,scope]);
  const model=saved?.model??selection.model,activeStyle=saved?.style??style;
  const text=useMemo(()=>model?recipeExportText(model,activeStyle):'',[model,activeStyle]);
  const id=useMemo(()=>model?fingerprint(JSON.stringify(model)):'',[model]);const favId=`${id}-${activeStyle}`;
  const days=[...new Set(slots.map(s=>s.day))].sort((a,b)=>a-b);
  const currentSlot=slots.find(s=>scope.kind==='recipe'?s.id===scope.slotId:scope.kind==='day'&&s.day===scope.day)??slots[0];
  function changeScope(kind:keyof typeof scopes){if(currentSlot)setScope(kind==='recipe'?{kind,slotId:currentSlot.id}:kind==='day'?{kind,day:currentSlot.day}:{kind});}
  function updateFavorites(next:Favorite[],message:string){if(exportOnly)return false;try{localStorage.setItem(favoritesKey,JSON.stringify(next));setFavorites(next);setNotice(message);return true;}catch{setNotice('本机存储不可用或空间不足，收藏未更改。');return false;}}
  function openFavorite(f:Favorite,next:Tab){setSaved(f);setTab(next);setNotice('');}
  const filtered=favorites.filter(f=>[f.model.title,f.model.startDate,...f.model.meals.map(m=>m.title)].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const changeTab=(next:Tab)=>{setTab(next);setNotice('');setConfirm('');};
  return <ShikeDialog titleId={heading} className="rs-sheet" onDismiss={onClose}>
    <header className="rs-head"><div><div className="rs-kicker">食刻手记　/　KITCHEN NOTES</div><h2 id={heading}>保存与分享</h2></div><button className="rs-close" aria-label="关闭保存与分享" onClick={onClose}><X size={21}/></button></header>
    <nav className="rs-nav" aria-label="保存与分享视图">{(['recipe','shopping','favorites'] as const).filter(k=>k!=='favorites'||!exportOnly).map((key,i)=><button key={key} aria-pressed={tab===key} onClick={()=>changeTab(key)}>{['食谱','采购单','收藏'][i]}</button>)}</nav>
    <div className="rs-body">{notice&&<p className="rs-status" role="status">{notice}</p>}
      {tab==='favorites'?<><div><h3>我的收藏</h3><p className="rs-meta">保存在当前浏览器，可重新查看食谱或采购。</p></div><label className="rs-label">搜索收藏<input type="search" value={query} placeholder="按菜名或日期搜索" onChange={e=>setQuery(e.target.value)}/></label>
        {!filtered.length&&<p className="rs-empty">{favorites.length?'没有匹配的食谱，请试试其他关键词。':'还没有收藏。在食谱页选择「收藏到本机」即可保存。'}</p>}
        {filtered.map(f=><article key={f.id} className="rs-saved"><h3>{f.model.title}</h3><p className="rs-meta">{f.model.meals[0].date} · {f.model.people} 人份 · {f.model.meals.length} 餐</p><div className="rs-row"><button onClick={()=>openFavorite(f,'recipe')}><BookOpen size={16}/>查看食谱</button><button onClick={()=>openFavorite(f,'shopping')}><ShoppingBasket size={16}/>打开采购</button>{confirm===f.id?<><button onClick={()=>{if(updateFavorites(favorites.filter(v=>v.id!==f.id),'收藏已删除。')&&saved?.id===f.id)setSaved(null);setConfirm('');}}>确认删除</button><button onClick={()=>setConfirm('')}>取消</button></>:<button aria-label={`删除收藏：${f.model.title}`} onClick={()=>setConfirm(f.id)}>删除</button>}</div></article>)}</>:
        <>{saved?<div className="rs-row between"><small>正在查看本机收藏</small><button onClick={()=>{setSaved(null);setNotice('');}}>返回当前计划</button></div>:<fieldset><legend>导出范围</legend><div className="rs-options">{(Object.keys(scopes) as (keyof typeof scopes)[]).map(k=><button key={k} disabled={!slots.length} aria-pressed={scope.kind===k} onClick={()=>changeScope(k)}>{scopes[k]}</button>)}</div></fieldset>}
        {!saved&&slots.length>0&&scope.kind==='recipe'&&<label className="rs-label">选择食谱<select value={scope.slotId} onChange={e=>setScope({kind:'recipe',slotId:e.target.value})}>{slots.map(s=><option key={s.id} value={s.id}>第 {s.day+1} 天 · {s.meal} · {s.recipe.title}</option>)}</select></label>}
        {!saved&&scope.kind==='day'&&<label className="rs-label">选择日期<select value={scope.day} onChange={e=>setScope({kind:'day',day:+e.target.value})}>{days.map(d=><option key={d} value={d}>第 {d+1} 天</option>)}</select></label>}
        {model?<><article className="rs-paper" style={{background:themes[activeStyle].paper,color:themes[activeStyle].ink}}><small>{tab==='shopping'?'采购手记':'餐桌手记'}　/　{model.meals[0].date}</small><h3>{model.title}</h3><span>{model.meals.length} 餐 · {model.people} 人份 · {themes[activeStyle].name}</span></article>
          {tab==='shopping'?<Shopping key={id} id={id} model={model} style={activeStyle} exportOnly={exportOnly}/>:<><RecipeShareActions key={favId} model={model} style={activeStyle} text={text}/>
          {!saved&&<><fieldset><legend>卡片样式</legend><div className="rs-options">{(Object.keys(themes) as RecipeExportStyle[]).map(k=><button key={k} aria-pressed={style===k} onClick={()=>setStyle(k)}>{themes[k].name}</button>)}</div></fieldset><div className="rs-row between"><b>食谱份数</b><div className="rs-row"><button disabled={people<=1} aria-label="减少份数" onClick={()=>setPeople(people-1)}><Minus size={17}/></button><span>{people} 人份</span><button disabled={people>=8} aria-label="增加份数" onClick={()=>setPeople(people+1)}><Plus size={17}/></button></div></div></>}
          <details className="rs-details"><summary>查看食材、做法与营养</summary><p style={{whiteSpace:'pre-wrap'}}>{text}</p></details>{!exportOnly&&<button disabled={favorites.some(f=>f.id===favId)} onClick={()=>updateFavorites([{id:favId,model,style:activeStyle,offlineText:recipeExportText(model)},...favorites],'已收藏到当前浏览器。')}><Bookmark size={17}/>{favorites.some(f=>f.id===favId)?'已收藏':'收藏到本机'}</button>}</>}
        </>:<p className="rs-empty">{slots.length?selection.error:'当前没有可导出的餐次，请先添加食谱。'}</p>}</>}
    </div></ShikeDialog>;
}
export default RecipeShare;
