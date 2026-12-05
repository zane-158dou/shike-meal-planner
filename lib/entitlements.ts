import { PLAN_TOKEN_LIMITS } from './ai-usage.ts';
import {DEVELOPER_ACTIVE_SQL,PLUS_TEST_ACTIVE_SQL,effectiveCapabilities} from './authorization.ts';
import type {getDeveloperPoolPolicy} from './ai-pool-policy';

export const PLAN_LIMITS={free:{daily:3,monthly:10,concurrent:1},plus:{daily:20,monthly:100,concurrent:3}} as const;
export type Tier=keyof typeof PLAN_LIMITS;
export const NOW_MS_SQL="CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
// Commercial truth: a subscription supersedes the legacy/manual grant, even after expiration/refund.
export const EFFECTIVE_TIER_SQL=`COALESCE((SELECT CASE WHEN s.tier='plus' AND s.status IN ('active','trialing') AND s.starts_at<=${NOW_MS_SQL} AND s.ends_at>${NOW_MS_SQL}
  AND (s.source_order_id IS NULL OR EXISTS (SELECT 1 FROM payment_orders o WHERE o.id=s.source_order_id AND o.account_id=a.id AND o.status='paid'))
  THEN 'plus' ELSE 'free' END FROM subscriptions s WHERE s.account_id=a.id),CASE WHEN a.membership='plus' THEN 'plus' ELSE 'free' END)`;
// For Plus-only product gates, not AI quota tier or billing. Alias the verified owner as `a`.
export const EFFECTIVE_PLUS_SQL=`(${EFFECTIVE_TIER_SQL}='plus' OR ${PLUS_TEST_ACTIVE_SQL})`;

type PoolPolicy=ReturnType<typeof getDeveloperPoolPolicy>;
const quotaDay = "date('now','+8 hours')";
const reportedTokens = 'COALESCE(u.total_tokens, u.input_tokens + u.output_tokens)';
const settledOrExpired = "(u.billing_status!='reserved' OR coalesce(u.lease_until,0)<=owner.now)";
function budgetBlocked(limit:number|null, rate:number|null, count:number, known:number, exposure:number){
  // Every managed planner request reserves at least its output allowance in combined tokens.
  return limit !== null && (rate === null || count !== known || exposure > limit - rate * PLAN_TOKEN_LIMITS.output);
}
export async function membershipView(db:D1Database,id:string,pool:PoolPolicy){
  const row=await db.prepare(`WITH owner AS MATERIALIZED (SELECT a.id,a.role,${EFFECTIVE_TIER_SQL} tier,${DEVELOPER_ACTIVE_SQL} dev,${PLUS_TEST_ACTIVE_SQL} test,${EFFECTIVE_PLUS_SQL} plus,
    s.status state,s.starts_at starts,s.ends_at ends,${NOW_MS_SQL} now,
    (SELECT expires_at FROM account_capability_grants WHERE account_id=a.id AND capability='developer_access') grantExpiry,
    (SELECT min(moment) FROM (SELECT starts_at moment FROM account_capability_grants WHERE account_id=a.id AND revoked_at IS NULL UNION ALL SELECT expires_at FROM account_capability_grants WHERE account_id=a.id AND revoked_at IS NULL) WHERE moment>${NOW_MS_SQL}) transition
    FROM auth_accounts a LEFT JOIN subscriptions s ON s.account_id=a.id WHERE a.id=?),
    counts AS (SELECT u.usage_pool, COUNT(*) FILTER(WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') AND u.billing_status='charged') used,
      COUNT(*) FILTER(WHERE u.day=date('now','+8 hours') AND u.billing_status='charged') dayUsed,
      COUNT(*) FILTER(WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') AND u.billing_status='reserved' AND u.lease_until>owner.now) reserved,
      COUNT(*) FILTER(WHERE u.day=date('now','+8 hours') AND u.billing_status='reserved' AND u.lease_until>owner.now) dayReserved,
      COUNT(*) FILTER(WHERE u.billing_status='reserved' AND u.lease_until>owner.now) concurrent,
      COUNT(*) FILTER(WHERE u.day=${quotaDay}) attempts,
      SUM(${reportedTokens}) FILTER(WHERE u.day=${quotaDay}) knownTokens,
      COUNT(*) FILTER(WHERE u.day=${quotaDay} AND ${settledOrExpired} AND ${reportedTokens} IS NULL) unknownTokens,
      min(u.lease_until) FILTER(WHERE u.billing_status='reserved' AND u.lease_until>owner.now) lease
      FROM owner JOIN ai_usage u ON u.account_id=owner.id WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') OR u.day=date('now','+8 hours') OR (u.billing_status='reserved' AND u.lease_until>owner.now) GROUP BY u.usage_pool),
    pool AS (SELECT COUNT(*) globalRequests,COUNT(u.reserved_cost_e8) globalKnown,coalesce(SUM(u.reserved_cost_e8),0) globalExposure,
      COUNT(*) FILTER (WHERE u.usage_pool='developer') devRequests,
      COUNT(u.reserved_cost_e8) FILTER (WHERE u.usage_pool='developer') devKnown,
      coalesce(SUM(u.reserved_cost_e8) FILTER (WHERE u.usage_pool='developer'),0) devExposure
      FROM owner JOIN ai_usage u ON owner.dev=1 AND u.day=${quotaDay})
    SELECT o.*,coalesce(c.used,0) commercialUsed,coalesce(c.reserved,0) commercialReserved,
      coalesce(p.used,0) used,coalesce(p.dayUsed,0) dayUsed,coalesce(p.reserved,0) reserved,coalesce(p.dayReserved,0) dayReserved,(SELECT coalesce(sum(concurrent),0) FROM counts) concurrent,(SELECT min(lease) FROM counts) lease,
      coalesce(p.attempts,0) attempts,p.knownTokens,coalesce(p.unknownTokens,0) unknownTokens,
      f.status failureStatus, f.provider failureProvider,
      CASE WHEN o.dev THEN pool.devRequests ELSE (SELECT count(*) + max(0, (CASE o.tier WHEN 'plus' THEN ? ELSE ? END) -
        count(*) FILTER(WHERE subscription_tier=(CASE o.tier WHEN 'plus' THEN 'free' ELSE 'plus' END))) FROM ai_usage WHERE day=${quotaDay} AND usage_pool='consumer') END poolRequests,
      pool.*
    FROM owner o CROSS JOIN pool LEFT JOIN counts c ON c.usage_pool='consumer' LEFT JOIN counts p ON p.usage_pool=CASE WHEN o.dev THEN 'developer' ELSE 'consumer' END
    LEFT JOIN ai_usage f ON f.id=(SELECT u.id FROM ai_usage u WHERE o.dev=1 AND u.account_id=o.id AND u.usage_pool='developer'
      AND u.billing_status='released' AND u.status NOT IN ('ok','pending') ORDER BY u.started_at DESC,u.rowid DESC LIMIT 1)`).bind(id,pool.freeReserve,pool.plusReserve).first<{
    failureStatus:string|null;failureProvider:string|null;
    role:'user'|'admin';tier:Tier;state:string|null;starts:number|null;ends:number|null;grantExpiry:number|null;dev:number;test:number;plus:number;now:number;transition:number|null;lease:number|null;commercialUsed:number;commercialReserved:number;used:number;reserved:number;dayUsed:number;dayReserved:number;concurrent:number;poolRequests:number; attempts:number;knownTokens:number|null;unknownTokens:number;
    globalRequests:number;globalKnown:number;globalExposure:number;devRequests:number;devKnown:number;devExposure:number}>();
  if(!row)throw new Error('Membership unavailable');
  const china=new Date(row.now+8*3600_000),iso=(n:number)=>new Date(n).toISOString();
  const dayReset=Date.UTC(china.getUTCFullYear(),china.getUTCMonth(),china.getUTCDate()+1)-8*3600_000;
  const resetAt=iso(Date.UTC(china.getUTCFullYear(),china.getUTCMonth()+1,1)-8*3600_000);
  const refreshAt=iso(Math.min(dayReset,...[row.transition,row.starts,row.ends,row.lease].filter((n):n is number=>n!==null&&n>row.now)));
  const limits=PLAN_LIMITS[row.tier],dev=!!row.dev;
  const status=row.state==='cancelled'?'cancelled':row.ends!==null&&row.ends<=row.now?'expired':row.state==='expired'?'expired':row.tier==='plus'?(row.state==='trialing'?'trialing':'active'):'free';
  const period=(used:number,reserved:number,limit:number,resetAt:string)=>({used,reserved,limit:dev?null:limit,remaining:dev?null:Math.max(0,limit-used-reserved),resetAt});
  const developer = dev ? {
    expiresAt: row.grantExpiry === null ? null : iso(row.grantExpiry),
    lastFailure: row.failureStatus === null ? null : {
      provider: row.failureProvider==='deepseek'||row.failureProvider==='qwen' ? row.failureProvider : null,
      reason: failureCategory(row.failureStatus),
    },
    todayAttempts: row.attempts, knownTokens: row.knownTokens, unknownTokenAttempts: row.unknownTokens,
    dailySharedLimit: pool.daily, remainingShared: Math.max(0, pool.daily-row.devRequests),
    limitReason: !pool.enabled ? 'pool_disabled' : row.concurrent>=pool.concurrent ? 'concurrent' :
      row.devRequests>=pool.daily ? 'shared_limit' : row.globalRequests>=pool.global ? 'global_limit' :
      budgetBlocked(pool.budget,pool.rate,row.globalRequests,row.globalKnown,row.globalExposure) ||
      budgetBlocked(pool.developerBudget,pool.rate,row.devRequests,row.devKnown,row.devExposure) ? 'cost_budget' : null,
  } as const : null;
  return {tier:row.tier,status,validUntil:row.ends===null?null:iso(row.ends),source:row.state!==null?'subscription':row.tier==='plus'?'grant':'default',
    role:row.role,isDeveloper:dev,capabilities:effectiveCapabilities(row.role,dev,!!row.test),plusFeaturesEnabled:!!row.plus,plusFeatureSource:dev?'developer_grant':row.test?'test_grant':row.plus?'commercial':'none',refreshAt,
    ai:{mode:dev?'developer':'consumer',unlimited:dev,developer,poolState:dev&&!pool.enabled?'disabled':row.poolRequests>=(dev?pool.daily:pool.consumer)?'exhausted':'enabled',
      daily:period(row.dayUsed,row.dayReserved,limits.daily,iso(dayReset)),monthly:period(row.used,row.reserved,limits.monthly,resetAt),concurrent:{used:row.concurrent,limit:dev?pool.concurrent:limits.concurrent}},
    quota:{used:row.commercialUsed,reserved:row.commercialReserved,remaining:Math.max(0,limits.monthly-row.commercialUsed-row.commercialReserved),monthly:limits.monthly,daily:limits.daily,resetAt},
    plans: (['free','plus'] as const).map(tier=>({tier,name:tier==='plus'?'Plus':'Free',monthly:PLAN_LIMITS[tier].monthly,daily:PLAN_LIMITS[tier].daily,priceMinor:null})),purchaseAvailable:false};
}

// Never expose arbitrary ledger status strings (including legacy values) to the browser.
function failureCategory(code:string){
  switch(code){
    case 'AI_PROVIDER_BALANCE_INSUFFICIENT':return 'balance';
    case 'AI_PROVIDER_QUOTA_EXHAUSTED':return 'provider_quota';
    case 'AI_PROVIDER_AUTH_ERROR':return 'authentication';
    case 'AI_PROVIDER_RATE_LIMIT':return 'rate_limit';
    case 'AI_PROVIDER_TIMEOUT':return 'timeout';
    case 'UPSTREAM_ERROR':case 'UPSTREAM_UNAVAILABLE':case 'UPSTREAM_REDIRECT':return 'upstream';
    case 'UPSTREAM_INVALID_JSON':case 'AI_INVALID_JSON':case 'AI_OUTPUT_TRUNCATED':case 'AI_EMPTY_RESPONSE':case 'AI_INVALID_PLAN':case 'AI_CONSTRAINT_MISMATCH':return 'invalid_response';
    case 'AI_RESERVATION_LOST':return 'lease_expired';
    default:return 'unknown';
  }
}
