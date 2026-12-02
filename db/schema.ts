import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

// Provider identity, never a client-supplied email address, owns an account.
export const accounts = sqliteTable("auth_accounts", {
  id: text("id").primaryKey(),
  issuer: text("issuer").notNull(),
  subject: text("subject").notNull(),
  email: text("email").notNull(),
  role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
  membership: text("membership", { enum: ["free", "plus"] }).notNull().default("free"),
}, t => [
  uniqueIndex("auth_identity_idx").on(t.issuer, t.subject),
  check("auth_role", sql`${t.role} in ('user','admin')`),
  check("auth_membership", sql`${t.membership} in ('free','plus')`),
]);

export const sessions = sqliteTable("auth_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
}, t => [index("auth_session_expiry_idx").on(t.expiresAt), index("auth_session_account_idx").on(t.accountId)]);

export const authRate = sqliteTable("auth_rate", {
  bucket: text("bucket").primaryKey(),
  hits: integer("hits").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, t => [index("auth_rate_expiry_idx").on(t.expiresAt)]);

export const accountProfiles = sqliteTable("account_profiles", {
  accountId: text("account_id").primaryKey().references(() => accounts.id, { onDelete: "cascade" }),
  nickname: text("nickname").notNull().default(""),
  dietary: text("dietary"),
  updatedAt: text("updated_at").notNull(),
});

export const nutritionSnapshots = sqliteTable("nutrition_snapshots", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  formulaVersion: text("formula_version").notNull(),
  input: text("input").notNull(),
  result: text("result").notNull(),
}, t => [index("nutrition_history_idx").on(t.accountId, t.seq)]);
