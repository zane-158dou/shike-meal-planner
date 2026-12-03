import test from 'node:test';
import assert from 'node:assert/strict';
import { accountNutrition, logMutation, logPayload, validDate } from '../lib/diet-log.ts';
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
