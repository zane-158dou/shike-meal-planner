import type {getDeveloperPoolPolicy} from './ai-pool-policy';
import {NOW_MS_SQL} from './entitlements.ts';

// Appended to the CASE inside the existing atomic D1 INSERT, not a preflight decision.
// Old/anonymous records without a tier consume shared capacity without satisfying a tier floor.
const today="day=date('now','+8 hours')";
export const commercialGuards=`
  WHEN ? IS NOT NULL AND (SELECT COUNT(*) FROM ai_usage WHERE billing_status='reserved' AND lease_until>${NOW_MS_SQL})>=? THEN 'AI_GLOBAL_CONCURRENT_LIMIT'
  WHEN ? IS NOT NULL AND (SELECT COUNT(*) FROM ai_usage WHERE ${today} AND provider=?)>=? THEN 'AI_PROVIDER_POOL_LIMIT'
  WHEN NOT dev AND (? > 0 OR ? > 0) AND
    (SELECT COUNT(*) + MAX(0, (CASE owner.tier WHEN 'plus' THEN ? ELSE ? END) -
      COUNT(*) FILTER(WHERE subscription_tier=(CASE owner.tier WHEN 'plus' THEN 'free' ELSE 'plus' END)))
     FROM ai_usage WHERE ${today} AND usage_pool='consumer') >= ? THEN 'AI_TIER_CAPACITY_LIMIT'`;
export function commercialArguments(policy:ReturnType<typeof getDeveloperPoolPolicy>,provider:'deepseek'|'qwen') {
 const limit=policy.providerDaily[provider];
 return [policy.globalConcurrent,policy.globalConcurrent,limit,provider,limit,policy.freeReserve,policy.plusReserve,policy.freeReserve,policy.plusReserve,policy.consumer];
}
export const commercialReasons={AI_GLOBAL_CONCURRENT_LIMIT:'平台正在处理其他 AI 请求，请稍后重试或使用本地菜谱。',AI_PROVIDER_POOL_LIMIT:'该模型今日的平台请求额度已满，可使用本地菜谱或手动选择其他可用模型。',AI_TIER_CAPACITY_LIMIT:'当前套餐可用的共享 AI 容量已满，并非个人次数用尽，可继续使用本地菜谱。'};
