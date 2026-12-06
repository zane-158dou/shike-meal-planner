import assert from 'node:assert/strict';
import test from 'node:test';
import {accountControlError,accountDeletionConfirmation,guestImportMessages,importStatus,memoryMessages,privacyMessages} from '../locales/account-controls/messages.ts';
import {historyConflict,historyError,historyMessages} from '../locales/history/messages.ts';

function messageShape(values: Record<string,unknown>): unknown {
  return Object.fromEntries(Object.entries(values).map(([key,value])=>[key,typeof value==='function'?value.length:typeof value==='string'?(assert.ok(value.trim(),key),'string'):messageShape(value as Record<string,unknown>)]));
}

test('feature locales have parallel labels and matching formatter arities',()=>{
  for(const resource of [historyMessages,guestImportMessages,memoryMessages,privacyMessages]){
    assert.deepEqual(messageShape(resource.en),messageShape(resource['zh-CN']));
  }
});

test('history and guest previews localize surrounding copy, never saved titles',()=>{
  const title='奶奶的晚餐 {my-note}';
  assert.equal(historyMessages['zh-CN'].title,'计划历史与收藏');
  assert.equal(historyMessages.en.slot('Day 2','Dinner',title),`Day 2 · Dinner: ${title}`);
  assert.equal(historyMessages.en.days(1),'1 day');
  assert.equal(guestImportMessages['zh-CN'].label,'导入本机游客数据');
  assert.equal(guestImportMessages.en.favorite(title),`Favorite: ${title}`);
  assert.equal(guestImportMessages.en.custom(title),`Custom recipe: ${title}`);
  assert.equal(guestImportMessages.en.preview(1),'Import Preview (1 Record)');
});

test('history conflict and API alerts render in the selected language',()=>{
  const title='旧计划：无法确认符合测试';
  const reason=`${title}：无法确认符合当前备餐时间限制。`;
  const ingredient=(label:string)=>label==='花生'?'peanuts':label;
  assert.equal(historyConflict(reason,'zh-CN',ingredient),reason);
  assert.equal(historyConflict(reason,'en',ingredient),`${title}: Couldn’t verify compliance with the current prep time limit.`);
  assert.equal(historyConflict('我的菜：无法确认符合花生限制。','en',ingredient),'我的菜: Couldn’t verify compliance with peanuts.');
  assert.match(historyError('版本冲突，请刷新后重试。','en',ingredient),/Refresh and try again/);
  assert.equal(historyError(Error('未知错误。'),'en',ingredient),historyMessages.en.requestError);
});

test('localized privacy confirmation still sends the exact server confirmation',()=>{
  const protocol='永久注销我的账号';
  assert.equal(accountDeletionConfirmation('zh-CN',protocol),protocol);
  assert.equal(accountDeletionConfirmation('en',privacyMessages.en.phrase),protocol);
  assert.equal(accountDeletionConfirmation('en',protocol),null);
  assert.equal(accountDeletionConfirmation('en',`${privacyMessages.en.phrase} `),null);
  assert.equal(accountDeletionConfirmation('zh-CN',''),null);
});

test('import and memory statuses localize counts and fall back for unknown API errors',()=>{
  const rows=[{status:'archive-only',count:1},{status:'pending',count:2},{status:'constructor',count:3}];
  assert.equal(importStatus('zh-CN',rows),'仅归档 1 项，待重试 2 项，其他 3 项');
  assert.equal(importStatus('en',rows),'Archived only: 1 item, Pending retry: 2 items, Other: 3 items');
  assert.equal(importStatus('en',[]),privacyMessages.en.noImports);
  assert.equal(memoryMessages['zh-CN'].title,'饮食记忆');
  assert.match(memoryMessages.en.swaps(1),/^Swapped out 1 time;/);
  const error=Error('学习未启用，或已达到 64 种食材上限。');
  assert.equal(accountControlError(error,'zh-CN',memoryMessages['zh-CN'].error),error.message);
  assert.match(accountControlError(error,'en',memoryMessages.en.error),/64 ingredients/);
  assert.equal(accountControlError(Error('未知错误。'),'en',privacyMessages.en.error),privacyMessages.en.error);
});
