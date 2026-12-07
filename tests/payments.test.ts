import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createPendingOrder, paymentCatalog, reservePlusOrder, settleNotification, shikePlus, type Order, type ProviderRecord, type PaymentAdapter } from '../lib/payments.ts';
import { refreshAlipayOrder } from '../lib/payment-service.ts';
import { POST as orders } from '../app/api/payments/orders/route.ts';
import { POST as webhook } from '../app/api/payments/webhook/route.ts';

const product = {id:'test-sku-v1', tier:'plus', amountMinor:123, currency:'CNY', periodMs:86_400_000};
function fixture(t: {after(fn: () => void): void}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const dir = new URL('../drizzle/',import.meta.url);
  for (const file of readdirSync(dir).filter(name=>name.endsWith('.sql')).sort()) sql.exec(readFileSync(new URL(file,dir),'utf8'));
  for (const id of ['a','b']) sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(id,'test',id,id+'@example.invalid');
  const db = {prepare:(query:string) => ({bind:(...values:SQLInputValue[]) => ({
    first:() => sql.prepare(query).get(...values), run:() => ({meta:sql.prepare(query).run(...values)})
  })}), batch:(stmts:{run():unknown}[]) => {
    sql.exec('BEGIN'); try { const result = stmts.map(s => s.run()); sql.exec('COMMIT'); return result; }
    catch (e) {sql.exec('ROLLBACK'); throw e;}
  }} as unknown as D1Database;
  const raw = new Uint8Array([1,2,3]), headers = new Headers();
  let calls = 0;
  const notice = {eventId:'event', orderId:'', transactionId:'txn'};
  const record: ProviderRecord = {orderId:'', transactionId:'txn', appId:'app',merchantId:'merchant', productId:product.id, amountMinor:123, currency:'CNY',status:'paid', paidAt:null};
  const adapter:PaymentAdapter = {provider:'test', merchantId:'merchant', appId:'app',
    async createCheckout() { throw new Error('Checkout is not part of settlement'); },
    async verifyNotification(bytes,h) {if (bytes !== raw || h !== headers) throw new Error('Invalid signature'); return notice;},
    async lookupOrder(id) {calls++; assert.equal(id,notice.orderId); return record;}};
  const create = async (account='a') => {
    const order = await createPendingOrder(db,adapter,[product],account,product.id);
    notice.orderId = record.orderId = order.id; record.paidAt = Date.now(); return order;
  };
  return {db, sql, adapter, notice, record, create, calls:() => calls,
    settle:(bytes=raw) => settleNotification(db,adapter,[product],bytes,headers),
    sub:() => sql.prepare('SELECT * FROM subscriptions').get(),
    order:(id=notice.orderId) => sql.prepare('SELECT * FROM payment_orders WHERE id=?').get(id)!};
}

test('both public POSTs fail closed without configured credentials', async () => {
  assert.equal(paymentCatalog[0].amountMinor,799);
  for (const post of [orders,webhook]) {const res = await post(new Request("https://shike.example", {method:"POST"})); assert.equal(res.status,503);
    assert.equal(((await res.json()) as {code:string}).code,'PAYMENTS_UNCONFIGURED'); assert.equal(res.headers.get('Cache-Control'),'no-store');}
});

test('verified references and independent lookup precede all writes', async t => {
  const f = fixture(t);
  await assert.rejects(createPendingOrder(f.db,f.adapter,paymentCatalog,'a',product.id));
  await f.create(); await assert.rejects(f.settle(new Uint8Array())); assert.equal(f.calls(),0);
  for (const bad of [{appId:'other'}, {merchantId:'other'}, {transactionId:'other'}, {orderId:'other'}, {productId:'other'}, {currency:'USD'}, {amountMinor:1}, {paidAt:0}]) {
    const saved = {...f.record}; Object.assign(f.record,bad); await assert.rejects(f.settle()); Object.assign(f.record,saved);
  }
  f.record.status='pending'; assert.equal(await f.settle(),'pending');
  assert.equal(f.sub(),undefined); assert.equal(f.order().status,'pending'); assert.equal(f.sql.prepare('SELECT * FROM payment_events').get(),undefined);
});

test('replay, duplicates, expiry-independent refund and stale paid notifications', async t => {
  const f = fixture(t); await f.create();
  assert.equal(await f.settle(),'recorded'); const sub = f.sub()!;
  assert.equal(Number(sub.ends_at)-Number(sub.starts_at),product.periodMs); assert.equal(sub.source_order_id,f.notice.orderId);
  assert.equal(await f.settle(),'ignored'); f.notice.eventId='next'; await f.settle(); assert.deepEqual(f.sub(),sub);
  f.sql.exec('UPDATE payment_orders SET expires_at=0'); f.record.status='refunded'; f.notice.eventId='refund'; await f.settle();
  assert.equal(f.sub()!.status,'cancelled'); assert.equal(f.order().status,'refunded');
  f.record.status='paid'; f.notice.eventId='stale'; await f.settle(); assert.equal(f.sub()!.status,'cancelled'); assert.equal(f.order().status,'refunded');
});

test('overlap goes to review without shortening; old refund cannot revoke newer grant', async t => {
  const f = fixture(t); const old = await f.create(); await f.settle(); const sub = f.sub()!;
  await f.create(); f.notice.transactionId=f.record.transactionId='txn2'; f.notice.eventId='event2'; await f.settle();
  assert.equal(f.order().status,'failed'); assert.deepEqual(f.sub(),sub);
  f.sql.exec('UPDATE subscriptions SET starts_at=0,ends_at=1'); await f.create(); f.notice.transactionId=f.record.transactionId='txn3'; f.notice.eventId='event3'; await f.settle();
  const newer = f.sub()!; assert.equal(newer.source_order_id,f.notice.orderId);
  f.notice.orderId=f.record.orderId=old.id; f.notice.transactionId=f.record.transactionId='txn'; f.notice.eventId='refund'; f.record.status='refunded'; await f.settle();
  assert.equal(f.order().status,'refunded'); assert.deepEqual(f.sub(),newer);
});

test('expired capture does not grant; refund before capture is terminal', async t => {
  const f = fixture(t); await f.create(); f.sql.exec('UPDATE payment_orders SET expires_at=0'); await f.settle();
  assert.equal(f.order().status,'expired'); assert.equal(f.sub(),undefined);
  await f.create(); f.notice.transactionId=f.record.transactionId='txn2'; f.notice.eventId='refund'; f.record.status='refunded'; await f.settle();
  f.notice.eventId='stale'; f.record.status='paid'; await f.settle(); assert.equal(f.order().status,'refunded'); assert.equal(f.sub(),undefined);
});

test('same event cannot pay another order; unique transaction conflict rolls back provisional grant', async t => {
  const f = fixture(t); await f.create(); await f.settle(); await f.create('b');
  assert.equal(await f.settle(),'ignored'); f.notice.eventId='another'; await assert.rejects(f.settle(), /UNIQUE/);
  assert.equal(f.order().status,'pending'); assert.equal(f.sql.prepare("SELECT * FROM subscriptions WHERE account_id='b'").get(),undefined);
  assert.equal(f.sql.prepare('SELECT * FROM payment_events').all().length,1);
});

test('a delayed signed lookup can grant once without using optional seller payout time', async t => {
  const f = fixture(t);
  await f.create();
  f.sql.exec('UPDATE payment_orders SET expires_at=0');
  f.record.paidAt=null;
  assert.equal(await f.settle(),'recorded');
  assert.equal(f.order().status,'paid');
  const sub=f.sub()!;
  assert.equal(Number(sub.ends_at)-Number(sub.starts_at),product.periodMs);
  f.record.status='closed';
  f.notice.eventId='closed';
  assert.equal(await f.settle(),'recorded');
  assert.equal(f.order().status,'refunded');
  assert.equal(f.sub()!.status,'cancelled');
});

test('an unpaid Alipay close cancels the order without recording a refund or granting Plus', async t => {
  const f = fixture(t);
  const order = await f.create();
  f.record.status = 'closed';
  assert.equal(await f.settle(), 'recorded');
  assert.equal(f.order().status, 'cancelled');
  assert.equal(f.sub(), undefined);
  assert.equal(f.sql.prepare('SELECT kind FROM payment_events').get()?.kind, 'closed');
  assert.equal(await f.settle(), 'ignored');

  f.notice.eventId = 'confirmed-refund';
  f.record.status = 'refunded';
  await f.settle();
  assert.equal(f.order(order.id).status, 'refunded');
});

test('historical paid evidence after a verified close records a refund without issuing Plus', async t => {
  const f = fixture(t);
  await f.create();
  f.record.status = 'closed';
  await f.settle();
  assert.equal(f.order().status, 'cancelled');

  f.notice.eventId = 'delayed-paid';
  f.record.status = 'paid';
  await f.settle();
  assert.equal(f.order().status, 'refunded');
  assert.equal(f.sub(), undefined);
});

test('owner refresh clears a captured but unfulfilled order once Alipay confirms its refund', async t => {
  const f = fixture(t);
  const order = await reservePlusOrder(f.db, f.adapter.provider, 'a');
  assert.ok(order);
  f.sql.prepare("UPDATE payment_orders SET status='expired',transaction_id=? WHERE id=?").run('txn', order.id);
  assert.equal(await reservePlusOrder(f.db, f.adapter.provider, 'a'), undefined);
  const lookupOrder = async () => ({
    ...f.record, orderId: order.id, transactionId: 'txn', productId: shikePlus.id,
    amountMinor: shikePlus.amountMinor, status: 'closed' as const,
  });
  const alipay = { provider: f.adapter.provider, appId: f.adapter.appId, merchantId: f.adapter.merchantId, lookupOrder,
    close: async () => assert.fail('Captured orders must not be closed again') };
  const result = await refreshAlipayOrder(f.db, alipay, f.order(order.id) as Order);
  assert.equal(result.status, 'refunded');
  assert.equal(f.sub(), undefined);
  const next = await reservePlusOrder(f.db, f.adapter.provider, 'a');
  assert.ok(next);
  assert.notEqual(next.id, order.id);
});

test('ECS sandbox detach preserves accounts and subscriptions from real or manual grants', async t => {
  const f = fixture(t);
  const sandbox = await f.create('a');
  const production = await f.create('b');
  const order = f.sql.prepare("UPDATE payment_orders SET provider=?,status='paid' WHERE id=?");
  const event = f.sql.prepare("INSERT INTO payment_events VALUES (?,'verified',?,'paid',0)");
  const grant = f.sql.prepare("INSERT INTO subscriptions VALUES (?,'plus','active',0,1000,?,0)");
  for (const [id, row, provider] of [['a', sandbox, 'alipay-vibe-sandbox'], ['b', production, 'alipay-vibe-production']] as const) {
    order.run(provider, row.id);
    event.run(provider, row.id);
    grant.run(id, row.id);
  }
  f.sql.exec("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('c','test','c','c@example.invalid')");
  grant.run('c', null);
  const detach = readFileSync(new URL('../deployment/ecs/detach-sandbox-payments.sql', import.meta.url), 'utf8');
  f.sql.exec('BEGIN;\n' + detach + '\nCOMMIT;');
  f.sql.exec('BEGIN;\n' + detach + '\nCOMMIT;');
  assert.ok(f.sql.prepare("SELECT 1 FROM auth_accounts WHERE id='a'").get());
  assert.equal(f.sql.prepare('SELECT provider FROM payment_orders').get()?.provider, 'alipay-vibe-production');
  assert.equal(f.sql.prepare('SELECT count(*) AS count FROM payment_orders').get()?.count, 1);
  assert.equal(f.sql.prepare('SELECT provider FROM payment_events').get()?.provider, 'alipay-vibe-production');
  assert.deepEqual(f.sql.prepare('SELECT account_id FROM subscriptions ORDER BY account_id').all().map(row => row.account_id), ['b', 'c']);
});

test('simultaneous checkout requests reuse a pending order and honor active membership', async t => {
  const f=fixture(t);
  const [first,second]=await Promise.all([reservePlusOrder(f.db,'alipay-vibe-sandbox','a'),reservePlusOrder(f.db,'alipay-vibe-sandbox','a')]);
  assert.ok(first);
  assert.equal(first.id,second?.id);
  assert.equal(first.amount_minor,799);
  f.sql.exec("INSERT INTO subscriptions VALUES ('a','plus','active',0,9999999999999,NULL,0)");
  assert.equal(await reservePlusOrder(f.db,'alipay-vibe-sandbox','a'),undefined);
  f.sql.exec("UPDATE subscriptions SET status='expired'");
  assert.equal((await reservePlusOrder(f.db,'alipay-vibe-sandbox','a'))?.id,first.id);
});
