import { afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { build } from 'esbuild';
import { initialOnboarding, type State } from '../lib/onboarding.ts';

let sql: DatabaseSync;
let retries: number;
let forcedConflicts: boolean;
const binding = {
  prepare(query: string) {
    return { bind(...params: SQLInputValue[]) {
      const stmt = sql.prepare(query);
      return {
        first: () => stmt.get(...params) ?? null,
        all: () => ({ success: true, results: stmt.all(...params) }),
        run: () => {
          if (/^SELECT\b/i.test(query)) return { success: true, results: stmt.all(...params) };
          const cas = query.startsWith('UPDATE account_onboarding');
          const meta = cas && forcedConflicts ? { changes: 0 } : stmt.run(...params);
          if (cas && !meta.changes) retries++;
          return { success: true, meta };
        },
      };
    } };
  },
  batch(statements: {run():unknown}[]) {
    sql.exec('BEGIN');
    try { const result = statements.map(statement => statement.run()); sql.exec('COMMIT'); return result; }
    catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};
const g = globalThis as typeof globalThis & { onboardingDB?: typeof binding };
let api: typeof import('../app/api/onboarding/route') & typeof import('../lib/onboarding-store') & typeof import('../lib/account-data-store') & typeof import('../lib/history-store') & {
  nutrition: typeof import('../app/api/onboarding/nutrition/route').POST;
  dietLog: typeof import('../app/api/diet-logs/route').POST;
  profile: typeof import('../app/api/profile/route').PUT;
  plan: typeof import('../app/api/plan/route').POST;
  amap: typeof import('../app/api/places/route').POST;
  google: typeof import('../app/api/google-places/route').POST;
};
before(async () => {
  const bundle = await build({ stdin: { contents: `
    export * from './app/api/onboarding/route';
    export {POST as plan} from './app/api/plan/route';
    export {POST as amap} from './app/api/places/route';
    export {POST as google} from './app/api/google-places/route';
    export * from './lib/onboarding-store';
    export * from './lib/account-data-store';
    export * from './lib/history-store';
    export {POST as nutrition} from './app/api/onboarding/nutrition/route';
    export {POST as dietLog} from './app/api/diet-logs/route';
    export {PUT as profile} from './app/api/profile/route';
  `, resolveDir: process.cwd() }, platform: 'node', bundle: true, format: 'esm', write: false, plugins: [{ name: 'db', setup(plugin) {
    plugin.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path:'env', namespace:'test' }));
    plugin.onLoad({ filter: /.*/, namespace:'test' }, () => ({ contents:'export const env={get DB(){return globalThis.onboardingDB}}' }));
  } }] });
  api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
});
const migrations = new URL('../drizzle/', import.meta.url);
const files = readdirSync(migrations).filter(name => /^\d{4}_.*\.sql$/.test(name)).sort();
function migrate(min: number, max: number) {
  for (const file of files.filter(name => +name.slice(0, 4) >= min && +name.slice(0, 4) <= max)) sql.exec(readFileSync(new URL(file, migrations), 'utf8'));
}
function account(id: string) {
  sql.prepare('INSERT INTO auth_accounts(id,issuer,subject,email) VALUES(?,?,?,?)').run(id, 'test', id, `${id}@example.test`);
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(createHash('sha256').update(id.repeat(64)).digest('hex'), id, Date.now() + 60_000);
}
beforeEach(() => { sql = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true }); g.onboardingDB = binding; retries = 0; forcedConflicts = false; migrate(0, 19); account('a'); account('b'); });
afterEach(() => { sql.close(); delete g.onboardingDB; });
const origin = 'https://onboarding.test';
function request(id = 'a', body?: unknown, changes?: Record<string,string|null>, method = body === undefined ? 'GET' : 'POST') {
  const headers = new Headers({ cookie:`__Host-shike_session=${id.repeat(64)}`, origin, 'X-Shike-Expected-Account':id, 'Content-Type':'application/json' });
  for (const [key,value] of Object.entries(changes ?? {})) {
    if (value === null) headers.delete(key);
    else headers.set(key, value);
  }
  return new Request(origin + '/api/onboarding', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function expectStatus(response: Promise<Response>, status: number) {
  const r = await response; assert.equal(r.status, status, await r.clone().text()); return r;
}
async function read(id = 'a') {
  const r = await expectStatus(api.GET(request(id)), 200);
  assert.match(r.headers.get('cache-control')!, /no-store/);
  return r.json() as Promise<{state: State; returning: boolean}>;
}

test('migration freezes legacy eligibility and restart survives reload; export and account erasure are scoped', async () => {
  sql.exec("INSERT INTO cloud_favorites(account_id,id,kind,title,payload,updated_at) VALUES('a','old','recipe','old','{}','now')");
  sql.exec("INSERT INTO account_profiles(account_id,nickname,map_mode,updated_at) VALUES('b','Name','amap','now')");
  migrate(20,20);
  assert.deepEqual(await read(), { returning:true, state:{...initialOnboarding(), welcome:'skipped', checklistDismissed:true} });
  await expectStatus(api.POST(request('a', {op:'restart'})), 200);
  assert.deepEqual(await read(), { returning:true, state:{...initialOnboarding(), welcome:'active'} });
  // Feature use after rollout, even before the first GET, never makes an inactive account legacy.
  const b = await api.recordOnboardingTask('b', 'first_plan_generated');
  assert.equal(b.returning, false);
  assert.equal((await read('b')).state.welcome, 'new');
  const page = await api.exportPage(binding as unknown as D1Database, 'a', '17:0');
  assert.equal(page.table, 'account_onboarding');
  assert.deepEqual(page.rows, [{ returning:1, state:(await read()).state }]);
  sql.exec("DELETE FROM auth_accounts WHERE id='a'");
  assert.equal(sql.prepare("SELECT account_id FROM account_onboarding WHERE account_id='a'").get(), undefined);
  await expectStatus(api.GET(request()), 401);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), []);
});

test('command boundary rejects absent/mismatched identity, cross-origin, oversize and forged completion', async () => {
  migrate(20,20);
  await expectStatus(api.GET(request('a',undefined,{cookie:null})),401);
  await expectStatus(api.GET(request('a',undefined,{'X-Shike-Expected-Account':null})),401);
  await expectStatus(api.POST(request('a',{op:'restart'},{'X-Shike-Expected-Account':'b'})),401);
  await expectStatus(api.POST(request('a',{op:'restart'},{origin:'https://other.test'})),403);
  await expectStatus(api.POST(request('a',{op:'restart'},{origin:null})),403);
  await expectStatus(api.GET(request('a',undefined,{'sec-fetch-site':'same-site'})),403);
  await expectStatus(api.POST(request('a',{op:'restart'},{'content-type':'text/plain'})),415);
  await expectStatus(api.POST(request('a',{op:'restart',extra:'x'.repeat(4096)})),413);
  for (const body of [{op:'task',id:'first_plan_generated',status:'completed'}, {op:'restart',accountId:'b'},
    {op:'welcome-step',step:4}, {op:'merge',state:initialOnboarding()}]) await expectStatus(api.POST(request('a',body)),400);
  assert.deepEqual(await read(), { returning:false, state:initialOnboarding() });
});

test('CAS retries the original command against a newer state and caps contention', async () => {
  migrate(20,20);
  await read();
  await Promise.all([
    api.applyOnboardingCommand('a',{op:'goal',value:{primary:'fitness',selected:['fitness']}}),
    api.applyOnboardingCommand('a',{op:'welcome-step',step:2}),
    api.recordOnboardingTask('a','first_store_search'),
  ]);
  const {state} = await read();
  assert.ok(retries > 0);
  assert.equal(state.welcomeStep, 2);
  assert.equal(state.goal?.primary, 'fitness');
  assert.deepEqual(state.completedTasks, ['first_store_search']);
  await expectStatus(api.POST(request('a',{op:'task',id:'first_store_search',status:'skipped'})),200);
  assert.deepEqual((await read()).state.skippedTasks, []);
  assert.deepEqual((await read('b')).state.completedTasks, []);
  retries = 0; forcedConflicts = true;
  await expectStatus(api.POST(request('a',{op:'checklist',dismissed:true})),409);
  assert.equal(retries, 6);
});

const preferences = {people:1,days:1,meals:['午餐'],diet:'balanced',avoid:[],maxMinutes:30,budget:20};
const recipe = {id:'r',title:'番茄',description:'炒番茄',servings:1,minutes:10,tags:[],ingredients:[{name:'番茄',unit:'g',quantity:100,category:'蔬菜水果'}],steps:['翻炒番茄']};
const snapshot = {preferences,slots:[{id:'s',day:0,meal:'午餐',recipe}],startDate:'2026-01-01',checked:[],extras:[],method:'local',mode:'ordinary'};
const save = (id: string, data: unknown = snapshot, expectedVersion = 0) => ({action:'save',id,title:'Plan',snapshot:data,expectedVersion});

test('shopping only completes for newly committed original saves; nutrition only accepts an owned effective stored version', async () => {
  migrate(20,20);
  const imported = randomUUID(), copied = randomUUID(), planId = randomUUID();
  await api.saveHistory('a',imported,'Imported',0,snapshot);
  await api.mutateHistory('a',{action:'copy',id:imported,newId:copied});
  await api.mutateHistory('a',save(copied,snapshot,1));
  await api.mutateHistory('a',{action:'rename',id:imported,expectedVersion:1,title:'Renamed'});
  assert.deepEqual((await read()).state.completedTasks,[]);
  await expectStatus(api.nutrition(request('a',{planId:imported,version:1})),404);
  const target = {kcal:300,protein:15,carbs:30,fat:10};
  const fitnessPlan = {bmr:1500,averageTdee:2000,restTdee:1800,trainingTdee:2200,rest:target,training:target,periodSupport:false,
    days:[{day:0,date:snapshot.startDate,training:false,target,meals:[{meal:'午餐',target}]}]};
  await api.mutateHistory('a',save(planId,{...snapshot,method:'fitness',mode:'fitness',fitnessPlan}));
  await api.mutateHistory('a',save(planId,snapshot,1));
  assert.deepEqual((await read()).state.completedTasks,['first_shopping_list']);
  await expectStatus(api.nutrition(request('a',{planId,version:2})),404);
  await expectStatus(api.nutrition(request('b',{planId,version:1})),404);
  await expectStatus(api.nutrition(request('a',{planId,version:'1'})),400);
  await expectStatus(api.nutrition(request('a',{planId,version:1,reports:{}})),400);
  assert.deepEqual(await (await expectStatus(api.nutrition(request('a',{planId,version:1})),200)).json(),{ok:true});
  await expectStatus(api.nutrition(request('a',{planId,version:1})),200);
  assert.deepEqual((await read()).state.completedTasks,['first_shopping_list','nutrition_viewed']);
  assert.deepEqual((await read('b')).state.completedTasks,[]);
});

test('profile and diet-log milestones require successful qualifying writes', async () => {
  migrate(20,20);
  const profile = (body:unknown, headers?:Record<string,string>) => api.profile(request('a',body,headers,'PUT'));
  await expectStatus(profile({nickname:'Name'}),200);
  await expectStatus(profile({defaults:preferences}),200);
  const dietary = {defaults:preferences,hard:{allergies:[],exclusions:[],dietaryPattern:'omnivore',lactoseFree:false},
    soft:{liked:[],disliked:[],pantry:[],cuisines:[],equipment:[],methods:[],flavors:[],skill:''}};
  await expectStatus(profile({dietary},{'X-Shike-Profile-Version':'stale'}),409);
  const meal = {action:'save',id:randomUUID(),date:'2020-01-02',meal:'午餐',expectedVersion:0,payload:{title:'Meal',source:'manual',status:'skipped',ingredients:[]}};
  await expectStatus(api.dietLog(request('a',meal)),200);
  const consumed = {...meal,payload:{...meal.payload,status:'consumed'}};
  await expectStatus(api.dietLog(request('a',consumed)),409);
  assert.deepEqual((await read()).state.completedTasks,[]);
  await expectStatus(api.dietLog(request('a',{...consumed,expectedVersion:1})),200);
  await expectStatus(profile({dietary}),200);
  assert.deepEqual((await read()).state.completedTasks,['first_meal_logged','profile_completed']);
  assert.equal((await read()).returning,false);
});

test('AI completion follows validated AI success and never trusts a claimed source', async t => {
  migrate(20,20);
  let answer: unknown = {recipes:[],schedule:[{day:0,meal:'午餐',recipeId:'missing'}],explanation:'Meal'};
  t.mock.method(globalThis,'fetch',async () => Response.json({choices:[{message:{content:JSON.stringify(answer)}}]}));
  const body = {apiKey:'byok-fixture',preferences,source:'ai'};
  await expectStatus(api.plan(request('a',body)),502);
  assert.deepEqual((await read()).state.completedTasks,[]);
  const candidate = {...recipe,ingredients:[...recipe.ingredients,{name:'菜油',unit:'g',quantity:5,category:'调味配料'}],steps:['切番茄','翻炒番茄']};
  answer = {recipes:[candidate],schedule:[{day:0,meal:'午餐',recipeId:'r'}],explanation:'Meal'};
  const response = await expectStatus(api.plan(request('a',body)),200);
  assert.equal((await response.json() as {source:string}).source,'ai');
  assert.deepEqual((await read()).state.completedTasks,['first_plan_generated']);
  assert.deepEqual((await read('b')).state.completedTasks,[]);
});

test('Amap and Google complete only for nonempty normalized store searches and verified owners', async t => {
  migrate(20,20);
  const settings = {GOOGLE_MAPS_SERVER_KEY:'test-maps-key',AUTH_RATE_SECRET:'f'.repeat(32)};
  for (const [key,value] of Object.entries(settings)) {
    const original = process.env[key];
    t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
    process.env[key] = value;
  }
  const center = {latitude:3,longitude:101};
  let valid = false;
  t.mock.method(globalThis,'fetch',async (input: URL | Request) => {
    const url = input instanceof URL ? input.href : input.url;
    if (url.includes('/place/around')) return Response.json({status:'1',pois:[{name:'Market',location:valid?'101,3':'invalid'}]});
    return Response.json({places:[{id:'store',displayName:{text:'Market'},location:valid?center:{latitude:5,longitude:101}}]});
  });
  const amap = {action:'search',key:'test-amap-key',lng:101,lat:3};
  const google = {method:'text',query:'Market',...center};
  await expectStatus(api.amap(request('a',amap)),200);
  await expectStatus(api.google(request('b',google)),200);
  assert.deepEqual((await read()).state.completedTasks,[]);
  assert.deepEqual((await read('b')).state.completedTasks,[]);
  valid = true;
  await expectStatus(api.amap(request('a',amap,{cookie:null})),200);
  await expectStatus(api.google(request('b',google,{'X-Shike-Expected-Account':'a'})),200);
  assert.deepEqual((await read()).state.completedTasks,[]);
  assert.deepEqual((await read('b')).state.completedTasks,[]);
  await expectStatus(api.amap(request('a',amap)),200);
  await expectStatus(api.google(request('b',google)),200);
  for (const id of ['a','b']) assert.deepEqual((await read(id)).state.completedTasks,['first_store_search']);
});
