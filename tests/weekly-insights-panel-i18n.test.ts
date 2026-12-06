import test from 'node:test';
import assert from 'node:assert/strict';
import {nextCycleCopy,nextCycleError,nextCycleEvidence,weeklyPanelCopy} from '../lib/weekly-panel-copy.ts';
import {advancedInsightsCopy,insightLabel,insightNumber,localizedInsightExport} from '../lib/insights-advanced-copy.ts';
import {propose,recentWindow} from '../lib/next-cycle.ts';
import {insights,reportWindow,shiftDay} from '../lib/diet-insights.ts';
import {accountNutrition,type DietLog} from '../lib/diet-log.ts';
import {defaultWeeklyOptions,weeklyPresets} from '../lib/weekly-options.ts';
import {selectedOptions} from '../lib/next-cycle-options.ts';
import {exportLines} from '../lib/insights-presentation.ts';

const now='2026-05-04T12:00:00Z',end='2026-05-04';
const rows=Array.from({length:6},(_,i)=>(['早餐','午餐','晚餐'] as const).map(meal=>{
  const skipped=meal==='晚餐';
  const payload:DietLog['payload']={source:'planned',title:'Private meal',status:skipped?'skipped':'consumed',ingredients:skipped?[]:[{name:'鸡蛋',quantity:100,unit:'g',category:'肉蛋水产',labelPer100g:{kcal:150,protein:12,carbs:1,fat:10}}]};
  return {date:shiftDay(end,-i),meal,payload,result:accountNutrition(payload)};
})).flat();

test('weekly settings localize display labels without changing preset identifiers or Chinese selectors',()=>{
  const en=weeklyPanelCopy('en'),zh=weeklyPanelCopy('zh-CN');
  assert.deepEqual(Object.keys(en.presets),Object.keys(weeklyPresets));
  for(const id of Object.keys(weeklyPresets)){
    assert.equal(zh.presets[id],id);
    assert.doesNotMatch(en.presets[id],/\p{Script=Han}/u);
  }
  assert.equal(zh.generate,'生成七天优化预览');
  assert.equal(zh.result,'优化结果预览');
  assert.equal(en.generate,'Generate Seven-Day Optimization Preview');
  assert.match(en.developer,/personal optimization quota.*concurrency and compute pool limits/);
  assert.equal(en.retryIn('1'),' Try again in 1 second.');
});

test('next-cycle copy keeps engine evidence counts, option identity and approval weight intact',()=>{
  const result=propose(recentWindow(new URLSearchParams({days:'7',zone:'UTC'}),now),rows,[],now);
  const before=JSON.stringify(result),[like,efficiency]=result.candidates;
  assert.deepEqual(result.candidates.map(c=>c.id),['like:鸡蛋','efficiency']);
  assert.match(nextCycleCopy('en').coverage({...result,version:'opaque'},'7'),/6\/7 days \(at least 4 required\).*100% \(at least 75% required\)/);
  assert.match(nextCycleCopy('en').choice(like,60),/鸡蛋.*confidence: higher/);
  assert.match(nextCycleCopy('en').choice(efficiency,60),/60 → 85.*confidence: moderate/);
  assert.match(nextCycleEvidence('en',like),/6 days with all three meals logged, 6 show.*鸡蛋.*greater than zero/);
  assert.match(nextCycleEvidence('en',efficiency),/6 fully logged days with planned meals, 6 show.*reason is unknown/);
  assert.equal(nextCycleEvidence('zh-CN',like),like.evidence);
  assert.equal(JSON.stringify(result),before);
  const options=selectedOptions(defaultWeeklyOptions,result.candidates,['efficiency'],[]);
  assert.equal(options.weights.efficiency,85);
  assert.deepEqual(options.likes,[]);
  assert.match(nextCycleError('en',undefined,'PLUS_REQUIRED'),/Plus/);
  assert.match(nextCycleError('en','记录或建议已变化，请重新读取并选择。','STALE_SUGGESTIONS'),/Reload.*select again/);
});

test('advanced insights localize chart accessibility, missing values, and redacted local export',()=>{
  const copy=advancedInsightsCopy('en');
  assert.match(copy.trendTitle(30,4),/30 Days.*4 Days Measured/);
  assert.match(copy.trendLabel(60,75),/60 to 75 kg/);
  assert.match(copy.trendDay(end,'60','61',4,'unknown'),/60 kg.*61 kg \(4\/7\).*unknown kcal/);
  assert.equal(insightNumber('en',null),'unknown');
  assert.equal(insightNumber('en',0),'0');
  assert.equal(insightLabel('en','按计划食用'),'eaten as planned');
  assert.equal(insightLabel('en','水果'),'Fruit');
  assert.equal(insightLabel('zh-CN','按计划食用'),'按计划食用');
  assert.equal(copy.aiGenerate,'Generate AI Food Insights');
  assert.match(copy.aiConsent,/DeepSeek.*AI request and token usage/);

  const r={...insights(reportWindow(new URLSearchParams({end,zone:'UTC'}),now),rows,[],now),account:'private-account',weight:67.321,notes:'private-note'};
  const plain=localizedInsightExport('en',r,false),nutrition=localizedInsightExport('en',r,true);
  assert.deepEqual(localizedInsightExport('zh-CN',r,true),exportLines(r,true));
  assert.equal(plain.length,4);
  assert.equal(nutrition.length,6);
  assert.match(plain[1],/7-day period.*Days logged: 6/);
  assert.doesNotMatch(plain.join('\n'),/kcal|daily average protein/);
  assert.match(nutrition.join('\n'),/kcal.*\nKnown daily average protein: .* g/);
  for(const privateValue of [end,'private-note','private-account','67.321','Private meal','鸡蛋'])assert.ok(!nutrition.join('\n').includes(privateValue));
});
