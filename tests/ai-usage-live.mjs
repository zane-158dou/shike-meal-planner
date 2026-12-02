// Explicitly billed integration acceptance, not part of the mock test suite.
// Run only against YOUR locally configured worker and D1; no remote URL option.
const live = process.argv.includes('--live');
const port = Number(process.env.SHIKE_LOCAL_PORT || 3000);
if (!live || !process.env.DEEPSEEK_API_KEY?.trim()) {
  console.error('BLOCKED: requires --live and an authorized DEEPSEEK_API_KEY in the local environment. No requests sent.');
  process.exit(2);
}
if (!Number.isInteger(port) || port < 1 || port > 65535) process.exit(2);
const origin = `http://127.0.0.1:${port}`;
const session = process.env.SHIKE_LOCAL_SESSION || '';
if (!/^[0-9a-f]{64}$/.test(session)) { console.error('BLOCKED: log into your local test Worker and set SHIKE_LOCAL_SESSION for this run. No requests sent.'); process.exit(2); }
const local = (path, init = {}) => fetch(origin + path, { ...init, headers: { ...init.headers, Cookie: `__Host-shike_session=${session}` }, redirect:'error', signal:AbortSignal.timeout(80_000) });
try {
  const account = await local('/api/auth/session');
  if (!account.ok || !(await account.json()).user?.id) throw Error();
  const config = await local('/api/config');
  if (!config.ok || (await config.json()).deepseek !== true) throw Error();
} catch { console.error('BLOCKED: local app unavailable or no managed key configured. No plan requests sent.'); process.exit(2); }

const cases = [
  {name:'strength', sex:'male', goal:'gain', note:'请新做一份适合力量训练日晚餐的温热杂粮饭。'},
  {name:'multiple-exclusions', sex:'male', goal:'maintain', allergies:['花生'], exclusions:['虾','牛奶'], note:'请新做一份无花生、虾和牛奶的单人家常饭。'},
  {name:'period-support', sex:'female', goal:'recovery', periodSupport:true, note:'请新做一份温和的均衡饭菜，注意含铁食材搭配蔬菜。'},
];
const macros = ['kcal','protein','carbs','fat'];
const deviation = (actual,target) => Object.fromEntries(macros.map(k=>[k,
  Number.isFinite(actual?.[k]) && Number.isFinite(target?.[k]) ? actual[k]-target[k] : null]));
const safeCode = c => typeof c === 'string' && /^[A-Z][A-Z0-9_]{1,59}$/.test(c) ? c : null;
for (const scenario of cases) {
  const planId = crypto.randomUUID(), requestId = crypto.randomUUID();
  const start = performance.now();
  const result = { scenario:scenario.name, requestId, planId, elapsedMs:null, http:null, failure:null, usage:null, meals:[] };
  try {
    const body = {requestId, planId, provider:'deepseek', prompt:scenario.note,
      preferences:{people:1, days:1, meals:['晚餐'], diet:'balanced', maxMinutes:45, budget:80, avoid:[]},
      fitness:{confirmed:true, sex:scenario.sex, age:30, heightCm:170, weightKg:65, activity:'light', goal:scenario.goal,
        startDate:'2026-06-01', trainingDays:[1], trainingCalories:280, sessions:[{weekday:1,sport:'strength',minutes:45,activeKcal:280}],
        periodSupport:scenario.periodSupport ?? false, allergies:scenario.allergies ?? [], exclusions:scenario.exclusions ?? []}};
    const res = await local('/api/plan',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
    result.http = res.status;
    const data = await res.json();
    if (data.usage) result.usage = Object.fromEntries(['inputTokens','outputTokens','totalTokens','cacheHitTokens','cacheMissTokens','reasoningTokens'].map(k=>[k,Number.isSafeInteger(data.usage[k]) && data.usage[k]>=0 ? data.usage[k] : null]));
    for (const slot of data.slots ?? []) {
      const r = data.nutritionReports?.[slot.recipe?.id];
      result.meals.push({coverage:Number.isFinite(r?.coverage)?r.coverage:null, beforeDeviation:deviation(r?.before,r?.target), afterDeviation:deviation(r?.after,r?.target)});
    }
    if (!res.ok) result.failure = safeCode(data.code) ?? 'HTTP_ERROR';
    else if (data.source !== 'ai') result.failure = 'NO_REAL_AI_RESULT';
    else if (result.usage?.totalTokens == null || result.usage.totalTokens <= 0) result.failure = 'MISSING_ACTUAL_USAGE';
    else if (result.meals.length !== 1 || result.meals.some(m=>m.coverage===null || macros.some(k=>m.beforeDeviation[k]===null || m.afterDeviation[k]===null))) result.failure = 'MISSING_NUTRITION_EVIDENCE';
  } catch { result.failure = 'LOCAL_REQUEST_OR_RESPONSE_ERROR'; }
  result.elapsedMs = Math.round(performance.now()-start);
  console.log(JSON.stringify(result));
  if (result.failure) process.exitCode = 1;
}
