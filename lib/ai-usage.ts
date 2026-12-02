export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cacheHitTokens: number | null;
  cacheMissTokens: number | null;
  reasoningTokens: number | null;
};

function tokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

export function readTokenUsage(value: unknown): TokenUsage | null {
  const raw = fields(value);
  const inputTokens = tokenCount(raw.prompt_tokens);
  const outputTokens = tokenCount(raw.completion_tokens);
  const totalTokens = tokenCount(raw.total_tokens);
  if (inputTokens === null || outputTokens === null || totalTokens !== inputTokens + outputTokens) return null;

  let cacheHitTokens = tokenCount(raw.prompt_cache_hit_tokens) ?? tokenCount(fields(raw.prompt_tokens_details).cached_tokens);
  let cacheMissTokens = tokenCount(raw.prompt_cache_miss_tokens);
  if (cacheHitTokens === null && cacheMissTokens !== null) cacheHitTokens = inputTokens - cacheMissTokens;
  if (cacheMissTokens === null && cacheHitTokens !== null) cacheMissTokens = inputTokens - cacheHitTokens;
  if (cacheHitTokens === null || cacheMissTokens === null || cacheHitTokens < 0 || cacheMissTokens < 0 || cacheHitTokens + cacheMissTokens !== inputTokens) {
    cacheHitTokens = cacheMissTokens = null;
  }

  const reasoning = tokenCount(fields(raw.completion_tokens_details).reasoning_tokens);
  return {
    inputTokens, outputTokens, totalTokens, cacheHitTokens, cacheMissTokens,
    reasoningTokens: reasoning !== null && reasoning <= outputTokens ? reasoning : null,
  };
}

export function flashCostRange(usage: TokenUsage | null) {
  if (!usage || usage.cacheHitTokens === null || usage.cacheMissTokens === null) return null;
  // DeepSeek public CNY list rates in 10^-8 yuan per token (off-peak).
  // https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
  const offPeak = usage.cacheHitTokens * 2 + usage.cacheMissTokens * 100 + usage.outputTokens * 400;
  return { offPeak, peak: offPeak * 2 };
}
