// Offline CPU and serialized payload measurements, NOT a deployed Worker or HTTP latency test.
import { optimizeWeek, weeklyLimits } from '../lib/weekly-optimizer.ts';
import { defaultWeeklyOptions } from '../lib/weekly-options.ts';
import { ApiError } from '../lib/server-helpers.ts';
const p={people:1,days:7,meals:['早餐','午餐','晚餐'],diet:'balanced',avoid:[],maxMinutes:60,budget:0};
const f={age:28,heightCm:172,weightKg:65,sex:'male',activity:'sedentary',goal:'maintain',trainingDays:[1,4],trainingCalories:200,startDate:'2026-08-10',periodSupport:false,confirmed:true};
const opts={...defaultWeeklyOptions,prices:[{name:'大米',per100g:0.7},{name:'硬豆腐',per100g:1.6}]}; // hypothetical user quotes only
console.log(JSON.stringify({node:process.version,limits:weeklyLimits,workerCpuMs:null,httpLatencyMs:null,aiCalls:0,tokens:0}));
const metrics=m=>m && Object.fromEntries(['objective','nutritionDeviation','uniqueRecipes','repeats','reuse','ingredientKinds','minutes','priceCoverage'].map(k=>[k,+m[k].toFixed(4)]));
for(const [profile,prefs,fitness,expected] of [
  ['mixed-training',p,f,200],
  ['female-dinner',{...p,meals:['晚餐']},{...f,sex:'female',age:42,heightCm:164,weightKg:60,trainingDays:[],goal:'maintain'},200],
  ['vegan-lunch',{...p,meals:['午餐']},{...f,dietaryPattern:'vegan',age:35},200],
  ['soy-dairy-free-athlete',p,{...f,activity:'active',goal:'gain',weightKg:90,lactoseFree:true,allergies:['大豆']},422],
  ['ten-minute-limit',{...p,maxMinutes:10},{...f,age:53},422],
]) {
  const tic=performance.now(), cpu=process.cpuUsage();let status=200, body, report={};
  try{body=optimizeWeek(prefs,fitness,opts,null);const w=body.weeklyReport;
    report={slots:body.slots.length,candidates:w.candidates,states:w.states,iterations:w.iterations,engineMs:w.elapsedMs,nutritionCoverage:Math.min(...Object.values(body.nutritionReports).map(r=>r.coverage)),baseline:metrics(w.baseline),optimized:metrics(w.optimized)};
  } catch(e){if(!(e instanceof ApiError))throw e;status=e.status;body={error:e.message,code:e.code};}
  const bytes=Buffer.byteLength(JSON.stringify(body)), used=process.cpuUsage(cpu);
  console.log(JSON.stringify({profile,status,localLatencyMs:+(performance.now()-tic).toFixed(1),processCpuMs:(used.user+used.system)/1000,bytes,...report}));
  if(status!==expected) process.exitCode=1;
}
