import type { Locale } from './i18n';

const zh = {
  title: '会员与额度', overview: '会员与额度概览', loading: '正在读取会员与额度…', retry: '重新读取会员信息',
  notices: {
    accountChanged: '当前账户已变更，请重新打开个人中心。',
    unavailable: '会员服务暂时不可用，请稍后重试。',
    missing: '暂未收到会员记录，请重新读取。',
    invalid: '会员资料不完整，请重新读取。',
    stale: '额度资料已过期，请重新读取。',
    network: '无法连接会员服务，请检查网络后重试。',
  },
  quota: '托管 AI 额度', quotaLoading: '正在读取 AI 额度…', quotaUnavailable: 'AI 额度暂不可用。', quotaRetry: '重新读取额度',
  developerMode: 'Developer · 开发者模式', unlimited: '个人 AI 次数不限，仍受平台安全预算和并发限制。',
  dailyRemaining: '今日剩余 AI 次数：', monthlyRemaining: '本月剩余 AI 次数：',
  concurrency: (used: string, limit: string, pool: string, state: string) => `当前并发：${used} / ${limit} · ${pool}：${state}`,
  pool: {developer: '开发者独立额度池', consumer: '消费者共享池'},
  poolState: {enabled: '已启用', disabled: '未启用', exhausted: '今日已用完'},
  limitReason: {
    pool_disabled: '开发者独立额度池尚未启用', concurrent: '已有请求在运行，当前并发已满',
    shared_limit: '开发者共享额度今日已用完', global_limit: '全站今日请求额度已用完', cost_budget: '达到成本保护上限',
  },
  plusPlan: 'Plus 会员方案', learnPlus: '了解 Plus',
  benefits: {
    free: ['基础 AI 饮食规划', '基础健身营养规划', '智能采购清单', '附近商超导航', '基础饮食记录'],
    plus: ['Free 全部权益', '更高 AI 生成额度', '高级营养优化参数', '七天联合饮食优化', '营养与采购成本联合优化', '高级饮食分析'],
  },
  currentPlan: '当前方案', internalPlus: 'Plus 内测会员', testGrant: '免费测试授权',
  dayQuota: '每日 AI 额度', monthQuota: '每月 AI 额度', remaining: '剩余',
  reset: '重置', unlimitedCount: '不限次数', quotaUnavailableShort: '暂不可用', explorePlus: '了解 Plus',
  aiMeals: 'AI 餐单规划', basicFit: '基础 Fit 规划（1–7 天）', shopping: '采购清单与地图导航', foodLog: '饮食记录与导出',
  higherQuota: '更高的托管 AI 额度', settings: '高级营养优化参数', weeklyFit: '七天联合优化餐单',
  procurement: '采购核价与方案比较', insights: '跨日饮食洞察与下周期规划',
  previousPlus: (status: string) => `Plus ${status}`,
  technical: '额度详情', developerDetails: '开发者详情', testFeatures: '已获 Plus 功能测试权限',
  status: {free: '免费方案', active: '生效中', trialing: '试用中', expired: '已到期', cancelled: '已取消'},
  source: {subscription: '订阅', grant: '账户授权', default: '默认方案'},
  accountRole: '账号身份', developerRole: 'Developer', grantExpiry: '授权有效期', indefinite: '长期授权',
  commercialSource: '商业方案来源', planSource: '方案来源', commercialExpiry: '商业方案有效期', validUntil: '有效期至',
  notApplicable: '不适用', noExpiry: '未设置到期日',
  commercialPlan: (name: string, enabled: boolean, testAccess: boolean) => `商业套餐：${name} · Plus 功能：${enabled ? '已启用' : '未启用'}${testAccess ? '（测试权限）' : ''}`,
  todayAttempts: '今日 AI 调用尝试', sharedRemaining: '共享池剩余尝试数', todayTokens: '今日已知 Token',
  unreported: '未报告', pending: '待统计', unreportedAttempts: 'Token 未报告的尝试',
  attempts: (count: string) => `${count} 次`,
  lastFailure: '最近一次开发者调用失败', noFailure: '暂无已记录的失败',
  provider: {deepseek: 'DeepSeek', qwen: '通义千问'},
  failureReason: {
    balance: '服务商余额不足', provider_quota: '服务商额度已用完', authentication: '服务商认证失败',
    rate_limit: '服务商限频', timeout: '服务商超时', upstream: '服务商暂不可用', invalid_response: '模型输出未通过校验',
    lease_expired: '请求预留已过期', unknown: '未能确定原因',
  },
  dailyUsed: '今日已用 / 预留', monthlyUsed: '本月已用 / 预留',
  dailyReset: '日额度重置：', monthlyReset: '月额度重置：', beijingTime: '（北京时间）',
  compare: '方案对比', compareCommercial: '商业方案对比',
  comparisonHint: '基础 Fit 1–7 天规划对所有人免费。Plus 可生成七天联合优化餐单；Free 可查看参数和预设。高级计算不消耗托管 AI 次数。',
  limitsTable: '各方案的托管 AI 调用上限', plan: '方案', dailyLimit: '每日上限', monthlyLimit: '每月上限',
  purchase: '会员购买', purchaseUnavailable: '尚未开放付费购买',
};

const en: typeof zh = {
  title: 'Membership and Quotas', overview: 'Membership and Quota Overview', loading: 'Loading membership and quotas…', retry: 'Reload Membership Information',
  notices: {
    accountChanged: 'Your account has changed. Reopen your account center.',
    unavailable: 'The membership service is temporarily unavailable. Try again later.',
    missing: 'No membership record was received. Try reloading.',
    invalid: 'The membership information is incomplete. Try reloading.',
    stale: 'The quota information has expired. Try reloading.',
    network: 'Could not reach the membership service. Check your connection and try again.',
  },
  quota: 'Hosted AI Quota', quotaLoading: 'Loading AI quota…', quotaUnavailable: 'AI quota is temporarily unavailable. ', quotaRetry: 'Reload Quota',
  developerMode: 'Developer Mode', unlimited: 'You have no individual AI request limit. Platform safety budgets and concurrency limits still apply.',
  dailyRemaining: 'AI requests left today: ', monthlyRemaining: 'AI requests left this month: ',
  concurrency: (used, limit, pool, state) => `Concurrent requests: ${used} / ${limit} · ${pool}: ${state}`,
  pool: {developer: 'Dedicated developer pool', consumer: 'Shared consumer pool'},
  poolState: {enabled: 'Enabled', disabled: 'Disabled', exhausted: 'Exhausted for today'},
  limitReason: {
    pool_disabled: 'The dedicated developer pool is not enabled.', concurrent: 'The concurrency limit has been reached. Requests are already running.',
    shared_limit: 'The shared developer quota is exhausted for today.', global_limit: 'The site-wide request quota is exhausted for today.', cost_budget: 'The spending cap has been reached.',
  },
  plusPlan: 'Plus Membership', learnPlus: 'Explore Plus',
  benefits: {
    free: ['AI meal planning', 'Basic fitness nutrition planning', 'Smart grocery lists', 'Nearby store navigation', 'Daily food logging'],
    plus: ['All Free benefits', 'Higher AI request limits', 'Advanced nutrition settings', 'Seven-day meal optimization', 'Nutrition and grocery cost optimization', 'Advanced diet insights'],
  },
  currentPlan: 'Current Plan', internalPlus: 'Plus Beta Membership', testGrant: 'Free Test Access',
  dayQuota: 'Daily AI Quota', monthQuota: 'Monthly AI Quota', remaining: 'Left',
  reset: 'Resets', unlimitedCount: 'Unlimited', quotaUnavailableShort: 'Unavailable', explorePlus: 'Explore Plus',
  aiMeals: 'AI Meal Planning', basicFit: 'Basic Fit Planning for 1–7 Days', shopping: 'Shopping Lists and Map Directions', foodLog: 'Food Logs and Exports',
  higherQuota: 'Higher Hosted AI Quotas', settings: 'Advanced Nutrition Settings', weeklyFit: 'Optimized Seven-Day Meal Plans',
  procurement: 'Shopping Price Checks and Comparisons', insights: 'Food Trends and Next-Cycle Planning',
  previousPlus: (status) => `Plus Membership ${status}`,
  technical: 'Quota Details', developerDetails: 'Developer Details', testFeatures: 'Plus Test Features Enabled',
  status: {free: 'Free Plan', active: 'Active', trialing: 'Trial', expired: 'Expired', cancelled: 'Canceled'},
  source: {subscription: 'Subscription', grant: 'Account Grant', default: 'Default Plan'},
  accountRole: 'Account Role', developerRole: 'Developer', grantExpiry: 'Access Expires', indefinite: 'No expiration',
  commercialSource: 'Commercial Plan Source', planSource: 'Plan Source', commercialExpiry: 'Commercial Plan Expires', validUntil: 'Valid Until',
  notApplicable: 'Not applicable', noExpiry: 'No expiration date set',
  commercialPlan: (name, enabled, testAccess) => `Commercial plan: ${name} · Plus features: ${enabled ? 'Enabled' : 'Disabled'}${testAccess ? ' (test access)' : ''}`,
  todayAttempts: 'AI Attempts Today', sharedRemaining: 'Attempts Left in the Shared Pool', todayTokens: 'Known Tokens Today',
  unreported: 'Not reported', pending: 'Pending', unreportedAttempts: 'Attempts with No Token Count Reported',
  attempts: (count) => `${count} ${count === '1' ? 'request' : 'requests'}`,
  lastFailure: 'Most Recent Failed Developer Request', noFailure: 'No failures recorded',
  provider: {deepseek: 'DeepSeek', qwen: 'Qwen'},
  failureReason: {
    balance: 'Insufficient provider balance', provider_quota: 'Provider quota exhausted', authentication: 'Provider authentication failed',
    rate_limit: 'Provider rate limit reached', timeout: 'Provider request timed out', upstream: 'Provider temporarily unavailable',
    invalid_response: 'Model output failed validation', lease_expired: 'Request reservation expired', unknown: 'Unknown reason',
  },
  dailyUsed: 'Used / Reserved Today', monthlyUsed: 'Used / Reserved This Month',
  dailyReset: 'Daily quota resets: ', monthlyReset: 'Monthly quota resets: ', beijingTime: ' (Beijing time)',
  compare: 'Compare Plans', compareCommercial: 'Compare Commercial Plans',
  comparisonHint: 'Basic Fit planning for 1–7 days is free for everyone. Plus can generate a jointly optimized seven-day meal plan; Free users can view parameters and presets. Advanced calculations do not count against your hosted AI quota.',
  limitsTable: 'Hosted AI Request Limits by Plan', plan: 'Plan', dailyLimit: 'Daily Limit', monthlyLimit: 'Monthly Limit',
  purchase: 'Membership Purchase', purchaseUnavailable: 'Paid membership is not available yet.',
};

export const membershipCopy = { 'zh-CN': zh, en } satisfies Record<Locale, typeof zh>;
export type MembershipNotice = keyof typeof zh.notices;

const dateFormat = (locale: Locale) => new Intl.DateTimeFormat(locale, {
  year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai', hour12: false,
});
const dates = { 'zh-CN': dateFormat('zh-CN'), en: dateFormat('en') };
const numbers = { 'zh-CN': new Intl.NumberFormat('zh-CN'), en: new Intl.NumberFormat('en') };

export function membershipDate(locale: Locale, value: string): string {
  return dates[locale].format(new Date(value)) + membershipCopy[locale].beijingTime;
}

export function membershipNumber(locale: Locale, value: number | null, groupInChinese = true): string {
  if (value === null) return '';
  // Some quota counters were previously rendered as raw numbers in Chinese.
  return locale === 'zh-CN' && !groupInChinese ? String(value) : numbers[locale].format(value);
}
