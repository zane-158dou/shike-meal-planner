import assert from 'node:assert/strict';
import test from 'node:test';
import { membershipCopy, membershipDate, membershipNumber } from '../lib/membership-copy.ts';
import { checkoutErrorText, membershipCheckoutMessages } from '../locales/membership-checkout-messages.ts';

const zh = membershipCopy['zh-CN'];
const en = membershipCopy.en;

test('Chinese membership and AI quota selectors keep their original text', () => {
  assert.equal(zh.overview, '会员与额度概览');
  assert.equal(zh.retry, '重新读取会员信息');
  assert.equal(zh.notices.network, '无法连接会员服务，请检查网络后重试。');
  assert.equal(zh.purchaseUnavailable, '尚未开放付费购买');
  assert.equal(zh.quota, '托管 AI 额度');
  assert.equal(zh.developerMode, 'Developer · 开发者模式');
  assert.equal(zh.internalPlus, 'Plus 内测会员');
  assert.equal(zh.testGrant, '免费测试授权');
  assert.equal(zh.grantExpiry, '授权有效期');
  assert.equal(zh.todayAttempts, '今日 AI 调用尝试');
  assert.equal(zh.concurrency('1', '2', zh.pool.developer, zh.poolState.enabled), '当前并发：1 / 2 · 开发者独立额度池：已启用');
  assert.equal(zh.commercialPlan('Free', true, true), '商业套餐：Free · Plus 功能：已启用（测试权限）');
});

test('English labels use the same membership and developer codes', () => {
  assert.equal(en.status.trialing, 'Trial');
  assert.equal(en.source.grant, 'Account Grant');
  assert.equal(en.title, 'Membership and Quotas');
  assert.equal(en.compareCommercial, 'Compare Commercial Plans');
  assert.equal(en.poolState.exhausted, 'Exhausted for today');
  assert.equal(en.provider.qwen, 'Qwen');
  assert.equal(en.limitReason.cost_budget, 'The spending cap has been reached.');
  assert.equal(en.failureReason.lease_expired, 'Request reservation expired');
  assert.equal(en.commercialPlan('Free', true, true), 'Commercial plan: Free · Plus features: Enabled (test access)');
  assert.equal(en.commercialPlan('Plus', false, false), 'Commercial plan: Plus · Plus features: Disabled');
});

test('localized counts preserve zero, null, and Chinese grouping conventions', () => {
  assert.equal(membershipNumber('zh-CN', 1234, false), '1234');
  assert.equal(zh.attempts(membershipNumber('zh-CN', 1234)), '1,234 次');
  assert.equal(en.attempts(membershipNumber('en', 1234, false)), '1,234 requests');
  assert.equal(en.attempts(membershipNumber('en', 1)), '1 request');
  for (const locale of ['zh-CN', 'en'] as const) {
    assert.equal(membershipNumber(locale, 0), '0');
    assert.equal(membershipNumber(locale, null), '');
  }
});

test('date labels change locale but preserve Beijing time across midnight', () => {
  const value = '2026-01-01T19:04:00Z';
  assert.match(membershipDate('zh-CN', value), /^2026年1月2日\s+03:04（北京时间）$/);
  assert.match(membershipDate('en', value), /^Jan 2, 2026,?\s+03:04 \(Beijing time\)$/);
});

test('checkout copy preserves Chinese labels, price and one-time 30-day terms', () => {
  const checkout = membershipCheckoutMessages['zh-CN'];
  assert.equal(checkout.title, 'Plus 会员购买');
  assert.equal(checkout.purchase, '支付宝购买');
  assert.equal(checkout.latestOrder, '查看最近订单');
  assert.equal(checkout.terms(1201), '¥12.01 / 30 天 · 一次性付款，到期后可手动续购。');
  assert.equal(membershipCheckoutMessages.en.terms(1201), '¥12.01 / 30 days · One-time payment. You can renew manually after it expires.');
  assert.equal(membershipCheckoutMessages.en.latestOrder, 'View Latest Order');
});

test('checkout errors preserve the Chinese server message and translate English by code', () => {
  const disabled = { code: 'PAYMENTS_UNCONFIGURED', error: '支付尚未开通。' };
  assert.equal(checkoutErrorText('zh-CN', disabled), disabled.error);
  assert.equal(checkoutErrorText('en', disabled), 'Payments are not available yet.');
  assert.equal(checkoutErrorText('en', { code: 'AUTH_REQUIRED', error: '账号已切换，请刷新后重试。' }), 'Your account has changed. Refresh the page and try again.');
  assert.equal(checkoutErrorText('en', { error: '未知错误' }), membershipCheckoutMessages.en.unavailable);
  assert.equal(checkoutErrorText('zh-CN', {}), membershipCheckoutMessages['zh-CN'].unavailable);
});
