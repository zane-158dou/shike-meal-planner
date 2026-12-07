import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Miniflare } from 'miniflare';
import { betaOrigin, edgeRequest, runtimeBindings } from './edge.mjs';

const state = process.env.SHIKE_STATE_DIR || '/var/lib/shike';
const dist = resolve('dist/server');
const build = JSON.parse(await readFile(resolve(dist, 'wrangler.json'), 'utf8'));
const config = JSON.parse(await readFile(new URL('./d1.json', import.meta.url), 'utf8'));
const main = resolve(dist, build.main);
const chunks = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.[cm]?js$/.test(entry.name))
  .map(entry => resolve(entry.parentPath, entry.name))
  .filter(path => path !== main);
const bindings = runtimeBindings(process.env, betaOrigin);
const runtime = new Miniflare({
  bindings,
  name: config.name,
  host: '127.0.0.1',
  port: 0,
  modulesRoot: dist,
  modules: [main, ...chunks].map(path => ({ type: 'ESModule', path })),
  compatibilityDate: build.compatibility_date,
  compatibilityFlags: build.compatibility_flags,
  assets: { directory: resolve(dist, build.assets.directory), routerConfig: { has_user_worker: true } },
  d1Databases: { DB: config.d1_databases[0].database_id },
  d1Persist: resolve(state, 'v3/d1'),
  cf: false,
  liveReload: false,
  handleRuntimeStdio(stdout, stderr) {
    // Upstream errors can contain provider URLs with query credentials.
    stdout.resume();
    stderr.resume();
  },
});
try {
  await runtime.ready;
} catch {
  console.error('Worker runtime could not start');
  await runtime.dispose();
  process.exit(1);
}
const db = await runtime.getD1Database('DB');
if (bindings.SHIKE_PAYMENT_MODE === 'production') {
  try {
    const sandbox = await db.prepare("SELECT 1 FROM payment_orders WHERE provider='alipay-vibe-sandbox' LIMIT 1").first();
    if (sandbox) throw new Error('Sandbox payment data remains');
    const probe = await runtime.dispatchFetch(betaOrigin + '/api/payments/orders', { redirect: 'manual' });
    await probe.body?.cancel();
    if (probe.status !== 401) throw new Error('Production payment keys were not accepted');
  } catch {
    console.error('Production payment startup check failed');
    await runtime.dispose();
    process.exit(1);
  }
}
const release = process.env.SHIKE_RELEASE || 'unversioned';
const port = Number(process.env.PORT || 8080);
const health = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('auth_accounts', 'payment_orders', 'account_onboarding')");
function status(response, code, value) {
  response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(value));
}

const server = createServer(async (incoming, outgoing) => {
  if (incoming.url === '/healthz' && incoming.method === 'GET') {
    try {
      const result = await health.all();
      if (result.results.length !== 3) throw new Error('Missing schema');
      // Use the built app to catch a failed workerd process even if the DB is present on disk.
      const probe = await runtime.dispatchFetch(betaOrigin + '/api/auth/session', { redirect: 'manual' });
      await probe.body?.cancel();
      if (!probe.ok) throw new Error('Worker probe failed');
      return status(outgoing, 200, { status: 'ok', release });
    } catch {
      return status(outgoing, 503, { status: 'unavailable' });
    }
  }

  let request;
  try {
    const body = ['GET', 'HEAD'].includes(incoming.method) ? undefined : Readable.toWeb(incoming);
    request = edgeRequest(betaOrigin, incoming.url, incoming.method, Object.entries(incoming.headers),
      incoming.headers['x-shike-client-ip'], body);
  } catch {
    return status(outgoing, 400, { error: 'Invalid request' });
  }
  try {
    const response = await runtime.dispatchFetch(request.url, {
      method: request.method, headers: Object.fromEntries(request.headers),
      body: request.body ?? undefined, duplex: 'half', redirect: 'manual',
    });
    const headers = Object.fromEntries(response.headers);
    if (headers['mf-content-encoding']) delete headers['content-length'];
    for (const name of Object.keys(headers)) {
      if (name.startsWith('mf-') || ['connection', 'transfer-encoding', 'keep-alive'].includes(name)) delete headers[name];
    }
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    outgoing.writeHead(response.status, headers);
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) status(outgoing, 502, { error: 'Worker unavailable' });
    else outgoing.destroy();
  }
});
server.listen(port, process.env.SHIKE_LISTEN || '0.0.0.0');
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(() => { void runtime.dispose().finally(() => process.exit(0)); });
    setTimeout(() => {
      server.closeAllConnections();
      void runtime.dispose().finally(() => process.exit(0));
    }, 8000).unref();
  });
}
