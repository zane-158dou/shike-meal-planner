import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeRequest, runtimeBindings } from '../deployment/ecs/edge.mjs';

const origin = 'https://beta.meal-shike.website';

test('the ECS edge fixes the public origin and rejects platform and proxy identity assertions', async () => {
  const request = edgeRequest(origin, '/api/auth/verify', 'POST', [
    ['content-type', 'application/json'],
    ['host', 'other.example'],
    ['oai-authenticated-user-id', 'forged'],
    ['cf-connecting-ip', '192.0.2.1'],
    ['x-forwarded-host', 'other.example'],
    ['mf-original-url', 'https://other.example/'],
    ['x-shike-client-ip', '198.51.100.5'],
    ['x-shike-expected-account', 'expected-account'],
  ], '203.0.113.7', '{}');
  assert.equal(request.url, origin + '/api/auth/verify');
  assert.equal(request.headers.get('cf-connecting-ip'), '203.0.113.7');
  for (const name of ['host', 'oai-authenticated-user-id', 'x-forwarded-host', 'mf-original-url', 'x-shike-client-ip']) {
    assert.equal(request.headers.get(name), null, name);
  }
  assert.equal(request.headers.get('x-shike-expected-account'), 'expected-account');
  assert.equal(await request.text(), '{}');
  assert.throws(() => edgeRequest(origin, '//other.example/', 'GET', [], '203.0.113.7'));
  assert.throws(() => edgeRequest(origin, '/\\other.example/', 'GET', [], '203.0.113.7'));
});

test('only explicitly allowed runtime bindings reach the ECS Worker and payments cannot run in production', () => {
  assert.throws(() => runtimeBindings({ SHIKE_PAYMENT_MODE: 'production' }, origin));
  const env = runtimeBindings({ SHIKE_PAYMENT_MODE: 'sandbox', AIPAY_SITE_ORIGIN: 'https://meal-shike.website',
    DEEPSEEK_API_KEY: 'fixture', GITHUB_TOKEN: 'excluded' }, origin);
  assert.equal(env.SHIKE_PAYMENT_MODE, 'sandbox');
  assert.equal(env.AIPAY_SITE_ORIGIN, origin);
  assert.equal(env.SHIKE_ECS_BETA_ORIGIN, origin);
  assert.equal(env.DEEPSEEK_API_KEY, 'fixture');
  assert.equal(env.GITHUB_TOKEN, undefined);
});
