import test from "node:test";
import assert from "node:assert/strict";
import { buildFitnessPlan, type FitnessProfile } from "../lib/fitness.ts";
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
