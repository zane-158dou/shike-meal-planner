import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountEntryCopy, accountErrorText, accountRetryLabel } from '../lib/account-entry-copy.ts';

test('account entry retains Chinese sign-in labels and translates both retry actions', () => {
  const zh = accountEntryCopy['zh-CN'];
  const en = accountEntryCopy.en;
  assert.equal(zh.signInTitle, '登录食刻');
  assert.equal(zh.account, '账户');
  assert.equal(zh.dietLog, '查看我的饮食打卡');
  assert.equal(zh.verifyAndSignIn, '验证并登录');
  assert.equal(zh.resume(accountRetryLabel('zh-CN', '用餐计划')), '重新生成用餐计划');
  assert.equal(en.signInTitle, 'Sign In to SHIKE');
  assert.equal(en.resume(accountRetryLabel('en', '用餐计划', true)), 'Regenerate Meal Plan');
  assert.equal(en.resume(accountRetryLabel('en', '健身饮食计划', true)), 'Regenerate Fitness Meal Plan');
  assert.equal(en.resumeNote(accountRetryLabel('en', '健身饮食计划')), 'You’re signed in. Generate your fitness meal plan again using the same choices?');
  assert.equal(zh.resume(accountRetryLabel('zh-CN', '健身饮食计划', true)), '重新生成健身饮食计划');
  assert.equal(en.resend, 'Resend Code');
});

test('account errors localize known failures and fall back without leaking server text in English', () => {
  const invalid = { status: 401, code: 'AUTH_INVALID_CODE', error: '验证码无效或已过期，请重新确认。' };
  assert.equal(accountErrorText('zh-CN', invalid), invalid.error);
  assert.equal(accountErrorText('en', invalid), 'The code is invalid or expired. Check it and try again.');
  assert.equal(accountErrorText('en', { status: 429, code: 'AUTH_RATE_LIMIT' }), 'Too many attempts. Please try again later.');
  assert.equal(accountErrorText('en', { status: 400, code: 'INVALID_REQUEST', error: '请输入有效的邮箱地址。' }), 'Enter a valid email address.');
  assert.equal(accountErrorText('en', { status: 400, error: '未知错误' }), accountEntryCopy.en.requestFailed);
  assert.equal(accountErrorText('zh-CN', { status: 400 }), accountEntryCopy['zh-CN'].requestFailed);
  assert.equal(accountErrorText('en', { status: 503, error: '服务器错误' }), accountEntryCopy.en.unavailable);
  assert.equal(accountErrorText('zh-CN', 'unavailable'), accountEntryCopy['zh-CN'].unavailable);
});
