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
type ApiName = "plan" | "places" | "mealie" | "config";
type PostApiName = Exclude<ApiName, "config">;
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
  mealie: { imported: number; recipes: unknown[]; message: string };
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const names: ApiName[] = ["plan", "places", "mealie", "config"];
const routes = {} as Record<ApiName, ApiRoute>;
const environmentKeys = ["DEEPSEEK_API_KEY", "AI_DAILY_REQUEST_LIMIT", "DASHSCOPE_API_KEY", "AMAP_WEB_KEY", "MEALIE_BASE_URL", "MEALIE_API_TOKEN"];
const originalEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;
let temporaryDirectory = "";
const ledger = new DatabaseSync(":memory:");
const d1 = {
  prepare: (sql: string) => ({
    bind: (...bindings: SQLInputValue[]) => ({
      run: async () => ({ meta: ledger.prepare(sql).run(...bindings) }),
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
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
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
  for (const key of environmentKeys) delete process.env[key];
  ledger.exec("DELETE FROM ai_usage");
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
  process.env.MEALIE_BASE_URL = "https://owned.example.com";
  process.env.MEALIE_API_TOKEN = "test-mealie-secret";
  const response = await routes.config.GET!();
  const data = await response.json();
  assert.deepEqual(data, { deepseek: true, qwen: false, amap: false, mealie: true });
  assert.ok(!JSON.stringify(data).includes("secret"));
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

test("the public DeepSeek plan uses the shared key and records exact provider usage and cost bands", async () => {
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
  assert.equal(usage?.off_peak_cny_e8, 203200);
  assert.equal(usage?.peak_cny_e8, 406400);
  assert.ok(!JSON.stringify(result).includes("test-server-secret"));
});

test("a rejected plan keeps its billed tokens and missing usage stays unknown", async () => {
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
  assert.equal(rejected.total_tokens, 1300);
  assert.equal(rejected.cache_hit_tokens, null);
  assert.equal(rejected.off_peak_cny_e8, null);
  assert.equal(missing.total_tokens, null);
});

test("the shared key has an atomic daily limit and requires a working ledger", async () => {
  process.env.DEEPSEEK_API_KEY = "test-server-secret";
  process.env.AI_DAILY_REQUEST_LIMIT = "1";
  let calls = 0;
  globalThis.fetch = async () => { calls++; return modelResponse(); };
  const results = await Promise.all([1, 2].map(() => routes.plan.POST!(request("plan", { preferences }))));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 429]);
  assert.equal(calls, 1);
  workerGlobals.shikeTestDb = undefined;
  await post("plan", { preferences }, 503, "AI_USAGE_UNAVAILABLE");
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
  assert.match(data.error, /Invalid model/);
  assert.ok(!data.error.includes("test-only"));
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

test("Mealie rejects local, private numeric, and credential-bearing URLs", async () => {
  for (const baseUrl of ["http://localhost:9000", "https://127.0.0.1", "https://169.254.169.254", "https://user:password@valid.example.com", "https://mealie.internal"]) {
    await post("mealie", { baseUrl, token: "test-only" }, 400, "INVALID_REQUEST");
  }
});

test("server-owned Mealie tokens never follow a user-supplied different hostname", async () => {
  process.env.MEALIE_BASE_URL = "https://owned.example.com";
  process.env.MEALIE_API_TOKEN = "test-server-secret";
  await post("mealie", { baseUrl: "https://another.example.com" }, 400, "MEALIE_TOKEN_REQUIRED");
});

test("Mealie list summaries are fetched as complete recipes and preserve raw import data", async () => {
  const rawRecipe = { name: "番茄炒蛋", slug: "tomato-eggs", recipeIngredient: [{ quantity: 2, food: { name: "番茄" }, unit: { name: "个" } }] };
  const called: string[] = [];
  globalThis.fetch = async (url, options) => {
    called.push(String(url));
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test-only");
    return Response.json(called.length === 1 ? { items: [{ slug: "tomato-eggs" }] } : rawRecipe);
  };
  const data = await post("mealie", { baseUrl: "https://owned.example.com", token: "test-only" });
  assert.equal(data.imported, 1);
  assert.deepEqual(data.recipes[0], rawRecipe);
  assert.equal(called[1], "https://owned.example.com/api/recipes/tomato-eggs");
});

test("an empty Mealie library is a successful empty import with a useful message", async () => {
  globalThis.fetch = async () => Response.json({ items: [] });
  const data = await post("mealie", { baseUrl: "https://owned.example.com", token: "test-only" });
  assert.equal(data.imported, 0);
  assert.deepEqual(data.recipes, []);
  assert.match(data.message, /没有/);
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
