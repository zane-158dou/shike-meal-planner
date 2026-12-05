/**
 * Optional API integration boundaries, using simulated provider responses only.
 * Run: node --experimental-strip-types --test tests/api-routes.test.ts
 * esbuild is already provided by this application's Vite toolchain. Route bundles
 * are written to a temporary directory and deleted after this suite finishes.
 */
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

type ApiRoute = { POST?: (request: Request) => Promise<Response>; GET?: () => Promise<Response> };
type ApiName = 'plan' | 'places' | 'config' | 'profile/check-recipes' | 'fitness' | 'memory';
type PostApiName = 'plan' | 'places';
type Failure = { error: string; code?: string };
type TestPayloads = {
  plan: {
    source: string;
    model: string;
    usage: import("../lib/ai-usage").TokenUsage | null;
    slots: { day: number; meal: string; recipe: { source: string } }[];
  };
  places: {
    places: { distance: number | null; phone: string; price?: number; walkingMinutes?: number }[];
    locations: { name: string; lng: number; lat: number; city: string }[];
    lng: number;
    lat: number;
    distanceKind: string;
  };
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const names: ApiName[] = ['plan', 'places', 'config', 'profile/check-recipes', 'fitness','memory'];
const routes = {} as Record<ApiName, ApiRoute>;
const environmentKeys = ["DEEPSEEK_API_KEY", "AI_DAILY_REQUEST_LIMIT", "AI_DAILY_BUDGET_CNY_E8", "AI_MAX_CNY_E8_PER_TOKEN", "DASHSCOPE_API_KEY", "AMAP_WEB_KEY", "GOOGLE_MAPS_SERVER_KEY", "GOOGLE_MAPS_EMBED_KEY"];
const originalEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;
let temporaryDirectory = "";
const ledger = new DatabaseSync(":memory:");
const sessionToken = '12'.repeat(32); // Only valid inside this disposable SQLite database.
let signedIn = false;
async function signInForLedgerTest() {
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sessionToken))).toString('hex');
  ledger.prepare("INSERT OR IGNORE INTO auth_accounts(id,issuer,subject,email) VALUES('fixture','fixture','fixture','test@example.invalid')").run();
  ledger.prepare('INSERT OR REPLACE INTO auth_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').run(hash,'fixture',Date.now()+60_000);
  signedIn = true;
}
const d1 = {
  prepare: (sql: string) => ({
    bind: (...bindings: SQLInputValue[]) => ({
      run: async () => ({ meta: ledger.prepare(sql).run(...bindings) }),
      first: async () => ledger.prepare(sql).get(...bindings) ?? null,
    }),
  }),
};
const workerGlobals = globalThis as typeof globalThis & { shikeTestDb?: typeof d1 };

const preferences = { people: 2, days: 1, meals: ["晚餐"], diet: "balanced", avoid: [] as string[], maxMinutes: 30, budget: 100 };
const recipe = {
  id: "recipe-1", title: "番茄鸡蛋饭", description: "番茄与熟鸡蛋，配一碗米饭。", servings: 2, minutes: 20,
  tags: ["家常"], ingredients: [
    { name: "番茄", quantity: 300, unit: "g", category: "蔬菜水果" },
    { name: "鸡蛋", quantity: 2, unit: "个", category: "肉蛋水产" },
    { name: "大米", quantity: 150, unit: "g", category: "主食杂粮" },
  ], steps: ["清洗番茄，准备米饭。", "炒熟番茄和鸡蛋，搭配米饭。"],
};

function request(name: ApiName, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://shike.example.com/api/${name}`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(signedIn ? { Cookie: `__Host-shike_session=${sessionToken}` } : {}), ...headers }, body: JSON.stringify(body),
  });
}

async function post<N extends PostApiName>(name: N, body: unknown, expectedStatus = 200, expectedCode?: string, headers?: Record<string, string>) {
  const response = await routes[name].POST!(request(name, body, headers));
  const data = await response.json() as TestPayloads[N] & Failure;
  assert.equal(response.status, expectedStatus, JSON.stringify(data));
  assert.match(response.headers.get("cache-control") || "", /no-store/);
  if (expectedCode) assert.equal(data.code, expectedCode);
  return data;
}

function modelResponse(overrides: Record<string, unknown> = {}) {
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
    recipes: [recipe], schedule: [{ day: 0, meal: "晚餐", recipeId: "recipe-1" }],
    explanation: "以家常食材安排完整晚餐。", ...overrides,
  }) } }] });
}

before(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), "shike-api-tests-"));
  const migrations = (await readdir(join(root, "drizzle"))).filter(name => name.endsWith(".sql")).sort();
  for (const file of migrations) ledger.exec(await readFile(join(root, "drizzle", file), "utf8"));
  for (const name of names) {
    const outfile = join(temporaryDirectory, `${name}.mjs`);
    await build({
      absWorkingDir: root, entryPoints: [`app/api/${name}/route.ts`], outfile,
      platform: "node", format: "esm", bundle: true, logLevel: "silent",
      plugins: [{
        name: "test-worker-bindings",
        setup(builder) {
          builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "test-bindings", namespace: "tests" }));
          builder.onLoad({ filter: /.*/, namespace: "tests" }, () => ({
            contents: "export const env = { get DB() { return globalThis.shikeTestDb; } };",
          }));
        },
      }],
    });
    routes[name] = await import(pathToFileURL(outfile).href);
  }
});

beforeEach(() => {
  signedIn = false;
  for (const key of environmentKeys) delete process.env[key];
  ledger.exec('DELETE FROM ai_usage; DELETE FROM nutrition_snapshots; DELETE FROM account_profiles');
  ledger.exec('DELETE FROM food_memory; DELETE FROM account_memory_settings');
  workerGlobals.shikeTestDb = d1;
  // An unmocked call must fail the test instead of reaching a real service.
  globalThis.fetch = async () => { throw new Error("Unexpected live network call in API test"); };
});

after(async () => {
  globalThis.fetch = originalFetch;
  delete workerGlobals.shikeTestDb;
  ledger.close();
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

test("config exposes availability booleans without secret values", async () => {
  process.env.DEEPSEEK_API_KEY = "test-server-secret";
  const response = await routes.config.GET!();
  const data = await response.json();
  assert.deepEqual(data, { deepseek: true, qwen: false, amap: false, googleMaps: { serverConfigured: false, embedConfigured: false } });
  assert.ok(!JSON.stringify(data).includes("secret"));
});

test("Google configuration publishes only the distinct public Embed credential", async () => {
  for (const [server, embed] of [["server-fixture", ""], ["", "embed-fixture"], ["server-fixture", "embed-fixture"], ["shared-fixture", "shared-fixture"]]) {
    process.env.GOOGLE_MAPS_SERVER_KEY = server;
    process.env.GOOGLE_MAPS_EMBED_KEY = embed;
    const response = await routes.config.GET!();
    const body = await response.text();
    if(server) assert.ok(!body.includes(server));
    assert.deepEqual(JSON.parse(body).googleMaps, { serverConfigured: Boolean(server && server !== embed), embedConfigured: Boolean(embed && server !== embed), ...(embed && embed !== server ? {publicEmbedKey:embed}:{}) });
  }
});

test("AI without a configured key returns a clear error and no fake plan", async () => {
  const data = await post("plan", { preferences }, 400, "AI_KEY_REQUIRED");
  assert.equal(data.slots, undefined);
  assert.match(data.error, /API Key/);
});

test("invalid preferences and cross-origin requests are rejected before calling a model", async () => {
  await post("plan", { preferences: { ...preferences, days: 8 }, apiKey: "test-only" }, 400, "INVALID_PREFERENCES");
  await post("plan", { preferences, apiKey: "test-only" }, 403, "ORIGIN_MISMATCH", { Origin: "https://another.example.com" });
});

test("JSON requests have a bounded size", async () => {
  await post("plan", { preferences, prompt: "x".repeat(129 * 1024) }, 413, "PAYLOAD_TOO_LARGE");
});

test("a valid DeepSeek response becomes normalized 0-based meal slots", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.deepseek.com/chat/completions");
    const payload = JSON.parse(String(options?.body));
    assert.equal(payload.model, "deepseek-flash");
    assert.equal(payload.thinking.type, "disabled");
    assert.equal(payload.response_format.type, "json_object");
    return modelResponse();
  };
  const data = await post("plan", { preferences, provider: "deepseek", apiKey: "test-only" });
  assert.equal(data.source, "ai");
  assert.equal(data.slots[0].day, 0);
  assert.equal(data.slots[0].meal, "晚餐");
  assert.equal(data.slots[0].recipe.source, "AI");
  assert.ok(!JSON.stringify(data).includes("test-only"));
});

test('memory requires opt-in and confirmation; disabling, forgetting and account isolation affect provider context',async()=>{
  const act=(body:unknown,headers:Record<string,string>={})=>routes.memory.POST!(request('memory',body,{Origin:'https://shike.example.com',...headers}));
  const swap={action:'swap',ingredient:'西兰花'};
  assert.equal((await act(swap)).status,401);await signInForLedgerTest();
  assert.equal((await act(swap)).status,409);assert.equal((await act({action:'enable',enabled:true},{'X-Shike-Expected-Account':'other'})).status,401);
  assert.equal((await act({action:'enable',enabled:true})).status,200);
  for(let i=0;i<3;i++)assert.equal((await act(swap)).status,200);
  async function context(){let input:{confirmedSoftPreferences?:unknown}={};globalThis.fetch=async(_url,opt)=>{input=JSON.parse(JSON.parse(String(opt?.body)).messages[1].content);return modelResponse();};await post('plan',{preferences,apiKey:'fixture-personal'});return input.confirmedSoftPreferences;}
  assert.equal(await context(),undefined);assert.equal((await act({action:'confirm',ingredient:'西兰花',value:'dislike'})).status,200);
  assert.deepEqual(await context(),[{ingredient:'西兰花',preference:'dislike'}]);assert.equal((await act({action:'enable',enabled:false})).status,200);assert.equal(await context(),undefined);
  assert.equal((await act({action:'forget',ingredient:'西兰花'})).status,200);assert.equal(ledger.prepare('SELECT COUNT(*) AS n FROM food_memory').get()?.n,0);
});

test('saved egg allergy is authoritative for local adoption, AI output and fitness recalculation', async () => {
  const path='profile/check-recipes';
  const check=()=>routes[path].POST!(request(path,{preferences,recipes:[recipe]}));
  assert.equal((await check()).status,401);
  await signInForLedgerTest();
  ledger.prepare('INSERT INTO account_memory_settings(account_id,enabled) VALUES(?,1)').run('fixture');
  ledger.prepare('INSERT INTO food_memory(account_id,ingredient,confirmed,updated_at) VALUES(?,?,?,?)').run('fixture','鸡蛋','like','t');
  const dietary={defaults:preferences,hard:{allergies:['egg'],exclusions:[],dietaryPattern:'omnivore',lactoseFree:false},soft:{liked:['鸡蛋'],disliked:[],pantry:[],cuisines:[],equipment:[],methods:[],flavors:[],skill:''}};
  ledger.prepare('INSERT INTO account_profiles(account_id,dietary,updated_at) VALUES(?,?,?)').run('fixture',JSON.stringify(dietary),'fixture-time');
  assert.equal((await check()).status,422);
  globalThis.fetch=async (_url,options)=>{
    const sent=JSON.parse(String(options?.body)).messages[1].content;
    assert.deepEqual(JSON.parse(sent).savedHardConstraints.allergies,['egg']);
    assert.ok(!sent.includes('test@example.invalid'));
    return modelResponse();
  };
  await post('plan',{preferences,apiKey:'fixture-personal',hard:{allergies:[]}},422,'PROFILE_CONSTRAINT_MISMATCH');
  const fit=await routes.fitness.POST!(request('fitness',{action:'recalculate',day:0,meal:'晚餐',preferences:{...preferences,people:1},recipe:{...recipe,servings:1},fitness:{age:30,weightKg:65,heightCm:172,activity:'light',goal:'maintain',sex:'male',trainingDays:[],trainingCalories:0,startDate:'2026-06-01',periodSupport:false,confirmed:true,allergies:[]}}));
  assert.equal(fit.status,422); assert.equal((await fit.json() as Failure).code,'FITNESS_CONSTRAINT_MISMATCH');
  ledger.prepare('DELETE FROM account_profiles').run();
  assert.equal((await check()).status,200);
  ledger.prepare('INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result) VALUES(?,?,?,?,?,?)').run('saved-fit','fixture','t','fixture',JSON.stringify({allergies:['egg'],weightKg:65}),'{}');
  assert.equal((await check()).status,422);
});

test('guest cannot spend either shared provider key or reserve usage', async () => {
  process.env.DEEPSEEK_API_KEY = process.env.DASHSCOPE_API_KEY = 'fixture-managed';
  for (const provider of ['deepseek', 'qwen']) {
    await post('plan', { preferences, provider }, 401, 'AUTH_REQUIRED');
    await post('plan', { preferences, provider, apiKey: 'fixture-managed' }, 401, 'AUTH_REQUIRED');
  }
  assert.equal(ledger.prepare('SELECT COUNT(*) AS n FROM ai_usage').get()?.n, 0);
});

test("the public DeepSeek plan records exact provider usage without assigning unverified rates", async () => {
  await signInForLedgerTest();
  process.env.DEEPSEEK_API_KEY = "test-server-secret";
  const providerUsage = {
    prompt_tokens: 2000, completion_tokens: 400, total_tokens: 2400,
    prompt_cache_hit_tokens: 1600, prompt_cache_miss_tokens: 400,
    completion_tokens_details: { reasoning_tokens: 0 },
  };
  globalThis.fetch = async (_url, options) => {
    assert.equal(new Headers(options?.headers).get("authorization"), "Bearer test-server-secret");
    assert.equal(JSON.parse(String(options?.body)).model, "deepseek-flash");
    return Response.json({ ...(await modelResponse().json() as Record<string, unknown>), id: "model-request-1", usage: providerUsage });
  };
  const result = await post("plan", { preferences, model: "deepseek-v4-pro" });
  assert.deepEqual(result.usage, {
    inputTokens: 2000, outputTokens: 400, totalTokens: 2400,
    cacheHitTokens: 1600, cacheMissTokens: 400, reasoningTokens: 0,
  });
  const usage = ledger.prepare("SELECT * FROM ai_usage").get();
  assert.equal(usage?.total_tokens, 2400);
  assert.equal(usage?.provider_id, "model-request-1");
  assert.equal(usage?.status, "ok");
  assert.equal(usage?.billing_status,'charged'); assert.equal(usage?.provider,'deepseek');
  assert.equal(usage?.off_peak_cny_e8, null);
  assert.equal(usage?.peak_cny_e8, null);
  assert.equal(usage?.pricing_version, null);
  assert.ok(!JSON.stringify(result).includes("test-server-secret"));
});

test("a rejected plan keeps its billed tokens and missing usage stays unknown", async () => {
  await signInForLedgerTest();
  process.env.DEEPSEEK_API_KEY = "test-server-secret";
  globalThis.fetch = async () => Response.json({
    id: "failed-generation",
    choices: [{ finish_reason: "length" }],
    usage: { prompt_tokens: 1200, completion_tokens: 100, total_tokens: 1300 },
  });
  await post("plan", { preferences }, 502, "AI_OUTPUT_TRUNCATED");
  globalThis.fetch = async () => modelResponse();
  await post("plan", { preferences });
  const [rejected, missing] = ledger.prepare("SELECT * FROM ai_usage ORDER BY rowid").all();
  assert.equal(rejected.status, "AI_OUTPUT_TRUNCATED");
  assert.equal(rejected.billing_status,'released'); assert.equal(missing.billing_status,'charged');
  assert.equal(rejected.total_tokens, 1300);
  assert.equal(rejected.cache_hit_tokens, null);
  assert.equal(rejected.off_peak_cny_e8, null);
  assert.equal(missing.total_tokens, null);
});

test("the shared key has an atomic daily limit and requires a working ledger", async () => {
  await signInForLedgerTest();
  process.env.DEEPSEEK_API_KEY = "test-server-secret";
  process.env.AI_DAILY_REQUEST_LIMIT = "1";
  let calls = 0;
  globalThis.fetch = async () => { calls++; return modelResponse(); };
  const results = await Promise.all([1, 2].map(() => routes.plan.POST!(request("plan", { preferences }))));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 429]);
  assert.equal(calls, 1);
  workerGlobals.shikeTestDb = undefined;
  await post("plan", { preferences }, 503, "AUTH_UNAVAILABLE");
  assert.equal(calls, 1);
});

test("Qwen JSON mode uses the provider endpoint with thinking disabled", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
    const payload = JSON.parse(String(options?.body));
    assert.equal(payload.model, "qwen-plus");
    assert.equal(payload.enable_thinking, false);
    return modelResponse();
  };
  await post("plan", { preferences, provider: "qwen", apiKey: "test-only" });
});

test('shared Qwen is pinned, deduplicates across providers, ignores claimed tier and shares daily quota',async()=>{
  await signInForLedgerTest(); process.env.DASHSCOPE_API_KEY='managed-qwen';process.env.DEEPSEEK_API_KEY='managed-deepseek';
  let calls=0; globalThis.fetch=async(_url,options)=>{calls++; const payload=JSON.parse(String(options?.body));assert.equal(payload.model,'qwen-plus');return modelResponse();};
  const requestId=crypto.randomUUID();
  await post('plan',{preferences,provider:'qwen',apiKey:'managed-qwen',model:'expensive',requestId,tier:'plus'});
  await post('plan',{preferences,requestId},409,'AI_DUPLICATE_REQUEST');
  for(let i=0;i<2;i++)await post('plan',{preferences,provider:'qwen'});
  await post('plan',{preferences,tier:'plus'},429,'AI_DAILY_LIMIT');assert.equal(calls,3);
  await post('plan',{preferences,provider:'qwen',apiKey:'managed-deepseek'},400,'AI_PROVIDER_AUTH_ERROR');assert.equal(calls,3);
  const rows=ledger.prepare('SELECT * FROM ai_usage').all(); assert.ok(rows.every(r=>r.provider==='qwen' && r.subscription_tier==='free' && r.billing_status==='charged'));
});

test('shared HTTP errors keep returned usage; settlement error withholds valid response',async()=>{
  await signInForLedgerTest();process.env.DASHSCOPE_API_KEY='managed-qwen';
  globalThis.fetch=async()=>Response.json({usage:{total_tokens:45}}, {status:500});
  await post('plan',{preferences,provider:'qwen'},502,'UPSTREAM_ERROR');
  assert.equal(ledger.prepare('SELECT total_tokens FROM ai_usage').get()?.total_tokens,45);
  ledger.exec("CREATE TEMP TRIGGER reject_settlement BEFORE UPDATE ON ai_usage BEGIN SELECT RAISE(ABORT,'ledger failure'); END");
  try {
    globalThis.fetch=async()=>modelResponse();
    await post('plan',{preferences,provider:'qwen'},503,'AI_USAGE_UNAVAILABLE');
    assert.equal(ledger.prepare('SELECT billing_status FROM ai_usage ORDER BY rowid DESC LIMIT 1').get()?.billing_status,'reserved');
  } finally {ledger.exec('DROP TRIGGER reject_settlement');}
});

test("AI rejects ingredient exclusions including aliases", async () => {
  globalThis.fetch = async () => modelResponse();
  await post("plan", { preferences: { ...preferences, avoid: ["西红柿"] }, apiKey: "test-only" }, 502, "AI_CONSTRAINT_MISMATCH");
  globalThis.fetch = async () => modelResponse({ recipes: [{ ...recipe, ingredients: [...recipe.ingredients, { name: "北豆腐", quantity: 100, unit: "g", category: "豆奶制品" }] }] });
  await post("plan", { preferences: { ...preferences, avoid: ["大豆"] }, apiKey: "test-only" }, 502, "AI_CONSTRAINT_MISMATCH");
});

test("AI rejects incomplete or duplicate schedules instead of silently accepting them", async () => {
  globalThis.fetch = async () => modelResponse();
  await post("plan", { preferences: { ...preferences, days: 2 }, apiKey: "test-only" }, 502, "AI_INVALID_PLAN");
  globalThis.fetch = async () => modelResponse({ schedule: [{ day: 0, meal: "晚餐", recipeId: "recipe-1" }, { day: 0, meal: "晚餐", recipeId: "recipe-1" }] });
  await post("plan", { preferences, apiKey: "test-only" }, 502, "AI_INVALID_PLAN");
});

test("vegetarian means egg/dairy are allowed while meat is refused", async () => {
  globalThis.fetch = async () => modelResponse();
  await post("plan", { preferences: { ...preferences, diet: "vegetarian" }, apiKey: "test-only" });
  globalThis.fetch = async () => modelResponse({ recipes: [{ ...recipe, ingredients: [...recipe.ingredients, { name: "鸡胸肉", quantity: 100, unit: "g", category: "肉蛋水产" }] }] });
  await post("plan", { preferences: { ...preferences, diet: "vegetarian" }, apiKey: "test-only" }, 502, "AI_CONSTRAINT_MISMATCH");
});

test("quick meals honor the same 15-minute limit as the local planner", async () => {
  globalThis.fetch = async () => modelResponse();
  await post("plan", { preferences: { ...preferences, diet: "quick" }, apiKey: "test-only" }, 502, "AI_CONSTRAINT_MISMATCH");
});

test("upstream model errors are readable without echoing the API key", async () => {
  globalThis.fetch = async () => Response.json({ error: { message: "Invalid model for key test-only" } }, { status: 400 });
  const data = await post("plan", { preferences, apiKey: "test-only" }, 502, "UPSTREAM_ERROR");
  assert.doesNotMatch(data.error, /Invalid model|test-only/);
  assert.ok(!data.error.includes("test-only"));
});

test('provider errors use HTTP/structured codes, never balance guesses or raw detail', async () => {
  for (const [provider,status,code,http,expected] of [
    ['deepseek',402,'',502,'AI_PROVIDER_BALANCE_INSUFFICIENT'],['qwen',403,'Arrearage',502,'AI_PROVIDER_BALANCE_INSUFFICIENT'],
    ['qwen',402,'unrecognized',502,'UPSTREAM_ERROR'],['deepseek',429,'',429,'AI_PROVIDER_RATE_LIMIT'],
    ['qwen',401,'',502,'AI_PROVIDER_AUTH_ERROR'],['deepseek',504,'',504,'AI_PROVIDER_TIMEOUT'],
    ['qwen',403,'AllocationQuota.FreeTierOnly',502,'AI_PROVIDER_QUOTA_EXHAUSTED'],['qwen',429,'insufficient_quota',502,'AI_PROVIDER_QUOTA_EXHAUSTED'],
  ] as const) {
    let calls=0;
    globalThis.fetch=async()=>{calls++;return Response.json({error:{code,message:'insufficient balance: private-value'}},{status});};
    const data=await post('plan',{preferences,provider,apiKey:'test-only'},http,expected);
    assert.doesNotMatch(data.error,/insufficient balance|private-value/);
    assert.equal(calls,1,'a provider failure must not dispatch a retry or fallback');
    assert.match(data.error,provider==='deepseek'?/DeepSeek/:/通义千问/);
  }
});

test("upstream redirects are rejected without forwarding credentials", async () => {
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    assert.equal(options?.redirect, "manual");
    return new Response(null, { status: 307, headers: { Location: "https://other.example.com/" } });
  };
  const data = await post("plan", { preferences, apiKey: "test-only" }, 502, "UPSTREAM_REDIRECT");
  assert.equal(calls, 1);
  assert.doesNotMatch(data.error, /other\.example\.com|test-only/);
});

test("Amap without a key leaves an explicit unconfigured result", async () => {
  await post("places", { action: "search", lng: 114, lat: 22 }, 400, "AMAP_KEY_REQUIRED");
});

test("Amap normalizes absent array fields and never invents price or walking time", async () => {
  globalThis.fetch = async () => Response.json({ status: "1", pois: [{ id: "poi1", name: "测试门店", location: "114.01,22.52", distance: "235", address: [], tel: [], type: "超市" }] });
  const data = await post("places", { action: "search", lng: 114, lat: 22, key: "test-only" });
  assert.equal(data.places[0].distance, 235);
  assert.equal(data.places[0].phone, "");
  assert.equal(data.distanceKind, "nearby");
  assert.equal(data.places[0].price, undefined);
  assert.equal(data.places[0].walkingMinutes, undefined);
});

test("Amap searches for supermarket POIs by default and keeps custom keywords", async () => {
  const searches: URL[] = [];
  globalThis.fetch = async input => {
    searches.push(new URL(String(input)));
    return Response.json({ status: "1", pois: [] });
  };
  const body = { action: "search", lng: 114, lat: 22, key: "test-only" };
  await post("places", body);
  await post("places", { ...body, keywords: "盒马鲜生" });
  assert.equal(searches[0].searchParams.get("types"), "060400");
  assert.equal(searches[0].searchParams.has("keywords"), false);
  assert.equal(searches[1].searchParams.get("keywords"), "盒马鲜生");
  assert.equal(searches[1].searchParams.has("types"), false);
});

test("Amap geocoding and coordinate conversion return the frontend contract", async () => {
  globalThis.fetch = async () => Response.json({ status: "1", geocodes: [{ formatted_address: "深圳市福田区", location: "114.01,22.52", level: "区县", city: "深圳市", province: "广东省" }] });
  const address = await post("places", { action: "geocode", address: "福田区", city: "深圳", key: "test-only" });
  assert.equal(address.locations[0].name, "深圳市福田区");
  assert.equal(address.locations[0].lng, 114.01);
  assert.equal(address.locations[0].city, "深圳市");
  globalThis.fetch = async () => Response.json({ status: "1", geocodes: [{ formatted_address: "北京市朝阳区", location: "116.46,39.91", city: [], province: "北京市" }] });
  const municipality = await post("places", { action: "geocode", address: "北京市朝阳区", key: "test-only" });
  assert.equal(municipality.locations[0].city, "北京市");
  globalThis.fetch = async (url) => {
    assert.equal(new URL(String(url)).searchParams.get("coordsys"), "gps");
    return Response.json({ status: "1", locations: "114.011,22.521" });
  };
  const coordinates = await post("places", { action: "convert", lng: 114, lat: 22, key: "test-only" });
  assert.equal(coordinates.lng, 114.011);
  assert.equal(coordinates.lat, 22.521);
});

test("Amap failure status and invalid coordinates are not treated as success", async () => {
  globalThis.fetch = async () => Response.json({ status: "0", infocode: "10001" });
  const data = await post("places", { action: "search", lng: 114, lat: 22, key: "test-only" }, 502, "AMAP_QUERY_FAILED");
  assert.match(data.error, /Key 无效/);
  await post("places", { action: "search", lng: null, lat: 22, key: "test-only" }, 400, "INVALID_REQUEST");
});

test("AI can select a canonical catalog recipe without regenerating ingredients", async () => {
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(String(options?.body));
    const input = JSON.parse(payload.messages[1].content);
    const selected = input.catalog.find((r: { id: string }) => r.id === "cn-pepper-egg-rice");
    assert.ok(selected);
    return modelResponse({recipes:[],schedule:[{day:0,meal:"晚餐",recipeId:selected.id}]});
  };
  const data = await post("plan",{preferences:{...preferences,people:4},prompt:"青椒炒蛋盖饭",apiKey:"test-only"});
  assert.equal(data.slots[0].recipe.source,"食刻内置菜谱");
  const chosen = data.slots[0].recipe as {source:string;servings?:number;ingredients?:{name:string;quantity:number}[]};
  assert.equal(chosen.servings,4);
  assert.equal(chosen.ingredients?.find(i=>i.name==="鸡蛋")?.quantity,8);
});


test("fitness profile is validated before upstream and limited to a single person", async () => {
  const fitness = {age:25,heightCm:175,weightKg:70,sex:"male",activity:"sedentary",goal:"maintain",trainingDays:[3],trainingCalories:400,startDate:"2026-12-02",periodSupport:false,confirmed:true};
  await post("plan", {preferences,fitness,apiKey:"test-only"},400,"INVALID_FITNESS_PROFILE");
  await post("plan", {preferences:{...preferences,people:1},fitness:{...fitness,confirmed:false},apiKey:"test-only"},400,"INVALID_FITNESS_PROFILE");
});

test("fitness prompts transmit derived targets, not raw body profile, and retain constraints", async () => {
  const fitness = {age:25,heightCm:175,weightKg:70,sex:"male",activity:"sedentary",goal:"maintain",trainingDays:[3],trainingCalories:400,startDate:"2026-12-02",periodSupport:true,confirmed:true};
  globalThis.fetch = async (_url, options) => {
    const payload=JSON.parse(String(options?.body));
    const user=JSON.parse(payload.messages[1].content);
    assert.equal(user.fitnessTargets[0].training,true);
    assert.equal(user.fitnessTargets[0].target.kcal,2409);
    assert.equal(user.fitnessTargets[0].meals[0].target.kcal,964);
    assert.equal(user.catalog.length,0);
    assert.ok(user.nutritionCare);
    for(const key of ["age","heightCm","weightKg","sex","startDate","periodSupport","trainingCalories","confirmed"]) assert.ok(!Object.hasOwn(user,key));
    assert.ok(!payload.messages[1].content.includes("weightKg"));
    return modelResponse({recipes:[{...recipe,servings:1}]});
  };
  const prompt = "请新做一份温热的番茄鸡蛋饭，分开装盘";
  const result=await post("plan",{preferences:{...preferences,people:1},fitness,prompt,apiKey:"test-only"});
  assert.equal(result.source, "ai");
  assert.equal(result.slots.length,1);
  assert.ok(!JSON.stringify(result).includes("weightKg"));
  await post("plan",{preferences:{...preferences,people:1,avoid:["番茄"]},fitness,prompt,apiKey:"test-only"},502,"AI_CONSTRAINT_MISMATCH");
});
