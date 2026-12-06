import { ApiError, errorResponse, jsonResponse } from './server-helpers';

export type AiLocale = 'zh-CN' | 'en';

// Header-only so existing JSON schemas (including strict ones) stay unchanged.
export function aiRequestLocale(request: Request): AiLocale {
  const value = request.headers.get('X-Shike-Locale');
  if (value === null || value === 'zh-CN') return 'zh-CN';
  if (value === 'en') return 'en';
  throw new ApiError('X-Shike-Locale must be zh-CN or en.', 400, 'INVALID_LOCALE');
}

const englishByCode: Record<string, string> = {
  ORIGIN_MISMATCH: 'Send this request from the SHIKE website.',
  PAYLOAD_TOO_LARGE: 'The request is too large. Reduce its size and try again.',
  JSON_REQUIRED: 'The request must use JSON.',
  INVALID_JSON: 'The request must contain a valid JSON object.',
  INVALID_REQUEST: 'Check the request and try again.',
  AUTH_REQUIRED: 'Sign in or refresh your session and try again.',
  AUTH_UNAVAILABLE: 'Sign-in verification is temporarily unavailable.',
  CLOUD_UNAVAILABLE: 'Cloud storage is temporarily unavailable.',
  PROFILE_UNAVAILABLE: 'Your profile is temporarily unavailable.',
  PROFILE_CONSTRAINT_MISMATCH: 'This plan was not used because it could not be verified against your saved dietary restrictions.',
  INVALID_PREFERENCES: 'Check the number of diners, days, meals, and food preferences.',
  INVALID_FITNESS_PROFILE: 'Check the confirmed single-person fitness profile and dietary restrictions.',
  UNKNOWN_FOOD_CONSTRAINT: 'A dietary restriction was not recognized. Use a specific food name.',
  INVALID_FITNESS_REQUEST: 'Provide the meal and recipe to recalculate or replace.',
  INVALID_FITNESS_SLOT: 'This meal is not in the current plan.',
  FITNESS_CONSTRAINT_MISMATCH: 'The listed ingredients do not establish that this meal meets your dietary restrictions.',
  INFEASIBLE_PORTIONS: 'The ingredient portions are outside the supported range.',
  NO_LOCAL_FITNESS_PLAN: 'No suitable local recipes were found for these targets and restrictions.',
  INVALID_PROVIDER: 'Choose DeepSeek or Qwen.',
  AI_KEY_REQUIRED: 'No hosted API key is configured for the selected model provider. Use local recipes or supply your own key at your own expense.',
  AI_INVALID_CONTEXT: 'The AI request identifier is invalid.',
  AI_INPUT_BUDGET: 'The planning input is too long. Shorten your note or select fewer meals.',
  AI_OUTPUT_TRUNCATED: 'The model reached its output limit. Select fewer days or meals and try again.',
  AI_EMPTY_RESPONSE: 'The model returned no usable recipe content. Try again.',
  AI_INVALID_JSON: 'The model returned an unreadable recipe. Try again.',
  AI_INVALID_PLAN: 'The model returned an invalid or incomplete plan. Select fewer meals or try again.',
  AI_CONSTRAINT_MISMATCH: 'The generated plan was not used because it did not meet your requirements. Try again.',
  AI_DUPLICATE_REQUEST: 'This AI request has already been submitted.',
  AI_PLAN_LIMIT: 'This plan has reached its AI request limit.',
  AI_DAILY_LIMIT: 'You have used all your AI requests for today.',
  AI_MONTHLY_LIMIT: 'You have used all your AI requests for this month.',
  AI_CONCURRENT_LIMIT: 'Another AI request is in progress. Try again shortly.',
  AI_CONSUMER_POOL_LIMIT: 'The daily shared AI allowance is exhausted.',
  AI_DEVELOPER_POOL_DISABLED: 'The developer AI service is not enabled.',
  AI_DEVELOPER_POOL_LIMIT: 'The developer AI request pool has reached its safety limit.',
  AI_GLOBAL_LIMIT: 'The platform has reached its global AI safety limit.',
  AI_COST_BUDGET_LIMIT: 'The platform has reached its AI spending limit.',
  AI_GLOBAL_CONCURRENT_LIMIT: 'The platform is handling other AI requests. Try again shortly or use local recipes.',
  AI_PROVIDER_POOL_LIMIT: 'This provider has reached its daily platform request limit. Use local recipes or choose another model.',
  AI_TIER_CAPACITY_LIMIT: 'The shared AI capacity for your tier is full. This is not your personal request limit.',
  AI_QUOTA_LIMIT: 'Shared AI requests are temporarily limited. Try again shortly.',
  AI_USAGE_UNAVAILABLE: 'AI planning is temporarily unavailable. You can still use local recipes.',
  AI_PROVIDER_AUTH_ERROR: 'The model provider rejected the credentials or configuration.',
  AI_PROVIDER_BALANCE_INSUFFICIENT: 'The model provider account has insufficient balance.',
  AI_PROVIDER_QUOTA_EXHAUSTED: 'The model provider has exhausted its quota, not the SHIKE request pool.',
  AI_PROVIDER_RATE_LIMIT: 'The model provider is rate limiting requests. Try again shortly.',
  AI_PROVIDER_TIMEOUT: 'AI generation timed out. Try again.',
  UPSTREAM_REDIRECT: 'The model service redirected the request, so it was stopped.',
  UPSTREAM_INVALID_JSON: 'The model service returned an invalid response.',
  UPSTREAM_ERROR: 'The model service returned an error. Try again shortly.',
  UPSTREAM_TIMEOUT: 'The service timed out. Try again shortly.',
  UPSTREAM_UNAVAILABLE: 'The service is temporarily unavailable. Try again shortly.',
  AI_DISABLED: 'AI weekly summaries are disabled. You can still view your statistics.',
  INSIGHTS_STALE: 'The statistics have changed. Refresh the report and confirm again.',
  INSIGHTS_CAPACITY: 'There are too many records in this date range. Choose a shorter range.',
  PLUS_REQUIRED: 'This feature requires an active Plus membership.',
  INVALID_WEEKLY_INPUT: 'Check the seven-day single-person fitness profile and optimization settings.',
  DUPLICATE_REFERENCE: 'Enter only one price for each ingredient.',
  INVALID_WEEKLY_OPTIONS: 'Check the optimization settings. At least one weight must be greater than zero.',
  NO_WEEKLY_PLAN: 'No complete seven-day plan met the current requirements. Check your equipment, cooking time, and repeat limits. Dietary restrictions were not relaxed.',
  WEEKLY_CANCELLED: 'Weekly optimization was cancelled.',
  WEEKLY_TIMEOUT: 'Weekly optimization timed out. Select fewer meals or adjust the settings and try again.',
  WEEKLY_UNAVAILABLE: 'Weekly optimization is temporarily unavailable. Try again shortly.',
  WEEKLY_ACCESS_CHANGED: 'Your access changed during optimization. Recheck your membership and try again.',
  WEEKLY_LEASE_EXPIRED: 'The optimization request expired before a preview was available.',
  WEEKLY_DUPLICATE: 'This optimization request has already been submitted.',
  WEEKLY_POOL_DISABLED: 'Weekly optimization is paused. You can still preview the settings.',
  WEEKLY_ACCOUNT_CONCURRENT: 'Your account already has the maximum number of active optimization requests.',
  WEEKLY_GLOBAL_CONCURRENT: 'The site is busy processing other optimization requests.',
  WEEKLY_POOL_CONCURRENT: 'The optimization pool is busy.',
  WEEKLY_HOUR: 'Your account has reached the rolling one-hour optimization limit.',
  WEEKLY_DAY: 'Your account has reached the rolling 24-hour optimization limit.',
  WEEKLY_ACCOUNT_ATTEMPTS: 'Your account has reached its 24-hour attempt limit.',
  WEEKLY_POOL_ATTEMPTS: 'The optimization pool has reached its 24-hour attempt limit.',
  WEEKLY_GLOBAL_ATTEMPTS: 'The site has reached its 24-hour optimization attempt limit.',
};

// Disambiguate known fixed messages that share a generic legacy error code.
const englishByMessage: Record<string, string> = {
  '需要明确同意发送本周统计摘要。': 'Confirm that you agree to send this week’s statistics.',
  '没有本周记录，无需调用 AI。': 'There are no records for this week, so no AI request is needed.',
  'AI 服务未配置。': 'The AI service is not configured.',
  '洞察暂不可用，请重试。': 'Insights are temporarily unavailable. Try again.',
  '请选择有效时区。': 'Select a valid time zone.',
  '结束日期无效。': 'The end date is invalid.',
  '模型名称格式不正确。': 'The model name has an invalid format.',
  '输入字段的类型或长度不正确。': 'An input field has an invalid type or length.',
};

export function aiErrorResponse(error: unknown, locale: AiLocale): Response {
  if (locale === 'zh-CN') return errorResponse(error);
  if (error instanceof ApiError) {
    const message = Object.hasOwn(englishByMessage, error.message) ? englishByMessage[error.message]
      : Object.hasOwn(englishByCode, error.code) ? englishByCode[error.code]
      : 'The request could not be completed. Try again.';
    return jsonResponse({ error: message, code: error.code }, error.status);
  }
  const timeout = error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);
  const code = timeout ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE';
  return jsonResponse({ error: englishByCode[code], code }, timeout ? 504 : 502);
}
