import { alipayFor, hasCapturePendingReview, refreshAlipayOrder, viewOrder } from '../../../../lib/payment-service.ts';
import { latestPaymentOrder, paymentOrder, paymentsDisabled, reservePlusOrder } from '../../../../lib/payments.ts';
import { ApiError, errorResponse, jsonResponse } from '../../../../lib/server-helpers.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const alipay = await alipayFor(request);
    if (!alipay) return paymentsDisabled();
    const { cloudAccount, cloudBody, cloudDb } = await import('../../../../lib/cloud-boundary');
    const account = await cloudAccount(request);
    const body = await cloudBody(request, 1024);
    if (body.device !== 'desktop' && body.device !== 'mobile') throw new ApiError('无法识别付款设备。');
    const db = await cloudDb();
    const latest = await latestPaymentOrder(db, alipay.provider, account.id);
    if (latest && ((latest.status === 'pending' && latest.expires_at <= Date.now()) || hasCapturePendingReview(latest))) {
      await refreshAlipayOrder(db, alipay, latest);
    }
    const order = await reservePlusOrder(db, alipay.provider, account.id);
    if (order?.status !== 'pending' || order.expires_at <= Date.now()) {
      throw new ApiError('当前无法创建新订单，请先查看会员或最近订单的状态。', 409, 'PAYMENT_ORDER_BLOCKED');
    }
    const checkout = await alipay.createCheckout({ id: order.id, productId: order.product_id,
      amountMinor: order.amount_minor, currency: order.currency, expiresAt: order.expires_at }, body.device);
    return jsonResponse({ ...checkout, order: viewOrder(order) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    const alipay = await alipayFor(request);
    if (!alipay) return paymentsDisabled();
    const { cloudAccount, cloudDb } = await import('../../../../lib/cloud-boundary');
    const account = await cloudAccount(request);
    const id = new URL(request.url).searchParams.get('order');
    if (id !== null && !/^[0-9a-f]{32}$/.test(id)) throw new ApiError('无效的订单号。');
    const db = await cloudDb();
    const order = id ? await paymentOrder(db, alipay.provider, id) : await latestPaymentOrder(db, alipay.provider, account.id);
    if (id && (!order || order.account_id !== account.id)) throw new ApiError('未找到该订单。', 404, 'PAYMENT_ORDER_NOT_FOUND');
    return jsonResponse({ order: viewOrder(order ? await refreshAlipayOrder(db, alipay, order) : null) });
  } catch (error) {
    return errorResponse(error);
  }
}
