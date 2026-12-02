import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex, primaryKey, foreignKey } from "drizzle-orm/sqlite-core";

export const aiUsage = sqliteTable("ai_usage", {
  id: text("id").primaryKey(),
  accountId: text('account_id').references(()=>accounts.id,{onDelete:'set null'}),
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

const owner=()=>text('account_id').notNull().references(()=>accounts.id,{onDelete:'cascade'});
export const mealHistory=sqliteTable('meal_history',{
  accountId:owner(),id:text('id').notNull(),title:text('title').notNull(),method:text('method').notNull(),mode:text('mode').notNull(),version:integer('version').notNull(),starred:integer('starred').notNull().default(0),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.id]}),index('meal_history_order').on(t.accountId,t.createdAt,t.id)]);
export const mealVersions=sqliteTable('meal_versions',{
  accountId:text('account_id').notNull(),planId:text('plan_id').notNull(),version:integer('version').notNull(),snapshot:text('snapshot').notNull(),createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.planId,t.version]}),foreignKey({columns:[t.accountId,t.planId],foreignColumns:[mealHistory.accountId,mealHistory.id]}).onDelete('cascade')]);
export const cloudFavorites=sqliteTable('cloud_favorites',{
  accountId:owner(),id:text('id').notNull(),kind:text('kind').notNull(),title:text('title').notNull(),payload:text('payload').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.id]}),index('favorites_order').on(t.accountId,t.updatedAt,t.id)]);
export const accountImports=sqliteTable('account_imports',{
  accountId:owner(),digest:text('digest').notNull(),status:text('status').notNull(),archive:text('archive'),createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.digest]})]);
export const memorySettings=sqliteTable('account_memory_settings',{accountId:owner().primaryKey(),enabled:integer('enabled').notNull().default(0)});
export const foodMemory=sqliteTable('food_memory',{
  accountId:owner(),ingredient:text('ingredient').notNull(),positive:integer('positive').notNull().default(0),negative:integer('negative').notNull().default(0),swaps:integer('swaps').notNull().default(0),confirmed:text('confirmed'),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.ingredient]})]);
export const mealTombstones=sqliteTable('meal_tombstones',{accountId:owner(),id:text('id').notNull(),deletedAt:text('deleted_at').notNull()},t=>[primaryKey({columns:[t.accountId,t.id]})]);
// Deliberately independent of auth_accounts: a failed provider cleanup must survive local erasure.
export const erasureQueue=sqliteTable('provider_erasure_queue',{issuer:text('issuer').notNull(),subject:text('subject').notNull(),requestedAt:text('requested_at').notNull()},t=>[primaryKey({columns:[t.issuer,t.subject]})]);
