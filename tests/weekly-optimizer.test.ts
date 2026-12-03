import assert from 'node:assert/strict';
import test from 'node:test';
import { optimizeWeek, weeklyLimits } from '../lib/weekly-optimizer.ts';
import { defaultWeeklyOptions as o, weeklyPresets, weeklyOptionsSchema } from '../lib/weekly-options.ts';
import { calculateRecipe, withinTolerance, summarizeDay } from '../lib/nutrition-engine.ts';
import { fitnessContext, localFitness, createPortionFitter } from '../lib/fitness-planning.ts';
import { ApiError } from '../lib/server-helpers.ts';
import type { DietaryProfile } from '../lib/profile-types.ts';
const p={people:1,days:7,meals:['早餐','午餐','晚餐'],diet:'balanced',avoid:[],maxMinutes:60,budget:0};
const f={age:28,heightCm:172,weightKg:65,sex:'male',activity:'sedentary',goal:'maintain',trainingDays:[1,4],trainingCalories:200,startDate:'2026-08-10',periodSupport:false,confirmed:true};
const zero={nutrition:0,budget:0,reuse:0,efficiency:0,diversity:0};
const rejected=(e:unknown)=>e instanceof ApiError && e.status===422;
test('four presets, strict bounded finite weights and quotes, no all-zero request',()=>{
  assert.equal(Object.keys(weeklyPresets).length,4);
  for(const [preset,weights] of Object.entries(weeklyPresets))assert.ok(weeklyOptionsSchema.safeParse({...o,preset,weights}).success);
  for(const opt of [{weights:zero},{weights:{...o.weights,budget:-1}},{weights:{...o.weights,efficiency:101}},{prices:[{name:'鸡蛋',per100g:Infinity}]},{maxRepeats:22}])assert.throws(()=>optimizeWeek(p,f,{...o,...opt},null),rejected);
});
test('complete week independently recounts every portion; reported baseline is actual basic Fit',()=>{
  const {fitnessPlan,slots,nutritionReports,weeklyReport:w}=optimizeWeek(p,f,o,null);
  const {plan,constraints}=fitnessContext(f,p), basic=localFitness(plan,p,constraints,'');assert.ok(basic && w.baseline);
  assert.equal(w.baseline.uniqueRecipes,new Set(basic.slots.map(s=>s.recipe.title)).size);
  assert.equal(w.baseline.minutes,basic.slots.reduce((a,s)=>a+s.recipe.minutes,0));
  assert.equal(w.baseline.repeats,21-w.baseline.uniqueRecipes);assert.ok(w.optimized.objective<w.baseline.objective);
  assert.deepEqual(slots.map(s=>[s.day,s.meal]),fitnessPlan.days.flatMap(d=>d.meals.map(m=>[d.day,m.meal])));
  assert.equal(slots.length,21);assert.equal(new Set(slots.map(s=>s.recipe.id)).size,21);
  assert.notEqual(plan.days[0].target.kcal,plan.days[1].target.kcal);
  const rows=slots.flatMap(s=>{const m=nutritionReports[s.recipe.id], recalc=calculateRecipe(s.recipe);
    assert.equal(s.recipe.servings,1);assert.equal(recalc.coverage,1);assert.deepEqual(recalc.macros,m.after);
    assert.deepEqual(m.target,plan.days[s.day].meals.find(m=>m.meal===s.meal)?.target);assert.ok(withinTolerance(m.after,m.target));return m.ingredients;});
  assert.equal(w.optimized.reuse,1-new Set(rows.map(r=>r.normalizedName)).size/rows.length);
  assert.equal(w.optimized.priceCoverage,0);assert.equal(w.optimized.quotedSubtotal,null);
  assert.ok(w.candidates<=weeklyLimits.recipes && w.iterations<=23 && w.states<=(weeklyLimits.beam+weeklyLimits.localPasses)*21*weeklyLimits.choices+weeklyLimits.localPasses*18);
});
test('same input, proportional weights and strict tradeoffs',()=>{
  const run=(v:number)=>optimizeWeek(p,f,{...o,weights:{...zero,efficiency:v}},null);
  const fast=run(80);assert.deepEqual(run(80).slots,fast.slots);assert.deepEqual(run(40).weeklyReport.optimized,fast.weeklyReport.optimized);
  const varied=optimizeWeek(p,f,{...o,weights:{...zero,diversity:80}},null);
  assert.ok(fast.weeklyReport.optimized.minutes<varied.weeklyReport.optimized.minutes);
  assert.ok(fast.weeklyReport.optimized.uniqueRecipes<varied.weeklyReport.optimized.uniqueRecipes);
});
test('partial meals compare only with allocated targets, enforcing saved allergies and per-row quotes',()=>{
  const prefs={...p,meals:['午餐']};
  const saved:DietaryProfile={defaults:prefs,hard:{allergies:['鱼'],exclusions:['牛肉'],dietaryPattern:'omnivore',lactoseFree:true},soft:{liked:[],disliked:[],pantry:[],equipment:[],cuisines:[],methods:[],flavors:[],skill:''}};
  const {slots,nutritionReports,fitnessPlan,weeklyReport:w}=optimizeWeek(prefs,{...f,allergies:['蛋']},{...o,prices:[{name:'大米',per100g:1}],pantry:[{name:'大米',quantity:.1,unit:'kg'}]},saved);
  assert.equal(slots.length,7);assert.ok(w.optimized.pantryMatch>0);assert.ok(w.optimized.priceCoverage>0 && w.optimized.priceCoverage<1);
  let known=0;
  for(const s of slots){assert.doesNotMatch(s.recipe.title,/鱼|牛肉|蛋|奶/);assert.equal(s.meal,'午餐');const r=nutritionReports[s.recipe.id];
    for(const i of r.ingredients)if(i.originalName==='大米')known+=i.edibleGrams!/100;
    const day=summarizeDay(fitnessPlan.days[s.day].target,[r]);assert.ok(day.unplanned.kcal>0);assert.equal(day.status,'已核算');}
  assert.ok(Math.abs(known-w.optimized.quotedSubtotal!)<1e-8);
});
test('no fair baseline is preferable to adapting a basic plan to meet extra hard limits',()=>{
  const r=optimizeWeek(p,f,{...o,maxRepeats:5},null);assert.equal(r.weeklyReport.baseline,null);assert.ok(r.weeklyReport.baselineReason);
  const titles=r.slots.map(s=>s.recipe.title);assert.ok(titles.every(t=>titles.filter(x=>x===t).length<=5));
});
test('unachievable time, repeat, equipment, dietary constraints and cancelled searches fail closed',()=>{
  for(const run of [()=>optimizeWeek({...p,days:6},f,o,null),()=>optimizeWeek({...p,people:2},f,o,null),()=>optimizeWeek({...p,maxMinutes:10},f,o,null),()=>optimizeWeek(p,f,{...o,equipment:['未知设备']},null),()=>optimizeWeek(p,f,{...o,maxRepeats:1},null),()=>optimizeWeek(p,{...f,allergies:['不能识别']},o,null),()=>optimizeWeek(p,f,o,null,AbortSignal.abort())])assert.throws(run,rejected);
  const r=optimizeWeek(p,f,o,null), sample=r.slots[0].recipe;
  assert.equal(createPortionFitter()({...sample,ingredients:[{name:'未知食品',quantity:70,unit:'份',category:'蔬菜水果'}]},r.nutritionReports[sample.id].target),null);
});
