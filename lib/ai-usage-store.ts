import { DEFAULT_DEEPSEEK_MODEL, flashCostRange, type TokenUsage } from "@/lib/ai-usage";
import { ApiError, runtimeSecret } from "@/lib/server-helpers";

type UsageEntry = { db: D1Database; id: string };

export async function reserveDeepSeekCall(): Promise<UsageEntry> {
  const [{ env }, configuredLimit] = await Promise.all([
    import("cloudflare:workers").catch(() => ({ env: undefined })),
    runtimeSecret("AI_DAILY_REQUEST_LIMIT"),
  ]);
  if (!env?.DB) throw new ApiError("AI 规划暂不可用，可先使用本地菜谱。", 503, "AI_USAGE_UNAVAILABLE");

  const requestedLimit = Number(configuredLimit);
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? requestedLimit : 100;
  const startedAt = new Date();
  const day = new Date(startedAt.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const id = crypto.randomUUID();
  let saved: D1Result;
  try {
    saved = await env.DB.prepare(`
      INSERT INTO ai_usage (id, day, started_at, model, status)
      SELECT ?, ?, ?, ?, 'pending'
      WHERE (SELECT COUNT(*) FROM ai_usage WHERE day = ?) < ?
    `).bind(id, day, startedAt.toISOString(), DEFAULT_DEEPSEEK_MODEL, day, limit).run();
  } catch {
    throw new ApiError("AI 规划暂不可用，可先使用本地菜谱。", 503, "AI_USAGE_UNAVAILABLE");
  }
  if (!saved.meta.changes) throw new ApiError("今日 AI 规划额度已用完，可继续使用本地菜谱。", 429, "AI_DAILY_LIMIT");
  return { db: env.DB, id };
}

export async function recordDeepSeekCall(
  entry: UsageEntry,
  providerResult: Record<string, unknown> | undefined,
  usage: TokenUsage | null,
  status: string,
): Promise<void> {
  const cost = flashCostRange(usage);
  const providerId = typeof providerResult?.id === "string" ? providerResult.id.slice(0, 128) : null;
  await entry.db.prepare(`
    UPDATE ai_usage SET status = ?, provider_id = ?, input_tokens = ?, cache_hit_tokens = ?,
      cache_miss_tokens = ?, output_tokens = ?, reasoning_tokens = ?, total_tokens = ?,
      off_peak_cny_e8 = ?, peak_cny_e8 = ?
    WHERE id = ?
  `).bind(
    status, providerId, usage?.inputTokens ?? null, usage?.cacheHitTokens ?? null,
    usage?.cacheMissTokens ?? null, usage?.outputTokens ?? null, usage?.reasoningTokens ?? null,
    usage?.totalTokens ?? null, cost?.offPeak ?? null, cost?.peak ?? null, entry.id,
  ).run();
}
