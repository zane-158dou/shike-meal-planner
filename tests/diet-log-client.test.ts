import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from '../lib/diet-log-client.ts';

test('diet client rejects HTML, empty, malformed, wrong success envelopes and unsafe error properties',async t=>{
  const mock=t.mock.method(globalThis,'fetch');
  for(const reply of [new Response(null,{status:204}),new Response('<html>'),new Response('{',{headers:{'Content-Type':'application/json'}}),Response.json({records:[{}]}),Response.json({deleted:true})]){
    mock.mock.mockImplementationOnce(async()=>reply);await assert.rejects(request('me','/api/diet-logs'),/响应无效/);
  }
  for(const [body,pattern] of [[{error:{unexpected:true}},/暂不可用/],[{error:'发生并发冲突',code:'DIET_LOG_CONFLICT'},/并发冲突/]] as const){
    mock.mock.mockImplementationOnce(async()=>Response.json(body,{status:409}));await assert.rejects(request('me','/api/diet-logs'),pattern);
  }
  mock.mock.mockImplementationOnce(async()=>Response.json({records:[]}));assert.deepEqual(await request('me','/api/diet-logs'),{records:[]});
  mock.mock.mockImplementationOnce(async()=>Response.json({records:[]}));await assert.rejects(request('me','/api/diet-logs',{action:'delete',meal:'早餐',date:'2026-01-01',expectedVersion:1}),/响应无效/);
});

test('reopening a snack retains its identity, serving evidence and nutrition label',async t=>{
  const id='457b429f-38a3-43fe-b5fb-18e62d4567a0';
  const ingredient={name:'示例食品',quantity:1,unit:'份',category:'主食杂粮',state:'cooked',weightBasis:'edible',eaten:true,foodId:'fixture',edibleGrams:25,confirmedGramsPerUnit:25,labelPer100g:{kcal:160,protein:3,carbs:25,fat:4}};
  const perServing={kcal:40,protein:.75,carbs:6.25,fat:1,fiber:null,iron:null,calcium:null,vitaminC:null,sodium:null};
  const record={id,date:'2026-01-01',meal:'加餐',version:2,updatedAt:'2026-01-01T10:00:00.000Z',payload:{title:'点心',source:'manual',status:'consumed',ingredients:[ingredient]},result:{databaseVersion:'fixture',perServing,coverage:1,missing:{kcal:0,protein:0,carbs:0,fat:0,fiber:1,iron:1,calcium:1,vitaminC:1,sodium:1},status:'已核算'}};
  t.mock.method(globalThis,'fetch',async()=>Response.json({records:[record]}));
  assert.deepEqual((await request('me','/api/diet-logs')).records,[record]);
});
