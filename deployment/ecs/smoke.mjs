import assert from 'node:assert/strict';
import { betaOrigin } from './edge.mjs';

const base = new URL(process.argv[2] ?? betaOrigin);
async function expect(path, status, init) {
  const response = await fetch(new URL(path, base), { ...init, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  assert.equal(response.status, status, path);
  console.log(path, status);
  return response;
}
assert.equal((await (await expect('/healthz', 200)).json()).status, 'ok');
const html = await (await expect('/', 200)).text();
assert.match(html, /食刻|Shike/i);
const bundle = html.match(/src="(\/_next\/[^"]+\.js)"/)?.[1];
assert.ok(bundle, 'The app page serves a JS bundle');
await (await expect(bundle, 200)).body.cancel();
assert.equal((await (await expect('/api/auth/session', 200, {
  headers: { 'oai-authenticated-user-id': 'test', 'oai-authenticated-user-email': 'test@example.invalid' },
})).json()).user, null);
await expect('/api/config', 200);
await expect('/api/history', 401);
await expect('/api/membership', 401);
await expect('/api/auth/logout', 403, {
  method: 'POST', headers: { origin: 'https://meal-shike.website', 'content-type': 'application/json' }, body: '{}',
});
const logout = await expect('/api/auth/logout', 200, {
  method: 'POST', headers: { origin: betaOrigin, 'content-type': 'application/json' }, body: '{}',
});
assert.match(logout.headers.get('set-cookie') || '', /__Host-shike_session=.*Secure.*HttpOnly/);
