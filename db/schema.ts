import { sql } from "drizzle-orm";
import { check, index, integer, real, sqliteTable, sqliteView, text, uniqueIndex, primaryKey, foreignKey } from "drizzle-orm/sqlite-core";

export const aiUsage = sqliteTable("ai_usage", {
  id: text("id").primaryKey(),
  accountId: text('account_id').references(()=>accounts.id,{onDelete:'set null'}),
  subscriptionTier:text('subscription_tier'),quotaPeriod:text('quota_period'),provider:text('provider'),
  billingStatus:text('billing_status').notNull().default('legacy'),reservedTokens:integer('reserved_tokens'),reservedCostE8:integer('reserved_cost_e8'),leaseUntil:integer('lease_until'),
  usagePool:text('usage_pool',{enum:['consumer','developer']}).notNull().default('consumer'),
  entitlementSource:text('entitlement_source').notNull().default('subscription'),
  quotaExempt:integer('quota_exempt').notNull().default(0),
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
  index('ai_usage_account_period').on(table.accountId,table.quotaPeriod,table.billingStatus),
  index('ai_usage_leases').on(table.billingStatus,table.leaseUntil),
  index('ai_usage_day_pool').on(table.day,table.usagePool),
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

export const accountLocales = sqliteTable('account_locales', {
  accountId: text('account_id').notNull().primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  locale: text('locale', { enum: ['en', 'zh-CN'] }).notNull(),
}, t => [check('account_locale_supported', sql`${t.locale} IN ('en','zh-CN')`)]);

export const accountOnboarding = sqliteTable('account_onboarding', {
  accountId: text('account_id').notNull().primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  returning: integer('returning', { mode: 'boolean' }).notNull().default(false),
  revision: integer('revision').notNull().default(0),
  state: text('state'), // NULL represents the shared initial state (with returning-user defaults if applicable).
}, t => [check('account_onboarding_returning', sql`${t.returning} IN (0,1)`)]);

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
  mapMode: text('map_mode', { enum: ['auto', 'amap', 'google'] }),
  updatedAt: text("updated_at").notNull(),
  // NULL: legacy snapshot fallback; '{}': explicitly deleted; otherwise validated live defaults.
  fitnessDefaults: text('fitness_defaults'),
});

export const nutritionSnapshots = sqliteTable("nutrition_snapshots", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  formulaVersion: text("formula_version").notNull(),
  input: text("input").notNull(),
  result: text("result").notNull(),
}, t => [index("nutrition_history_idx").on(t.accountId, t.seq), index('nutrition_dated_start').on(t.accountId,sql`json_extract(${t.input}, '$.startDate')`)]);

export const activeFitnessInputs = sqliteView('active_fitness_inputs', {
  accountId: text('account_id').notNull(), input: text('input'),
}).as(sql`SELECT a.id AS account_id, CASE WHEN p.fitness_defaults IS NULL THEN
  (SELECT input FROM nutrition_snapshots n WHERE n.account_id=a.id ORDER BY seq DESC LIMIT 1)
  ELSE json_extract(p.fitness_defaults,'$.input') END AS input
  FROM auth_accounts a LEFT JOIN account_profiles p ON p.account_id=a.id`);

const owner=()=>text('account_id').notNull().references(()=>accounts.id,{onDelete:'cascade'});
export const mealHistory=sqliteTable('meal_history',{
  accountId:owner(),id:text('id').notNull(),title:text('title').notNull(),method:text('method').notNull(),mode:text('mode').notNull(),version:integer('version').notNull(),starred:integer('starred').notNull().default(0),createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.id]}),index('meal_history_order').on(t.accountId,t.createdAt,t.id)]);
export const mealVersions=sqliteTable('meal_versions',{
  accountId:text('account_id').notNull(),planId:text('plan_id').notNull(),version:integer('version').notNull(),snapshot:text('snapshot').notNull(),createdAt:text('created_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.planId,t.version]}),foreignKey({columns:[t.accountId,t.planId],foreignColumns:[mealHistory.accountId,mealHistory.id]}).onDelete('cascade'),index('meal_versions_insights_start').on(t.accountId,sql`json_extract(${t.snapshot}, '$.data.startDate')`)]);
export const weightRecords=sqliteTable('weight_records',{
  accountId:owner(),date:text('date').notNull(),value:real('value').notNull(),unit:text('unit',{enum:['kg','lb']}).notNull(),note:text('note').notNull().default(''),revision:text('revision').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.date]}),check('weight_bounds',sql`${t.value}>0 AND ${t.value}<=1500`),check('weight_unit',sql`${t.unit} IN ('kg','lb')`),check('weight_note',sql`length(${t.note})<=200`)]);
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

export const paymentOrders=sqliteTable('payment_orders',{
  id:text('id').primaryKey(),accountId:owner(),provider:text('provider').notNull(),productId:text('product_id').notNull(),amountMinor:integer('amount_minor').notNull(),currency:text('currency').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull(),transactionId:text('transaction_id'),updatedAt:integer('updated_at').notNull(),
},t=>[uniqueIndex('payment_provider_transaction').on(t.provider,t.transactionId),index('payment_account_orders').on(t.accountId,t.createdAt),check('payment_amount',sql`${t.amountMinor} > 0`),check('payment_state',sql`${t.status} in ('created','pending','paid','failed','cancelled','expired','refunded')`)]);
export const subscriptions=sqliteTable('subscriptions',{
  accountId:owner().primaryKey(),tier:text('tier').notNull(),status:text('status').notNull(),startsAt:integer('starts_at').notNull(),endsAt:integer('ends_at').notNull(),sourceOrderId:text('source_order_id'),updatedAt:integer('updated_at').notNull(),
},t=>[check('subscription_window',sql`${t.endsAt} > ${t.startsAt}`),check('subscription_state',sql`${t.status} in ('free','trialing','active','expired','cancelled')`)]);
export const paymentEvents=sqliteTable('payment_events',{
  provider:text('provider').notNull(),eventId:text('event_id').notNull(),orderId:text('order_id').notNull().references(()=>paymentOrders.id,{onDelete:'cascade'}),kind:text('kind').notNull(),createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.provider,t.eventId]}),index('payment_order_events').on(t.orderId)]);

// One row per admitted outbound attempt. No location, query, provider payload or raw identity.
export const mapApiUsage = sqliteTable('map_api_usage', {
  id: text('id').primaryKey(), requestId: text('request_id').notNull().unique(),
  provider: text('provider').notNull(), apiMethod: text('api_method').notNull(), sku: text('sku').notNull(),
  day: text('day').notNull(), month: text('month').notNull(), minute: integer('minute').notNull(),
  principal: text('principal').notNull(), guestNetwork: text('guest_network'),
  startedAt: integer('started_at').notNull(), completedAt: integer('completed_at'), leaseUntil: integer('lease_until').notNull(),
  status: text('status').notNull(), billingStatus: text('billing_status').notNull(),
  latencyMs: integer('latency_ms'), requestCount: integer('request_count').notNull(),
  estimatedCostMicros: integer('estimated_cost_micros').notNull(), currency: text('currency').notNull(),
  pricingVersion: text('pricing_version').notNull(), errorCode: text('error_code'),
}, t => [
  index('map_usage_day_method').on(t.day, t.apiMethod), index('map_usage_minute').on(t.minute),
  index('map_usage_principal').on(t.principal, t.day), index('map_usage_network').on(t.guestNetwork, t.day),
  check('map_usage_state', sql`(${t.billingStatus} = 'reserved' AND ${t.status} = 'pending' AND ${t.requestCount} = 0) OR (${t.billingStatus} = 'released' AND ${t.status} = 'unsent' AND ${t.requestCount} = 0) OR (${t.billingStatus} = 'exposed' AND ${t.status} IN ('unknown','ok','failed') AND ${t.requestCount} = 1)`),
]);

export const dietaryLogs=sqliteTable('dietary_logs',{
  accountId:owner(),id:text('id').notNull(),logDate:text('log_date').notNull(),meal:text('meal').notNull(),
  version:integer('version').notNull(),payload:text('payload').notNull(),
  result:text('result').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[
  primaryKey({columns:[t.accountId,t.id]}),
  uniqueIndex('dietary_logs_main_slot').on(t.accountId,t.logDate,t.meal).where(sql`${t.meal} <> '加餐'`),
  index('dietary_logs_by_date').on(t.accountId,t.logDate),
]);

// Retain only spent request IDs, never deleted nutrition or meal data.
export const dietaryLogTombstones=sqliteTable('dietary_log_tombstones',{
  accountId:owner(),id:text('id').notNull(),
},t=>[primaryKey({columns:[t.accountId,t.id]})]);

// Immutable version partitions; readers join the singleton pointer, never staging rows.
export const procurementDatasets = sqliteTable('procurement_datasets', {
  version: text('version').primaryKey(),
  importedAt: text('imported_at').notNull(),
  report: text('report').notNull(),
});
export const procurementActive = sqliteTable('procurement_active', {
  source: text('source').primaryKey(),
  datasetVersion: text('dataset_version').notNull().references(() => procurementDatasets.version),
});
export const procurementPremises = sqliteTable('procurement_premises', {
  datasetVersion: text('dataset_version').notNull().references(() => procurementDatasets.version),
  source: text('source').notNull(), countryCode: text('country_code').notNull(),
  sourcePremiseCode: integer('source_premise_code').notNull(),
  rawFields: text('raw_fields').notNull(), name: text('name').notNull(), normalizedName: text('normalized_name').notNull(),
  brandId: text('brand_id'), address: text('address'), rawPremiseType: text('raw_premise_type').notNull(),
  normalizedCategory: text('normalized_category').notNull(), eligible: integer('eligible').notNull(),
  state: text('state'), district: text('district'), postcode: text('postcode'), qualityFlags: text('quality_flags').notNull(),
}, t => [
  primaryKey({columns: [t.datasetVersion, t.source, t.countryCode, t.sourcePremiseCode]}),
  index('idx_premise_region').on(t.datasetVersion, t.countryCode, t.state, t.district),
  index('idx_premise_brand').on(t.datasetVersion, t.countryCode, t.brandId),
  index('idx_premise_category').on(t.datasetVersion, t.countryCode, t.normalizedCategory),
]);

// One row per admitted computation. No biometrics, ingredients, prompts, or AI billing data.
export const weeklyUsage=sqliteTable('weekly_compute_usage',{
  accountId:owner(),requestId:text('request_id').notNull(),slotCount:integer('slot_count').notNull(),
  startedAt:integer('started_at').notNull(),leaseUntil:integer('lease_until').notNull(),
  finishedAt:integer('finished_at'),status:text('status').notNull(),
  reportDigest:text('report_digest'),
  usagePool:text('usage_pool').notNull().default('plus'),
  timeoutReason:text('timeout_reason'),
},t=>[primaryKey({columns:[t.accountId,t.requestId]}),index('weekly_account_time').on(t.accountId,t.startedAt),
  index('weekly_account_receipt').on(t.accountId,t.reportDigest),
  index('weekly_attempt_time').on(t.startedAt),index('weekly_pool_attempt_time').on(t.usagePool,t.startedAt),
  index('weekly_live_leases').on(t.status,t.leaseUntil),check('weekly_slot_count',sql`${t.slotCount} BETWEEN 7 AND 21`),
  check('weekly_compute_state',sql`(${t.finishedAt} IS NULL AND ${t.status}='running') OR (${t.finishedAt} IS NOT NULL AND ${t.status} IN ('ok','failed','cancelled','timeout'))`)]);

// Grants never mutate paid subscriptions or elevate the user/admin role.
export const capabilityGrants=sqliteTable('account_capability_grants',{
  accountId:owner(), capability:text('capability').notNull(), startsAt:integer('starts_at').notNull(),
  expiresAt:integer('expires_at'), revokedAt:integer('revoked_at'),
},t=>[primaryKey({columns:[t.accountId,t.capability]}),
  check('grant_kind',sql`${t.capability} IN ('developer_access','plus_testing_access')`),
  check('grant_window',sql`${t.expiresAt} IS NULL OR ${t.expiresAt}>${t.startsAt}`)]);

// Sanitized operational identifiers, not foreign keys: an account erasure must not erase its audit trail.
export const adminAuditLogs=sqliteTable('admin_audit_logs',{
  id:text('id').primaryKey(),actorRef:text('actor_ref').notNull(),action:text('action').notNull(),
  targetRef:text('target_ref').notNull(),reason:text('reason').notNull(),beforeState:text('before_state').notNull(),
  afterState:text('after_state').notNull(),createdAt:integer('created_at').notNull(),
},t=>[index('admin_audit_by_time').on(t.createdAt,t.id)]);
