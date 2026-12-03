import {DEVELOPER_ACTIVE_SQL,PLUS_TEST_ACTIVE_SQL,effectiveCapabilities} from './authorization.ts';
import type {getDeveloperPoolPolicy} from './ai-pool-policy';

export const PLAN_LIMITS={free:{daily:3,monthly:10,concurrent:1},plus:{daily:20,monthly:100,concurrent:3}} as const;
export type Tier=keyof typeof PLAN_LIMITS;
export const NOW_MS_SQL="CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
// Commercial truth: a subscription supersedes the legacy/manual grant, even after expiration/refund.
export const EFFECTIVE_TIER_SQL=`COALESCE((SELECT CASE WHEN s.tier='plus' AND s.status IN ('active','trialing') AND s.starts_at<=${NOW_MS_SQL} AND s.ends_at>${NOW_MS_SQL} THEN 'plus' ELSE 'free' END FROM subscriptions s WHERE s.account_id=a.id),CASE WHEN a.membership='plus' THEN 'plus' ELSE 'free' END)`;
const paidPlus=`(${EFFECTIVE_TIER_SQL}='plus' AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.account_id=a.id AND s.source_order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM payment_orders o WHERE o.id=s.source_order_id AND o.account_id=a.id AND o.status='paid')))`;
// For Plus-only product gates, not AI quota tier or billing. Alias the verified owner as `a`.
export const EFFECTIVE_PLUS_SQL=`(${paidPlus} OR ${PLUS_TEST_ACTIVE_SQL})`;

type PoolPolicy=ReturnType<typeof getDeveloperPoolPolicy>;
export async function membershipView(db:D1Database,id:string,pool:PoolPolicy){
  const row=await db.prepare(`WITH owner AS MATERIALIZED (SELECT a.id,a.role,${EFFECTIVE_TIER_SQL} tier,${DEVELOPER_ACTIVE_SQL} dev,${PLUS_TEST_ACTIVE_SQL} test,${EFFECTIVE_PLUS_SQL} plus,
    s.status state,s.starts_at starts,s.ends_at ends,${NOW_MS_SQL} now,
    (SELECT min(moment) FROM (SELECT starts_at moment FROM account_capability_grants WHERE account_id=a.id AND revoked_at IS NULL UNION ALL SELECT expires_at FROM account_capability_grants WHERE account_id=a.id AND revoked_at IS NULL) WHERE moment>${NOW_MS_SQL}) transition
    FROM auth_accounts a LEFT JOIN subscriptions s ON s.account_id=a.id WHERE a.id=?),
    counts AS (SELECT u.usage_pool, COUNT(*) FILTER(WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') AND u.billing_status='charged') used,
      COUNT(*) FILTER(WHERE u.day=date('now','+8 hours') AND u.billing_status='charged') dayUsed,
      COUNT(*) FILTER(WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') AND u.billing_status='reserved' AND u.lease_until>owner.now) reserved,
      COUNT(*) FILTER(WHERE u.day=date('now','+8 hours') AND u.billing_status='reserved' AND u.lease_until>owner.now) dayReserved,
      COUNT(*) FILTER(WHERE u.billing_status='reserved' AND u.lease_until>owner.now) concurrent,
      min(u.lease_until) FILTER(WHERE u.billing_status='reserved' AND u.lease_until>owner.now) lease
      FROM owner JOIN ai_usage u ON u.account_id=owner.id WHERE u.quota_period=strftime('%Y-%m','now','+8 hours') OR u.day=date('now','+8 hours') OR (u.billing_status='reserved' AND u.lease_until>owner.now) GROUP BY u.usage_pool)
    SELECT o.*,coalesce(c.used,0) commercialUsed,coalesce(c.reserved,0) commercialReserved,
      coalesce(p.used,0) used,coalesce(p.dayUsed,0) dayUsed,coalesce(p.reserved,0) reserved,coalesce(p.dayReserved,0) dayReserved,(SELECT coalesce(sum(concurrent),0) FROM counts) concurrent,(SELECT min(lease) FROM counts) lease,
      (SELECT count(*) FROM ai_usage WHERE day=date('now','+8 hours') AND usage_pool=CASE WHEN o.dev THEN 'developer' ELSE 'consumer' END) poolRequests
    FROM owner o LEFT JOIN counts c ON c.usage_pool='consumer' LEFT JOIN counts p ON p.usage_pool=CASE WHEN o.dev THEN 'developer' ELSE 'consumer' END`).bind(id).first<{
    role:'user'|'admin';tier:Tier;state:string|null;starts:number|null;ends:number|null;dev:number;test:number;plus:number;now:number;transition:number|null;lease:number|null;commercialUsed:number;commercialReserved:number;used:number;reserved:number;dayUsed:number;dayReserved:number;concurrent:number;poolRequests:number}>();
  if(!row)throw new Error('Membership unavailable');
  const china=new Date(row.now+8*3600_000),iso=(n:number)=>new Date(n).toISOString();
  const dayReset=Date.UTC(china.getUTCFullYear(),china.getUTCMonth(),china.getUTCDate()+1)-8*3600_000;
  const resetAt=iso(Date.UTC(china.getUTCFullYear(),china.getUTCMonth()+1,1)-8*3600_000);
  const refreshAt=iso(Math.min(dayReset,...[row.transition,row.starts,row.ends,row.lease].filter((n):n is number=>n!==null&&n>row.now)));
  const limits=PLAN_LIMITS[row.tier],dev=!!row.dev;
  const status=row.state==='cancelled'?'cancelled':row.ends!==null&&row.ends<=row.now?'expired':row.state==='expired'?'expired':row.tier==='plus'?(row.state==='trialing'?'trialing':'active'):'free';
  const period=(used:number,reserved:number,limit:number,resetAt:string)=>({used,reserved,limit:dev?null:limit,remaining:dev?null:Math.max(0,limit-used-reserved),resetAt});
  return {tier:row.tier,status,validUntil:row.ends===null?null:iso(row.ends),source:row.state!==null?'subscription':row.tier==='plus'?'grant':'default',
    role:row.role,isDeveloper:dev,capabilities:effectiveCapabilities(row.role,dev,!!row.test),plusFeaturesEnabled:!!row.plus,plusFeatureSource:dev?'developer_grant':row.test?'test_grant':row.plus?'commercial':'none',refreshAt,
    ai:{mode:dev?'developer':'consumer',unlimited:dev,poolState:dev&&!pool.enabled?'disabled':row.poolRequests>=(dev?pool.daily:pool.consumer)?'exhausted':'enabled',
      daily:period(row.dayUsed,row.dayReserved,limits.daily,iso(dayReset)),monthly:period(row.used,row.reserved,limits.monthly,resetAt),concurrent:{used:row.concurrent,limit:dev?pool.concurrent:limits.concurrent}},
    quota:{used:row.commercialUsed,reserved:row.commercialReserved,remaining:Math.max(0,limits.monthly-row.commercialUsed-row.commercialReserved),monthly:limits.monthly,daily:limits.daily,resetAt},
    plans: (['free','plus'] as const).map(tier=>({tier,name:tier==='plus'?'Plus':'Free',monthly:PLAN_LIMITS[tier].monthly,daily:PLAN_LIMITS[tier].daily,priceMinor:null})),purchaseAvailable:false};
}
