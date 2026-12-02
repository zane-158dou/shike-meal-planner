import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const aiUsage = sqliteTable("ai_usage", {
  id: text("id").primaryKey(),
  day: text("day").notNull(),
  startedAt: text("started_at").notNull(),
  model: text("model").notNull(),
  status: text("status").notNull(),
  planId: text("plan_id"),
  operation: text("operation"),
  providerModel: text("provider_model"),
  latencyMs: integer("latency_ms"),
  estimatedCostCnyE8: integer("estimated_cost_cny_e8"),
  pricingVersion: text("pricing_version"),
  providerId: text("provider_id"),
  inputTokens: integer("input_tokens"),
  cacheHitTokens: integer("cache_hit_tokens"),
  cacheMissTokens: integer("cache_miss_tokens"),
  outputTokens: integer("output_tokens"),
  reasoningTokens: integer("reasoning_tokens"),
  totalTokens: integer("total_tokens"),
  offPeakCnyE8: integer("off_peak_cny_e8"),
  peakCnyE8: integer("peak_cny_e8"),
}, table => [
  index("ai_usage_day_idx").on(table.day),
  index("ai_usage_plan_idx").on(table.planId),
]);
