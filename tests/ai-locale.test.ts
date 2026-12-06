import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {reportWindow} from '../lib/diet-insights.ts';
import {readInsights} from '../lib/diet-insights-store.ts';
import {accountNutrition,type LogPayload} from '../lib/diet-log.ts';
import {weeklyFacts,weeklyVersion} from '../lib/insights-presentation.ts';

const names=['plan','fitness','diet-insights/explain','weekly-optimization'] as const;
type Name=typeof names[number];
type Post=(request:Request)=>Promise<Response>;
const origin='https://locale-test.invalid';
const preferences={people:1,days:1,meals:['晚餐'],diet:'balanced',avoid:[],maxMinutes:30,budget:100};
const recipe={id:'new-recipe',title:'Tomato rice',description:'A simple tomato rice dish.',servings:1,minutes:20,tags:['Home cooking'],steps:['Cook the rice.','Heat the tomatoes and serve with rice.'],ingredients:[{name:'番茄',quantity:150,unit:'g',category:'蔬菜水果'},{name:'大米',quantity:80,unit:'g',category:'主食杂粮'}]};
type Failure={code:string;error:string};
type PlanResult={explanation:string;slots:{meal:string;recipe:typeof recipe}[];usage:{totalTokens:number}};

const env: Record<string, unknown> = {};
Object.assign(globalThis,{aiLocaleTestEnv:env});
const routesPromise=build({stdin:{contents:names.map((name,i)=>`export {POST as post${i}} from './app/api/${name}/route';`).join('\n'),resolveDir:process.cwd()},platform:'node',format:'esm',bundle:true,write:false,plugins:[{
  name:'local-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const env=globalThis.aiLocaleTestEnv;'}));},
}]}).then(b=>import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64')) as Promise<Record<string,Post>>);
async function request(name:Name,locale?:string,body:unknown={},extra:Record<string,string>={}){
  const routes=await routesPromise;
  return routes['post'+names.indexOf(name)](new Request(`${origin}/api/${name}`,{method:'POST',headers:{origin,'Content-Type':'application/json',...(locale===undefined?{}:{'X-Shike-Locale':locale}),...extra},body:JSON.stringify(body)}));
}

test('all four locale endpoints reject explicit unsupported and multi-value headers before dispatch',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request');});
  for(const name of names)for(const locale of ['fr','zh','en, zh-CN','']){
    const response=await request(name,locale);
    assert.equal(response.status,400);
    assert.equal((await response.json() as Failure).code,'INVALID_LOCALE');
  }
  assert.equal(fetch.mock.callCount(),0);
});

test('plan system prompt localizes new model prose, preserves canonical recipe data and unchanged user note',async t=>{
  const note='个人备注：想吃番茄';
  Object.assign(env,{DEEPSEEK_API_KEY:'hosted-fixture',DASHSCOPE_API_KEY:'qwen-fixture'});
  const systems:string[]=[];
  let error=false,catalog=false;
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    assert.equal(url,'https://api.deepseek.com/chat/completions');
    const input=JSON.parse(String(init.body));
    assert.equal(input.model,'fixture-model');
    assert.equal(input.messages[0].role,'system');
    systems.push(input.messages[0].content);
    const {note:sentNote,preferences:sentPreferences,catalog:items}=JSON.parse(input.messages[1].content);
    assert.equal(sentNote,note);
    assert.deepEqual(sentPreferences,preferences);
    if(error)return Response.json({error:{message:'provider-private-text'}},{status:403});
    const output={recipes:catalog?[]:[recipe],schedule:[{day:0,meal:'晚餐',recipeId:catalog?items.find((r:{meals:string[]})=>r.meals.includes('晚餐')).id:recipe.id}],explanation:'These ingredients can be reused.'};
    return Response.json({choices:[{message:{content:JSON.stringify(output)}}],usage:{prompt_tokens:20,completion_tokens:22,total_tokens:42}});
  });
  const payload={preferences,prompt:note,apiKey:'own-fixture',model:'fixture-model'};
  for(const locale of [undefined,'zh-CN','en']){
    const res=await request('plan',locale,payload);
    assert.equal(res.status,200);
    const result=await res.json() as PlanResult;
    assert.equal(result.explanation,'These ingredients can be reused.');
    assert.equal(result.slots[0].meal,'晚餐');
    assert.equal(result.slots[0].recipe.title,recipe.title);
    assert.deepEqual(result.slots[0].recipe.ingredients,recipe.ingredients);
    assert.equal(result.usage.totalTokens,42);
  }
  assert.equal(systems[0],systems[1]);
  assert.match(systems[0],/中文家常膳食规划助手/);
  assert.match(systems[2],/recipe titles, descriptions, tags, cooking steps, and plan explanation in natural English/);
  assert.match(systems[2],/canonical Chinese ingredient names/);
  catalog=true;
  const zh=await (await request('plan','zh-CN',payload)).json() as PlanResult;
  const en=await (await request('plan','en',payload)).json() as PlanResult;
  assert.deepEqual(zh.slots,en.slots);
  error=true;
  const failure=await request('plan','en',payload);
  assert.equal(failure.status,502);
  assert.deepEqual(await failure.json(),{code:'AI_PROVIDER_AUTH_ERROR',error:'The model provider rejected the credentials or configuration.'});
});

test('fitness and weekly plan errors retain status and codes with an English header',async()=>{
  for(const [name,code,status] of [['fitness','INVALID_FITNESS_REQUEST',400],['weekly-optimization','AUTH_REQUIRED',401]] as const){
    for(const locale of [undefined,'en']){
      const res=await request(name,locale);
      assert.equal(res.status,status);
      const data=await res.json() as Failure;
      assert.equal(data.code,code);
      assert.equal(/\p{Script=Han}/u.test(data.error),locale===undefined);
    }
  }
});

test('English insight renders verified facts only, preserving consent and actual usage accounting',async t=>{
  const now=new Date().toISOString(),end=now.slice(0,10),token='ad'.repeat(32),owner='owner';
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
  sql.exec("INSERT INTO auth_accounts(id,issuer,subject,email,membership) VALUES('owner','local','owner','private@fixture.invalid','plus')");
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
  sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run(hash,owner,Date.now()+60000);
  const payload:LogPayload={source:'manual',title:'private-meal',status:'consumed',ingredients:[{name:'番茄',quantity:100,unit:'g',category:'蔬菜水果'}]};
  sql.prepare('INSERT INTO dietary_logs VALUES(?,?,?,?,?,?,?,?)').run(owner,crypto.randomUUID(),end,'晚餐',1,JSON.stringify(payload),JSON.stringify(accountNutrition(payload)),now);
  const db={prepare:(s:string)=>({bind:(...a:SQLInputValue[])=>({run:()=>({success:true,meta:sql.prepare(s).run(...a)}),first:()=>sql.prepare(s).get(...a)??null,all:()=>({success:true,results:sql.prepare(s).all(...a)})})}),batch:(ss:{all:()=>unknown}[])=>ss.map(s=>s.all())} as unknown as D1Database;
  Object.assign(env,{DB:db,DEEPSEEK_API_KEY:'local-fixture',INSIGHTS_AI_ENABLED:'true'});
  t.after(()=>Reflect.deleteProperty(globalThis,'aiLocaleTestEnv'));
  const report=await readInsights(db,owner,reportWindow(new URLSearchParams({end}),now),now);
  const fetch=t.mock.method(globalThis,'fetch',async(_url:string,init:RequestInit)=>{
    const {messages}=JSON.parse(String(init.body));
    assert.deepEqual(JSON.parse(messages[1].content),weeklyFacts(report));
    return Response.json({choices:[{message:{content:JSON.stringify({focus:['protein','coverage'],text:'untrusted free text'})}}],usage:{total_tokens:42}});
  });
  const body={consent:false,requestId:crypto.randomUUID(),version:weeklyVersion(report),zone:'UTC',end};
  const headers={'X-Shike-Expected-Account':owner,cookie:'__Host-shike_session='+token};
  const blocked=await request('diet-insights/explain','en',body,headers);
  assert.equal(blocked.status,400);
  assert.match((await blocked.json() as Failure).error,/^Confirm that you agree/);
  assert.equal(fetch.mock.callCount(),0);
  const res=await request('diet-insights/explain','en',{...body,consent:true},headers);
  assert.equal(res.status,200);
  const {explanation}=await res.json() as {explanation:string};
  assert.match(explanation,/^Average known protein subtotal: .+\nDays with food records: 1 of 7\./);
  assert.doesNotMatch(explanation,/untrusted|private|\p{Script=Han}/u);
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(sql.prepare('SELECT billing_status,total_tokens FROM ai_usage').all().map(Object.values),[['charged',42]]);
});
