import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import test from 'node:test';
import { AlipayWeb } from '../lib/alipay-web.ts';
import { shikePlus } from '../lib/payments.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const client = new AlipayWeb({
  mode: 'sandbox', appId: '2026000000000001', merchantId: '2088000000000001',
  privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  publicKey: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  origin: 'http://127.0.0.1:3000',
});

test('sandbox PC and H5 retain the signed web product and the fixed Plus price', async () => {
  const order = { id: 'shike-test-order', productId: shikePlus.id, amountMinor: shikePlus.amountMinor, currency: shikePlus.currency, expiresAt: Date.now() + 900_000 };
  assert.equal(order.amountMinor, 799);
  assert.equal(shikePlus.periodMs, 30 * 86400_000);
  for (const device of ['desktop', 'mobile'] as const) {
    const checkout = new URL((await client.createCheckout(order, device)).checkoutUrl);
    assert.equal(checkout.hostname, 'openapi-sandbox.dl.alipaydev.com');
    assert.equal(checkout.searchParams.get('method'), 'alipay.trade.page.pay');
    const biz = JSON.parse(checkout.searchParams.get('biz_content')!);
    assert.equal(biz.product_code, 'FAST_INSTANT_TRADE_PAY');
    assert.equal(biz.total_amount, '7.99');
    assert.equal(biz.out_trade_no, order.id);
    assert.equal(biz.qr_pay_mode, device === 'desktop' ? '2' : undefined);
    assert.equal(checkout.searchParams.get('return_url'), 'http://127.0.0.1:3000/payments/result?order=shike-test-order');
    assert.equal(checkout.searchParams.get('notify_url'), null);
    const signature = checkout.searchParams.get('sign')!;
    checkout.searchParams.delete('sign');
    const payload = Array.from(checkout.searchParams).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => k + '=' + v).join('&');
    assert.equal(verify('RSA-SHA256', Buffer.from(payload), publicKey, Buffer.from(signature, 'base64')), true);
  }
});

test('production PC and H5 sign their respective Alipay products using the same order and callbacks', async () => {
  const origin = 'https://beta.meal-shike.website';
  const production = new AlipayWeb({
    mode: 'production', appId: client.appId, merchantId: client.merchantId, origin,
    privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    publicKey: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  });
  const order = { id: 'shike-test-order', productId: shikePlus.id, amountMinor: 799, currency: 'CNY', expiresAt: Date.now() + 900_000 };
  for (const [device, method, product] of [
    ['desktop', 'alipay.trade.page.pay', 'FAST_INSTANT_TRADE_PAY'],
    ['mobile', 'alipay.trade.wap.pay', 'QUICK_WAP_WAY'],
  ] as const) {
    const url = new URL((await production.createCheckout(order, device)).checkoutUrl);
    assert.equal(url.origin + url.pathname, 'https://openapi.alipay.com/gateway.do');
    assert.equal(url.searchParams.get('method'), method);
    assert.equal(url.searchParams.get('return_url'), origin + '/payments/result?order=' + order.id);
    assert.equal(url.searchParams.get('notify_url'), origin + '/api/payments/webhook');
    const biz = JSON.parse(url.searchParams.get('biz_content')!);
    assert.equal(biz.product_code, product);
    assert.equal(biz.total_amount, '7.99');
    assert.equal(biz.out_trade_no, order.id);
    assert.equal(biz.qr_pay_mode, device === 'desktop' ? '2' : undefined);
    const signature = url.searchParams.get('sign')!;
    url.searchParams.delete('sign');
    url.searchParams.sort();
    const payload = Array.from(url.searchParams, ([key, value]) => key + '=' + value).join('&');
    assert.equal(verify('RSA-SHA256', Buffer.from(payload), publicKey, Buffer.from(signature, 'base64')), true);
  }
});

test('verifies the exact signed query JSON, and accepts a successful result without seller payout time', async t => {
  const response = '{ "code":"10000", "out_trade_no":"shike-test-order","trade_no":"2026000000123","trade_status":"TRADE_SUCCESS","total_amount":"7.99" }';
  const signature = sign('RSA-SHA256', Buffer.from(response), privateKey).toString('base64');
  const envelope = '{"alipay_trade_query_response":' + response + ',"sign":"' + signature + '"}';
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response(envelope));
  const result = await client.lookupOrder('shike-test-order');
  assert.equal(result.status, 'paid');
  assert.equal(result.paidAt, null);
  upstream.mock.mockImplementation(async () => new Response(envelope.replace('7.99', '0.01')));
  await assert.rejects(client.lookupOrder('shike-test-order'), /signature/);
});

test('requires authentic Alipay webhook fields and the configured seller identity', async () => {
  const form = { app_id: client.appId, seller_id: client.merchantId, out_trade_no: 'test-order', trade_no: '2026000000123',
    total_amount: '7.99', notify_type: 'trade_status_sync', notify_id: 'test-notice', trade_status: 'TRADE_SUCCESS' };
  function notice(fields: typeof form) {
    const values = Object.entries(fields).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('&');
    const signature = sign('RSA-SHA256', Buffer.from(values), privateKey).toString('base64');
    return new URLSearchParams({ ...fields, sign_type: 'RSA2', sign: signature });
  }
  const headers = new Headers({ 'Content-Type':'application/x-www-form-urlencoded' });
  const verifyNotice = (params: URLSearchParams) => client.verifyNotification(new TextEncoder().encode(params.toString()), headers);
  const signed = notice(form);
  assert.equal((await verifyNotice(signed)).amountMinor, 799);
  signed.append('total_amount', '0.01');
  await assert.rejects(verifyNotice(signed), /Duplicate/);
  await assert.rejects(verifyNotice(notice({ ...form, seller_id:'2088000000000002' })), /Unrecognized/);
  await assert.rejects(verifyNotice(notice({ ...form, app_id:'2026000000000009' })), /Unrecognized/);
});

test('a valid signed but unknown trade state remains unresolved', async t => {
  const payload = '{"code":"10000","out_trade_no":"shike-test-order","trade_no":"2026000000123","total_amount":"7.99"}';
  const signature = sign('RSA-SHA256', Buffer.from(payload), privateKey).toString('base64');
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({alipay_trade_query_response: JSON.parse(payload), sign: signature})));
  assert.deepEqual(await client.lookupOrder('shike-test-order'), {status: 'unknown'});
});

test('only the idempotent Alipay query retries a temporary gateway failure', async t => {
  const response = '{"code":"40004","sub_code":"ACQ.TRADE_NOT_EXIST"}';
  const signature = sign('RSA-SHA256', Buffer.from(response), privateKey).toString('base64');
  const envelope = '{"alipay_trade_query_response":' + response + ',"sign":"' + signature + '"}';
  let attempts = 0;
  const upstream = t.mock.method(globalThis, 'fetch', async () => {
    attempts += 1;
    return attempts === 1 ? new Response(null, {status: 503}) : new Response(envelope);
  });
  assert.equal((await client.lookupOrder('shike-test-order')).status, 'missing');
  assert.equal(attempts, 2);

  upstream.mock.mockImplementation(async () => {
    attempts += 1;
    return new Response(null, {status: 503});
  });
  await assert.rejects(client.close('shike-test-order'), {code:'ALIPAY_GATEWAY_UNAVAILABLE'});
  assert.equal(attempts, 3);

  upstream.mock.mockImplementation(async () => {
    attempts += 1;
    return new Response(envelope.replace('ACQ.TRADE_NOT_EXIST', 'ACQ.TRADE_HAS_CLOSE'));
  });
  await assert.rejects(client.lookupOrder('shike-test-order'), /signature/);
  assert.equal(attempts, 4);
});

test('close and full refund use the signed Alipay methods and confirm the exact refund separately', async t => {
  const orderId = 'shike-test-order';
  const tradeId = '2026000000123';
  const requestId = orderId + '_full';
  let refundStatus = '';
  const upstream = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const form = init.body as URLSearchParams;
    const method = form.get('method')!;
    const biz = JSON.parse(form.get('biz_content')!);
    assert.equal(biz.out_trade_no, orderId);
    let result = { code: '10000' } as Record<string, unknown>;
    switch (method) {
      case 'alipay.trade.close': break;
      case 'alipay.trade.refund':
        assert.deepEqual(biz, { out_trade_no: orderId, trade_no: tradeId, out_request_no: requestId, refund_amount: '7.99' });
        result.fund_change = 'N';
        break;
      case 'alipay.trade.fastpay.refund.query':
        assert.deepEqual(biz, { out_trade_no: orderId, trade_no: tradeId, out_request_no: requestId });
        result = { ...result, ...biz, refund_amount: '7.99', refund_status: refundStatus };
        break;
      default: assert.fail('Unexpected Alipay method');
    }
    const payload = JSON.stringify(result);
    const signature = sign('RSA-SHA256', Buffer.from(payload), privateKey).toString('base64');
    return new Response(`{"${method.replaceAll('.', '_')}_response":${payload},"sign":"${signature}"}`);
  });
  await client.close(orderId);
  await client.refund(orderId, tradeId, 799);
  assert.equal(await client.fullRefundConfirmed(orderId, tradeId, 799), false);
  refundStatus = 'REFUND_SUCCESS';
  assert.equal(await client.fullRefundConfirmed(orderId, tradeId, 799), true);
  assert.equal(await client.fullRefundConfirmed(orderId, tradeId, 1), false);
  assert.equal(upstream.mock.callCount(), 5);
});
