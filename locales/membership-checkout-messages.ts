import type { Locale } from '../lib/i18n';

const zh = {
  title: 'Plus 会员购买',
  terms: (priceMinor: number) => `¥${(priceMinor / 100).toFixed(2)} / 30 天 · 一次性付款，到期后可手动续购。`,
  purchase: '支付宝购买', latestOrder: '查看最近订单',
  unavailable: '暂时无法连接支付宝，请稍后重试。',
  missingCheckout: '暂未收到支付宝收银台链接，请重试。',
  noOrders: '当前账号暂无付款订单。',
};

const en: typeof zh = {
  title: 'Buy Plus Membership',
  terms: (priceMinor) => `¥${(priceMinor / 100).toFixed(2)} / 30 days · One-time payment. You can renew manually after it expires.`,
  purchase: 'Pay with Alipay', latestOrder: 'View Latest Order',
  unavailable: 'Could not reach Alipay. Please try again later.',
  missingCheckout: 'No Alipay checkout link was returned. Please try again.',
  noOrders: 'There are no payment orders for this account.',
};

export const membershipCheckoutMessages = { 'zh-CN': zh, en } satisfies Record<Locale, typeof zh>;
export type CheckoutFailure = { code?: unknown; error?: unknown };

export function checkoutErrorText(locale: Locale, failure: CheckoutFailure): string {
  if (locale === 'zh-CN') return typeof failure.error === 'string' ? failure.error : zh.unavailable;
  switch (failure.code) {
    case 'PAYMENTS_UNCONFIGURED': return 'Payments are not available yet.';
    case 'PAYMENT_ORDER_BLOCKED': return 'A new order could not be created. Check your membership or latest order before trying again.';
    case 'PAYMENT_ORDER_NOT_FOUND': return 'This order could not be found.';
    case 'PAYMENT_ORIGIN_MISMATCH':
    case 'ORIGIN_MISMATCH': return 'Please make this request from the SHIKE payment page.';
    case 'AUTH_REQUIRED': return failure.error === '账号已切换，请刷新后重试。'
      ? 'Your account has changed. Refresh the page and try again.'
      : 'Sign in to continue.';
    case 'INVALID_REQUEST':
      if (failure.error === '无法识别付款设备。') return 'Your payment device could not be identified.';
      break;
  }
  return en.unavailable;
}
