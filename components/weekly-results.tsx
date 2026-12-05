"use client";
import {useState} from 'react';
import type {FitnessPlan, NutritionTarget} from '@/lib/fitness';
import type {MealSlot} from '@/lib/meal-engine';
import type {StoredWeeklyReport} from './history-client';
import type {Preferences} from '@/lib/meal-engine';
import {weeklyOptionsSchema} from '@/lib/weekly-options';
import {ReportDetails, type Reports} from './fitness-results';
import {WeeklyCostReport} from './weekly-cost-report';
import s from './weekly.module.css';

const metrics={objective:'综合目标函数值',nutritionDeviation:'营养偏差',uniqueRecipes:'独立菜谱数',repeats:'重复餐数',reuse:'食材复用程度',ingredientKinds:'采购食材种类',minutes:'预计备餐分钟',priceCoverage:'价格覆盖比例',pantryMatch:'已有食材匹配比例'};
type Metrics=Record<keyof typeof metrics,number>;
export type WeeklyReport=StoredWeeklyReport;
export type WeeklyResult={slots:MealSlot[];fitnessPlan:FitnessPlan;nutritionReports:Reports;weeklyReport:WeeklyReport};
const macros={kcal:'热量 (kcal)',protein:'蛋白质 (g)',carbs:'碳水 (g)',fat:'脂肪 (g)'};
const keys=Object.keys(macros) as (keyof NutritionTarget)[];
const fmt=(n:number)=>Number(n.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});
export function weeklyDataValid(r:WeeklyResult,p:Preferences){
 const w=r.weeklyReport, ds=r.fitnessPlan?.days;
 const totals=(v:NutritionTarget)=>v&&keys.every(k=>Number.isFinite(v[k]));
 const scores=(m:WeeklyReport['optimized'])=>m&&Object.keys(metrics).every(k=>Number.isFinite(m[k as keyof Metrics]))&&(m.quotedSubtotal===null||Number.isFinite(m.quotedSubtotal));
 return !!w&&typeof w.algorithmVersion==='string'&&typeof w.databaseVersion==='string'&&[w.candidates,w.states,w.iterations,w.elapsedMs].every(Number.isFinite)&&weeklyOptionsSchema.safeParse(w.options).success&&scores(w.optimized)&&(w.baseline===null||scores(w.baseline))&&Array.isArray(ds)&&ds.length===7&&ds.every((d,i)=>d.day===i&&typeof d.date==='string'&&totals(d.target)&&Array.isArray(d.meals)&&d.meals.length===p.meals.length&&d.meals.every(m=>p.meals.includes(m.meal)&&totals(m.target)))&&r.slots.every(x=>{const n=r.nutritionReports?.[x.recipe.id];return n&&typeof n.status==='string'&&Number.isFinite(n.coverage)&&totals(n.target)&&totals(n.before)&&totals(n.after)&&Array.isArray(n.ingredients)&&n.ingredients.every(i=>typeof i.originalName==='string'&&Number.isFinite(i.originalQuantity)&&Number.isFinite(i.quantity))&&Array.isArray(n.warnings)&&n.warnings.every(v=>typeof v==='string')});
}
export function WeeklyResults({result,title}:{result:WeeklyResult;title:string}){
 const [index,select]=useState(0);const {slots,weeklyReport:r,nutritionReports:reports,fitnessPlan:{days}}=result;
 const day=days[index], rows=slots.filter(x=>x.day===day.day), all=slots.map(x=>reports[x.recipe.id]);
 const coverage=100*all.reduce((a,x)=>a+x.coverage*x.ingredients.length,0)/Math.max(1,all.reduce((a,x)=>a+x.ingredients.length,0));
 return <section className={s.result} aria-label={title}><h3>{title}</h3><p>{days[0].date} 至 {days[6].date} · 单人 / {slots.length} 餐 · 食材营养覆盖 {fmt(coverage)}%</p>
 <p>日均计划营养（已知部分，非实际摄入）：{keys.map(k=>`${macros[k]} ${fmt(all.reduce((a,v)=>a+v.after[k],0)/days.length)}`).join(' · ')}</p>
 <h4>基础规划 VS 高级优化</h4>{!r.baseline&&<p>无可比基准</p>}<table><thead><tr><th>指标</th><th>基础</th><th>高级</th></tr></thead><tbody>{(Object.keys(metrics) as (keyof Metrics)[]).map(k=><tr key={k}><th scope="row">{metrics[k]}</th><td>{r.baseline?fmt(r.baseline[k]):'—'}</td><td>{fmt(r.optimized[k])}</td></tr>)}</tbody></table><p>相同约束下，各项目标可能相互取舍。</p>
 {r.pricing?<WeeklyCostReport report={r}/>:<p>价格仅基于用户填写的数据。目标函数与营养偏差越小越好。食材复用 = 1 − 独立食材种类 / 食材总行数。已报价部分小计：{r.optimized.quotedSubtotal===null?'无报价':`${fmt(r.optimized.quotedSubtotal)} 元`}，非完整采购成本。</p>}
 <label className="field">查看规划日期<select value={index} onChange={e=>select(+e.target.value)}>{days.map((d,i)=><option key={d.date} value={i}>{d.date} · {d.training?'训练日':'休息日'}</option>)}</select></label>
 <table><caption>当日计划与营养目标</caption><thead><tr><th>营养素</th><th>全天目标</th><th>所选餐目标</th><th>计划小计</th><th>偏差</th></tr></thead><tbody>{keys.map(k=>{const target=day.meals.reduce((a,m)=>a+m.target[k],0),actual=rows.reduce((a,m)=>a+reports[m.recipe.id].after[k],0);return <tr key={k}><th scope="row">{macros[k]}</th><td>{fmt(day.target[k])}</td><td>{fmt(target)}</td><td>{fmt(actual)}</td><td>{fmt(actual-target)}</td></tr>})}</tbody></table>
 {rows.map(m=>{const n=reports[m.recipe.id];return <article key={m.id}><h4>{m.meal} · {m.recipe.title}</h4><p>{m.recipe.minutes} 分钟 · {n.status}</p>{keys.map(k=><small key={k}>{macros[k]}：目标 {fmt(n.target[k])} / 计划 {fmt(n.after[k])}　</small>)}<ReportDetails r={n}/></article>})}
 <details><summary>计算依据与完整参数</summary><p>算法 {r.algorithmVersion} · 食品库 {r.databaseVersion} · {r.candidates} 个候选 / {r.states} 个状态 / {r.iterations} 轮 · {fmt(r.elapsedMs)} ms</p><pre>{JSON.stringify(r.options,null,2)}</pre></details></section>;
}
