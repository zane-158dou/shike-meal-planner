// Product allowances, NOT provider token prices. Keep existing local/profile/memory features on both plans.
export const PLAN_LIMITS={free:{daily:3,monthly:10,concurrent:1},plus:{daily:20,monthly:100,concurrent:3}} as const;
export type Tier=keyof typeof PLAN_LIMITS;
export const NOW_MS_SQL="CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)";
// Embed only this static fragment in statements whose verified account row is aliased `a`.
// If a subscription exists it supersedes the legacy/manual grant, including after expiration/refund.
export const EFFECTIVE_TIER_SQL=`COALESCE((SELECT CASE WHEN s.tier='plus' AND s.status IN ('active','trialing') AND s.starts_at<=${NOW_MS_SQL} AND s.ends_at>${NOW_MS_SQL} THEN 'plus' ELSE 'free' END FROM subscriptions s WHERE s.account_id=a.id),CASE WHEN a.membership='plus' THEN 'plus' ELSE 'free' END)`;

export async function membershipView(db:D1Database,id:string){
  const clock=new Date(),china=new Date(clock.getTime()+8*3600_000),period=china.toISOString().slice(0,7);
  const resetAt=new Date(Date.UTC(china.getUTCFullYear(),china.getUTCMonth()+1,1)-8*3600_000).toISOString();
  type Row={tier:Tier;state:string|null;starts:number|null;ends:number|null;used:number;reserved:number};
  const row=await db.prepare(`SELECT ${EFFECTIVE_TIER_SQL} AS tier,s.status AS state,s.starts_at AS starts,s.ends_at AS ends,
    (SELECT COUNT(*) FROM ai_usage WHERE account_id=a.id AND quota_period=? AND billing_status='charged') AS used,
    (SELECT COUNT(*) FROM ai_usage WHERE account_id=a.id AND quota_period=? AND billing_status='reserved' AND lease_until>?) AS reserved
    FROM auth_accounts a LEFT JOIN subscriptions s ON s.account_id=a.id WHERE a.id=?`).bind(period,period,clock.getTime(),id).first<Row>();
  if(!row)throw new Error('Membership unavailable');
  const limits=PLAN_LIMITS[row.tier];
  const status=row.state==='cancelled'?'cancelled':row.ends!==null&&row.ends<=clock.getTime()?'expired':row.state==='expired'?'expired':row.tier==='plus'?(row.state==='trialing'?'trialing':'active'):'free';
  return {tier:row.tier,status,validUntil:row.ends===null?null:new Date(row.ends).toISOString(),source:row.state!==null?'subscription':row.tier==='plus'?'grant':'default',
    quota:{used:row.used,reserved:row.reserved,remaining:Math.max(0,limits.monthly-row.used-row.reserved),monthly:limits.monthly,daily:limits.daily,resetAt},
    plans: (['free','plus'] as const).map(tier=>({tier,name:tier==='plus'?'Plus':'Free',monthly:PLAN_LIMITS[tier].monthly,daily:PLAN_LIMITS[tier].daily,priceMinor:null})),purchaseAvailable:false};
}
