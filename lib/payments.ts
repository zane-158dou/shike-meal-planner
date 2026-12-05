// Server-only integration surface. No production adapter, credentials or sellable catalog yet.
export interface PaymentProduct {
  // Immutable, versioned SKU: retain old entries for reconciliation/refunds.
  id: string; tier: string; amountMinor: number; currency: string; periodMs: number;
}
export const paymentCatalog: readonly PaymentProduct[] = Object.freeze([]);

interface Notice { eventId: string; orderId: string; transactionId: string }
interface ProviderRecord {
  appId: string; merchantId: string; orderId: string; transactionId: string;
  productId: string; amountMinor: number; currency: string;
  // Adapter may normalize only fully captured / fully refunded transactions to these states.
  status: 'pending' | 'paid' | 'refunded'; paidAt: number | null;
}
export interface PaymentAdapter {
  readonly provider: string; readonly merchantId: string; readonly appId: string;
  // Idempotent checkout creation for a persisted server-priced order; never evidence of payment.
  createCheckout(order: { id: string; productId: string; amountMinor: number; currency: string; expiresAt: number }): Promise<{ checkoutUrl: string }>;
  // Authenticate original bytes + signed headers using provider keys, algorithm and freshness rules;
  // throw on any failure. Signed payload is a reference only, never authority for status.
  verifyNotification(raw: Uint8Array, headers: Headers): Promise<Notice>;
  // Independently query authenticated provider API using local order reference, not callback data/URLs.
  lookupOrder(localOrderId: string): Promise<ProviderRecord>;
}

// Internal operator contract, not an Alipay wire format. No implementation is registered.
// Checkout/lookup/refund/report calls require the provider-approved server authentication.
export interface CommercialPaymentAdapter extends PaymentAdapter {
  // Full refunds only after policy/consumption review. An accepted request is NOT a refund receipt.
  requestFullRefund(input: {
    localOrderId: string; transactionId: string; idempotencyKey: string;
    expectedAmountMinor: number; currency: string;
  }): Promise<{ disposition: 'submitted' | 'already-submitted' | 'requires-review' }>;
  // Bounded authenticated provider reports for detecting missing events or amount discrepancies.
  // Match local identity/amount and confirm via lookupOrder before mutating any entitlement.
  reconciliationPage(input: { fromInclusive: number; untilExclusive: number; cursor?: string }):
    Promise<{ records: readonly ProviderRecord[]; nextCursor: string | null }>;
}

export function paymentsDisabled() {
  return Response.json({ error: '支付尚未开通。', code: 'PAYMENTS_UNCONFIGURED' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

const ref = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(s);
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
function productFor(catalog: readonly PaymentProduct[], id: string) {
  const p = catalog.find(entry => entry.id === id);
  if (!p || !ref(p.id) || !ref(p.tier) || !positive(p.amountMinor) || !positive(p.periodMs) || !/^[A-Z]{3}$/.test(p.currency)) {
    throw new Error('Unknown or unconfigured payment product');
  }
  return p;
}

// Internal only: accountId must come from authenticated server session. No client price, dates or order ID.
export async function createPendingOrder(db: D1Database, adapter: PaymentAdapter, catalog: readonly PaymentProduct[], accountId: string, productId: string) {
  const p = productFor(catalog, productId);
  const now = Date.now(), id = crypto.randomUUID(), expiresAt = now + 15 * 60_000;
  if (!ref(adapter.provider) || !ref(adapter.appId) || !ref(adapter.merchantId)) throw new Error('Payment identity missing');
  await db.prepare(`INSERT INTO payment_orders(id,account_id,provider,product_id,amount_minor,currency,status,created_at,expires_at,updated_at)
    VALUES(?,?,?,?,?,?,'pending',?,?,?)`).bind(id, accountId, adapter.provider, p.id, p.amountMinor, p.currency, now, expiresAt, now).run();
  return { id, productId: p.id, amountMinor: p.amountMinor, currency: p.currency, expiresAt };
}

type Order = { id: string; account_id: string; product_id: string; amount_minor: number; currency: string; transaction_id: string | null; created_at: number; expires_at: number };
export async function settleNotification(db: D1Database, adapter: PaymentAdapter, catalog: readonly PaymentProduct[], raw: Uint8Array, headers: Headers) {
  const notice = await adapter.verifyNotification(raw, headers);
  if (![adapter.provider, adapter.merchantId, adapter.appId, notice.eventId, notice.orderId, notice.transactionId].every(ref)) throw new Error('Invalid payment reference');
  const o = await db.prepare('SELECT * FROM payment_orders WHERE id=? AND provider=?').bind(notice.orderId, adapter.provider).first<Order>();
  if (!o) throw new Error('Unknown payment order');
  const p = productFor(catalog, o.product_id);
  const r = await adapter.lookupOrder(o.id);
  if (r.appId !== adapter.appId || r.merchantId !== adapter.merchantId || r.orderId !== o.id || r.transactionId !== notice.transactionId ||
      (o.transaction_id !== null && o.transaction_id !== r.transactionId) || r.productId !== o.product_id ||
      r.amountMinor !== o.amount_minor || r.amountMinor !== p.amountMinor || r.currency !== o.currency || r.currency !== p.currency) throw new Error('Provider record mismatch');
  if (r.status === 'pending') return 'pending'; // transient; do not consume notification
  if (r.status !== 'paid' && r.status !== 'refunded') throw new Error('Unsupported provider state');
  const now = Date.now();
  if (r.status === 'paid' && (r.paidAt === null || !Number.isSafeInteger(r.paidAt) || r.paidAt < o.created_at || r.paidAt > now)) throw new Error('Invalid settlement time');
  if (!Number.isSafeInteger(now + p.periodMs)) throw new Error('Invalid subscription period');

  // Every write rechecks mutable predicates inside the same D1 transaction. A conflicting
  // provider transaction rolls the whole batch back (unique index). Keep refunds terminal.
  const fresh = 'NOT EXISTS (SELECT 1 FROM payment_events WHERE provider=? AND event_id=?)';
  const event = [adapter.provider, notice.eventId];
  const eligible = `id=? AND provider=? AND (transaction_id IS NULL OR transaction_id=?) AND ${fresh}`;
  const keys = [o.id, adapter.provider, r.transactionId, ...event];
  const statements: D1PreparedStatement[] = [];
  if (r.status === 'paid') {
    // A single subscription row cannot safely represent stacked, independently refundable grants.
    // Preserve any unexpired grant. Paid overlaps/late receipts need operator reconciliation.
    statements.push(db.prepare(`INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,source_order_id,updated_at)
      SELECT account_id,?,'active',?,?,id,? FROM payment_orders WHERE ${eligible} AND status='pending' AND expires_at>?
      ON CONFLICT(account_id) DO UPDATE SET tier=excluded.tier,status='active',starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,source_order_id=excluded.source_order_id,updated_at=excluded.updated_at
      WHERE subscriptions.ends_at<=? OR subscriptions.status='cancelled'`).bind(p.tier, now, now+p.periodMs, now, ...keys, now, now));
    statements.push(db.prepare(`UPDATE payment_orders SET transaction_id=?, updated_at=?, status=CASE
      WHEN EXISTS (SELECT 1 FROM subscriptions WHERE account_id=payment_orders.account_id AND source_order_id=payment_orders.id AND status='active')
      THEN 'paid' WHEN expires_at<=? THEN 'expired' ELSE 'failed' END WHERE ${eligible} AND status='pending'`).bind(r.transactionId, now, now, ...keys));
  } else {
    statements.push(db.prepare(`UPDATE subscriptions SET status='cancelled',updated_at=?
      WHERE account_id=? AND source_order_id=? AND status='active' AND EXISTS (SELECT 1 FROM payment_orders WHERE ${eligible} AND status='paid')`)
      .bind(now, o.account_id, o.id, ...keys));
    statements.push(db.prepare(`UPDATE payment_orders SET transaction_id=?,updated_at=?,status='refunded'
      WHERE ${eligible} AND status IN ('pending','failed','expired','paid')`).bind(r.transactionId, now, ...keys));
  }
  statements.push(db.prepare(`INSERT INTO payment_events(provider,event_id,order_id,kind,created_at)
    SELECT ?,?,id,?,? FROM payment_orders WHERE id=? AND provider=? AND transaction_id=?
    ON CONFLICT(provider,event_id) DO NOTHING`).bind(...event, r.status, now, o.id, adapter.provider, r.transactionId));
  const results = await db.batch(statements);
  return results[results.length-1].meta.changes ? 'recorded' : 'ignored';
}
