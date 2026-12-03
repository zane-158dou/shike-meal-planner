"use client";
import { useEffect, useState } from 'react';
import type { MealSlot, Recipe } from '@/lib/meal-engine';
import type { DietLog, LogPayload, LogMutation } from '@/lib/diet-log';
import styles from './diet-log-panel.module.css';

const meals=['早餐','午餐','晚餐'] as const;
const cats=['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料'] as const;
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
function dayOf(start:string,date:string){return (Date.parse(date+'T12:00:00Z')-Date.parse(start+'T12:00:00Z'))/86400000;}
type Item={name:string;quantity:string;unit:string;category:typeof cats[number];edibleGrams:string};
const blank=():Item=>({name:'',quantity:'',unit:'g',category:'蔬菜水果',edibleGrams:''});
const fromRecipe=(recipe:Recipe):Item[]=>recipe.ingredients.map(i=>({name:i.name,quantity:String(Number((i.quantity/recipe.servings).toFixed(3))),unit:i.unit,category:cats.find(c=>c===i.category)??'蔬菜水果',edibleGrams:''}));
const fromLog=(log:DietLog):Item[]=>log.payload.ingredients.map(i=>({...i,quantity:String(i.quantity),edibleGrams:i.edibleGrams===undefined?'':String(i.edibleGrams)}));
async function request(account:string,path:string,body?:LogMutation,signal?:AbortSignal){
  const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',headers:{'X-Shike-Expected-Account':account,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:signal??AbortSignal.timeout(15000)});
  const value=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(value?.error??'饮食记录暂不可用，请重试。');
  return value;
}
function Editor({account,date,meal,record,recipe,onSaved}:{account:string;date:string;meal:typeof meals[number];record?:DietLog;recipe?:Recipe;onSaved:()=>void}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [status,setStatus]=useState<LogPayload['status']>(record?.payload.status??'consumed');
  const [title,setTitle]=useState(record?.payload.title??recipe?.title??'');
  const [source,setSource]=useState<LogPayload['source']>(record?.payload.source??(recipe?'planned':'manual'));
  const [recipeId,setRecipeId]=useState(record?.payload.recipeId??recipe?.id);
  const [items,setItems]=useState<Item[]>(record&&record.payload.status==='consumed'?fromLog(record):recipe?fromRecipe(recipe):[blank()]);
  const future=date>today();
  const patch=(i:number,v:Partial<Item>)=>setItems(old=>old.map((x,j)=>i===j?{...x,...v}:x));
  function usePlan(){if(!recipe)return;setTitle(recipe.title);setItems(fromRecipe(recipe));setSource('planned');setRecipeId(recipe.id);setStatus('consumed');}
  function manual(){setTitle('');setItems([blank()]);setRecipeId(undefined);setSource('manual');setStatus('consumed');}
  async function save(){
    if(busy||future)return;
    if(!title.trim()||status==='consumed'&&(items.some(i=>!i.name.trim()||!i.unit.trim()||!i.quantity.trim()||!Number.isFinite(+i.quantity)||+i.quantity<0||+i.quantity>50000||i.edibleGrams.trim()&&(!Number.isFinite(+i.edibleGrams)||+i.edibleGrams<0||+i.edibleGrams>50000))||!items.some(i=>+i.quantity>0))){setError('请填写实际食材名称、单位和有效份量。');return;}
    const payload:LogPayload={status,title:title.trim(),source,...(recipeId?{recipeId}:{}),ingredients:status==='skipped'?[]:items.map(i=>({name:i.name.trim(),quantity:+i.quantity,unit:i.unit.trim(),category:i.category,...(i.edibleGrams.trim()?{edibleGrams:+i.edibleGrams}:{})}))};
    setBusy(true);setError('');
    try{await request(account,'/api/diet-logs',{action:'save',date,meal,expectedVersion:record?.version??0,payload});onSaved();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function remove(){if(!record||busy||!window.confirm('删除这条饮食记录？'))return;setBusy(true);setError('');try{await request(account,'/api/diet-logs',{action:'delete',date,meal,expectedVersion:record.version});onSaved();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const r=record?.result;
  return <article className={styles.meal}>
    <div className={styles.top}><div><strong>{meal}</strong><p>{record?record.payload.title:recipe?.title??'未安排菜谱'}</p></div><span className={styles.state}>{record?record.payload.status==='skipped'?'已记录跳过':'已打卡':'未记录'}</span></div>
    {r&&<p className={styles.summary}>{r.coverage<1?'已知摄入小计':'估算摄入'} · {r.perServing.kcal===null?'热量未知':Math.round(r.perServing.kcal)+' kcal'} · {r.perServing.protein===null?'蛋白质未知':Math.round(r.perServing.protein)+' g 蛋白质'} · 成分覆盖 {Math.round(r.coverage*100)}%</p>}
    {!future&&<button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'收起':record?'修改记录':recipe?'记录实际份量':'手动记录餐食'}</button>}
    {record&&<button type="button" className="subtle" onClick={()=>void remove()} disabled={busy}>删除记录</button>}
    {open&&!future&&<div className={styles.editor}>
      <div className={styles.actions}>{recipe&&<button type="button" className="subtle" onClick={usePlan}>载入当前菜谱</button>}<button type="button" className="subtle" onClick={manual}>记录其他餐食</button></div>
      <label className="field">记录类型<select value={status} onChange={e=>setStatus(e.target.value as LogPayload['status'])}><option value="consumed">实际食用</option><option value="skipped">跳过此餐（不代表没有吃其他食物）</option></select></label>
      <label className="field">餐食名称<input maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      {status==='consumed'&&<><p className="fine-print">默认按一人份载入，请改成自己实际食用的数量。未吃的食材填 0；件数、体积或毛重可另填实际可食重量（克）。</p>
      {items.map((item,i)=><fieldset className={styles.ingredient} key={i}><legend>食材 {i+1}</legend><div className={styles.fields}>
        <label className="field">名称<input maxLength={50} value={item.name} onChange={e=>patch(i,{name:e.target.value})}/></label>
        <label className="field">分类<select value={item.category} onChange={e=>patch(i,{category:e.target.value as Item['category']})}>{cats.map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="field">实际数量<input type="number" inputMode="decimal" min="0" max="50000" step="any" value={item.quantity} onChange={e=>patch(i,{quantity:e.target.value})}/></label>
        <label className="field">单位<input maxLength={12} value={item.unit} onChange={e=>patch(i,{unit:e.target.value})}/></label>
        <label className="field">实测可食重量（g，可选）<input type="number" min="0" max="50000" step="any" inputMode="decimal" value={item.edibleGrams} onChange={e=>patch(i,{edibleGrams:e.target.value})}/></label>
        <button type="button" className="subtle" disabled={items.length===1} onClick={()=>setItems(old=>old.filter((_,j)=>j!==i))}>移除</button>
      </div></fieldset>)}
      <button type="button" className="secondary" disabled={items.length>=30} onClick={()=>setItems(old=>[...old,blank()])}>添加食材</button></>}
      <button type="button" className="primary" disabled={busy} onClick={()=>void save()}>{busy?'保存中…':'保存实际记录'}</button>
    </div>}{error&&<p role="alert" className="inline-error">{error}</p>}
  </article>;
}
function Day({account,date,slots}:{account:string;date:string;slots:MealSlot[]}){
  const [state,setState]=useState<{records:DietLog[];error:string}|null>(null);
  const [attempt,retry]=useState(0);
  const reload=()=>{setState(null);retry(n=>n+1);};
  useEffect(()=>{const controller=new AbortController();request(account,'/api/diet-logs?date='+encodeURIComponent(date),undefined,AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])).then(data=>{if(!controller.signal.aborted)setState({records:data.records,error:''});}).catch(e=>{if(!controller.signal.aborted)setState({records:[],error:(e as Error).message});});return()=>controller.abort();},[account,date,attempt]);
  if(!state)return <p role="status">正在读取饮食记录…</p>;
  if(state.error)return <div><p role="alert">{state.error}</p><button className="secondary" onClick={reload}>重新读取</button></div>;
  return <><div className={styles.top}><p className="fine-print">已记录 {state.records.length} / 3 餐。未打卡不等于未进食。</p><button type="button" className="subtle" onClick={reload}>刷新</button></div><div className={styles.grid}>{meals.map(meal=>{const record=state.records.find(r=>r.meal===meal),recipe=slots.find(s=>s.meal===meal)?.recipe;return <Editor key={meal+':'+(record?.version??0)+':'+(recipe?.id??'manual')} account={account} date={date} meal={meal} record={record} recipe={recipe} onSaved={reload}/>;})}</div></>;
}
export function DietLogPanel({account,startDate,slots}:{account:string;startDate:string;slots:MealSlot[]}){
  const [date,setDate]=useState(today),[open,setOpen]=useState(false);
  return <section className={styles.panel} aria-label="饮食打卡"><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'收起饮食打卡':'饮食打卡 · 实际份量'}</button>{open&&<><h3>记录实际吃过的餐食</h3><p className="fine-print">记录独立于餐单和采购清单。营养由食品成分数据库估算，缺失成分不当作零；可删除或修改记录。</p><label className="field">记录日期<input type="date" max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label>{date&&<Day key={account+':'+date} account={account} date={date} slots={slots.filter(s=>s.day===dayOf(startDate,date))}/>}</>}</section>;
}
