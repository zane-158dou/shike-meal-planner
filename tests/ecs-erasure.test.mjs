import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

test('workerd erases one account with cascades and protects the final administrator', async () => {
  const built = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { eraseLocal } from './lib/account-data-store.ts';
      export default { async fetch(request, env) {
        const { id, proof } = await request.json();
        try { await eraseLocal(env.DB, id, proof); return new Response(null, {status: 204}); }
        catch (error) { return Response.json({code: error.code}, {status: error.status || 500}); }
      }};
    ` },
    bundle: true, platform: 'browser', format: 'esm', external: ['cloudflare:workers'], write: false,
  });
  const mf = new Miniflare({
    modules: true, script: built.outputFiles[0].text, compatibilityDate: '2026-05-15', cf: false, d1Databases: ['DB'],
  });
  try {
    const db = await mf.getD1Database('DB');
    for (const file of readdirSync('drizzle').filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
      const statements = readFileSync('drizzle/' + file, 'utf8').replace(/--[^\n]*/g, '').split(';');
      for (const sql of statements.map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run();
    }
    await db.batch([
      db.prepare("INSERT INTO auth_accounts(id,issuer,subject,email,role) VALUES ('user','issuer','subject','user@example.test','user'),('admin','issuer','admin','admin@example.test','admin')"),
      db.prepare("INSERT INTO auth_sessions VALUES ('hash','user',9999999999999),('admin-hash','admin',9999999999999)"),
    ]);
    const erase = (id, subject, email) => mf.dispatchFetch('http://local.test/', {
      method: 'POST', body: JSON.stringify({id, proof: {issuer: 'issuer', subject, email}}),
    });

    assert.equal((await erase('user', 'subject', 'user@example.test')).status, 204);
    assert.equal(await db.prepare("SELECT count(*) n FROM auth_sessions WHERE account_id='user'").first('n'), 0);
    assert.equal(await db.prepare("SELECT count(*) n FROM provider_erasure_queue WHERE subject='subject'").first('n'), 1);
    assert.equal((await erase('admin', 'admin', 'admin@example.test')).status, 409);
    assert.equal(await db.prepare("SELECT count(*) n FROM auth_sessions WHERE account_id='admin'").first('n'), 1);
    assert.equal(await db.prepare("SELECT count(*) n FROM provider_erasure_queue WHERE subject='admin'").first('n'), 0);
  } finally {
    await mf.dispose();
  }
});
