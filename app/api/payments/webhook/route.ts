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
    if (result.status === 'missing' || result.status === 'unknown' || (result.status === 'pending' && notice.kind === 'paid')) return ack(false);
    if (result.status === 'closed' && notice.kind === 'paid') {
      // The signed notification proves a prior capture. The signed query proves it is closed now.
      result = { ...result, status: 'refunded', paidAt: null };
    }
    if (notice.kind === 'refund') {
      if (result.status !== 'paid' && result.status !== 'closed') return ack(false);
      if (result.status === 'paid') {
        const confirmed = await alipay.fullRefundConfirmed(order.id, result.transactionId, order.amount_minor, notice.refundRequestId);
        if (!confirmed) {
          // The signed trade query may still show the capture while a refund is processing.
          return ack(notice.refundMinor < order.amount_minor);
        }
      }
      // A verified refund notice plus a signed terminal query also covers a refund
      // that arrived before we first recorded the capture locally.
      result = { ...result, status: 'refunded', paidAt: null };
    }
    if (notice.kind === 'other' && result.status !== 'closed') return ack(true);
    await settleProviderOrder(db, alipay, paymentCatalog, order, result, notice);
    return ack(true);
  } catch {
    return ack(false);
  }
}
