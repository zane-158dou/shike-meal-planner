import { AlipayWeb } from './alipay-web.ts';
import { paymentCatalog, paymentOrder, settleProviderOrder, type Order } from './payments.ts';
import { ApiError, runtimeSecret } from './server-helpers.ts';

const ecsBetaOrigin = 'https://beta.meal-shike.website';

export function isPaymentOriginAllowed(mode: 'sandbox' | 'production', siteUrl: string, ecsOrigin: string) {
  try {
    const url = new URL(siteUrl);
    if (url.origin !== siteUrl) return false;
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (mode === 'sandbox') {
      return !ecsOrigin && local && url.protocol === 'http:';
    }
    if (ecsOrigin) return siteUrl === ecsBetaOrigin && ecsOrigin === ecsBetaOrigin;
    return url.protocol === 'https:' && !local && url.hostname !== 'beta.meal-shike.website';
  } catch {
    return false;
  }
}

export async function alipaySettings() {
  const mode = await runtimeSecret('SHIKE_PAYMENT_MODE');
  if (mode !== 'sandbox' && mode !== 'production') return null;
  const [appId, merchantId, privateKey, publicKey, siteUrl] = await Promise.all([
    'AIPAY_APP_ID', 'AIPAY_SELLER_ID', 'AIPAY_PRIVATE_KEY', 'AIPAY_ALIPAY_PUBLIC_KEY', 'AIPAY_SITE_ORIGIN',
  ].map(runtimeSecret));
  if (!/^\d{16}$/.test(appId) || !/^\d{16}$/.test(merchantId) || !privateKey || !publicKey) return null;
  const ecsOrigin = await runtimeSecret('SHIKE_ECS_BETA_ORIGIN');
  if (!isPaymentOriginAllowed(mode, siteUrl, ecsOrigin)) return null;
  return { mode, appId, merchantId, privateKey, publicKey, origin: siteUrl } as const;
}

export async function alipayFor(request: Request) {
  const settings = await alipaySettings();
  if (!settings) return null;
  if (new URL(request.url).origin !== settings.origin) {
    throw new ApiError('请从食刻付款页面发起本次操作。', 403, 'PAYMENT_ORIGIN_MISMATCH');
  }
  const alipay = new AlipayWeb(settings);
  await alipay.validateKeys();
  return alipay;
}

export function hasCapturePendingReview(order: Order) {
  return order.transaction_id !== null && (order.status === 'failed' || order.status === 'expired');
}

export async function refreshAlipayOrder(db: D1Database,
  alipay: Pick<AlipayWeb, 'provider' | 'appId' | 'merchantId' | 'lookupOrder' | 'close'>, order: Order) {
  if (order.status !== 'pending' && order.status !== 'paid' && !hasCapturePendingReview(order)) return order;
  let result = await alipay.lookupOrder(order.id);
  if (order.status === 'pending' && order.expires_at <= Date.now() &&
      (result.status === 'pending' || result.status === 'missing')) {
    // Confirm the terminal upstream state before unlocking a new checkout.
    await alipay.close(order.id);
    result = await alipay.lookupOrder(order.id);
    if (result.status === 'missing') {
      await db.prepare("UPDATE payment_orders SET status='expired',updated_at=? WHERE id=? AND provider=? AND status='pending'")
        .bind(Date.now(), order.id, alipay.provider).run();
    }
  }
  await settleProviderOrder(db, alipay, paymentCatalog, order, result);
  return (await paymentOrder(db, alipay.provider, order.id)) ?? order;
}

export function viewOrder(order: Order | null) {
  return order ? { id: order.id, status: order.status, expiresAt: order.expires_at } : null;
}
