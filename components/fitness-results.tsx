"use client";
import { useEffect, useRef, useState } from 'react';
import { Clock3, RefreshCw, Utensils } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import { mealLabel, recipeMessages } from '@/locales/recipes/messages';
import { englishUnit } from '@/locales/grocery/messages';
import { ingredientDisplay } from '@/lib/ingredient-i18n';
import { recipeDisplay } from '@/lib/recipe-catalog-i18n';
import type { Locale } from '@/lib/i18n';
import type { FitnessPlan } from '@/lib/fitness';
import type { MealSlot,Recipe } from '@/lib/meal-engine';
import type { OptimizationReport } from '@/lib/nutrition-optimizer';
import { defaultMenuDay, localDay, menuDayOffset } from '@/lib/menu-calendar';
import { macroText } from './fitness-panel';
export type Reports=Record<string,OptimizationReport>;
const keys=['kcal','protein','carbs','fat'] as const;
const signed=(n:number)=>(n>0?'+':'')+Math.round(n);
const systemLabels: Readonly<Record<string,string>> = {
  '已核算':'Calculated', '部分核算':'Partially calculated', '需要确认食材':'Ingredients need confirmation',
  '未达到规划目标':'Planning target not met', '无可行解':'No feasible solution',
  '已确认':'Confirmed', '精确匹配':'Exact match', '待确认':'Pending confirmation', '未匹配':'No match',
  '步骤含明确用量或时间，保留原份量以免指令失效。':'The directions specify quantities or times. Original portions were kept so the directions still apply.',
  '在现有食材、份量和步骤限制下未达到容差；返回当前结果，不擅自替换食材。':'The result is outside the target tolerance with the current ingredients, portions and directions. No ingredients were substituted.',
};
const ingredientWarnings = {
  '未确认成分记录':'Food composition entry unconfirmed',
  '缺少可食重量，不换算体积、毛重或件数':'Edible weight is missing; volume, gross weight and item counts aren’t converted',
  '宏量营养字段缺失':'Macronutrient data is missing',
};
function warningLabel(warning:string,locale:Locale){
  if(locale!=='en') return warning;
  for(const [reason,translation] of Object.entries(ingredientWarnings)){
    const suffix=`：${reason}，仅计入已知值。`;
    if(warning.endsWith(suffix)) return `${ingredientDisplay(warning.slice(0,-suffix.length),locale)}: ${translation}. Only known values are included.`;
  }
  return nutritionReportLabel(warning,locale);
}
export const nutritionReportLabel=(text:string,locale:Locale)=>locale==='en'&&Object.hasOwn(systemLabels,text)?systemLabels[text]:text;
const messages = {
  'zh-CN': {
    labels:['热量','蛋白质','碳水','脂肪'], details:'核算依据与份量调整', complete:(n:number)=>`完整食材 ${n}%`,
    before:(value:string)=>`调整前已知小计：${value}`, after:(value:string)=>`调整后已知小计：${value}`,
    state:'状态待确认', source:'食品成分来源', dates:'选择日期', training:'训练日', rest:'休息日', overview:'当日营养概览',
    partial:'部分核算，仅显示已知小计', calculated:'已规划餐次的数据库核算', unknown:'未知',
    progress:(name:string)=>`${name}已核算部分与餐次目标`, dayTarget:(total:number,remainder:number,unit:string)=>`全天目标 ${total} · 未规划 ${remainder} ${unit}`,
    shopping:(n:number)=>`当日采购 · ${n} 种食材`, coverage:(n:number)=>`覆盖 ${n}%`, subtotal:'已知营养小计（非完整值）', perServing:'每人份营养', unavailable:'暂不可核算',
    labeled:(label:string,value:string)=>`${label}：${value}`, target:'餐次目标', deviation:'与目标偏差', open:'查看做法与份量',
    edit:'修改食材份量', editHint:'按菜谱单位填写。保存后由服务器复算，采购清单同步更新。', ingredient:(name:string,unit:string)=>`${name}（${unit}）`,
    invalid:'用量必须大于 0 且不超过 50000。', saving:'正在重新核算…', save:'保存份量并核算',
  },
  en: {
    labels:['Energy','Protein','Carbs','Fat'], details:'Calculation sources and portion adjustments', complete:(n:number)=>`Complete ingredient data: ${n}%`,
    before:(value:string)=>`Known subtotal before adjustment: ${value}`, after:(value:string)=>`Known subtotal after adjustment: ${value}`,
    state:'Preparation state unconfirmed', source:'Food composition source', dates:'Choose a date', training:'Training day', rest:'Rest day', overview:'Daily nutrition overview',
    partial:'Partial calculation: known subtotal only', calculated:'Database calculation for planned meals', unknown:'Unknown',
    progress:(name:string)=>`${name}: calculated amount vs. meal target`, dayTarget:(total:number,remainder:number,unit:string)=>`Full-day target ${total} · Unplanned ${remainder} ${unit}`,
    shopping:(n:number)=>`Shopping for this day · ${n} ${n===1?'ingredient':'ingredients'}`, coverage:(n:number)=>`Coverage ${n}%`, subtotal:'Known nutrition subtotal (incomplete)', perServing:'Nutrition per serving', unavailable:'Not yet calculable',
    labeled:(label:string,value:string)=>`${label}: ${value}`, target:'Meal target', deviation:'Difference from target', open:'View directions and portions',
    edit:'Edit ingredient quantities', editHint:'Enter quantities in the recipe’s units. The server recalculates nutrition after saving and updates the shopping list.', ingredient:(name:string,unit:string)=>`${name} (${unit})`,
    invalid:'Quantities must be greater than 0 and no more than 50000.', saving:'Recalculating…', save:'Save quantities and recalculate',
  },
};
export function ReportDetails({r}:{r:OptimizationReport}){
 const {locale}=useI18n(); const msg=messages[locale];
 return <details className="fit-sources"><summary>{msg.details}</summary><p>{nutritionReportLabel(r.status,locale)} · {msg.complete(Math.round(r.coverage*100))}</p><p>{msg.before(macroText(r.before,locale))}</p><p>{msg.after(macroText(r.after,locale))}</p>{r.ingredients.map((i,n)=><div className="fit-source" key={n}><b>{ingredientDisplay(i.originalName,locale)}</b><span>{nutritionReportLabel(i.matchStatus,locale)} · {i.preparationState??msg.state} · {Number(i.originalQuantity.toFixed(2))} → {Number(i.quantity.toFixed(2))} {locale==='en'?englishUnit(i.unit,i.quantity):i.unit}</span>{i.sourceUrl&&/^https:\/\//.test(i.sourceUrl)&&<a href={i.sourceUrl} target="_blank" rel="noreferrer">{msg.source} · {i.foodId} ↗</a>}</div>)}{r.warnings.map((w,i)=><p key={i}>{warningLabel(w,locale)}</p>)}</details>;
}
export function FitnessResults({plan,slots,reports,open,replace,busy,visible,onNutritionViewed}:{plan:FitnessPlan;slots:MealSlot[];reports:Reports;open:(slot:MealSlot)=>void;replace:(s:MealSlot)=>void;busy:boolean;visible?:boolean;onNutritionViewed?:()=>void}){
 const {locale}=useI18n(); const msg=messages[locale], recipe=recipeMessages[locale];
 const [index,setIndex]=useState(() => defaultMenuDay(plan.days.map(day => day.day), menuDayOffset(plan.days[0].date, localDay()))); const day=plan.days[index]??plan.days[0];const rows=slots.filter(s=>s.day===day.day);const partial=rows.some(s=>reports[s.recipe.id]?.coverage!==1);const ingredientCount=new Set(rows.flatMap(s=>s.recipe.ingredients.map(i=>i.name))).size;
 const nutrition = useRef<HTMLHeadingElement>(null);
 const valid = rows.some(slot=>{const report=reports[slot.recipe.id];return report?.coverage>0&&report.perServing?.kcal!=null&&Number.isFinite(report.after?.kcal);});
 useEffect(()=>{
   const node=nutrition.current;
   if(!visible||!valid||!node||!onNutritionViewed)return;
   const observer=new IntersectionObserver(items=>{
     if(items.some(item=>item.isIntersecting)&&document.visibilityState==='visible'){observer.disconnect();onNutritionViewed();}
   },{threshold:0.15});
   observer.observe(node);return()=>observer.disconnect();
 },[visible,valid,onNutritionViewed,day.day]);
 return <div className="fitness-results"><div className="fit-dates" role="group" aria-label={msg.dates}>{plan.days.map(d=><button key={d.day} aria-pressed={d.day===day.day} onClick={()=>setIndex(d.day)}><b>{d.date.slice(5)}</b><small>{d.training?msg.training:msg.rest}</small></button>)}</div><div className="fit-workspace"><aside className="fit-overview"><small>DAILY NUTRITION　/　{day.date}</small><h3 ref={nutrition} data-tour={valid?'nutrition-analysis':undefined}>{msg.overview}</h3><p>{partial?msg.partial:msg.calculated} · {recipe.mealCount(rows.length)}</p>{keys.map((k,i)=>{const actual=rows.reduce((a,s)=>a+(reports[s.recipe.id]?.after[k]??0),0);const hasValue=rows.some(s=>reports[s.recipe.id]?.perServing?.[k]!=null);const assigned=day.meals.reduce((a,m)=>a+m.target[k],0);const u=i?'g':'kcal';return <div className="fit-bar" key={k}><b>{msg.labels[i]}　{hasValue?Math.round(actual):msg.unknown} / {assigned} {u}</b><progress aria-label={msg.progress(msg.labels[i])} value={actual} max={Math.max(1,assigned)}/><small>{msg.dayTarget(day.target[k],Math.max(0,day.target[k]-assigned),u)}</small></div>})}<p>{msg.shopping(ingredientCount)}</p></aside><div className="fit-cards">{rows.map(s=>{
   const r=reports[s.recipe.id], display=recipeDisplay(s.recipe,locale);
   return <article className="fit-card" key={s.id}><div className="meal-meta"><span><Utensils size={16}/> {mealLabel(s.meal,locale)}</span><span><Clock3 size={15}/>{recipe.minutes(s.recipe.minutes)}</span></div><h3>{display.title}</h3><p>{display.description}</p>{r&&<div className="fit-meal-target"><b>{nutritionReportLabel(r.status,locale)} · {msg.coverage(Math.round(r.coverage*100))}</b><span>{msg.labeled(r.coverage<1?msg.subtotal:msg.perServing,r.status==='需要确认食材'?msg.unavailable:macroText(r.after,locale))}</span><small>{msg.labeled(msg.target,macroText(r.target,locale))}</small>{r.coverage===1&&<small>{msg.labeled(msg.deviation,keys.map((k,i)=>`${msg.labels[i]} ${signed(r.after[k]-r.target[k])}${i?'g':' kcal'}`).join(' · '))}</small>}</div>}<div className="fit-actions"><button className="secondary" onClick={()=>open(s)}>{msg.open}</button><button className="subtle" disabled={busy} onClick={()=>replace(s)}><RefreshCw size={16}/>{recipe.swap}</button></div></article>;
 })}</div></div></div>;
}
export function PortionEditor({recipe,save,busy}:{recipe:Recipe;save:(r:Recipe)=>void;busy:boolean}){
 const {locale}=useI18n(); const msg=messages[locale];
 const [values,setValues]=useState(recipe.ingredients.map(i=>String(+i.quantity.toFixed(3))));const invalid=values.some(v=>!v.trim()||!Number.isFinite(+v)||+v<=0||+v>50000);const changed=values.some((v,i)=>+v!==+recipe.ingredients[i].quantity.toFixed(3));
 return <details className="fit-sources"><summary>{msg.edit}</summary><p>{msg.editHint}</p><div className="fit-fields">{recipe.ingredients.map((item,i)=><label className="field" key={i}>{msg.ingredient(ingredientDisplay(item.name,locale),locale==='en'?englishUnit(item.unit,1):item.unit)}<input type="number" inputMode="decimal" step="any" value={values[i]} onChange={e=>setValues(old=>old.map((v,j)=>j===i?e.target.value:v))}/></label>)}</div>{invalid&&<p role="alert">{msg.invalid}</p>}<button className="primary" disabled={busy||!changed||invalid} onClick={()=>save({...recipe,ingredients:recipe.ingredients.map((i,n)=>({...i,quantity:+values[n]}))})}>{busy?msg.saving:msg.save}</button></details>
}
