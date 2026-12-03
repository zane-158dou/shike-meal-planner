import { EFFECTIVE_TIER_SQL, NOW_MS_SQL } from './entitlements';
import { ApiError } from './server-helpers';

export const weeklyLimits = { perHour: 6, perDay: 24, concurrent: 1, globalConcurrent: 8, leaseMs: 30_000 } as const;
export const plusRequired = () => new ApiError('七天联合营养优化为 Plus 专属功能。',403,'PLUS_REQUIRED');
export const weeklyUnavailable = () => new ApiError('高级优化服务暂不可用，请稍后重试。',503,'WEEKLY_UNAVAILABLE');
// A linked paid order must still belong to this account and be paid; never resurrect an old grant.
const eligible = `${EFFECTIVE_TIER_SQL}='plus' AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.account_id=a.id AND (s.status<>'active' OR (s.source_order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM payment_orders o WHERE o.id=s.source_order_id AND o.account_id=a.id AND o.status='paid'))))`;
export type WeeklyOutcome = 'ok'|'failed'|'timeout'|'cancelled';

export async function reserveWeekly(db:D1Database, account:string, requestId:string, slots:number) {
  try {
    // The conditional INSERT is the admission decision. No check-then-write race, even across isolates.
    const r=await db.prepare(`INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status)
      SELECT a.id,?,?,${NOW_MS_SQL},${NOW_MS_SQL}+?,'running' FROM auth_accounts a
      WHERE a.id=? AND ${eligible}
      AND (SELECT count(*) FROM weekly_compute_usage WHERE account_id=a.id AND started_at>${NOW_MS_SQL}-3600000)<?
      AND (SELECT count(*) FROM weekly_compute_usage WHERE account_id=a.id AND started_at>${NOW_MS_SQL}-86400000)<?
      AND NOT EXISTS(SELECT 1 FROM weekly_compute_usage WHERE account_id=a.id AND status='running' AND lease_until>${NOW_MS_SQL})
      AND (SELECT count(*) FROM weekly_compute_usage WHERE status='running' AND lease_until>${NOW_MS_SQL})<?
      ON CONFLICT(account_id,request_id) DO NOTHING`).bind(requestId,slots,weeklyLimits.leaseMs,account,weeklyLimits.perHour,weeklyLimits.perDay,weeklyLimits.globalConcurrent).run();
    if(!r.success)throw weeklyUnavailable();
    if(r.meta.changes===1)return;
    if(r.meta.changes!==0)throw weeklyUnavailable();
    if(!await db.prepare(`SELECT 1 FROM auth_accounts a WHERE a.id=? AND ${eligible}`).bind(account).first())throw plusRequired();
    if(await db.prepare('SELECT 1 FROM weekly_compute_usage WHERE account_id=? AND request_id=?').bind(account,requestId).first())throw new ApiError('该请求已经提交，请勿重复计算。',409,'WEEKLY_DUPLICATE');
    throw new ApiError('高级优化已达频率或并发上限，请稍后重试。',429,'WEEKLY_LIMIT');
  } catch(e) {throw e instanceof ApiError?e:weeklyUnavailable();}
}
export async function finishWeekly(db:D1Database,account:string,requestId:string,status:WeeklyOutcome,digest:string|null) {
  try {
    const r=await db.prepare(`UPDATE weekly_compute_usage SET status=?,report_digest=?,finished_at=${NOW_MS_SQL}
      WHERE account_id=? AND request_id=? AND status='running'`).bind(status,status==='ok'?digest:null,account,requestId).run();
    if(!r.success||r.meta.changes!==1)throw weeklyUnavailable();
  }catch{throw weeklyUnavailable();}
}
