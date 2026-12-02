import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseEmailProvider } from '../lib/auth-provider.ts';

const origin = 'https://project.example';
const key = 'sb_publishable_fixture';
const email = 'user@example.invalid';
const user = { id: '12121212-1212-4121-8121-121212121212', email, email_confirmed_at: '2025-01-01T00:00:00Z' };

test('email proof is exchanged with the configured provider, not exposed as a token', async () => {
  const paths: string[] = [];
  const provider = supabaseEmailProvider(origin, key, async (url, options) => {
    paths.push(String(url));
    assert.equal(options?.redirect, 'manual');
    assert.equal(options?.method, 'POST');
    assert.equal(new Headers(options?.headers).get('apikey'), key);
    assert.deepEqual(JSON.parse(String(options?.body)), paths.length === 1 ? { email, create_user: true } : { email, token: '123456', type: 'email' });
    return Response.json(paths.length === 1 ? {} : { access_token: 'unused', refresh_token: 'unused', user });
  });
  await provider.requestOtp(email);
  assert.deepEqual(await provider.verifyOtp(email, '123456'), { issuer: `${origin}/auth/v1`, subject: user.id, email });
  assert.deepEqual(paths, [`${origin}/auth/v1/otp`, `${origin}/auth/v1/verify`]);
});

test('an ambiguous success, different mailbox, or missing confirmation never authenticates', async () => {
  for (const result of [{}, { user }, ...[{ ...user, email: 'other@example.invalid' }, { ...user, email_confirmed_at: null }].map(user => ({ access_token: 'unused', user }))]) {
    const provider = supabaseEmailProvider(origin, key, async () => Response.json(result));
    await assert.rejects(provider.verifyOtp(email, '000000'), { code: 'AUTH_INVALID_CODE' });
  }
});

test('provider rejects unsafe configuration, redirection and service errors without reflecting upstream details', async () => {
  for (const url of ['http://project.example', `${origin}/path`, 'https://a:b@project.example']) assert.throws(() => supabaseEmailProvider(url, key));
  assert.throws(() => supabaseEmailProvider(origin, 'service-role'));
  for (const status of [302, 403, 429, 503]) {
    const provider = supabaseEmailProvider(origin, key, async () => new Response('private diagnostic', { status }));
    if (status === 403) await provider.requestOtp(email);
    await assert.rejects(provider.verifyOtp(email, '000000'), { code: status === 403 ? 'AUTH_INVALID_CODE' : status === 429 ? 'AUTH_RATE_LIMIT' : 'AUTH_PROVIDER_UNAVAILABLE' });
  }
});
