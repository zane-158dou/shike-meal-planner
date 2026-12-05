import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

function check(overrides:Record<string,string>={}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('AI_') && !['DEEPSEEK_API_KEY','DASHSCOPE_API_KEY'].includes(key)));
  const result=spawnSync(process.execPath,['--experimental-strip-types','scripts/check-developer-ai-config.mjs'],{env:{...env,...overrides},encoding:'utf8'});
  assert.equal(result.error,undefined);
  const data=JSON.parse(result.stdout);
  return {status:result.status,data,stdout:result.stdout,stderr:result.stderr};
}
const approved={AI_DEVELOPER_POOL_ENABLED:'true',AI_DEVELOPER_DAILY_REQUEST_LIMIT:'50',AI_DEVELOPER_CONCURRENT_LIMIT:'3',AI_DAILY_REQUEST_LIMIT:'100',AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT:'150',AI_DAILY_BUDGET_CNY_E8:'100000000',AI_DEVELOPER_DAILY_BUDGET_CNY_E8:'50000000',AI_MAX_CNY_E8_PER_TOKEN:'100',DEEPSEEK_API_KEY:'synthetic-test-only-never-print'};
test('developer rollout preflight fails closed with default/invalid/missing-budget settings',()=>{
  assert.equal(check().status,1);
  assert.equal(check({AI_DEVELOPER_POOL_ENABLED:'yes'}).status,1);
  assert.equal(check({AI_DEVELOPER_POOL_ENABLED:'true',DEEPSEEK_API_KEY:'test'}).status,1);
  assert.equal(check({...approved,AI_DEVELOPER_DAILY_BUDGET_CNY_E8:'100000001'}).status,1);
  assert.equal(check({...approved,AI_DEVELOPER_CONCURRENT_LIMIT:'0'}).status,1);
});
test('explicit bounded synthetic configuration passes without exposing credential',()=>{
  const result=check(approved);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.data.ready,true);
  assert.equal(result.data.developerConcurrent,3);
  assert.equal(result.data.globalDaily,150);
  assert.ok(!result.stdout.includes(approved.DEEPSEEK_API_KEY));
  assert.ok(!result.stderr.includes(approved.DEEPSEEK_API_KEY));
});
