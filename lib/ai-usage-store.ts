import { PLAN_TOKEN_LIMITS, type TokenUsage } from '@/lib/ai-usage';
import { EFFECTIVE_TIER_SQL, NOW_MS_SQL as now, PLAN_LIMITS } from '@/lib/entitlements';
import { ApiError } from '@/lib/server-helpers';

type UsageContext = { accountId: string; provider: 'deepseek' | 'qwen'; model: string; tokens: number; planId?: string; requestId?: string; operation?: 'generate' | 'replace' };
type UsageEntry = { db: D1Database; id: string; startedMs: number; rate: number | null };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const MAX_CALLS_PER_PLAN = 4;
const leaseMs = 120_000; // Provider timeout is 60 seconds; leave time to validate and settle.
const day = "date('now','+8 hours')";
const month = `substr(${day},1,7)`;
const live = `(billing_status = 'reserved' AND lease_until > ${now})`;
const occupied = `(billing_status = 'charged' OR ${live})`;
const tierLimit = (key: keyof typeof PLAN_LIMITS.free) => `CASE tier WHEN 'plus' THEN ${PLAN_LIMITS.plus[key]} ELSE ${PLAN_LIMITS.free[key]} END`;
const unavailable = () => new ApiError('AI 规划暂不可用，可先使用本地菜谱。', 503, 'AI_USAGE_UNAVAILABLE');

// Use integer units throughout. No default provider rate: a budget without an
// explicit rate is a configuration error, not permission to spend.
function integerSetting(bindings: object, name: string, minimum: number) {
  const value = name in bindings ? (bindings as Record<string,unknown>)[name] : typeof process !== 'undefined' ? process.env[name] : undefined;
  if (value === undefined) return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) throw unavailable();
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < minimum) throw unavailable();
  return n;
}

export async function reserveSharedCall(context: UsageContext): Promise<UsageEntry> {
  const { env } = await import('cloudflare:workers').catch(() => ({ env: undefined }));
  if (!env?.DB) throw unavailable();
  const dailyLimit = integerSetting(env,'AI_DAILY_REQUEST_LIMIT',0) ?? 100;
  const budget = integerSetting(env,'AI_DAILY_BUDGET_CNY_E8',0);
  const rate = integerSetting(env,'AI_MAX_CNY_E8_PER_TOKEN',1);
  if (budget !== null && rate === null) throw unavailable();
  const { tokens, provider, model, accountId } = context;
  const id = (context.requestId ?? crypto.randomUUID()).toLowerCase();
  const planId = (context.planId ?? id).toLowerCase();
  const operation = context.operation ?? 'generate';
  if (!uuid.test(id) || !uuid.test(planId) || !['generate','replace'].includes(operation) || !Number.isSafeInteger(tokens) || tokens < 1 || tokens > PLAN_TOKEN_LIMITS.total) {
    throw new ApiError('AI 请求标识无效。', 400, 'AI_INVALID_CONTEXT');
  }
  const exposure = rate === null ? null : tokens * rate;
  if (exposure !== null && !Number.isSafeInteger(exposure)) throw unavailable();
  const startedMs = Date.now();
  try {
    const saved = await env.DB.prepare(`
      WITH owner AS (SELECT a.id AS owner_id, ${EFFECTIVE_TIER_SQL} AS tier FROM auth_accounts a WHERE a.id = ?)
      INSERT INTO ai_usage (id, plan_id, operation, day, started_at, model, status, account_id,
        provider, subscription_tier, quota_period, billing_status, lease_until, reserved_tokens, reserved_cost_e8)
      SELECT ?, ?, ?, ${day}, strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?, 'pending', owner_id,
        ?, tier, ${month}, 'reserved', ${now} + ${leaseMs}, ?, ? FROM owner
      WHERE tier IN ('free','plus')
        AND (SELECT count(*) FROM ai_usage WHERE day = ${day}) < ?
        AND (SELECT count(*) FROM ai_usage WHERE plan_id = ?) < ?
        AND (SELECT count(*) FROM ai_usage WHERE account_id = owner_id AND ${live}) < ${tierLimit('concurrent')}
        AND (SELECT count(*) FROM ai_usage WHERE account_id = owner_id AND day = ${day} AND ${occupied}) < ${tierLimit('daily')}
        AND (SELECT count(*) FROM ai_usage WHERE account_id = owner_id AND quota_period = ${month} AND ${occupied}) < ${tierLimit('monthly')}
        AND (? IS NULL OR (
          SELECT count(*) = count(reserved_cost_e8)
            AND coalesce(sum(reserved_cost_e8),0) <= ?
          FROM ai_usage WHERE day = ${day}
        ))
      ON CONFLICT(id) DO NOTHING
    `).bind(accountId, id, planId, operation, model, provider, tokens, exposure, dailyLimit, planId, MAX_CALLS_PER_PLAN,
      budget, budget === null ? null : budget - exposure!).run();
    if (saved.meta.changes !== 1) {
      if (await env.DB.prepare('SELECT 1 FROM ai_usage WHERE id = ?').bind(id).first()) throw new ApiError('此 AI 请求已提交，请勿重复操作。', 409, 'AI_DUPLICATE_REQUEST');
      if (!await env.DB.prepare('SELECT 1 FROM auth_accounts WHERE id = ?').bind(accountId).first()) throw new ApiError('请先登录。',401,'AUTH_REQUIRED');
      const count = await env.DB.prepare('SELECT count(*) AS n FROM ai_usage WHERE plan_id = ?').bind(planId).first<{n:number}>();
      if (count && count.n >= MAX_CALLS_PER_PLAN) throw new ApiError('本计划 AI 调用次数已达上限。', 429, 'AI_PLAN_LIMIT');
      throw new ApiError('共享 AI 额度或并发已达上限，可继续使用本地菜谱。', 429, 'AI_QUOTA_LIMIT');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
  return { db: env.DB, id, startedMs, rate };
}

export async function settleSharedCall(entry: UsageEntry, result: Record<string, unknown> | undefined, usage: TokenUsage | null, status: string) {
  const total = usage?.totalTokens ?? (usage && usage.inputTokens !== null && usage.outputTokens !== null ? usage.inputTokens + usage.outputTokens : null);
  const exposure = total === 0 ? 0 : total !== null && entry.rate !== null ? total * entry.rate : null;
  // Unknown or partial usage keeps the full upper bound. Bounds are not billed prices.
  const settled = await entry.db.prepare(`UPDATE ai_usage SET
    status = CASE WHEN ? = 'ok' AND (account_id IS NULL OR lease_until <= ${now}) THEN 'AI_RESERVATION_LOST' ELSE ? END,
    billing_status = CASE WHEN ? = 'ok' AND account_id IS NOT NULL AND lease_until > ${now} THEN 'charged' ELSE 'released' END,
    provider_id = CASE WHEN account_id IS NULL THEN NULL ELSE ? END, provider_model = ?, input_tokens = ?, cache_hit_tokens = ?, cache_miss_tokens = ?,
    output_tokens = ?, reasoning_tokens = ?, total_tokens = ?, reserved_cost_e8 = coalesce(?,reserved_cost_e8), latency_ms = ?
    WHERE id = ? AND billing_status = 'reserved' AND status = 'pending' RETURNING status`)
    .bind(status, status, status, typeof result?.id === 'string' ? result.id.slice(0,128) : null,
      typeof result?.model === 'string' ? result.model.slice(0,100) : null, usage?.inputTokens ?? null,
      usage?.cacheHitTokens ?? null, usage?.cacheMissTokens ?? null, usage?.outputTokens ?? null,
      usage?.reasoningTokens ?? null, usage?.totalTokens ?? null, exposure, Math.max(0,Date.now()-entry.startedMs), entry.id)
    .first<{status:string}>();
  if (settled?.status !== status) throw unavailable();
}
