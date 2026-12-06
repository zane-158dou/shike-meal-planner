import { alipayFor } from '../../../../lib/payment-service.ts';
import { paymentCatalog, paymentOrder, paymentsDisabled, settleProviderOrder } from '../../../../lib/payments.ts';
import { boundedText } from '../../../../lib/server-helpers.ts';

export const dynamic = 'force-dynamic';
const ack = (ok: boolean) => new Response(ok ? 'success' : 'failure', {
  status: ok ? 200 : 400, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
});

export async function POST(request: Request) {
  try {
    const alipay = await alipayFor(request);
    if (!alipay) return paymentsDisabled();
    const raw = new TextEncoder().encode(await boundedText(request, 16_384));
    const notice = await alipay.verifyNotification(raw, request.headers);
    const { cloudDb } = await import('../../../../lib/cloud-boundary');
    const db = await cloudDb();
    const order = await paymentOrder(db, alipay.provider, notice.orderId);
    if (!order || order.amount_minor !== notice.amountMinor) return ack(false);
    let result = await alipay.lookupOrder(order.id);
    if (result.status === 'missing' || (result.status === 'pending' && notice.kind === 'paid')) return ack(false);
    if (notice.kind === 'refund' && result.status !== 'closed') {
      if (result.status !== 'paid') return ack(false);
      const confirmed = await alipay.fullRefundConfirmed(order.id, result.transactionId, order.amount_minor, notice.refundRequestId);
      if (!confirmed) {
        // The refund event may arrive before the provider's query has caught up.
        return ack(notice.refundMinor < order.amount_minor);
      }
      result = { ...result, status: 'refunded', paidAt: null };
    }
    if (notice.kind === 'other' && result.status !== 'closed') return ack(true);
    await settleProviderOrder(db, alipay, paymentCatalog, order, result, notice);
    return ack(true);
  } catch {
    return ack(false);
  }
}
