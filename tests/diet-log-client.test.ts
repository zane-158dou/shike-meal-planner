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
