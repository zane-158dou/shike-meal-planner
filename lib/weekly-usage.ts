import { EFFECTIVE_PLUS_SQL as eligible, NOW_MS_SQL as now } from './entitlements';
import { DEVELOPER_ACTIVE_SQL as dev } from './authorization';
import { ApiError } from './server-helpers';
import { weeklyPolicy } from './weekly-policy';

export const plusRequired = () => new ApiError('七天联合营养优化为 Plus 专属功能。',403,'PLUS_REQUIRED');
export const weeklyUnavailable = () => new ApiError('高级优化服务暂不可用，请稍后重试。',503,'WEEKLY_UNAVAILABLE');
export async function requireWeeklyPlus(db:D1Database,id:string){
  if(!await db.prepare(`SELECT 1 FROM auth_accounts a WHERE a.id=? AND ${eligible}`).bind(id).first())throw plusRequired();
}
export type WeeklyOutcome = 'ok'|'failed'|'timeout'|'cancelled';
const messages={
  DUPLICATE:'该请求已经提交，请勿重复计算。', POOL_DISABLED:'当前优化池已暂停，参数仍可预览。',
  ACCOUNT_CONCURRENT:'已达账号并发上限', GLOBAL_CONCURRENT:'全站优化任务繁忙。', POOL_CONCURRENT:'当前优化池任务繁忙。',
  HOUR:'已达滚动一小时优化上限', DAY:'已达滚动 24 小时优化上限',
  ACCOUNT_ATTEMPTS:'账号已达 24 小时尝试上限。', POOL_ATTEMPTS:'当前优化池已达 24 小时尝试上限。', GLOBAL_ATTEMPTS:'全站已达 24 小时尝试上限。',
};
type Reason=keyof typeof messages;
export class WeeklyLimitError extends ApiError {
  retryAfter:number|null;
  constructor(reason:Reason, retry:number|null, limit?:number){
    super(messages[reason]+(limit===undefined?'':`（${limit} ${reason==='ACCOUNT_CONCURRENT'?'个任务':'次'}）。`),reason==='DUPLICATE'?409:reason==='POOL_DISABLED'?503:429,'WEEKLY_'+reason);
    this.retryAfter=retry;
  }
}
const cleanup=(db:D1Database)=>db.prepare(`UPDATE weekly_compute_usage SET status='timeout',timeout_reason='lease_expired',finished_at=lease_until,report_digest=NULL WHERE status='running' AND lease_until<=${now}`).bind();
export async function reserveWeekly(db:D1Database,account:string,requestId:string,slots:number){
  try {
    const p=await weeklyPolicy();
    const day=86400000,hour=3600000;
    const personal="u.account_id=o.id",pool="u.usage_pool=o.pool",live="u.status='running' AND u.lease_until>o.clock";
    const charged=`${personal} AND u.usage_pool='plus' AND (u.status='ok' OR (${live}))`;
    // Nth newest admitted start determines exactly when a rolling window has room,
    // including when an operator has lowered its limit below existing usage.
    const reset=(where:string,n:number,window:number)=>`coalesce((SELECT u.started_at+${window} FROM weekly_compute_usage u WHERE ${where} AND u.started_at>o.clock-${window} ORDER BY u.started_at DESC LIMIT 1 OFFSET ${n-1}),0)`;
    const count=(where:string)=>`(SELECT count(*) FROM weekly_compute_usage u WHERE ${live} AND ${where})`;
    const choose=(developer:number,plus:number)=>`(CASE WHEN isDev THEN ${developer} ELSE ${plus} END)`;
    const cte=`WITH owner AS MATERIALIZED (SELECT a.id,${now} clock,${eligible} allowed,${dev} isDev,CASE WHEN ${dev} THEN 'developer' ELSE 'plus' END pool FROM auth_accounts a WHERE a.id=?1),
      stats AS MATERIALIZED (SELECT o.*, EXISTS(SELECT 1 FROM weekly_compute_usage WHERE account_id=o.id AND request_id=?2) duplicate,
      ${count(personal)} ownLive,${count(pool)} poolLive,${count('1')} globalLive,
      CASE WHEN isDev THEN 0 ELSE ${reset(charged,p.PLUS_HOURLY_LIMIT,hour)} END hourly,
      CASE WHEN isDev THEN 0 ELSE ${reset(charged,p.PLUS_DAILY_LIMIT,day)} END daily,
      ${reset(personal,p.ACCOUNT_HARD_ATTEMPTS_24H,day)} ownHard,
      CASE WHEN isDev THEN ${reset(pool,p.DEVELOPER_POOL_HARD_ATTEMPTS_24H,day)} ELSE ${reset(pool,p.PLUS_POOL_HARD_ATTEMPTS_24H,day)} END poolHard,
      ${reset('1',p.GLOBAL_HARD_ATTEMPTS_24H,day)} globalHard FROM owner o),
      decision AS (SELECT *,CASE WHEN NOT allowed THEN 'FREE' WHEN duplicate THEN 'DUPLICATE'
      WHEN NOT ${choose(+p.DEVELOPER_POOL_ENABLED,+p.PLUS_POOL_ENABLED)} THEN 'POOL_DISABLED'
      WHEN ownLive>=${choose(p.DEVELOPER_ACCOUNT_CONCURRENT,p.PLUS_ACCOUNT_CONCURRENT)} THEN 'ACCOUNT_CONCURRENT' WHEN globalLive>=${p.GLOBAL_CONCURRENT} THEN 'GLOBAL_CONCURRENT'
      WHEN poolLive>=${choose(p.DEVELOPER_POOL_CONCURRENT,p.PLUS_POOL_CONCURRENT)} THEN 'POOL_CONCURRENT'
      WHEN ownHard>clock THEN 'ACCOUNT_ATTEMPTS' WHEN poolHard>clock THEN 'POOL_ATTEMPTS' WHEN globalHard>clock THEN 'GLOBAL_ATTEMPTS'
      WHEN daily>clock THEN 'DAY' WHEN hourly>clock THEN 'HOUR' END reason FROM stats)`;
    const insert=db.prepare(`INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status,usage_pool) ${cte}
      SELECT id,?2,?3,clock,clock+${p.LEASE_MS},'running',pool FROM decision WHERE reason IS NULL ON CONFLICT(account_id,request_id) DO NOTHING`).bind(account,requestId,slots);
    const [expired,admitted]=await db.batch([cleanup(db),insert]);
    if(!expired.success||!admitted.success)throw weeklyUnavailable();
    if(admitted.meta.changes===1)return;
    // Diagnostic read cannot grant admission. Avoid invented cooldowns for leases,
    // switches or races. Only advertise time for a known rolling-window blocker.
    const d=await db.prepare(`${cte} SELECT reason,isDev,ownLive,max(daily,hourly)>clock productBlocked,max(ownHard,poolHard,globalHard,daily,hourly)-clock delay FROM decision`).bind(account,requestId).first<{reason:Reason|'FREE'|null;isDev:number;ownLive:number;productBlocked:number;delay:number}>();
    if(!d||d.reason==='FREE')throw plusRequired();
    if(!d.reason)throw weeklyUnavailable();
    const limit=d.reason==='HOUR'?p.PLUS_HOURLY_LIMIT:d.reason==='DAY'?p.PLUS_DAILY_LIMIT:d.reason==='ACCOUNT_CONCURRENT'?(d.isDev?p.DEVELOPER_ACCOUNT_CONCURRENT:p.PLUS_ACCOUNT_CONCURRENT):undefined;
    const known=d.delay>0 && /ATTEMPTS|HOUR|DAY/.test(d.reason) && !(d.ownLive && d.productBlocked);
    throw new WeeklyLimitError(d.reason,known?Math.ceil(d.delay/1000):null,limit);
  }catch(e){throw e instanceof ApiError?e:weeklyUnavailable();}
}
export async function finishWeekly(db:D1Database,account:string,requestId:string,status:WeeklyOutcome,digest:string|null){
  try {
    if(status==='ok'&&!digest)throw weeklyUnavailable();
    const authorized=`EXISTS(SELECT 1 FROM auth_accounts a WHERE a.id=weekly_compute_usage.account_id AND ${eligible} AND (weekly_compute_usage.usage_pool!='developer' OR ${dev}))`;
    const settle=db.prepare(`UPDATE weekly_compute_usage SET status=?,timeout_reason=?,report_digest=?,finished_at=${now} WHERE account_id=? AND request_id=? AND status='running' AND lease_until>${now}
      AND (? != 'ok' OR ${authorized})`).bind(status,status==='timeout'?'compute_deadline':null,status==='ok'?digest:null,account,requestId,status);
    // If product access was revoked during computation, release the slot in the
    // same transaction without issuing a receipt. A dead lease can only time out.
    const revoked=db.prepare(`UPDATE weekly_compute_usage SET status='failed',report_digest=NULL,finished_at=${now} WHERE account_id=? AND request_id=? AND status='running' AND lease_until>${now} AND NOT ${authorized}`).bind(account,requestId);
    const [r,expired,denied]=await db.batch([settle,cleanup(db),revoked]);
    if(!expired.success||!r.success||!denied.success)throw weeklyUnavailable();
    if(denied.meta.changes===1)throw new ApiError('计算期间权益已变化，请重新核实。',403,'WEEKLY_ACCESS_CHANGED');
    if(r.meta.changes!==1){
      if(await db.prepare("SELECT 1 FROM weekly_compute_usage WHERE account_id=? AND request_id=? AND timeout_reason='lease_expired'").bind(account,requestId).first())throw new ApiError('计算租约已过期，未生成预览。',503,'WEEKLY_LEASE_EXPIRED');
      await requireWeeklyPlus(db,account);throw weeklyUnavailable();
    }
  }catch(e){throw e instanceof ApiError?e:weeklyUnavailable();}
}
