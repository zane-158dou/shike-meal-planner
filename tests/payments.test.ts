import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createPendingOrder, paymentCatalog, settleNotification, type PaymentAdapter } from '../lib/payments.ts';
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
  const record: Awaited<ReturnType<PaymentAdapter['lookupOrder']>> = {orderId:'', transactionId:'txn', appId:'app',merchantId:'merchant', productId:product.id, amountMinor:123, currency:'CNY',status:'paid', paidAt:null};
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

test('both public POSTs fail closed without an adapter or prices', async () => {
  assert.equal(paymentCatalog.length,0);
  for (const post of [orders,webhook]) {const res = await post(); assert.equal(res.status,503);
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
