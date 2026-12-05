import { PLAN_TOKEN_LIMITS } from './ai-usage.ts';
import { ApiError } from './server-helpers.ts';

const invalid = () => new ApiError('AI 用量服务配置无效。',503,'AI_USAGE_UNAVAILABLE');
function setting(bindings: object, name: string): unknown {
  return name in bindings ? (bindings as Record<string,unknown>)[name] : typeof process !== 'undefined' ? process.env[name] : undefined;
}
function integer(bindings: object, name: string, minimum = 0) {
  const raw = setting(bindings,name);
  if (raw === undefined) return null;
  if (typeof raw !== 'number' && !(typeof raw === 'string' && /^\d+$/.test(raw))) throw invalid();
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < minimum) throw invalid();
  return n;
}

export function getDeveloperPoolPolicy(bindings: object) {
  const flag = setting(bindings,'AI_DEVELOPER_POOL_ENABLED');
  if (flag !== undefined && flag !== true && flag !== false && flag !== 'true' && flag !== 'false') throw invalid();
  const enabled = flag === true || flag === 'true';
  const concurrent = integer(bindings,'AI_DEVELOPER_CONCURRENT_LIMIT') ?? 5;
  const daily = integer(bindings,'AI_DEVELOPER_DAILY_REQUEST_LIMIT') ?? 50;
  const consumer = integer(bindings,'AI_DAILY_REQUEST_LIMIT') ?? 100;
  const plusReserve=integer(bindings,'AI_PLUS_RESERVED_DAILY_REQUESTS') ?? 0;
  const freeReserve=integer(bindings,'AI_FREE_RESERVED_DAILY_REQUESTS') ?? 0;
  if(plusReserve>consumer || freeReserve>consumer-plusReserve)throw invalid();
  const globalConcurrent=integer(bindings,'AI_GLOBAL_CONCURRENT_LIMIT');
  const providerDaily={deepseek:integer(bindings,'AI_DEEPSEEK_DAILY_REQUEST_LIMIT'),qwen:integer(bindings,'AI_QWEN_DAILY_REQUEST_LIMIT')};
  const combined = consumer + (enabled ? daily : 0);
  if (!Number.isSafeInteger(combined)) throw invalid();
  const global = integer(bindings,'AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT') ?? combined;
  const budget = integer(bindings,'AI_DAILY_BUDGET_CNY_E8');
  const developerBudget = integer(bindings,'AI_DEVELOPER_DAILY_BUDGET_CNY_E8');
  const rate = integer(bindings,'AI_MAX_CNY_E8_PER_TOKEN',1);
  if ((budget !== null || developerBudget !== null) && rate === null) throw invalid();
  if (rate !== null) {
    const perCall = rate * PLAN_TOKEN_LIMITS.total;
    if (!Number.isSafeInteger(perCall) || !Number.isSafeInteger(perCall * Math.min(global,combined))) throw invalid();
  }
  return {enabled, concurrent, daily, consumer, global, budget, developerBudget, rate, plusReserve, freeReserve, globalConcurrent, providerDaily};
}
