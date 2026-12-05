// Read-only preflight for the exact target environment; does not deploy or call a provider.
import { getDeveloperPoolPolicy } from '../lib/ai-pool-policy.ts';
import { PLAN_TOKEN_LIMITS } from '../lib/ai-usage.ts';

const problems = [];
const warnings = [];
const env = process.env;
let policy;
try { policy = getDeveloperPoolPolicy(env); }
catch { problems.push('Invalid managed AI policy; check decimal integer bindings and budget/rate consistency.'); }
if (policy) {
  if (!policy.enabled) problems.push('AI_DEVELOPER_POOL_ENABLED must be explicitly true.');
  if (policy.concurrent < 1 || policy.daily < 1 || policy.global < 1)
    problems.push('Developer concurrency, daily and global caps must be positive.');
  if (policy.budget === null || policy.budget <= 0)
    problems.push('Set an approved positive AI_DAILY_BUDGET_CNY_E8.');
  if (policy.developerBudget === null || policy.developerBudget <= 0)
    problems.push('Set an approved positive AI_DEVELOPER_DAILY_BUDGET_CNY_E8.');
  if (policy.rate === null)
    problems.push('Set a verified worst-case AI_MAX_CNY_E8_PER_TOKEN for all enabled providers.');
  if (policy.budget !== null && policy.developerBudget !== null && policy.developerBudget > policy.budget)
    problems.push('Developer budget must not exceed the whole-site budget.');
  if (policy.rate !== null && [policy.budget, policy.developerBudget].some(b => b !== null && b < policy.rate * PLAN_TOKEN_LIMITS.total))
    warnings.push('At least one budget is below the maximum reservation for a single call; large plans may be denied.');
}
const configuredProviders = ['DEEPSEEK_API_KEY','DASHSCOPE_API_KEY'].filter(k => Boolean(env[k]?.trim()));
if (!configuredProviders.length) problems.push('No hosted model credential is present in this environment.');
console.log(JSON.stringify({
  ready: problems.length === 0,
  configuredProviders,
  poolEnabled: policy?.enabled ?? null,
  developerDaily: policy?.daily ?? null,
  developerConcurrent: policy?.concurrent ?? null,
  consumerDaily: policy?.consumer ?? null,
  globalDaily: policy?.global ?? null,
  problems, warnings,
  note: 'Checks configuration only. Provider pricing, live D1 grants/ledger, and deployed bindings require separate verification.'
}, null, 2));
if (problems.length) process.exitCode = 1;
