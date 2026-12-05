import { PLAN_TOKEN_LIMITS, type TokenUsage } from '@/lib/ai-usage';
import { EFFECTIVE_PLUS_SQL,EFFECTIVE_TIER_SQL, NOW_MS_SQL as now, PLAN_LIMITS } from '@/lib/entitlements';
import { DEVELOPER_ACTIVE_SQL } from '@/lib/authorization';
import { getDeveloperPoolPolicy } from '@/lib/ai-pool-policy';
import { ApiError } from '@/lib/server-helpers';
import { commercialGuards, commercialArguments, commercialReasons } from './commercial-admission';

type UsageContext = { accountId: string; provider: 'deepseek' | 'qwen'; model: string; tokens: number; planId?: string; requestId?: string; operation?: 'generate' | 'replace'; plusOnly?:boolean };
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

const reasons: Record<string,string> = {
  ...commercialReasons,
  AI_DUPLICATE_REQUEST:'此 AI 请求已提交，请勿重复操作。', AI_PLAN_LIMIT:'本计划 AI 调用次数已达上限。',
  AI_DAILY_LIMIT:'今日 AI 次数已用完。', AI_MONTHLY_LIMIT:'本月 AI 次数已用完。',
  AI_CONCURRENT_LIMIT:'正在处理其他 AI 请求，请稍后重试。', AI_CONSUMER_POOL_LIMIT:'平台今日共享 AI 额度已用完。',
  AI_DEVELOPER_POOL_DISABLED:'开发者独立 AI 服务尚未启用。', AI_DEVELOPER_POOL_LIMIT:'开发者请求池已达到安全上限。',
  AI_GLOBAL_LIMIT:'平台 AI 服务达到全局安全上限。', AI_COST_BUDGET_LIMIT:'平台 AI 服务达到成本预算。',
};
const count = (where:string) => `(SELECT count(*) FROM ai_usage WHERE ${where})`;
const moneyBlocked = (where:string) => `(SELECT count(*) != count(reserved_cost_e8) OR coalesce(sum(reserved_cost_e8),0) > ? FROM ai_usage WHERE day = ${day} ${where})`;
// Reused after a rejection for diagnosis only. Only the conditional INSERT admits work.
const decision = `WITH owner AS (SELECT a.id AS owner_id, ${EFFECTIVE_TIER_SQL} AS tier,
  (${DEVELOPER_ACTIVE_SQL}) AS dev FROM auth_accounts a WHERE a.id = ?),
  decision AS (SELECT owner.*, CASE
    WHEN EXISTS (SELECT 1 FROM ai_usage WHERE id = ?) THEN 'AI_DUPLICATE_REQUEST'
    WHEN dev AND ? = 0 THEN 'AI_DEVELOPER_POOL_DISABLED'
    WHEN NOT dev AND ${count('account_id = owner_id AND quota_exempt = 0 AND plan_id = ?')} >= ${MAX_CALLS_PER_PLAN} THEN 'AI_PLAN_LIMIT'
    WHEN ${count(`account_id = owner_id AND ${live}`)} >= CASE WHEN dev THEN ? ELSE ${tierLimit('concurrent')} END THEN 'AI_CONCURRENT_LIMIT'
    WHEN NOT dev AND ${count(`account_id = owner_id AND quota_exempt = 0 AND day = ${day} AND ${occupied}`)} >= ${tierLimit('daily')} THEN 'AI_DAILY_LIMIT'
    WHEN NOT dev AND ${count(`account_id = owner_id AND quota_exempt = 0 AND quota_period = ${month} AND ${occupied}`)} >= ${tierLimit('monthly')} THEN 'AI_MONTHLY_LIMIT'
    WHEN NOT dev AND ${count(`usage_pool = 'consumer' AND day = ${day}`)} >= ? THEN 'AI_CONSUMER_POOL_LIMIT'
    WHEN dev AND ${count(`usage_pool = 'developer' AND day = ${day}`)} >= ? THEN 'AI_DEVELOPER_POOL_LIMIT'
    WHEN ${count(`day = ${day}`)} >= ? THEN 'AI_GLOBAL_LIMIT'
    WHEN ? IS NOT NULL AND ${moneyBlocked('')} THEN 'AI_COST_BUDGET_LIMIT'
    WHEN dev AND ? IS NOT NULL AND ${moneyBlocked("AND usage_pool = 'developer'")} THEN 'AI_COST_BUDGET_LIMIT'
    ${commercialGuards}
    END AS reason FROM owner)`;

export async function reserveSharedCall(context: UsageContext): Promise<UsageEntry> {
  const { env } = await import('cloudflare:workers').catch(() => ({ env: undefined }));
  if (!env?.DB) throw unavailable();
  const policy = getDeveloperPoolPolicy(env);
  const { rate, budget, developerBudget } = policy;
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
  const args = [accountId, id, Number(policy.enabled), planId, policy.concurrent, policy.consumer, policy.daily, policy.global,
    budget, budget === null ? null : budget - exposure!, developerBudget, developerBudget === null ? null : developerBudget - exposure!, ...commercialArguments(policy,provider)];
  try {
    const saved = await env.DB.prepare(`${decision}
      INSERT INTO ai_usage (id, plan_id, operation, day, started_at, model, status, account_id, provider, subscription_tier,
        quota_period, billing_status, lease_until, reserved_tokens, reserved_cost_e8, usage_pool, entitlement_source, quota_exempt)
      SELECT ?, ?, ?, ${day}, strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?, 'pending', owner_id, ?, tier,
        ${month}, 'reserved', ${now} + ${leaseMs}, ?, ?, CASE WHEN dev THEN 'developer' ELSE 'consumer' END,
        CASE WHEN dev THEN 'developer_access' ELSE 'subscription' END, dev FROM decision
      WHERE reason IS NULL AND tier IN ('free','plus') ${context.plusOnly?`AND EXISTS (SELECT 1 FROM auth_accounts a WHERE a.id=owner_id AND ${EFFECTIVE_PLUS_SQL})`:''} ON CONFLICT(id) DO NOTHING
    `).bind(...args, id, planId, operation, model, provider, tokens, exposure).run();
    if (saved.meta.changes !== 1) {
      const row = await env.DB.prepare(`${decision} SELECT reason FROM decision`).bind(...args).first<{reason:string|null}>();
      if (!row) throw new ApiError('请先登录。',401,'AUTH_REQUIRED');
      const code = row.reason;
      if (code && reasons[code]) throw new ApiError(reasons[code], code === 'AI_DUPLICATE_REQUEST' ? 409 : code === 'AI_DEVELOPER_POOL_DISABLED' ? 503 : 429, code);
      throw new ApiError('共享 AI 请求暂时受限，请稍后重试。',429,'AI_QUOTA_LIMIT');
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
  return { db: env.DB, id, startedMs, rate };
}

type Measurement = {feature:'plan'|'fitness'|'insights'; dispatched:boolean; estimate:{estimatedCostCnyE8:number|null; pricingVersion:string|null}|null};
export async function settleSharedCall(entry: UsageEntry, result: Record<string, unknown> | undefined, usage: TokenUsage | null, status: string, measurement?: Measurement) {
  const total = usage?.totalTokens ?? (usage && usage.inputTokens !== null && usage.outputTokens !== null ? usage.inputTokens + usage.outputTokens : null);
  const exposure = total === 0 ? 0 : total !== null && entry.rate !== null ? total * entry.rate : null;
  const overflow = exposure !== null && !Number.isSafeInteger(exposure);
  // Missing usage retains the original upper bound. An unrepresentable measured
  // exposure invalidates that bound: NULL blocks further budgeted calls today.
  const settled = await entry.db.prepare(`UPDATE ai_usage SET
    operation = CASE WHEN ? IS NULL THEN operation ELSE ? || '.' || operation || '.' || ? END,
    estimated_cost_cny_e8 = ?, pricing_version = ?,
    status = CASE WHEN ? = 'ok' AND (account_id IS NULL OR lease_until <= ${now}) THEN 'AI_RESERVATION_LOST' ELSE ? END,
    billing_status = CASE WHEN ? = 'ok' AND account_id IS NOT NULL AND lease_until > ${now} THEN 'charged' ELSE 'released' END,
    provider_id = CASE WHEN account_id IS NULL THEN NULL ELSE ? END, provider_model = ?, input_tokens = ?, cache_hit_tokens = ?, cache_miss_tokens = ?,
    output_tokens = ?, reasoning_tokens = ?, total_tokens = ?, reserved_cost_e8 = CASE WHEN ? THEN NULL ELSE coalesce(?,reserved_cost_e8) END, latency_ms = ?
    WHERE id = ? AND billing_status = 'reserved' AND status = 'pending' RETURNING status`)
    .bind(measurement?.feature ?? null, measurement?.feature ?? null, measurement?.dispatched ? 'sent' : 'not_sent',
      measurement?.estimate?.estimatedCostCnyE8 ?? null, measurement?.estimate?.pricingVersion ?? null,
      status, status, status, typeof result?.id === 'string' ? result.id.slice(0,128) : null,
      typeof result?.model === 'string' ? result.model.slice(0,100) : null, usage?.inputTokens ?? null,
      usage?.cacheHitTokens ?? null, usage?.cacheMissTokens ?? null, usage?.outputTokens ?? null,
      usage?.reasoningTokens ?? null, usage?.totalTokens ?? null, Number(overflow), overflow ? null : exposure, Math.max(0,Date.now()-entry.startedMs), entry.id)
    .first<{status:string}>();
  if (settled?.status !== status) throw unavailable();
}
