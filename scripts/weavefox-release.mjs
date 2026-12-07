import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function previewPublicId(value) {
  if (typeof value !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value) || value === 'kwrsenfkkh') {
    throw new Error('Set WEAVEFOX_PREVIEW_PUBLIC_ID to a separate Pages project.');
  }
  return value;
}

const signedOut = value => value?.code === 'AUTH_REQUIRED';
const checks = [
  { path: '/', status: 200, type: 'text/html' },
  { path: '/api/auth/session', status: 200, json: value => value?.user === null },
  { path: '/api/config', status: 200, json: value => value?.deepseek === true && value.amap === true },
  { path: '/api/membership', status: 401, json: signedOut },
  { path: '/api/history', status: 401, json: signedOut },
];

export async function probeFullSite(input, request = fetch) {
  const origin = new URL(input);
  if (origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Use a bare HTTPS origin.');
  }
  return Promise.all(checks.map(async ({ path, status, type, json }) => {
    try {
      const response = await request(new URL(path, origin), {
        redirect: 'manual',
        credentials: 'omit',
        signal: AbortSignal.timeout(12_000),
      });
      const actualType = response.headers.get('content-type')?.split(';')[0];
      const passed = response.status === status && (
        json ? actualType === 'application/json' && json(await response.json()) : actualType === type
      );
      return { path, status: response.status, passed };
    } catch {
      return { path, status: null, passed: false };
    }
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [mode, value] = process.argv.slice(2);
    if (mode === 'preview-id') {
      previewPublicId(value ?? '');
    } else if (mode === 'probe') {
      const results = await probeFullSite(value);
      for (const { path, status, passed } of results) {
        console.log([passed ? 'PASS' : 'FAIL', status ?? 'network error', path].join(' '));
      }
      console.log('Anonymous HTTPS and API checks only. Record the test network and verify signed-in features separately.');
      process.exitCode = results.every(result => result.passed) ? 0 : 1;
    } else {
      throw new Error('Usage: node scripts/weavefox-release.mjs preview-id <id> | probe <https-origin>');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
