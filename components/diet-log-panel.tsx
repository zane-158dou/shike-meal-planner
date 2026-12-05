"use client";
import { createContext,useContext,useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { MealSlot, Recipe } from '@/lib/meal-engine';
import type { DietLog, LogPayload } from '@/lib/diet-log';
import { request } from '@/lib/diet-log-client';
import { summarizeDietDay } from '@/lib/diet-day-summary';
import styles from './diet-log-panel.module.css';

const meals=['早餐','午餐','晚餐'] as const;
const cats=['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料'] as const;
const macros=['kcal','protein','carbs','fat'] as const;
const labels={kcal:'热量',protein:'蛋白质',carbs:'碳水化合物',fat:'脂肪'};
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function dayOf(start:string,date:string){return (Date.parse(date+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000;}
type Ingredient=LogPayload['ingredients'][number];
type Item=Omit<Ingredient,'quantity'|'edibleGrams'|'labelPer100g'> & {key:string;quantity:string;edibleGrams:string;label?:Record<typeof macros[number],string>};
const emptyLabel=()=>({kcal:'',protein:'',carbs:'',fat:''});
const blank=():Item=>({key:crypto.randomUUID(),name:'',quantity:'',unit:'g',category:'蔬菜水果',edibleGrams:'',eaten:true,state:'unspecified',weightBasis:'edible'});
const rounded=(v:number)=>String(Number(v.toFixed(4)));
const fromRecipe=(recipe:Recipe):Item[]=>recipe.ingredients.map(i=>({...blank(),name:i.name,quantity:rounded(i.quantity/recipe.servings),unit:i.unit,category:cats.find(c=>c===i.category)??'蔬菜水果'}));
const fromLog=(log:DietLog):Item[]=>log.payload.ingredients.map(({labelPer100g:l,...i})=>({...blank(),...i,quantity:String(i.quantity),edibleGrams:i.edibleGrams===undefined?'':String(i.edibleGrams),label:l?{kcal:String(l.kcal),protein:String(l.protein),carbs:String(l.carbs),fat:String(l.fat)}:undefined}));
const message=(e:unknown)=>e instanceof Error?e.message:'请求失败，请重试。';
const searchResult=z.object({foods:z.array(z.object({id:z.string().min(1).max(64),name:z.string().min(1),state:z.string()})).max(30)});
type Food=z.infer<typeof searchResult>['foods'][number];
function FoodSearch({choose}:{choose:(food:Food)=>void}){
  const [query,setQuery]=useState(''),[results,setResults]=useState<{q:string;foods:Food[];error?:string}>();
  useEffect(()=>{
    const q=query.trim();if(!q)return;
    const c=new AbortController();
    const timer=setTimeout(async()=>{try{
      const res=await fetch('/api/diet-foods?q='+encodeURIComponent(q),{mode:'same-origin',redirect:'error',signal:AbortSignal.any([c.signal,AbortSignal.timeout(10000)])});
      if(!res.ok)throw Error();const data:unknown=await res.json();const {foods}=searchResult.parse(data);
      if(!c.signal.aborted)setResults({q,foods});
    }catch{if(!c.signal.aborted)setResults({q,foods:[],error:'食品库暂不可用，仍可手动填写。'});}},250);
    return()=>{clearTimeout(timer);c.abort();};
  },[query]);
  return <div className={styles.search}><label className="field">搜索食品库<input maxLength={80} value={query} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}} onChange={e=>setQuery(e.target.value)}/></label>
    {query.trim()&&results?.q===query.trim()&&(results.foods.length?results.foods.map(f=><button type="button" key={f.id} className="subtle" onClick={()=>{choose(f);setQuery('');}}>{f.name} · {f.state}</button>):<small>{results.error??'没有匹配食品，可手动填写。'}</small>)}</div>;
}
function IngredientRow({item,i,patch,remove}:{item:Item;i:number;patch:(p:Partial<Item>)=>void;remove:()=>void}){
  return <fieldset className={styles.ingredient}><legend>食材 {i+1}</legend>
    <FoodSearch choose={f=>patch({foodId:f.id,name:f.name,confirmedGramsPerUnit:undefined,label:undefined,state:f.state==='raw'||f.state==='cooked'?f.state:'unspecified'})}/>
    {item.foodId&&<small>已选食品编号：{item.foodId}</small>}
    <div className={styles.fields}>
      <label className="field">名称<input required maxLength={50} value={item.name} onChange={e=>patch({name:e.target.value,foodId:undefined})}/></label>
      <label className="field">分类<select value={item.category} onChange={e=>patch({category:e.target.value as Ingredient['category']})}>{cats.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="field">实际数量<input required={item.eaten!==false} type="number" min="0" max="50000" step="any" value={item.quantity} onChange={e=>patch({quantity:e.target.value})}/></label>
      <label className="field">单位<input required maxLength={12} value={item.unit} onChange={e=>patch({unit:e.target.value,confirmedGramsPerUnit:undefined})}/></label>
      <label className="field">称重方式<select value={item.weightBasis??'edible'} onChange={e=>patch({weightBasis:e.target.value as Ingredient['weightBasis']})}><option value="edible">可食部分</option><option value="gross">毛重</option></select></label>
      <label className="field">实测可食重量（g，可选）<input type="number" min="0" max="50000" step="any" value={item.edibleGrams} onChange={e=>patch({edibleGrams:e.target.value})}/></label>
      <label className="field">烹饪状态<select value={item.state??'unspecified'} onChange={e=>patch({state:e.target.value as Ingredient['state'],foodId:undefined})}><option value="unspecified">未指定</option><option value="raw">生重</option><option value="cooked">熟重</option></select></label>
    </div><label><input type="checkbox" checked={item.eaten!==false} onChange={e=>patch({eaten:e.target.checked})}/>实际吃了此食材</label>
    <label><input type="checkbox" checked={!!item.label} onChange={e=>patch({label:e.target.checked?emptyLabel():undefined})}/>使用包装营养标签（每 100 g）</label>
    {item.label&&<div className={styles.fields}>{macros.map(k=><label className="field" key={k}>{labels[k]}（{k==='kcal'?'kcal':'g'}）<input required type="number" min="0" max={k==='kcal'?900:100} step="any" value={item.label![k]} onChange={e=>patch({label:{...item.label!,[k]:e.target.value}})}/></label>)}</div>}
    <button type="button" className="subtle" onClick={remove}>移除食材</button>
  </fieldset>;
}
type Meal=DietLog['meal'];
type HistoryRef=NonNullable<LogPayload['planRef']>;
const History=createContext<Omit<HistoryRef,'slot'>|undefined>(undefined);
type EditorProps={account:string;date:string;meal:Meal;record?:DietLog;recipe?:Recipe;slot?:string;onChange:(next:DietLog|null)=>void;draftSnack?:string};
function Editor({account,date,meal,record,recipe,slot,onChange,draftSnack}:EditorProps){
  const h=useContext(History),currentRef=h&&slot?{...h,slot}:undefined;
  const [planRef,setPlanRef]=useState(record?record.payload.planRef:currentRef);
  const [open,setOpen]=useState(!!draftSnack),[busy,setBusy]=useState(false),[error,setError]=useState('');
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
  function scale(percent:number){if(!Number.isFinite(percent)||percent<=0||percent>1000){setError('请输入 0 至 1000 之间的正百分比。');return;}
    baseline.current??=items;setItems(baseline.current.map(i=>({...i,quantity:i.quantity&&rounded(+i.quantity*percent/100),edibleGrams:i.edibleGrams&&rounded(+i.edibleGrams*percent/100)})));confirm(false);setCustom(String(percent));setError('');}
  async function mutate(deleting=false){
    if(active.current||date>today()||(!deleting&&!confirmed))return;
    if(deleting&&(!record||!window.confirm('删除这条饮食记录？')))return;
    if(!deleting&&status==='consumed'&&((source==='planned'&&!items.length)||(items.length&&!items.some(i=>+i.quantity>0||i.eaten===false)))){setError('请填写实际份量，或明确标记未食用。');return;}
    const c=new AbortController();active.current=c;setBusy(true);setError('');
    try{
      id.current??=crypto.randomUUID();
      const identity={date,meal,id:id.current,expectedVersion:record?.version??0,timezoneOffsetMinutes:new Date().getTimezoneOffset()};
      if(deleting){await request(account,'/api/diet-logs',{...identity,action:'delete'},c.signal);if(!c.signal.aborted)onChange(null);}
      else{
        const ingredients:Ingredient[]=status==='skipped'?[]:items.map(i=>({name:i.name.trim(),quantity:+i.quantity,unit:i.unit.trim(),category:i.category,state:i.state,eaten:i.eaten,foodId:i.foodId,weightBasis:i.weightBasis,confirmedGramsPerUnit:i.confirmedGramsPerUnit,edibleGrams:i.edibleGrams===''?undefined:+i.edibleGrams,labelPer100g:i.label?{kcal:+i.label.kcal,protein:+i.label.protein,carbs:+i.label.carbs,fat:+i.label.fat}:undefined}));
        const saved=await request(account,'/api/diet-logs',{...identity,action:'save',payload:{source,planRef,recipeId,status,title:title.trim()||(status==='skipped'?'跳过'+meal:''),ingredients}},c.signal);
        if(!c.signal.aborted)onChange(saved.record);
      }
    }catch(e){if(!c.signal.aborted)setError(message(e));}finally{if(!c.signal.aborted){active.current=null;setBusy(false);}}
  }
  return <article className={styles.meal} aria-label={meal+(meal==='加餐'?' · '+(record?.payload.title??'新增'):'')}>
    <header className={styles.top}><div><strong>{meal}</strong><p>{record?.payload.title??(recipe?'计划：'+recipe.title:'未安排菜谱')}</p></div><span className={styles.state}>{record?record.payload.status==='skipped'?'明确跳过':record.payload.source==='planned'?'按计划记录':'手动记录':'未记录'}</span></header>
    {record?.result&&<p className={styles.summary}>{record.result.status} · 已知营养小计：{macros.map(k=>`${labels[k]} ${record.result!.perServing[k]===null?'未知':rounded(record.result!.perServing[k]!)+(k==='kcal'?' kcal':' g')}`).join(' · ')}</p>}
    <div className={styles.actions}><button type="button" className="secondary" disabled={busy} aria-expanded={open} onClick={()=>{if(draftSnack&&open)onChange(null);else setOpen(!open);confirm(false);}}>{open?'收起':record?'修改记录':recipe?'按计划食用':'手动记录餐食'}</button>
    {record&&<button type="button" className="subtle" onClick={()=>void mutate(true)} disabled={busy}>删除记录</button>}</div>
    {open&&<form onSubmit={e=>{e.preventDefault();void mutate();}}><fieldset disabled={busy} className={styles.editor}>
      <legend>确认个人实际摄入</legend><div className={styles.actions}>{recipe&&<button type="button" className="subtle" onClick={()=>choose(recipe)}>载入当前菜谱</button>}<button type="button" className="subtle" onClick={()=>choose()}>记录其他餐食</button></div>
      <label className="field">记录类型<select value={status} onChange={e=>{setStatus(e.target.value as LogPayload['status']);confirm(false);}}><option value="consumed">实际食用</option><option value="skipped">跳过此餐</option></select></label>
      <label className="field">餐食名称<input required={status==='consumed'} maxLength={80} value={title} onChange={e=>{setTitle(e.target.value);confirm(false);}}/></label>
      {status==='consumed'&&<><p className="fine-print">{source==='planned'?'已按一人份载入，而非全家总量。':'外食成分不清楚时，可只保存餐食名称；营养将标为未知。'} 请核对实际食用数量；件数、体积或毛重可另填实测可食重量。</p>
      {!!items.length&&<div className={styles.actions}><b>整餐份量</b>{[50,75,100,125].map(n=><button key={n} type="button" className="subtle" onClick={()=>scale(n)}>{n}%</button>)}<label className="field">自定义百分比<input type="number" step="any" value={custom} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();scale(+custom);}}} onChange={e=>setCustom(e.target.value)}/></label><button type="button" className="subtle" onClick={()=>scale(+custom)}>应用比例</button></div>}
      {items.map((item,i)=><IngredientRow key={item.key} i={i} item={item} patch={p=>edit(items.map(x=>x.key===item.key?{...x,...p}:x))} remove={()=>edit(items.filter(x=>x.key!==item.key))}/>)}
      <button type="button" className="secondary" disabled={items.length>=30} onClick={()=>edit([...items,blank()])}>添加食材</button></>}
      <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>{status==='skipped'?'我确认本人跳过此餐':'我确认这是本人实际食用的份量'}</label>
      <button type="submit" className="primary" disabled={!confirmed||busy}>{busy?'保存中…':'保存实际记录'}</button>
    </fieldset></form>}{error&&<p role="alert" className="inline-error">{error}</p>}
  </article>;
}
function Day({account,date,slots}:{account:string;date:string;slots:MealSlot[]}){
  const [state,setState]=useState<{records:DietLog[];error:string}|null>(null),[attempt,retry]=useState(0),[snack,setSnack]=useState<string>();
  const reload=()=>{setState(null);setSnack(undefined);retry(n=>n+1);};
  useEffect(()=>{const c=new AbortController();request(account,'/api/diet-logs?date='+encodeURIComponent(date),undefined,c.signal).then(data=>{if(!c.signal.aborted)setState({records:data.records,error:''});}).catch(e=>{if(!c.signal.aborted)setState({records:[],error:message(e)});});return()=>c.abort();},[account,date,attempt]);
  if(!state)return <p role="status">正在读取饮食记录…</p>;
  if(state.error)return <div><p role="alert">{state.error}</p><button className="secondary" onClick={reload}>重新读取</button></div>;
  const counts=summarizeDietDay(state.records);
  function update(meal:Meal,id:string|undefined,next:DietLog|null){setState(prev=>{if(!prev)return prev;const rest=prev.records.filter(r=>meal==='加餐'?r.id!==id:r.meal!==meal);return {...prev,records:next?[...rest,next]:rest};});}
  return <><section aria-label="当日摄入概览" className={styles.overview}><div className={styles.top}><h4>已记录摄入</h4><button type="button" className="subtle" onClick={reload}>刷新</button></div>
    <p>已记录 {counts.recorded} · 实际食用 {counts.consumed} · 跳过 {counts.skipped} · 正餐未记录 {counts.unrecorded}</p>
    <dl>{macros.map(k=><div key={k}><dt>{labels[k]}</dt><dd>{counts.totals[k]===null?'未知':rounded(counts.totals[k])+(k==='kcal'?' kcal':' g')}<small>覆盖 {Math.round(counts.macroCoverage[k]*100)}%</small></dd></div>)}</dl>
    <p className="fine-print">营养数据覆盖率 {Math.round(counts.coverage*100)}%。仅统计已记录部分，并非全天总摄入；未记录不等于没有吃。</p></section>
    <div className={styles.grid}>{meals.map(meal=>{const record=state.records.find(r=>r.meal===meal),slot=slots.find(s=>s.meal===meal);return <Editor key={[meal,record?.id,record?.version,slot?.recipe.id].join(':')} account={account} date={date} meal={meal} record={record} recipe={slot?.recipe} slot={slot?.id} onChange={n=>update(meal,record?.id,n)}/>;})}</div>
    <h4>加餐与额外食物</h4><div className={styles.grid}>{state.records.filter(r=>r.meal==='加餐').map(r=><Editor key={r.id+':'+r.version} account={account} date={date} meal="加餐" record={r} onChange={n=>update('加餐',r.id,n)}/>)}{snack&&<Editor key={snack} account={account} date={date} meal="加餐" draftSnack={snack} onChange={n=>{if(n)update('加餐',snack,n);setSnack(undefined);}}/>}</div>
    {!snack&&<button type="button" className="secondary" onClick={()=>setSnack(crypto.randomUUID())}>添加加餐</button>}</>;
}
export function DietLogPanel({history,...props}:{history?:Omit<HistoryRef,'slot'>;account:string|null|undefined;startDate:string;slots:MealSlot[]}){return <History.Provider value={history}><DietDayPanel {...props}/></History.Provider>;}
function DietDayPanel({account,startDate,slots}:{account:string|null|undefined;startDate:string;slots:MealSlot[]}){
  const [date,setDate]=useState(today),[open,setOpen]=useState(false);
  return <section className={styles.panel} aria-label="饮食打卡"><button id="diet-log-entry" type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'收起饮食打卡':'饮食打卡 · 实际份量'}</button>{open&&<><h3>记录实际吃过的餐食</h3><p className="fine-print">基础功能，无需 Plus。计划不计入实际摄入，打卡不会更改菜单或采购清单。</p>{account?<><label className="field">记录日期<input type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label>{date&&date<=today()?<Day key={account+':'+date} account={account} date={date} slots={slots.filter(s=>s.day===dayOf(startDate,date))}/>:<p>请选择今天或过去的日期。</p>}</>:<><p>云端饮食记录需要登录，仅本人可见。</p><button type="button" className="secondary" onClick={()=>document.getElementById('shike-account-entry')?.click()}>登录以记录饮食</button></>}</>}</section>;
}
