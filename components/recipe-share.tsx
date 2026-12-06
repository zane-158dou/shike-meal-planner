'use client';

import { useId, useMemo, useState } from 'react';
import { Bookmark, BookOpen, Minus, Plus, ShoppingBasket, X } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { categoryLabel, type DisplayLocale } from '@/locales/grocery/messages';
import { mealLabel, recipeMessages } from '@/locales/recipes/messages';
import { shareMessages } from '@/locales/recipes/share';
import { ingredientDisplay } from '@/lib/ingredient-i18n';
import { recipeDisplay } from '@/lib/recipe-catalog-i18n';
import { favoritesKey, checksPrefix, type ShareFavorite } from '../lib/recipe-archive';
import { formatQuantity } from '../lib/meal-engine';
import { buildRecipeExport, recipeExportMealDisplay, recipeExportText, recipeExportTitle, type RecipeExportInput, type RecipeExportModel, type RecipeExportScope, type RecipeExportStyle } from '../lib/recipe-export';
import { ShikeDialog } from './shike-dialog';
import { RecipeShareActions } from './recipe-share-actions';
import './recipe-share.css';

type Tab='recipe'|'shopping'|'favorites';
export type RecipeSharePlan=Omit<RecipeExportInput,'scope'>;
export type RecipeShareProps={plan:RecipeSharePlan;onClose:()=>void;initialScope?:RecipeExportScope;initialTab?:Tab;exportOnly?:boolean};
type Notice='favoritesReadError'|'favoritesWriteError'|'savedNotice'|'deleted';

const themes={classic:{paper:'#ebf1e6',ink:'#234638'},minimal:{paper:'#f2f2ec',ink:'#383b34'},warm:{paper:'#fbecda',ink:'#873f29'}};
const scopes=['recipe','day','plan'] as const;
function fingerprint(value:string){let h=2166136261,j=5381;for(let i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);j=Math.imul(j,33)^value.charCodeAt(i);}return `${(h>>>0).toString(36)}-${(j>>>0).toString(36)}`;}
function favoriteLocale(f:ShareFavorite):DisplayLocale { return f.locale==='en'?'en':'zh-CN'; }
function readFavorites():ShareFavorite[]{
  const raw:unknown=JSON.parse(localStorage.getItem(favoritesKey)??'[]');if(!Array.isArray(raw))throw new Error();
  return raw.filter((v):v is ShareFavorite=>{try{return !!v&&typeof v.id==='string'&&Object.hasOwn(themes,v.style)&&typeof v.model.title==='string'&&Array.isArray(v.model.meals)&&!!v.model.meals.length&&typeof recipeExportText(v.model)==='string';}catch{return false;}});
}
function Shopping({model,id,style,exportOnly,exportLocale}:{model:RecipeExportModel;id:string;style:RecipeExportStyle;exportOnly:boolean;exportLocale:DisplayLocale}){
  const { locale }=useI18n();
  const msg=shareMessages[locale], output=shareMessages[exportLocale], labels=recipeMessages[exportLocale];
  const key=checksPrefix+id;
  const [initial]=useState(()=>{if(exportOnly)return {items:[],failed:false};try{const value:unknown=JSON.parse(localStorage.getItem(key)??'[]');return {items:Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[],failed:false};}catch{return {items:[],failed:true};}});
  const [checked,setChecked]=useState<string[]>(initial.items),[warning,setWarning]=useState<'shoppingReadError'|'shoppingWriteError'|null>(initial.failed?'shoppingReadError':null);
  function toggle(ids:string[]){const next=checked.filter(x=>!ids.includes(x));if(!ids.every(x=>checked.includes(x)))next.push(...ids);setChecked(next);if(exportOnly)return;try{localStorage.setItem(key,JSON.stringify(next));}catch{setWarning('shoppingWriteError');}}
  const text=[output.shoppingTitle(recipeExportTitle(model,exportLocale)),`${labels.servings(model.people)} · ${labels.mealCount(model.meals.length)}`,
    ...model.shopping.flatMap(g=>{const name=categoryLabel(g.category,exportLocale);return ['',exportLocale==='en'?`[${name}]`:`【${name}】`,...g.items.map(i=>`${checked.includes(i.id)?'☑':'□'} ${ingredientDisplay(i.name,exportLocale)}${exportLocale==='en'?'  ':'　'}${formatQuantity(i.quantity,i.unit,exportLocale)}`)];})].join('\n');
  const ids=model.shopping.flatMap(g=>g.items.map(i=>i.id));
  return <>
    <RecipeShareActions key={exportLocale} model={model} style={style} text={text} exportLocale={exportLocale} shopping/>
    <div className="rs-row between"><h3>{msg.shoppingHeading}</h3><span className="rs-meta">{msg.bought(ids.filter(i=>checked.includes(i)).length,ids.length)}</span></div>
    {warning&&<p role="status">{msg[warning]}</p>}{!ids.length&&<p>{msg.noGroceries}</p>}
    {model.shopping.map(g=>{
      const group=g.items.map(i=>i.id),some=group.some(i=>checked.includes(i)),all=group.every(i=>checked.includes(i));
      const name=categoryLabel(g.category,exportLocale);
      return <fieldset className="rs-group" key={g.category}>
        <legend>{name} · {group.length}</legend>
        <label className="rs-check"><input type="checkbox" ref={el=>{if(el)el.indeterminate=some&&!all;}} checked={all} onChange={()=>toggle(group)}/>{msg.selectAll(name)}</label>
        {g.items.map(i=><label className="rs-item rs-check" key={i.id}><input type="checkbox" checked={checked.includes(i.id)} onChange={()=>toggle([i.id])}/><span>{ingredientDisplay(i.name,exportLocale)}</span><small>{formatQuantity(i.quantity,i.unit,exportLocale)}</small></label>)}
      </fieldset>;
    })}
  </>;
}

export function RecipeShare({plan,onClose,initialScope,initialTab='recipe',exportOnly=false}:RecipeShareProps){
  const { locale }=useI18n();
  const msg=shareMessages[locale], labels=recipeMessages[locale];
  const heading=useId();const {slots,startDate,reports}=plan;
  const [scope,setScope]=useState<RecipeExportScope>(initialScope??(slots[0]?{kind:'recipe',slotId:slots[0].id}:{kind:'plan'}));
  const [people,setPeople]=useState(plan.people),[style,setStyle]=useState<RecipeExportStyle>('classic'),[tab,setTab]=useState<Tab>(exportOnly&&initialTab==='favorites'?'recipe':initialTab);
  const [initial]=useState(()=>{if(exportOnly)return {items:[],failed:false};try{return {items:readFavorites(),failed:false};}catch{return {items:[],failed:true};}});
  const [favorites,setFavorites]=useState<ShareFavorite[]>(initial.items),[saved,setSaved]=useState<ShareFavorite|null>(null),[query,setQuery]=useState(''),[notice,setNotice]=useState<Notice|null>(initial.failed?'favoritesReadError':null),[confirm,setConfirm]=useState('');

  const selection=useMemo(()=>{try{return {model:buildRecipeExport({slots,startDate,reports,people,scope},locale),error:''};}catch(e){return {model:null,error:(e as Error).message};}},[slots,startDate,reports,people,scope,locale]);
  const model=saved?.model??selection.model,activeStyle=saved?.style??style;
  const exportLocale=saved?favoriteLocale(saved):locale;
  const text=useMemo(()=>model?recipeExportText(model,activeStyle,exportLocale):'',[model,activeStyle,exportLocale]);
  const id=useMemo(()=>model?fingerprint(JSON.stringify(model)):'',[model]);const favId=`${id}-${activeStyle}`;
  const alreadySaved=favorites.some(f=>f.id===favId);
  const days=[...new Set(slots.map(s=>s.day))].sort((a,b)=>a-b);
  const currentSlot=slots.find(s=>scope.kind==='recipe'?s.id===scope.slotId:scope.kind==='day'&&s.day===scope.day)??slots[0];
  function changeScope(kind:RecipeExportScope['kind']){if(currentSlot)setScope(kind==='recipe'?{kind,slotId:currentSlot.id}:kind==='day'?{kind,day:currentSlot.day}:{kind});}
  function updateFavorites(next:ShareFavorite[],notice:Notice){if(exportOnly)return false;try{localStorage.setItem(favoritesKey,JSON.stringify(next));setFavorites(next);setNotice(notice);return true;}catch{setNotice('favoritesWriteError');return false;}}
  function openFavorite(f:ShareFavorite,next:Tab){setSaved(f);setTab(next);setNotice(null);}
  const filtered=favorites.filter(f=>[recipeExportTitle(f.model,favoriteLocale(f)),f.model.startDate,...f.model.meals.flatMap(m=>[m.title,recipeExportMealDisplay(m,favoriteLocale(f)).title])].join(' ').toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)));
  const changeTab=(next:Tab)=>{setTab(next);setNotice(null);setConfirm('');};
  return <ShikeDialog titleId={heading} className="rs-sheet" onDismiss={onClose}>
    <header className="rs-head"><div><div className="rs-kicker">{msg.kicker}</div><h2 id={heading}>{msg.title}</h2></div><button className="rs-close" aria-label={msg.close} onClick={onClose}><X size={21}/></button></header>
    <nav className="rs-nav" aria-label={msg.navigation}>{(['recipe','shopping','favorites'] as const).filter(k=>k!=='favorites'||!exportOnly).map(key=><button key={key} aria-pressed={tab===key} onClick={()=>changeTab(key)}>{msg.tabs[key]}</button>)}</nav>
    <div className="rs-body">{notice&&<p className="rs-status" role="status">{msg[notice]}</p>}
      {tab==='favorites'?<>
        <div><h3>{msg.favorites}</h3><p className="rs-meta">{msg.favoriteHint}</p></div>
        <label className="rs-label">{msg.searchFavorites}<input type="search" value={query} placeholder={msg.searchHint} onChange={e=>setQuery(e.target.value)}/></label>
        {!filtered.length&&<p className="rs-empty">{favorites.length?msg.noMatches:msg.noFavorites}</p>}
        {filtered.map(f=>{const title=recipeExportTitle(f.model,favoriteLocale(f));return <article key={f.id} className="rs-saved">
          <h3>{title}</h3><p className="rs-meta">{f.model.meals[0].date} · {labels.servings(f.model.people)} · {labels.mealCount(f.model.meals.length)}</p>
          <div className="rs-row"><button onClick={()=>openFavorite(f,'recipe')}><BookOpen size={16}/>{msg.viewRecipe}</button><button onClick={()=>openFavorite(f,'shopping')}><ShoppingBasket size={16}/>{msg.viewShopping}</button>
            {confirm===f.id?<><button onClick={()=>{if(updateFavorites(favorites.filter(v=>v.id!==f.id),'deleted')&&saved?.id===f.id)setSaved(null);setConfirm('');}}>{msg.deleteConfirm}</button><button onClick={()=>setConfirm('')}>{msg.cancel}</button></>:<button aria-label={msg.deleteLabel(title)} onClick={()=>setConfirm(f.id)}>{msg.delete}</button>}
          </div>
        </article>;})}</>:
        <>
          {saved?<div className="rs-row between"><small>{msg.viewing}</small><button onClick={()=>{setSaved(null);setNotice(null);}}>{msg.backToPlan}</button></div>:<fieldset><legend>{msg.range}</legend><div className="rs-options">{scopes.map(k=><button key={k} disabled={!slots.length} aria-pressed={scope.kind===k} onClick={()=>changeScope(k)}>{msg.scopes[k]}</button>)}</div></fieldset>}
          {!saved&&slots.length>0&&scope.kind==='recipe'&&<label className="rs-label">{msg.chooseRecipe}<select value={scope.slotId} onChange={e=>setScope({kind:'recipe',slotId:e.target.value})}>{slots.map(s=><option key={s.id} value={s.id}>{labels.day(s.day+1)} · {mealLabel(s.meal,locale)} · {recipeDisplay(s.recipe,locale).title}</option>)}</select></label>}
          {!saved&&scope.kind==='day'&&<label className="rs-label">{msg.chooseDate}<select value={scope.day} onChange={e=>setScope({kind:'day',day:+e.target.value})}>{days.map(d=><option key={d} value={d}>{labels.day(d+1)}</option>)}</select></label>}
          {model?<>
            <article className="rs-paper" style={{background:themes[activeStyle].paper,color:themes[activeStyle].ink}}><small>{tab==='shopping'?msg.shoppingNotes:msg.mealNotes}　/　{model.meals[0].date}</small><h3>{recipeExportTitle(model,exportLocale)}</h3><span>{labels.mealCount(model.meals.length)} · {labels.servings(model.people)} · {msg.styles[activeStyle]}</span></article>
            {tab==='shopping'?<Shopping key={id} id={id} model={model} style={activeStyle} exportOnly={exportOnly} exportLocale={exportLocale}/>:<>
              <RecipeShareActions key={`${favId}-${exportLocale}`} model={model} style={activeStyle} text={text} exportLocale={exportLocale}/>
              {!saved&&<><fieldset><legend>{msg.cardStyle}</legend><div className="rs-options">{(Object.keys(themes) as RecipeExportStyle[]).map(k=><button key={k} aria-pressed={style===k} onClick={()=>setStyle(k)}>{msg.styles[k]}</button>)}</div></fieldset><div className="rs-row between"><b>{msg.portions}</b><div className="rs-row"><button disabled={people<=1} aria-label={msg.fewer} onClick={()=>setPeople(people-1)}><Minus size={17}/></button><span>{labels.servings(people)}</span><button disabled={people>=8} aria-label={msg.more} onClick={()=>setPeople(people+1)}><Plus size={17}/></button></div></div></>}
              <details className="rs-details"><summary>{msg.details}</summary><p lang={exportLocale} style={{whiteSpace:'pre-wrap'}}>{text}</p></details>
              {!exportOnly&&<button disabled={alreadySaved} onClick={()=>updateFavorites([{id:favId,model,style:activeStyle,...(exportLocale==='en'?{locale:exportLocale}:{}),offlineText:recipeExportText(model,'classic',exportLocale)},...favorites],'savedNotice')}><Bookmark size={17}/>{alreadySaved?msg.saved:msg.save}</button>}
            </>}
          </>:<p className="rs-empty">{slots.length?selection.error:msg.noMeals}</p>}
        </>}
    </div>
  </ShikeDialog>;
}
export default RecipeShare;
