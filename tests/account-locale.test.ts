import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, before, beforeEach, test } from 'node:test';
import { build } from 'esbuild';

let sql: DatabaseSync;
const DB = {
  prepare(query: string) {
    return { bind(...args: SQLInputValue[]) {
      const statement = sql.prepare(query);
      return { first: () => statement.get(...args) ?? null, run: () => { statement.run(...args); return { success: true }; } };
    } };
  },
};
const runtime = globalThis as typeof globalThis & { localeTestEnv?: { DB: typeof DB } };
let api: typeof import('../app/api/locale/route');
const migration = (tag: string) => readFileSync(new URL(`../drizzle/${tag}.sql`, import.meta.url), 'utf8');
const journal = JSON.parse(readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8')) as { entries: { idx: number; tag: string }[] };
const localeMigration = journal.entries.find(e => e.tag.endsWith('_account_locales'))!;
const token = (id: string) => id.repeat(64);

before(async () => {
  const bundle = await build({ entryPoints: ['app/api/locale/route.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
    plugins: [{ name: 'd1', setup(build) {
      build.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'env', namespace: 'd1' }));
      build.onLoad({ filter: /.*/, namespace: 'd1' }, () => ({ contents: 'export const env={get DB(){return globalThis.localeTestEnv?.DB}}' }));
    } }],
  });
  api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
});
beforeEach(() => {
  sql = new DatabaseSync(':memory:');
  runtime.localeTestEnv = { DB };
  sql.exec('PRAGMA foreign_keys=ON');
  for (const { tag } of journal.entries.filter(e => e.idx < localeMigration.idx)) sql.exec(migration(tag));
  for (const id of ['a', 'b']) {
    sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(id, 'provider', id, `${id}@example.test`);
    sql.prepare('INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)')
      .run(createHash('sha256').update(token(id)).digest('hex'), id, Date.now() + 60_000);
  }
  sql.exec("INSERT INTO account_profiles (account_id,nickname,updated_at,map_mode) VALUES ('a','Original','2026-01-01','google')");
  sql.exec(migration(localeMigration.tag));
});
afterEach(() => { sql.close(); delete runtime.localeTestEnv; });

const origin = 'https://shike.test';
function request(method: 'GET' | 'PUT', signedInAs: string, body?: string, headers?: Record<string, string | null>) {
  const result = new Headers(signedInAs ? { cookie: `__Host-shike_session=${token(signedInAs)}` } : {});
  if (method === 'PUT') {
    result.set('origin', origin);
    result.set('content-type', 'application/json');
    result.set('X-Shike-Expected-Account', signedInAs);
  }
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (value === null) result.delete(key); else result.set(key, value);
  }
  return new Request(`${origin}/api/locale?accountId=b`, { method, headers: result, body });
}
const get = (id: string, headers?: Record<string, string | null>) => api.GET(request('GET', id, undefined, headers));
const put = (id: string, body: unknown, headers?: Record<string, string | null>) => api.PUT(request('PUT', id, JSON.stringify(body), headers));
async function expectLocale(response: Response, locale: 'en' | 'zh-CN' | null) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  assert.deepEqual(await response.json(), { locale });
}

test('migrates existing accounts with no locale; self preference is isolated and upserts', async () => {
  const profiles = () => sql.prepare('SELECT * FROM account_profiles').all();
  const before = profiles();
  await expectLocale(await get('a'), null);
  await expectLocale(await put('a', { locale: 'en' }, { 'x-account-id': 'b' }), 'en');
  await expectLocale(await get('b'), null);
  await expectLocale(await put('b', { locale: 'zh-CN' }), 'zh-CN');
  await expectLocale(await get('a'), 'en');
  await expectLocale(await put('a', { locale: 'zh-CN' }), 'zh-CN');
  await expectLocale(await get('a'), 'zh-CN');
  assert.deepEqual(profiles(), before);
  assert.equal(sql.prepare('SELECT count(*) AS count FROM account_locales').get()?.count, 2);
});

test('requires a session and rejects missing or stale expected identity on writes', async () => {
  assert.equal((await get('')).status, 401);
  assert.equal((await put('', { locale: 'en' })).status, 401);
  assert.equal((await get('a', { 'X-Shike-Expected-Account': 'b' })).status, 401);
  for (const expected of [null, 'b']) {
    assert.equal((await put('a', { locale: 'en' }, { 'X-Shike-Expected-Account': expected })).status, 401);
  }
  await expectLocale(await get('a', { 'X-Shike-Expected-Account': 'a' }), null);
});

test('only accepts a small same-origin JSON object with one supported locale', async () => {
  assert.equal((await get('a', { origin: 'https://other.test' })).status, 403);
  for (const declaredOrigin of [null, 'null', 'https://other.test']) {
    assert.equal((await put('a', { locale: 'en' }, { origin: declaredOrigin })).status, 403);
  }
  assert.equal((await put('a', { locale: 'en' }, { 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await put('a', { locale: 'en' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await api.PUT(request('PUT', 'a', '{'))).status, 400);
  assert.equal((await put('a', { locale: '食'.repeat(100) })).status, 413);
  for (const input of [null, 'en', [], {}, { locale: null }, { locale: 'en-US' }, { locale: 'zh-cn' }, { locale: 'en ' },
    { locale: 'en', nickname: 'Changed' }, { locale: 'en', accountId: 'b' }]) {
    assert.equal((await put('a', input)).status, 400, JSON.stringify(input));
  }
  await expectLocale(await get('a'), null);
});

test('storage enforces the supported values and cascades account erasure', async () => {
  assert.throws(() => sql.exec("INSERT INTO account_locales VALUES ('a','en-US')"), /CHECK constraint/);
  assert.throws(() => sql.exec("INSERT INTO account_locales VALUES ('missing','en')"), /FOREIGN KEY constraint/);
  await expectLocale(await put('a', { locale: 'zh-CN' }), 'zh-CN');
  sql.exec("DELETE FROM auth_accounts WHERE id='a'");
  assert.equal(sql.prepare("SELECT locale FROM account_locales WHERE account_id='a'").get(), undefined);
  assert.equal((await get('a')).status, 401);
});

test('missing locale migration is a no-store service error, not an empty preference', async () => {
  sql.exec('DROP TABLE account_locales');
  for (const response of [await get('a'), await put('a', { locale: 'en' })]) {
    assert.equal(response.status, 503);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    const error = await response.json() as { code?: string };
    assert.equal(error.code, 'LOCALE_UNAVAILABLE');
  }
});
