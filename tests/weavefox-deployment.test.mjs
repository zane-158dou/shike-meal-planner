import assert from 'node:assert/strict';
import test from 'node:test';
import { previewPublicId, probeFullSite } from '../scripts/weavefox-release.mjs';

const origin = 'https://preview.example.test';

test('preview publishing rejects the existing Pages target and invalid ids', () => {
  assert.equal(previewPublicId('shike-isolated-preview'), 'shike-isolated-preview');
  for (const id of ['', 'kwrsenfkkh', 'KWRSENFKKH', 'kwrsenfkkh ', 'https://example.test']) {
    assert.throws(() => previewPublicId(id));
  }
});

function requester(overrides = {}) {
  const responses = {
    '/': () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
    '/api/auth/session': () => Response.json({ user: null }),
    '/api/config': () => Response.json({ deepseek: true, amap: true }),
    '/api/membership': () => Response.json({ code: 'AUTH_REQUIRED' }, { status: 401 }),
    '/api/history': () => Response.json({ code: 'AUTH_REQUIRED' }, { status: 401 }),
    ...overrides,
  };
  return (url, init) => {
    assert.equal(url.origin, origin);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.credentials, 'omit');
    return responses[url.pathname]();
  };
}

test('recognizes the anonymous full-site contract without treating it as logged-in acceptance', async () => {
  const checks = await probeFullSite(origin, requester());
  assert.equal(checks.length, 5);
  assert.ok(checks.every(check => check.passed));
});

test('rejects static fallback, redirects and unavailable required bindings', async () => {
  const checks = await probeFullSite(origin, requester({
    '/api/auth/session': () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
    '/api/config': () => Response.json({ deepseek: true, amap: false }),
    '/api/history': () => Response.redirect('https://other.example.test/', 302),
  }));
  assert.deepEqual(checks.filter(check => !check.passed).map(check => check.path),
    ['/api/auth/session', '/api/config', '/api/history']);
});

test('refuses insecure scheme, credentials and non-origin input', async () => {
  for (const url of ['http://example.test', 'https://u:p@example.test', origin + '/foo?x=1']) {
    await assert.rejects(probeFullSite(url, requester()));
  }
});
