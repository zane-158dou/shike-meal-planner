import test from "node:test";
import assert from "node:assert/strict";
import { buildFitnessPlan, type FitnessProfile } from "../lib/fitness.ts";
import { estimateActiveKcal, exerciseBenchmark, sports, type Sport } from '../lib/exercise-energy.ts';
import { optimizeWeek } from '../lib/weekly-optimizer.ts';
import { defaultWeeklyOptions } from '../lib/weekly-options.ts';
const p: FitnessProfile = { age:25,heightCm:175,weightKg:70,sex:"male",activity:"sedentary",goal:"maintain",trainingDays:[1,3,5,6],trainingCalories:400,startDate:"2026-12-02",periodSupport:false,confirmed:true };
test("Mifflin calculation, explicit exercise and weekly averaging",()=>{
  const r=buildFitnessPlan(p,7,["早餐","午餐","晚餐"]);
  assert.equal(r.bmr,1674);
  assert.equal(r.restTdee,2009);
  assert.equal(r.trainingTdee,2409);
  assert.equal(r.averageTdee,2237);
  assert.equal(r.days.filter(d=>d.training).length,4);
  assert.equal(r.days[0].training,true);
  assert.equal(r.days[1].training,false);
  assert.equal(r.days[0].target.kcal,2409);
  assert.equal(r.days[0].meals.length,3);
  assert.ok(Math.abs(r.days[0].meals.reduce((s,m)=>s+m.target.kcal,0)-2409)<=1);
  assert.ok(Math.abs(r.training.protein*4+r.training.carbs*4+r.training.fat*9-r.training.kcal)<=2);
});
test("female formula, partial meals, no double counting and cycle preference",()=>{
  const r=buildFitnessPlan({...p,sex:"female",trainingDays:[],periodSupport:true},1,["晚餐"]);
  assert.equal(r.bmr,1508);
  assert.equal(r.trainingTdee,r.restTdee);
  assert.equal(r.averageTdee,r.restTdee);
  assert.equal(r.days[0].meals[0].target.kcal,Math.round(r.rest.kcal*.4));
  assert.deepEqual(r.rest,buildFitnessPlan({...p,sex:"female",trainingDays:[]},1,["晚餐"]).rest);
});
test("goal adjustments, calendar boundaries and invalid inputs",()=>{
  const lose=buildFitnessPlan({...p,goal:"lose"},1,["晚餐"]);
  const gain=buildFitnessPlan({...p,goal:"gain"},1,["晚餐"]);
  assert.ok(lose.rest.kcal<lose.restTdee && lose.rest.kcal>=lose.bmr);
  assert.ok(gain.rest.kcal>gain.restTdee);
  assert.equal(buildFitnessPlan({...p,startDate:"2026-12-31"},2,["晚餐"]).days[1].date,"2027-01-01");
  for(const invalid of [{age:17},{weightKg:0},{sex:""},{confirmed:false},{trainingDays:[1,1]},{trainingCalories:0},{startDate:"2026-02-30"},{weightKg:45,goal:"lose"}])
    assert.throws(()=>buildFitnessPlan({...p,...invalid},1,["晚餐"]));
  assert.throws(()=>buildFitnessPlan(p,8,["晚餐"]));
  assert.throws(()=>buildFitnessPlan(p,1,["晚餐","晚餐"]));
  assert.throws(()=>buildFitnessPlan(p,1,["toString"]));
});
test('different device calories stay on the selected weekdays; recovery is energy neutral',()=>{
  const sessions=[{weekday:3,sport:'running',minutes:60,activeKcal:600},{weekday:4,sport:'strength',minutes:35,activeKcal:200}];
  const profile={...p,sessions,trainingDays:[3,4],trainingCalories:0,goal:'recovery'};
  const r=buildFitnessPlan(profile,3,['午餐']);
  assert.deepEqual(r.days.map(d=>d.target.kcal),[r.restTdee+600,r.restTdee+200,r.restTdee]);
  assert.equal(r.averageTdee,2123);
  for(const invalid of [[sessions[0]],[sessions[0],sessions[0]],[sessions[0],{...sessions[1],activeKcal:0}],[sessions[0],{...sessions[1],minutes:481}]])assert.throws(()=>buildFitnessPlan({...profile,sessions:invalid},1,['晚餐']));
});
const walk = {weekday:3,sport:'walking',minutes:30} as const;
const auto = {...walk,mode:'auto',estimatedKcal:1800,activeKcal:1999,manualKcal:1200} as const;
const manual = {...walk,weekday:4,mode:'manual',manualKcal:250,activeKcal:1700} as const;
test('net session estimates subtract one MET, default to medium and ignore supplied calories',()=>{
  assert.equal(estimateActiveKcal(70,30,'walking'),103);
  assert.equal(exerciseBenchmark('strength','medium').met,3.5);
  assert.equal(estimateActiveKcal(70,30,'strength','medium'),92);
  assert.deepEqual(exerciseBenchmark('hiit','low'),exerciseBenchmark('hiit','medium'));
  assert.deepEqual(exerciseBenchmark('pilates','medium'),exerciseBenchmark('pilates','high'));
  for (const sport of Object.keys(sports) as Sport[]) {
    const benchmarks=(['low','medium','high'] as const).map(i=>exerciseBenchmark(sport,i));
    assert.ok(benchmarks.every(b=>/^\d{5}$/.test(b.code)&&b.url.startsWith('https://pacompendium.com/')));
    assert.ok(benchmarks[0].met <= benchmarks[1].met && benchmarks[1].met <= benchmarks[2].met);
  }
  for (const age of [19,59,60,78]) for(const session of [auto,walk]) {
    const r=buildFitnessPlan({...p,age,trainingDays:[3],sessions:[session]},1,['午餐']);
    assert.equal(r.days[0].target.kcal,r.restTdee+103);
  }
});
test('manual is a replacement; mixed days agree across basic and weekly engines',async()=>{
  const input={...p,trainingDays:[3,4],sessions:[auto,manual]};
  const prefs={people:1,days:7,meals:['午餐'],diet:'balanced' as const,avoid:[],maxMinutes:60,budget:0};
  const basic=buildFitnessPlan(input,7,prefs.meals);
  assert.deepEqual(basic.days.map(d=>d.target.kcal-basic.restTdee),[103,250,0,0,0,0,0]);
  assert.equal(basic.averageTdee,Math.round(2008.5+353/7));
  assert.deepEqual((await optimizeWeek(prefs,input,defaultWeeklyOptions,null)).fitnessPlan,basic);
});
test('invalid session parameters, out-of-range estimates and overrides fail closed',()=>{
  for (const changes of [{minutes:0},{minutes:1.5},{minutes:481},{sport:'toString'},{intensity:'toString'},{intensity:null},{mode:'device'},{mode:'manual'},...[-1,0,2001,Infinity,NaN,'100'].map(manualKcal=>({mode:'manual',manualKcal})),{sport:'running',minutes:480,intensity:'high'}])
    assert.throws(()=>buildFitnessPlan({...p,trainingDays:[3],sessions:[{...walk,...changes}]},1,['晚餐']));
});
test('omitted uniform calories are valid with sessions or without training, never for scheduled uniform training',()=>{
  const profile={...p,trainingCalories:undefined};
  const run=(patch:object)=>buildFitnessPlan({...profile,...patch},1,['午餐']);
  assert.throws(()=>run({}));
  assert.equal(run({trainingDays:[]}).averageTdee,run({trainingDays:[],sessions:[]}).restTdee);
  const r=run({trainingDays:[3],sessions:[auto]});
  assert.equal(r.trainingTdee-r.restTdee,103);
});
