"use client";
import {useState} from 'react';
import {useI18n} from '@/components/i18n-provider';
import {mealLabel,recipeMessages} from '@/locales/recipes/messages';
import type {FitnessPlan, NutritionTarget} from '@/lib/fitness';
import type {MealSlot} from '@/lib/meal-engine';
import type {StoredWeeklyReport} from './history-client';
import type {Preferences} from '@/lib/meal-engine';
import {weeklyOptionsSchema} from '@/lib/weekly-options';
import {ReportDetails,nutritionReportLabel,type Reports} from './fitness-results';
import {WeeklyCostReport} from './weekly-cost-report';
import s from './weekly.module.css';

const metrics={objective:'综合目标函数值',nutritionDeviation:'营养偏差',uniqueRecipes:'独立菜谱数',repeats:'重复餐数',reuse:'食材复用程度',ingredientKinds:'采购食材种类',minutes:'预计备餐分钟',priceCoverage:'价格覆盖比例',pantryMatch:'已有食材匹配比例'};
type Metrics=Record<keyof typeof metrics,number>;
export type WeeklyReport=StoredWeeklyReport;
export type WeeklyResult={slots:MealSlot[];fitnessPlan:FitnessPlan;nutritionReports:Reports;weeklyReport:WeeklyReport};
const macros={kcal:'热量 (kcal)',protein:'蛋白质 (g)',carbs:'碳水 (g)',fat:'脂肪 (g)'};
const keys=Object.keys(macros) as (keyof NutritionTarget)[];
const messages={
 'zh-CN': {
  preview:'优化结果预览',
  metrics,macros, range:(start:string,end:string,meals:string,coverage:string)=>`${start} 至 ${end} · 单人 / ${meals} · 食材营养覆盖 ${coverage}%`,
  average:'日均计划营养（已知部分，非实际摄入）：', comparison:'基础规划 VS 高级优化', noBaseline:'无可比基准', metric:'指标', basic:'基础', advanced:'高级',
  tradeoffs:'相同约束下，各项目标可能相互取舍。', pricing:(subtotal:string)=>`价格仅基于用户填写的数据。目标函数与营养偏差越小越好。食材复用 = 1 − 独立食材种类 / 食材总行数。已报价部分小计：${subtotal}，非完整采购成本。`,
  noQuote:'无报价', money:(n:string)=>`${n} 元`, date:'查看规划日期', training:'训练日', rest:'休息日', daily:'当日计划与营养目标',
  nutrient:'营养素', full:'全天目标', selected:'所选餐目标', subtotal:'计划小计', difference:'偏差',
  mealTarget:(k:string,target:string,plan:string)=>`${k}：目标 ${target} / 计划 ${plan}　`, calculation:'计算依据与完整参数',
  algorithm:(r:WeeklyReport,elapsed:string)=>`算法 ${r.algorithmVersion} · 食品库 ${r.databaseVersion} · ${r.candidates} 个候选 / ${r.states} 个状态 / ${r.iterations} 轮 · ${elapsed} ms`,
 },
 en: {
  preview:'Optimization preview',
  metrics:{objective:'Overall objective score',nutritionDeviation:'Nutrition deviation',uniqueRecipes:'Unique recipes',repeats:'Repeated meals',reuse:'Ingredient reuse',ingredientKinds:'Types of ingredients to buy',minutes:'Estimated prep time (min)',priceCoverage:'Price coverage',pantryMatch:'Pantry match'},
  macros:{kcal:'Energy (kcal)',protein:'Protein (g)',carbs:'Carbs (g)',fat:'Fat (g)'},
  range:(start:string,end:string,meals:string,coverage:string)=>`${start} to ${end} · One person / ${meals} · Ingredient nutrition coverage ${coverage}%`,
  average:'Average daily planned nutrition (known portion, not actual intake): ', comparison:'Basic planning vs. advanced optimization', noBaseline:'No comparable baseline', metric:'Metric', basic:'Basic', advanced:'Advanced',
  tradeoffs:'Under the same constraints, improving one objective may come at the expense of another.', pricing:(subtotal:string)=>`Prices are based only on user entries. Lower objective scores and nutrition deviations are better. Ingredient reuse = 1 − unique ingredient types / total ingredient rows. Quoted subtotal: ${subtotal}. This is not the full shopping cost.`,
  noQuote:'No quotes', money:(n:string)=>`${n} CNY`, date:'View plan for date', training:'Training day', rest:'Rest day', daily:'Daily plan and nutrition targets',
  nutrient:'Nutrient', full:'Full-day target', selected:'Selected meals target', subtotal:'Planned subtotal', difference:'Difference',
  mealTarget:(k:string,target:string,plan:string)=>`${k}: target ${target} / planned ${plan}　`, calculation:'Calculation details and full parameters',
  algorithm:(r:WeeklyReport,elapsed:string)=>`Algorithm ${r.algorithmVersion} · Food database ${r.databaseVersion} · ${r.candidates} candidates / ${r.states} states / ${r.iterations} iterations · ${elapsed} ms`,
 },
};
export function weeklyDataValid(r:WeeklyResult,p:Preferences){
 const w=r.weeklyReport, ds=r.fitnessPlan?.days;
 const totals=(v:NutritionTarget)=>v&&keys.every(k=>Number.isFinite(v[k]));
 const scores=(m:WeeklyReport['optimized'])=>m&&Object.keys(metrics).every(k=>Number.isFinite(m[k as keyof Metrics]))&&(m.quotedSubtotal===null||Number.isFinite(m.quotedSubtotal));
 return !!w&&typeof w.algorithmVersion==='string'&&typeof w.databaseVersion==='string'&&[w.candidates,w.states,w.iterations,w.elapsedMs].every(Number.isFinite)&&weeklyOptionsSchema.safeParse(w.options).success&&scores(w.optimized)&&(w.baseline===null||scores(w.baseline))&&Array.isArray(ds)&&ds.length===7&&ds.every((d,i)=>d.day===i&&typeof d.date==='string'&&totals(d.target)&&Array.isArray(d.meals)&&d.meals.length===p.meals.length&&d.meals.every(m=>p.meals.includes(m.meal)&&totals(m.target)))&&r.slots.every(x=>{const n=r.nutritionReports?.[x.recipe.id];return n&&typeof n.status==='string'&&Number.isFinite(n.coverage)&&totals(n.target)&&totals(n.before)&&totals(n.after)&&Array.isArray(n.ingredients)&&n.ingredients.every(i=>typeof i.originalName==='string'&&Number.isFinite(i.originalQuantity)&&Number.isFinite(i.quantity))&&Array.isArray(n.warnings)&&n.warnings.every(v=>typeof v==='string')});
}
export function WeeklyResults({result,title}:{result:WeeklyResult;title:string}){
 const {locale}=useI18n(); const msg=messages[locale], recipe=recipeMessages[locale];
 const fmt=(n:number)=>Number(n.toFixed(3)).toLocaleString(locale,{maximumFractionDigits:3});
 const [index,select]=useState(0);const {slots,weeklyReport:r,nutritionReports:reports,fitnessPlan:{days}}=result;
 const day=days[index], rows=slots.filter(x=>x.day===day.day), all=slots.map(x=>reports[x.recipe.id]);
 const coverage=100*all.reduce((a,x)=>a+x.coverage*x.ingredients.length,0)/Math.max(1,all.reduce((a,x)=>a+x.ingredients.length,0));
 const heading=title==='优化结果预览'?msg.preview:title;
 return <section className={s.result} aria-label={heading}><h3>{heading}</h3><p>{msg.range(days[0].date,days[6].date,recipe.mealCount(slots.length),fmt(coverage))}</p>
 <p>{msg.average}{keys.map(k=>`${msg.macros[k]} ${fmt(all.reduce((a,v)=>a+v.after[k],0)/days.length)}`).join(' · ')}</p>
 <h4>{msg.comparison}</h4>{!r.baseline&&<p>{msg.noBaseline}</p>}<table><thead><tr><th>{msg.metric}</th><th>{msg.basic}</th><th>{msg.advanced}</th></tr></thead><tbody>{(Object.keys(metrics) as (keyof Metrics)[]).map(k=><tr key={k}><th scope="row">{msg.metrics[k]}</th><td>{r.baseline?fmt(r.baseline[k]):'—'}</td><td>{fmt(r.optimized[k])}</td></tr>)}</tbody></table><p>{msg.tradeoffs}</p>
 {r.pricing?<WeeklyCostReport report={r}/>:<p>{msg.pricing(r.optimized.quotedSubtotal===null?msg.noQuote:msg.money(fmt(r.optimized.quotedSubtotal)))}</p>}
 <label className="field">{msg.date}<select value={index} onChange={e=>select(+e.target.value)}>{days.map((d,i)=><option key={d.date} value={i}>{d.date} · {d.training?msg.training:msg.rest}</option>)}</select></label>
 <table><caption>{msg.daily}</caption><thead><tr><th>{msg.nutrient}</th><th>{msg.full}</th><th>{msg.selected}</th><th>{msg.subtotal}</th><th>{msg.difference}</th></tr></thead><tbody>{keys.map(k=>{const target=day.meals.reduce((a,m)=>a+m.target[k],0),actual=rows.reduce((a,m)=>a+reports[m.recipe.id].after[k],0);return <tr key={k}><th scope="row">{msg.macros[k]}</th><td>{fmt(day.target[k])}</td><td>{fmt(target)}</td><td>{fmt(actual)}</td><td>{fmt(actual-target)}</td></tr>})}</tbody></table>
 {rows.map(m=>{const n=reports[m.recipe.id];return <article key={m.id}><h4>{mealLabel(m.meal,locale)} · {m.recipe.title}</h4><p>{recipe.minutes(m.recipe.minutes)} · {nutritionReportLabel(n.status,locale)}</p>{keys.map(k=><small key={k}>{msg.mealTarget(msg.macros[k],fmt(n.target[k]),fmt(n.after[k]))}</small>)}<ReportDetails r={n}/></article>})}
 <details><summary>{msg.calculation}</summary><p>{msg.algorithm(r,fmt(r.elapsedMs))}</p><pre>{JSON.stringify(r.options,null,2)}</pre></details></section>;
}
