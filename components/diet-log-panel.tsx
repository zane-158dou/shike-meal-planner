"use client";
import { createContext,useContext,useEffect, useRef, useState } from 'react';
import { onboardingMilestone } from './onboarding-client';
import { z } from 'zod';
import type { MealSlot, Recipe } from '@/lib/meal-engine';
import type { DietLog, LogPayload } from '@/lib/diet-log';
import { request } from '@/lib/diet-log-client';
import { summarizeDietDay } from '@/lib/diet-day-summary';
import styles from './diet-log-panel.module.css';
import { useI18n } from '@/components/i18n-provider';
import { dietMessages } from '@/locales/diet-messages';
import { categoryLabel } from '@/locales/grocery/messages';

const meals=['早餐','午餐','晚餐'] as const;
const cats=['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料'] as const;
const macros=['kcal','protein','carbs','fat'] as const;
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function dayOf(start:string,date:string){return (Date.parse(date+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000;}
type Ingredient=LogPayload['ingredients'][number];
type Item=Omit<Ingredient,'quantity'|'edibleGrams'|'labelPer100g'> & {key:string;quantity:string;edibleGrams:string;label?:Record<typeof macros[number],string>};
const emptyLabel=()=>({kcal:'',protein:'',carbs:'',fat:''});
const blank=():Item=>({key:crypto.randomUUID(),name:'',quantity:'',unit:'g',category:'蔬菜水果',edibleGrams:'',eaten:true,state:'unspecified',weightBasis:'edible'});
const rounded=(v:number)=>String(Number(v.toFixed(4)));
const fromRecipe=(recipe:Recipe):Item[]=>recipe.ingredients.map(i=>({...blank(),name:i.name,quantity:rounded(i.quantity/recipe.servings),unit:i.unit,category:cats.find(c=>c===i.category)??'蔬菜水果'}));
const fromLog=(log:DietLog):Item[]=>log.payload.ingredients.map(({labelPer100g:l,...i})=>({...blank(),...i,quantity:String(i.quantity),edibleGrams:i.edibleGrams===undefined?'':String(i.edibleGrams),label:l?{kcal:String(l.kcal),protein:String(l.protein),carbs:String(l.carbs),fat:String(l.fat)}:undefined}));
type LogError={key:'requestFailed'|'invalidPercent'|'missingPortion'}|{text:string};
const requestError=(e:unknown):LogError=>e instanceof Error&&e.message?{text:e.message}:{key:'requestFailed'};
function errorLabel(error:LogError,copy:typeof dietMessages[keyof typeof dietMessages]){
  if('key' in error)return copy[error.key];
  // Local fallbacks from the wire client; preserve other service-provided errors verbatim.
  if(error.text===dietMessages['zh-CN'].logUnavailable)return copy.logUnavailable;
  if(error.text===dietMessages['zh-CN'].invalidResponse)return copy.invalidResponse;
  return error.text;
}
const searchResult=z.object({foods:z.array(z.object({id:z.string().min(1).max(64),name:z.string().min(1),state:z.string()})).max(30)});
type Food=z.infer<typeof searchResult>['foods'][number];
function FoodSearch({choose}:{choose:(food:Food)=>void}){
  const {locale}=useI18n(),copy=dietMessages[locale];
  const [query,setQuery]=useState(''),[results,setResults]=useState<{q:string;foods:Food[];unavailable?:true}>();
  useEffect(()=>{
    const q=query.trim();if(!q)return;
    const c=new AbortController();
    const timer=setTimeout(async()=>{try{
      const res=await fetch('/api/diet-foods?q='+encodeURIComponent(q),{mode:'same-origin',redirect:'error',signal:AbortSignal.any([c.signal,AbortSignal.timeout(10000)])});
      if(!res.ok)throw Error();const data:unknown=await res.json();const {foods}=searchResult.parse(data);
      if(!c.signal.aborted)setResults({q,foods});
    }catch{if(!c.signal.aborted)setResults({q,foods:[],unavailable:true});}},250);
    return()=>{clearTimeout(timer);c.abort();};
  },[query]);
  return <div className={styles.search}><label className="field">{copy.search}<input maxLength={80} value={query} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}} onChange={e=>setQuery(e.target.value)}/></label>
    {query.trim()&&results?.q===query.trim()&&(results.foods.length?results.foods.map(f=><button type="button" key={f.id} className="subtle" onClick={()=>{choose(f);setQuery('');}}>{f.name} · {f.state==='raw'||f.state==='cooked'||f.state==='unspecified'?copy.searchStates[f.state]:f.state}</button>):<small>{results.unavailable?copy.searchDown:copy.noMatches}</small>)}</div>;
}
function IngredientRow({item,i,patch,remove}:{item:Item;i:number;patch:(p:Partial<Item>)=>void;remove:()=>void}){
  const {locale}=useI18n(),copy=dietMessages[locale];
  return <fieldset className={styles.ingredient}><legend>{copy.ingredient(i+1)}</legend>
    <FoodSearch choose={f=>patch({foodId:f.id,name:f.name,confirmedGramsPerUnit:undefined,label:undefined,state:f.state==='raw'||f.state==='cooked'?f.state:'unspecified'})}/>
    {item.foodId&&<small>{copy.foodId(item.foodId)}</small>}
    <div className={styles.fields}>
      <label className="field">{copy.name}<input required maxLength={50} value={item.name} onChange={e=>patch({name:e.target.value,foodId:undefined})}/></label>
      <label className="field">{copy.category}<select value={item.category} onChange={e=>patch({category:e.target.value as Ingredient['category']})}>{cats.map(c=><option key={c} value={c}>{categoryLabel(c,locale)}</option>)}</select></label>
      <label className="field">{copy.quantity}<input required={item.eaten!==false} type="number" min="0" max="50000" step="any" value={item.quantity} onChange={e=>patch({quantity:e.target.value})}/></label>
      <label className="field">{copy.unit}<input required maxLength={12} value={item.unit} onChange={e=>patch({unit:e.target.value,confirmedGramsPerUnit:undefined})}/></label>
      <label className="field">{copy.weightBasis}<select value={item.weightBasis??'edible'} onChange={e=>patch({weightBasis:e.target.value as Ingredient['weightBasis']})}><option value="edible">{copy.edible}</option><option value="gross">{copy.gross}</option></select></label>
      <label className="field">{copy.edibleGrams}<input type="number" min="0" max="50000" step="any" value={item.edibleGrams} onChange={e=>patch({edibleGrams:e.target.value})}/></label>
      <label className="field">{copy.cookingState}<select value={item.state??'unspecified'} onChange={e=>patch({state:e.target.value as Ingredient['state'],foodId:undefined})}><option value="unspecified">{copy.unspecified}</option><option value="raw">{copy.raw}</option><option value="cooked">{copy.cooked}</option></select></label>
    </div><label><input type="checkbox" checked={item.eaten!==false} onChange={e=>patch({eaten:e.target.checked})}/>{copy.eaten}</label>
    <label><input type="checkbox" checked={!!item.label} onChange={e=>patch({label:e.target.checked?emptyLabel():undefined})}/>{copy.labelNutrition}</label>
    {item.label&&<div className={styles.fields}>{macros.map(k=><label className="field" key={k}>{copy.macroWithUnit(copy.macros[k],k==='kcal'?'kcal':'g')}<input required type="number" min="0" max={k==='kcal'?900:100} step="any" value={item.label![k]} onChange={e=>patch({label:{...item.label!,[k]:e.target.value}})}/></label>)}</div>}
    <button type="button" className="subtle" onClick={remove}>{copy.removeIngredient}</button>
  </fieldset>;
}
type Meal=DietLog['meal'];
type HistoryRef=NonNullable<LogPayload['planRef']>;
const History=createContext<Omit<HistoryRef,'slot'>|undefined>(undefined);
type EditorProps={account:string;date:string;meal:Meal;record?:DietLog;recipe?:Recipe;slot?:string;onChange:(next:DietLog|null)=>void;draftSnack?:string};
function Editor({account,date,meal,record,recipe,slot,onChange,draftSnack}:EditorProps){
  const {locale}=useI18n(),copy=dietMessages[locale];
  const h=useContext(History),currentRef=h&&slot?{...h,slot}:undefined;
  const [planRef,setPlanRef]=useState(record?record.payload.planRef:currentRef);
  const [open,setOpen]=useState(!!draftSnack),[busy,setBusy]=useState(false),[error,setError]=useState<LogError>();
  const active=useRef<AbortController|null>(null),id=useRef(record?.id??draftSnack);
  useEffect(()=>()=>active.current?.abort(),[]);
  const [status,setStatus]=useState<LogPayload['status']>(record?.payload.status??'consumed');
  const [title,setTitle]=useState(record?.payload.title??recipe?.title??'');
  const [source,setSource]=useState<LogPayload['source']>(record?.payload.source??(recipe?'planned':'manual'));
  const [recipeId,setRecipeId]=useState(record?record.payload.recipeId:recipe?.id);
  const [items,setItems]=useState<Item[]>(()=>record?fromLog(record):recipe?fromRecipe(recipe):[]);
  const [confirmed,confirm]=useState(false),[custom,setCustom]=useState('100');
  const baseline=useRef<Item[]|null>(null);
  function edit(next:Item[]){setItems(next);baseline.current=null;confirm(false);}
  function choose(plan?:Recipe){if(plan)setPlanRef(currentRef);setTitle(plan?.title??'');setSource(plan?'planned':'manual');setRecipeId(plan?.id);setStatus('consumed');edit(plan?fromRecipe(plan):[]);}
  function scale(percent:number){if(!Number.isFinite(percent)||percent<=0||percent>1000){setError({key:'invalidPercent'});return;}
    baseline.current??=items;setItems(baseline.current.map(i=>({...i,quantity:i.quantity&&rounded(+i.quantity*percent/100),edibleGrams:i.edibleGrams&&rounded(+i.edibleGrams*percent/100)})));confirm(false);setCustom(String(percent));setError(undefined);}
  async function mutate(deleting=false){
    if(active.current||date>today()||(!deleting&&!confirmed))return;
    if(deleting&&(!record||!window.confirm(copy.deleteConfirm)))return;
    if(!deleting&&status==='consumed'&&((source==='planned'&&!items.length)||(items.length&&!items.some(i=>+i.quantity>0||i.eaten===false)))){setError({key:'missingPortion'});return;}
    const c=new AbortController();active.current=c;setBusy(true);setError(undefined);
    try{
      id.current??=crypto.randomUUID();
      const identity={date,meal,id:id.current,expectedVersion:record?.version??0,timezoneOffsetMinutes:new Date().getTimezoneOffset()};
      if(deleting){await request(account,'/api/diet-logs',{...identity,action:'delete'},c.signal);if(!c.signal.aborted)onChange(null);}
      else{
        const ingredients:Ingredient[]=status==='skipped'?[]:items.map(i=>({name:i.name.trim(),quantity:+i.quantity,unit:i.unit.trim(),category:i.category,state:i.state,eaten:i.eaten,foodId:i.foodId,weightBasis:i.weightBasis,confirmedGramsPerUnit:i.confirmedGramsPerUnit,edibleGrams:i.edibleGrams===''?undefined:+i.edibleGrams,labelPer100g:i.label?{kcal:+i.label.kcal,protein:+i.label.protein,carbs:+i.label.carbs,fat:+i.label.fat}:undefined}));
        const saved=await request(account,'/api/diet-logs',{...identity,action:'save',payload:{source,planRef,recipeId,status,title:title.trim()||(status==='skipped'?'跳过'+meal:''),ingredients}},c.signal);
        if(!c.signal.aborted){onChange(saved.record);if(saved.record?.payload.status==='consumed')onboardingMilestone(account,'first_meal_logged');}
      }
    }catch(e){if(!c.signal.aborted)setError(requestError(e));}finally{if(!c.signal.aborted){active.current=null;setBusy(false);}}
  }
  return <article className={styles.meal} aria-label={copy.meals[meal]+(meal==='加餐'?' · '+(record?.payload.title??copy.newSnack):'')}>
    <header className={styles.top}><div><strong>{copy.meals[meal]}</strong><p>{record?.payload.title??(recipe?copy.planned(recipe.title):copy.noRecipe)}</p></div><span className={styles.state}>{record?record.payload.status==='skipped'?copy.skipped:record.payload.source==='planned'?copy.plannedRecord:copy.manualRecord:copy.notRecorded}</span></header>
    {record?.result&&<p className={styles.summary}>{copy.nutritionStatus[record.result.status]} · {copy.nutritionSubtotal}{macros.map(k=>`${copy.macros[k]} ${record.result!.perServing[k]===null?copy.unknown:rounded(record.result!.perServing[k]!)+(k==='kcal'?' kcal':' g')}`).join(' · ')}</p>}
    <div className={styles.actions}><button type="button" className="secondary" disabled={busy} aria-expanded={open} onClick={()=>{if(draftSnack&&open)onChange(null);else setOpen(!open);confirm(false);}}>{open?copy.collapse:record?copy.editRecord:recipe?copy.logAsPlanned:copy.logMeal}</button>
    {record&&<button type="button" className="subtle" onClick={()=>void mutate(true)} disabled={busy}>{copy.deleteRecord}</button>}</div>
    {open&&<form onSubmit={e=>{e.preventDefault();void mutate();}}><fieldset disabled={busy} className={styles.editor}>
      <legend>{copy.confirmIntake}</legend><div className={styles.actions}>{recipe&&<button type="button" className="subtle" onClick={()=>choose(recipe)}>{copy.loadRecipe}</button>}<button type="button" className="subtle" onClick={()=>choose()}>{copy.otherMeal}</button></div>
      <label className="field">{copy.recordType}<select value={status} onChange={e=>{setStatus(e.target.value as LogPayload['status']);confirm(false);}}><option value="consumed">{copy.consumed}</option><option value="skipped">{copy.skipMeal}</option></select></label>
      <label className="field">{copy.mealName}<input required={status==='consumed'} maxLength={80} value={title} onChange={e=>{setTitle(e.target.value);confirm(false);}}/></label>
      {status==='consumed'&&<><p className="fine-print">{source==='planned'?copy.oneServing:copy.titleOnly} {copy.verifyPortions}</p>
      {!!items.length&&<div className={styles.actions}><b>{copy.mealPortion}</b>{[50,75,100,125].map(n=><button key={n} type="button" className="subtle" onClick={()=>scale(n)}>{n}%</button>)}<label className="field">{copy.customPercent}<input type="number" step="any" value={custom} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();scale(+custom);}}} onChange={e=>setCustom(e.target.value)}/></label><button type="button" className="subtle" onClick={()=>scale(+custom)}>{copy.applyPercent}</button></div>}
      {items.map((item,i)=><IngredientRow key={item.key} i={i} item={item} patch={p=>edit(items.map(x=>x.key===item.key?{...x,...p}:x))} remove={()=>edit(items.filter(x=>x.key!==item.key))}/>)}
      <button type="button" className="secondary" disabled={items.length>=30} onClick={()=>edit([...items,blank()])}>{copy.addIngredient}</button></>}
      <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{status==='skipped'?copy.confirmSkipped:copy.confirmConsumed}</label>
      <button type="submit" className="primary" disabled={!confirmed||busy}>{busy?copy.saving:copy.saveRecord}</button>
    </fieldset></form>}{error&&<p role="alert" className="inline-error">{errorLabel(error,copy)}</p>}
  </article>;
}
function Day({account,date,slots}:{account:string;date:string;slots:MealSlot[]}){
  const {locale}=useI18n(),copy=dietMessages[locale];
  const [state,setState]=useState<{records:DietLog[];error?:LogError}|null>(null),[attempt,retry]=useState(0),[snack,setSnack]=useState<string>();
  const reload=()=>{setState(null);setSnack(undefined);retry(n=>n+1);};
  useEffect(()=>{const c=new AbortController();request(account,'/api/diet-logs?date='+encodeURIComponent(date),undefined,c.signal).then(data=>{if(!c.signal.aborted)setState({records:data.records});}).catch(e=>{if(!c.signal.aborted)setState({records:[],error:requestError(e)});});return()=>c.abort();},[account,date,attempt]);
  if(!state)return <p role="status">{copy.loading}</p>;
  if(state.error)return <div><p role="alert">{errorLabel(state.error,copy)}</p><button className="secondary" onClick={reload}>{copy.retryLoad}</button></div>;
  const counts=summarizeDietDay(state.records);
  function update(meal:Meal,id:string|undefined,next:DietLog|null){setState(prev=>{if(!prev)return prev;const rest=prev.records.filter(r=>meal==='加餐'?r.id!==id:r.meal!==meal);return {...prev,records:next?[...rest,next]:rest};});}
  return <><section aria-label={copy.overview} className={styles.overview}><div className={styles.top}><h4>{copy.recordedIntake}</h4><button type="button" className="subtle" onClick={reload}>{copy.refresh}</button></div>
    <p>{copy.counts(counts.recorded,counts.consumed,counts.skipped,counts.unrecorded)}</p>
    <dl>{macros.map(k=><div key={k}><dt>{copy.macros[k]}</dt><dd>{counts.totals[k]===null?copy.unknown:rounded(counts.totals[k])+(k==='kcal'?' kcal':' g')}<small>{copy.macroCoverage(Math.round(counts.macroCoverage[k]*100))}</small></dd></div>)}</dl>
    <p className="fine-print">{copy.nutritionCoverage(Math.round(counts.coverage*100))}</p></section>
    <div className={styles.grid}>{meals.map(meal=>{const record=state.records.find(r=>r.meal===meal),slot=slots.find(s=>s.meal===meal);return <Editor key={[meal,record?.id,record?.version,slot?.recipe.id].join(':')} account={account} date={date} meal={meal} record={record} recipe={slot?.recipe} slot={slot?.id} onChange={n=>update(meal,record?.id,n)}/>;})}</div>
    <h4>{copy.snacks}</h4><div className={styles.grid}>{state.records.filter(r=>r.meal==='加餐').map(r=><Editor key={r.id+':'+r.version} account={account} date={date} meal="加餐" record={r} onChange={n=>update('加餐',r.id,n)}/>)}{snack&&<Editor key={snack} account={account} date={date} meal="加餐" draftSnack={snack} onChange={n=>{if(n)update('加餐',snack,n);setSnack(undefined);}}/>}</div>
    {!snack&&<button type="button" className="secondary" onClick={()=>setSnack(crypto.randomUUID())}>{copy.addSnack}</button>}</>;
}
export function DietLogPanel({history,...props}:{history?:Omit<HistoryRef,'slot'>;account:string|null|undefined;startDate:string;slots:MealSlot[];onLogin:()=>void}){return <History.Provider value={history}><DietDayPanel {...props}/></History.Provider>;}
function DietDayPanel({account,startDate,slots,onLogin}:{account:string|null|undefined;startDate:string;slots:MealSlot[];onLogin:()=>void}){
  const {locale}=useI18n(),copy=dietMessages[locale];
  const [date,setDate]=useState(today);
  return <section className={styles.panel} aria-label={copy.title}>
    <h1 data-tour={account?'meal-logging':undefined}>{copy.title}</h1>
    <p className="fine-print">{copy.description}</p>
    {account ? <>
      <label className="field">{copy.recordDate}<input type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label>
      {date&&date<=today()?<Day key={account+':'+date} account={account} date={date} slots={slots.filter(s=>s.day===dayOf(startDate,date))}/>:<p>{copy.pastDate}</p>}
    </> : <>
      <p>{copy.privacy}</p>
      <button type="button" className="secondary" onClick={onLogin}>{copy.signIn}</button>
    </>}
  </section>;
}
