// Server-owned catalog. Order rows preserve the SKU and price for reconciliation.
export interface PaymentProduct {
  // Immutable, versioned SKU: retain old entries for reconciliation/refunds.
  id: string; tier: string; amountMinor: number; currency: string; periodMs: number;
}
export const shikePlus = Object.freeze({ id: 'shike-plus-30d-v1', tier: 'plus', amountMinor: 799, currency: 'CNY', periodMs: 30 * 86_400_000 });
export const paymentCatalog: readonly PaymentProduct[] = Object.freeze([shikePlus]);

interface Notice { eventId: string; orderId: string; transactionId: string; amountMinor?: number; paidAt?: number }
export interface ProviderRecord {
  appId: string; merchantId: string; orderId: string; transactionId: string;
  productId?: string; amountMinor: number; currency: string;
  // Adapter may normalize only fully captured / fully refunded transactions to these states.
  status: 'pending' | 'paid' | 'refunded' | 'closed'; paidAt: number | null;
}
export type ProviderLookup = ProviderRecord | { status: 'missing' } | { status: 'unknown' };
export interface PaymentAdapter {
  readonly provider: string; readonly merchantId: string; readonly appId: string;
  // Idempotent checkout creation for a persisted server-priced order; never evidence of payment.
  createCheckout(order: { id: string; productId: string; amountMinor: number; currency: string; expiresAt: number }): Promise<{ checkoutUrl: string }>;
  // Authenticate original bytes + signed headers using provider keys, algorithm and freshness rules;
  // throw on any failure. Signed payload is a reference only, never authority for status.
  verifyNotification(raw: Uint8Array, headers: Headers): Promise<Notice>;
  // Independently query authenticated provider API using local order reference, not callback data/URLs.
  lookupOrder(localOrderId: string): Promise<ProviderLookup>;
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

export type Order = { id: string; account_id: string; product_id: string; amount_minor: number; currency: string;
  transaction_id: string | null; status: string; created_at: number; expires_at: number; updated_at: number };
export async function paymentOrder(db: D1Database, provider: string, id: string) {
  return db.prepare('SELECT * FROM payment_orders WHERE id=? AND provider=?').bind(id, provider).first<Order>();
}

export async function latestPaymentOrder(db: D1Database, provider: string, accountId: string) {
  return db.prepare(`SELECT * FROM payment_orders WHERE account_id=? AND provider=?
    ORDER BY status='pending' DESC, created_at DESC, rowid DESC LIMIT 1`).bind(accountId, provider).first<Order>();
}

const canReplaceSubscription = "(subscriptions.ends_at<=? OR subscriptions.status IN ('cancelled','free','expired'))";

// A single write atomically blocks simultaneous checkouts and purchases during an existing membership.
export async function reservePlusOrder(db: D1Database, provider: string, accountId: string) {
  const now = Math.floor(Date.now() / 1000) * 1000;
  const id = crypto.randomUUID().replaceAll('-', '');
  const eligible = `NOT EXISTS (SELECT 1 FROM subscriptions WHERE account_id=a.id AND NOT ${canReplaceSubscription})
    AND (a.membership!='plus' OR EXISTS (SELECT 1 FROM subscriptions WHERE account_id=a.id))`;
  await db.prepare(`INSERT INTO payment_orders(id,account_id,provider,product_id,amount_minor,currency,status,created_at,expires_at,updated_at)
    SELECT ?,a.id,?,?,?,?,'pending',?,?,? FROM auth_accounts a WHERE a.id=? AND ${eligible} AND NOT EXISTS (
      SELECT 1 FROM payment_orders WHERE account_id=a.id AND provider=? AND (status='pending' OR (status IN ('failed','expired') AND transaction_id IS NOT NULL))
    )`).bind(id, provider, shikePlus.id, shikePlus.amountMinor, shikePlus.currency, now, now + 900_000, now,
      accountId, now, provider).run();
  return db.prepare(`SELECT o.* FROM payment_orders o JOIN auth_accounts a ON a.id=o.account_id
    WHERE o.account_id=? AND o.provider=? AND o.status='pending' AND ${eligible}
    ORDER BY o.created_at DESC LIMIT 1`).bind(accountId, provider, now).first<Order>();
}
export async function settleNotification(db: D1Database, adapter: PaymentAdapter, catalog: readonly PaymentProduct[], raw: Uint8Array, headers: Headers) {
  const notice = await adapter.verifyNotification(raw, headers);
  if (![adapter.provider, adapter.merchantId, adapter.appId, notice.eventId, notice.orderId, notice.transactionId].every(ref)) throw new Error('Invalid payment reference');
  const o = await paymentOrder(db, adapter.provider, notice.orderId);
  if (!o || (notice.amountMinor !== undefined && notice.amountMinor !== o.amount_minor)) throw new Error('Unknown or mismatched payment order');
  const r = await adapter.lookupOrder(o.id);
  return settleProviderOrder(db, adapter, catalog, o, r, notice);
}

export async function settleProviderOrder(db: D1Database, adapter: Pick<PaymentAdapter, 'provider' | 'appId' | 'merchantId'>,
  catalog: readonly PaymentProduct[], o: Order, r: ProviderLookup, notice?: Notice) {
  if (r.status === 'missing' || r.status === 'unknown') return 'pending';
  const p = productFor(catalog, o.product_id);
  if (r.appId !== adapter.appId || r.merchantId !== adapter.merchantId || r.orderId !== o.id || !ref(r.transactionId) ||
      (notice && r.transactionId !== notice.transactionId) || (o.transaction_id !== null && o.transaction_id !== r.transactionId) ||
      (r.productId !== undefined && r.productId !== o.product_id) || r.amountMinor !== o.amount_minor ||
      r.amountMinor !== p.amountMinor || r.currency !== o.currency || r.currency !== p.currency) throw new Error('Provider record mismatch');
  if (r.status === 'pending') return 'pending';
  const now = Date.now();
  const paidAt = notice?.paidAt ?? r.paidAt;
  if (r.status === 'paid' && paidAt !== null && (!Number.isSafeInteger(paidAt) || paidAt < o.created_at || paidAt > now)) {
    throw new Error('Invalid settlement time');
  }
  if (!Number.isSafeInteger(now + p.periodMs)) throw new Error('Invalid subscription period');

  // Every write rechecks mutable predicates inside the same D1 transaction. A conflicting
  // provider transaction rolls the whole batch back (unique index). Keep refunds terminal.
  const fresh = 'NOT EXISTS (SELECT 1 FROM payment_events WHERE provider=? AND event_id=?)';
  const event = [adapter.provider, notice?.eventId ?? 'query:' + r.status + ':' + r.transactionId];
  const eligible = `id=? AND provider=? AND (transaction_id IS NULL OR transaction_id=?) AND ${fresh}`;
  const keys = [o.id, adapter.provider, r.transactionId, ...event];
  const statements: D1PreparedStatement[] = [];
  if (r.status === 'paid') {
    // A single subscription row cannot safely represent stacked, independently refundable grants.
    // Preserve any unexpired grant. Paid overlaps/late receipts need operator reconciliation.
    statements.push(db.prepare(`INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,source_order_id,updated_at)
      SELECT account_id,?,'active',?,?,id,? FROM payment_orders WHERE ${eligible} AND status='pending' AND (? IS NULL OR expires_at>?)
      ON CONFLICT(account_id) DO UPDATE SET tier=excluded.tier,status='active',starts_at=excluded.starts_at,
      ends_at=excluded.ends_at,source_order_id=excluded.source_order_id,updated_at=excluded.updated_at
      WHERE ${canReplaceSubscription}`).bind(p.tier, now, now+p.periodMs, now, ...keys, paidAt, paidAt, now));
    // A verified paid response can arrive after a concurrent query has already committed
    // TRADE_CLOSED. That transaction was captured and refunded. It cannot grant access now.
    statements.push(db.prepare(`UPDATE payment_orders SET transaction_id=?, updated_at=?, status=CASE
      WHEN status='cancelled' THEN 'refunded'
      WHEN EXISTS (SELECT 1 FROM subscriptions WHERE account_id=payment_orders.account_id AND source_order_id=payment_orders.id AND status='active')
      THEN 'paid' WHEN ? IS NOT NULL AND expires_at<=? THEN 'expired' ELSE 'failed' END
      WHERE ${eligible} AND (status='pending' OR (status='cancelled' AND transaction_id=? AND EXISTS (
        SELECT 1 FROM payment_events e WHERE e.provider=payment_orders.provider AND e.order_id=payment_orders.id AND e.kind='closed'
      )))`).bind(r.transactionId, now, paidAt, paidAt, ...keys, r.transactionId));
  } else {
    statements.push(db.prepare(`UPDATE subscriptions SET status='cancelled',updated_at=?
      WHERE account_id=? AND source_order_id=? AND status='active' AND EXISTS (SELECT 1 FROM payment_orders WHERE ${eligible} AND status='paid')`)
      .bind(now, o.account_id, o.id, ...keys));
    // TRADE_CLOSED can be an unpaid close or a full refund. Check the latest local
    // capture status in the transaction, since another request might just have recorded it.
    statements.push(db.prepare(`UPDATE payment_orders SET transaction_id=?,updated_at=?,status=CASE
      WHEN ?='refunded' OR status='paid' OR (status IN ('failed','expired') AND transaction_id IS NOT NULL)
      THEN 'refunded' ELSE 'cancelled' END
      WHERE ${eligible} AND (status IN ('pending','failed','expired','paid') OR (status='cancelled' AND ?='refunded'))`)
      .bind(r.transactionId, now, r.status, ...keys, r.status));
  }
  statements.push(db.prepare(`INSERT INTO payment_events(provider,event_id,order_id,kind,created_at)
    SELECT ?,?,id,?,? FROM payment_orders WHERE id=? AND provider=? AND transaction_id=?
    ON CONFLICT(provider,event_id) DO NOTHING`).bind(...event, r.status, now, o.id, adapter.provider, r.transactionId));
  const results = await db.batch(statements);
  return results[results.length-1].meta.changes ? 'recorded' : 'ignored';
}
