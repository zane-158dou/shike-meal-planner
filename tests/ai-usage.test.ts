import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { readTokenUsage, estimateDeepSeekCost, planTokenBudget } from '../lib/ai-usage.ts';

const sql = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function migrated() {
  const db = new DatabaseSync(':memory:');
  db.exec(sql('drizzle/0000_ai_usage.sql'));
  db.exec(sql('drizzle/0001_ai_usage_audit.sql'));
  for (const file of ['0002_auth_sessions','0003_account_profiles','0004_history_sync_memory']) db.exec(sql(`drizzle/${file}.sql`));
  return db;
}

test('preflight budget rejects long UTF-8 inputs and caps combined allowance', () => {
  assert.equal(planTokenBudget([{role:'user',content:'饭'.repeat(12000)}]),null);
  const budget = planTokenBudget([{role:'user',content:'饭'.repeat(10000)}])!;
  assert.equal(budget.inputAllowance + budget.maxOutputTokens,40000);
  assert.equal(planTokenBudget([{role:'user',content:'饭'}])!.maxOutputTokens,16000);
});

test('actual fields only: partial, missing, cache, zero and inconsistent usage', () => {
  assert.equal(readTokenUsage(undefined), null);
  assert.equal(readTokenUsage({ prompt_tokens: -1, total_tokens: '0' }), null);
  assert.deepEqual(readTokenUsage({ prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 0 } }), {
    inputTokens: 100, outputTokens: null, totalTokens: null, cacheHitTokens: 0, cacheMissTokens: null, reasoningTokens: null,
  });
  assert.equal(readTokenUsage({prompt_tokens: 2, completion_tokens: 3, total_tokens: 6}), null);
  assert.equal(readTokenUsage({prompt_tokens: 2, prompt_cache_hit_tokens: 3})?.cacheHitTokens, null);
  assert.deepEqual(estimateDeepSeekCost(), {estimatedCostCnyE8: null, pricingVersion: null});
});

test('reservation deduplicates, limits each plan and keeps failure usage exactly once', async () => {
  const db = migrated();
  const d1 = { prepare: (stmt: string) => ({ bind: (...args: SQLInputValue[]) => ({
    run: () => ({meta: db.prepare(stmt).run(...args)}),
    first: (key?: string) => { const row = db.prepare(stmt).get(...args); return key ? row?.[key] : row; },
  }) }) };
  const g = globalThis as typeof globalThis & { auditTestDb?: typeof d1 };
  g.auditTestDb = d1;
  try {
    const bundle = await build({entryPoints:['lib/ai-usage-store.ts'], bundle:true, write:false, platform:'node', format:'esm', plugins:[{
      name:'local-d1', setup(b) {
        b.onResolve({filter:/^cloudflare:workers$/}, () => ({path:'worker',namespace:'local'}));
        b.onLoad({filter:/.*/, namespace:'local'}, () => ({contents:'export const env = { DB: globalThis.auditTestDb, AI_DAILY_REQUEST_LIMIT: "100" };'}));
      },
    }]});
    const store: typeof import('../lib/ai-usage-store') = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
    const planId = crypto.randomUUID(), requestId = crypto.randomUUID();
    const entry = await store.reserveDeepSeekCall({planId, requestId, operation:'replace'});
    await assert.rejects(store.reserveDeepSeekCall({planId, requestId}), {code:'AI_DUPLICATE_REQUEST'});
    await store.recordDeepSeekCall(entry, {id:'completion-id', model:'returned-model'}, readTokenUsage({total_tokens:100}), 'AI_INVALID_JSON');
    await assert.rejects(store.recordDeepSeekCall(entry, undefined, null, 'ok'));
    const row = db.prepare('SELECT * FROM ai_usage').get()!;
    assert.equal(row.id, requestId); assert.equal(row.plan_id, planId); assert.equal(row.operation,'replace');
    assert.equal(row.provider_model,'returned-model'); assert.equal(row.status,'AI_INVALID_JSON');
    assert.ok(typeof row.latency_ms === 'number' && row.latency_ms >= 0);
    assert.equal(row.total_tokens,100); assert.equal(row.input_tokens,null); assert.equal(row.estimated_cost_cny_e8,null);
    for(let i=1; i<store.MAX_CALLS_PER_PLAN; i++) await store.reserveDeepSeekCall({planId});
    await assert.rejects(store.reserveDeepSeekCall({planId}), {code:'AI_PLAN_LIMIT'});
  } finally { delete g.auditTestDb; db.close(); }
});

test('reports distinguish partial subtotals, failed charges and successful plan totals', () => {
  const db = migrated();
  try {
    const put = db.prepare(`INSERT INTO ai_usage(id,plan_id,operation,status,estimated_cost_cny_e8,pricing_version,started_at,model,day) VALUES(?,?,?,?,?,?,'t','m','d')`);
    put.run('r1','p1','generate','ok',10,'test-rate'); put.run('r2','p1','replace','invalid',3,'test-rate');
    put.run('r3','p2','generate','ok',null,null); put.run('r4','p2','replace','pending',null,null);
    const rows = db.prepare(sql('db/ai-usage-report.sql')).all();
    const metric = (m:string) => rows.find(r => r.metric === m)!;
    assert.equal(metric('successful_plan').samples,2); assert.equal(metric('successful_plan').unknown_samples,1);
    assert.equal(metric('successful_plan').known_subtotal_cny_e8,13); assert.equal(metric('successful_plan').average_cny_e8,null);
    assert.equal(metric('daily_generation').total_cny_e8,null); assert.equal(metric('failed_request').total_cny_e8,3);
    assert.equal(metric('pending_request').known_subtotal_cny_e8,null);
    assert.equal(rows.filter(r=>r.metric === 'replace_request').length,2);
  } finally { db.close(); }
});
