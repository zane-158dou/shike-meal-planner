import test from 'node:test';
import assert from 'node:assert/strict';
import { accountNutrition, logMutation, logPayload, searchDietFoods, summarizeDietDay, validDate, type DietLog } from '../lib/diet-log.ts';
import { GET as searchFoods } from '../app/api/diet-foods/route.ts';
const item={name:'大米',quantity:100,unit:'g',category:'主食杂粮' as const};
const base={status:'consumed' as const,title:'米饭',source:'manual' as const,ingredients:[item]};
test('actual portions, not planned totals; zero omissions are excluded',()=>{
  const a=accountNutrition(logPayload.parse(base))!;
  const b=accountNutrition(logPayload.parse({...base,ingredients:[{...item,quantity:50},{...item,name:'未匹配食材',quantity:0}]}))!;
  assert.ok(a.perServing.kcal!==null&&a.perServing.kcal>0);
  assert.equal(b.perServing.kcal,a.perServing.kcal/2);
  assert.equal(b.coverage,a.coverage);
});
test('unknown weight remains unknown unless explicitly measured',()=>{
  const p=logPayload.parse({...base,ingredients:[{...item,quantity:1,unit:'碗'}]});
  assert.equal(accountNutrition(p)?.perServing.kcal,null);
  assert.ok(accountNutrition(logPayload.parse({...p,ingredients:[{...p.ingredients[0],edibleGrams:100}]}))?.perServing.kcal);
});
test('skip, invalid dates and untrusted ownership fields',()=>{
  assert.equal(accountNutrition(logPayload.parse({...base,status:'skipped',ingredients:[]})),null);
  assert.equal(logPayload.safeParse({...base,ingredients:[{...item,quantity:-1}]}).success,false);
  assert.equal(logPayload.safeParse({...base,ingredients:[{...item,quantity:0}]}).success,false);
  assert.equal(validDate('2026-02-30'),false);
  assert.equal(logMutation.safeParse({action:'save',date:'2026-12-03',meal:'早餐',expectedVersion:0,payload:base,accountId:'other'}).success,false);
});
const calc=(ingredients:unknown[])=>accountNutrition(logPayload.parse({...base,ingredients}))!;
test('actual mass, verified non-mass portions and gross weight',()=>{
  const reference=calc([item]).perServing;
  for(const [unit,quantity] of [['斤',0.2],['kg',0.1],['千克',0.1],['公斤',0.1],['克',100]])
    assert.deepEqual(calc([{...item,unit,quantity}]).perServing,reference);
  for(const unit of ['ml','毫升','个','勺','片','份','碗'])assert.equal(calc([{...item,unit}]).perServing.kcal,null);
  assert.deepEqual(calc([{...item,unit:'片',quantity:4,confirmedGramsPerUnit:25}]).perServing,reference);
  assert.equal(calc([{...item,weightBasis:'gross'}]).perServing.kcal,null);
  assert.deepEqual(calc([{...item,quantity:300,weightBasis:'gross',edibleGrams:100}]).perServing,reference);
});
test('catalog selection and explicit preparation state',async()=>{
  const [rice]=searchDietFoods('熟米饭');
  assert.equal(rice.state,'cooked');
  assert.deepEqual(await searchFoods(new Request('https://example.test/api/diet-foods?q=熟米饭')).json(),{foods:searchDietFoods('熟米饭')});
  assert.deepEqual(searchDietFoods(''),[]);
  const selected={...item,name:rice.name,foodId:rice.id};
  assert.ok(calc([{...selected,state:'cooked'}]).perServing.kcal);
  assert.equal(calc([{...selected,state:'raw'}]).perServing.kcal,null);
  assert.equal(calc([{...item,state:'cooked'}]).perServing.kcal,null);
  assert.equal(logPayload.safeParse({...base,ingredients:[{...selected,foodId:'fake'}]}).success,false);
});
test('label is per 100 edible grams; missing micronutrients are not invented',()=>{
  const label={kcal:160,protein:5,carbs:35,fat:0};
  const labeled={...item,quantity:50,labelPer100g:label};
  const r=calc([labeled]);
  assert.equal(r.perServing.kcal,80);assert.equal(r.perServing.fat,0);assert.equal(r.perServing.calcium,null);assert.equal(r.missing.calcium,1);
  assert.equal(calc([{...labeled,unit:'ml'}]).perServing.kcal,null);
  for(const invalid of [{kcal:901},{fat:-1},{protein:80},{kcal:Infinity},{fat:undefined}])
    assert.equal(logPayload.safeParse({...base,ingredients:[{...labeled,labelPer100g:{...label,...invalid}}]}).success,false);
});
test('known zero vs unknown vs partial subtotal',()=>{
  const titleOnly=calc([]);assert.equal(titleOnly.perServing.kcal,null);assert.equal(titleOnly.coverage,0);assert.equal(titleOnly.missing.kcal,1);
  const zero=calc([{...item,eaten:false,edibleGrams:0}]);assert.equal(zero.perServing.kcal,0);assert.equal(zero.coverage,1);
  const partial=calc([item,{...item,unit:'勺'},{...item,eaten:false}]);
  assert.equal(partial.perServing.kcal,calc([item]).perServing.kcal);assert.equal(partial.coverage,.5);assert.equal(partial.status,'部分核算');
});
test('day summary counts snacks separately and never fills unrecorded meals',()=>{
  const entry=(meal:DietLog['meal'],ingredients:unknown[],skip=false)=>{
    const payload=logPayload.parse({...base,ingredients,status:skip?'skipped':'consumed'});
    return {meal,payload,result:accountNutrition(payload)};
  };
  const summary=summarizeDietDay([entry('早餐',[item]),entry('加餐',[]),entry('加餐',[item,{...item,unit:'份'}]),entry('晚餐',[],true)]);
  assert.equal(summary.totals.kcal,2*calc([item]).perServing.kcal!);assert.equal(summary.coverage,.5);assert.equal(summary.macroCoverage.kcal,.5);
  assert.deepEqual([summary.recorded,summary.consumed,summary.skipped,summary.unrecorded],[4,3,1,1]);
  assert.equal(summarizeDietDay([]).totals.kcal,null);assert.equal(summarizeDietDay([entry('晚餐',[],true)]).totals.kcal,0);
});
test('snacks need a UUID on save and delete; local offset is bounded and integral',()=>{
  for(const action of ['save','delete']){
    const m={action,date:'2026-12-03',meal:'加餐',expectedVersion:1,...(action==='save'?{payload:base}:{})};
    assert.equal(logMutation.safeParse(m).success,false);
    const id='049f0df9-35e5-486d-8b94-10720b15390a';
    assert.equal(logMutation.safeParse({...m,id,timezoneOffsetMinutes:-480}).success,true);
    for(const invalid of [841,-841,1.5])assert.equal(logMutation.safeParse({...m,id,timezoneOffsetMinutes:invalid}).success,false);
    assert.equal(logMutation.safeParse({...m,id:'text'}).success,false);
  }
});
