export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";

export type TokenUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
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
  if (inputTokens !== null && outputTokens !== null && totalTokens !== null && totalTokens !== inputTokens + outputTokens) return null;
  if (totalTokens !== null && (totalTokens < (inputTokens ?? 0) || totalTokens < (outputTokens ?? 0))) return null;
  let cacheHitTokens = tokenCount(raw.prompt_cache_hit_tokens) ?? tokenCount(fields(raw.prompt_tokens_details).cached_tokens);
  let cacheMissTokens = tokenCount(raw.prompt_cache_miss_tokens);
  if (inputTokens !== null && ((cacheHitTokens ?? 0) + (cacheMissTokens ?? 0) > inputTokens ||
    (cacheHitTokens !== null && cacheMissTokens !== null && cacheHitTokens + cacheMissTokens !== inputTokens))) {
    cacheHitTokens = cacheMissTokens = null;
  }
  // Do not treat a contradictory total (especially zero) as a spend measurement.
  if (totalTokens !== null && (cacheHitTokens ?? 0) + (cacheMissTokens ?? 0) + (outputTokens ?? 0) > totalTokens) return null;
  const reasoning = tokenCount(fields(raw.completion_tokens_details).reasoning_tokens);
  if (totalTokens !== null && (inputTokens ?? 0) + (reasoning ?? 0) > totalTokens) return null;
  const result = { inputTokens, outputTokens, totalTokens, cacheHitTokens, cacheMissTokens,
    reasoningTokens: reasoning !== null && (outputTokens === null || reasoning <= outputTokens) ? reasoning : null,
  };
  return Object.values(result).every(v => v === null) ? null : result;
}

/** No independently verified effective rate card for the configured model/alias. */
export function estimateDeepSeekCost(): { estimatedCostCnyE8: number | null; pricingVersion: string | null } {
  return { estimatedCostCnyE8: null, pricingVersion: null };
}

// Admission limits are not measured/billable usage. Budget UTF-8 bytes plus a
// conservative framing allowance for the two text-only chat messages.
export const PLAN_TOKEN_LIMITS = { input: 32_768, output: 16_000, total: 40_000 } as const;
export function planTokenBudget(messages: readonly {role: string; content: string}[]) {
  const inputAllowance = new TextEncoder().encode(JSON.stringify(messages)).length + 128 + messages.length * 16;
  if (inputAllowance > PLAN_TOKEN_LIMITS.input) return null;
  return { inputAllowance, maxOutputTokens: Math.min(PLAN_TOKEN_LIMITS.output, PLAN_TOKEN_LIMITS.total - inputAllowance) };
}
