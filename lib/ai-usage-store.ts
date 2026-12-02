import { DEFAULT_DEEPSEEK_MODEL, estimateDeepSeekCost, type TokenUsage } from "@/lib/ai-usage";
import { ApiError, runtimeSecret } from "@/lib/server-helpers";

type UsageContext = { accountId?:string; planId?: string; requestId?: string; operation?: "generate" | "replace"; model?: string };
type UsageEntry = { db: D1Database; id: string; planId: string; startedMs: number };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const MAX_CALLS_PER_PLAN = 4;

export async function reserveDeepSeekCall(context: UsageContext = {}): Promise<UsageEntry> {
  const [{ env }, configuredLimit] = await Promise.all([
    import("cloudflare:workers").catch(() => ({ env: undefined })),
    runtimeSecret("AI_DAILY_REQUEST_LIMIT"),
  ]);
  if (!env?.DB) throw new ApiError("AI 规划暂不可用，可先使用本地菜谱。", 503, "AI_USAGE_UNAVAILABLE");
  const requestedLimit = Number(configuredLimit);
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? requestedLimit : 100;
  const startedAt = new Date();
  const day = new Date(startedAt.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const id = context.requestId ?? crypto.randomUUID();
  const planId = context.planId ?? id;
  const operation = context.operation ?? "generate";
  const model = context.model ?? DEFAULT_DEEPSEEK_MODEL;
  if (!uuid.test(id) || !uuid.test(planId) || !["generate", "replace"].includes(operation) || !/^[\w.:/-]{1,100}$/.test(model)) {
    throw new ApiError("AI 请求标识无效。", 400, "AI_INVALID_CONTEXT");
  }
  try {
    const saved = await env.DB.prepare(`
      INSERT INTO ai_usage (id, plan_id, operation, day, started_at, model, status, account_id)
      SELECT ?, ?, ?, ?, ?, ?, 'pending', ?
      WHERE (SELECT COUNT(*) FROM ai_usage WHERE day = ?) < ?
        AND (SELECT COUNT(*) FROM ai_usage WHERE plan_id = ?) < ?
      ON CONFLICT(id) DO NOTHING
    `).bind(id, planId, operation, day, startedAt.toISOString(), model, context.accountId??null, day, limit, planId, MAX_CALLS_PER_PLAN).run();
    if (!saved.meta.changes) {
      if (context.requestId && await env.DB.prepare("SELECT 1 FROM ai_usage WHERE id = ?").bind(id).first()) {
        throw new ApiError("此 AI 请求已提交，请勿重复操作。", 409, "AI_DUPLICATE_REQUEST");
      }
      if (context.planId && Number(await env.DB.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE plan_id = ?").bind(planId).first("n")) >= MAX_CALLS_PER_PLAN) {
        throw new ApiError("本计划 AI 调用次数已达上限。", 429, "AI_PLAN_LIMIT");
      }
      throw new ApiError("今日 AI 规划额度已用完，可继续使用本地菜谱。", 429, "AI_DAILY_LIMIT");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("AI 规划暂不可用，可先使用本地菜谱。", 503, "AI_USAGE_UNAVAILABLE");
  }
  return { db: env.DB, id, planId, startedMs: startedAt.valueOf() };
}

export async function recordDeepSeekCall(
  entry: UsageEntry,
  providerResult: Record<string, unknown> | undefined,
  usage: TokenUsage | null,
  status: string,
): Promise<void> {
  const { estimatedCostCnyE8, pricingVersion } = estimateDeepSeekCost();
  const providerId = typeof providerResult?.id === "string" ? providerResult.id.slice(0, 128) : null;
  const providerModel = typeof providerResult?.model === "string" ? providerResult.model.slice(0, 100) : null;
  const result = await entry.db.prepare(`
    UPDATE ai_usage SET status = ?, provider_id = ?, input_tokens = ?, cache_hit_tokens = ?,
      cache_miss_tokens = ?, output_tokens = ?, reasoning_tokens = ?, total_tokens = ?,
      estimated_cost_cny_e8 = ?, pricing_version = ?, provider_model = ?, latency_ms = ?
    WHERE id = ? AND status = 'pending'
  `).bind(
    status, providerId, usage?.inputTokens ?? null, usage?.cacheHitTokens ?? null,
    usage?.cacheMissTokens ?? null, usage?.outputTokens ?? null, usage?.reasoningTokens ?? null,
    usage?.totalTokens ?? null, estimatedCostCnyE8, pricingVersion, providerModel,
    Math.max(0, Date.now() - entry.startedMs), entry.id,
  ).run();
  if (!result.meta.changes) throw new Error("AI usage row missing or already finalized");
}
