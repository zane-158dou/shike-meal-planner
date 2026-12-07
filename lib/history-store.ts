import { z } from 'zod';
import { cloudDb } from './cloud-boundary';
import { weeklyDigest } from './weekly-proof';
import { ApiError } from './server-helpers';
import { EFFECTIVE_PLUS_SQL } from './entitlements';
import { requireWeeklyPlus } from './weekly-usage';
import { aggregateIngredients, type Recipe } from './meal-engine';
import { constraintSchema, mealName, preferencesSchema } from './fitness-planning-schema';
import { fitWithSaved } from './profile-planning';
import { allowed } from './profile-policy-server';
import type { DietaryProfile } from './profile-types';
import { calculateRecipe, macroKeys, macroMap, withinTolerance } from './nutrition-engine';
import { tryOnboardingTask } from './onboarding-store';

const invalid = (s='餐单数据无效。'):never => {throw new ApiError(s);};
const conflict = ():never => {throw new ApiError('版本冲突，请刷新后重试。',409,'HISTORY_CONFLICT');};
const missing = ():never => {throw new ApiError('记录不存在。',404,'NOT_FOUND');};
function parse<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S> {
  const r=schema.safeParse(value);return r.success?r.data:invalid();
}
const text=(n:number)=>z.string().trim().min(1).max(n);
const uuid=z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
const key=text(160).refine(s=>!Object.hasOwn(Object.prototype,s)&&s!=='prototype');
const titleSchema=text(120), ver=z.number().int().safe().nonnegative().max(2**31-1);
const method=z.enum(['local','ai','fitness','manual']), mode=z.enum(['ordinary','fitness']);
const quantity=z.number().finite().positive().max(50000);
const ingredient=z.object({name:text(80),quantity,unit:text(20),category:text(40)});
const recipe=z.object({id:key,title:text(160),description:z.string().max(1200),servings:z.number().int().min(1).max(16),
  minutes:z.number().int().min(1).max(300),tags:z.array(text(40)).max(20),ingredients:z.array(ingredient).min(1).max(50),
  steps:z.array(text(1200)).min(1).max(30),tone:z.string().max(40).default('green'),emoji:z.string().max(20).default('🍲'),
  source:text(150).optional(),sourceUrl:z.string().url().max(1024).regex(/^https?:\/\//i).optional()});
const slot=z.object({id:key,day:z.number().int().min(0).max(6),meal:mealName,recipe});
const slots=z.array(slot).min(1).max(21).refine(a=>new Set(a.map(s=>s.id)).size===a.length && new Set(a.map(s=>s.day+s.meal)).size===a.length);
const date=z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(s=>{const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().startsWith(s);});
const metric=z.number().finite().min(0).max(20000);
const macros=z.object({kcal:metric,protein:metric,carbs:metric,fat:metric});
const fitness=z.object({bmr:metric,averageTdee:metric,restTdee:metric,trainingTdee:metric,rest:macros,training:macros,periodSupport:z.boolean(),
  days:z.array(z.object({day:z.number().int().min(0).max(6),date,training:z.boolean(),target:macros,meals:z.array(z.object({meal:mealName,target:macros})).min(1).max(3)})).min(1).max(7)});
const snap=z.object({preferences:preferencesSchema,slots,startDate:date,checked:z.array(key).max(1200),extras:z.array(ingredient.extend({id:key,recipes:z.array(text(160)).max(100)})).max(100),
  method,mode,explanation:z.string().max(8000).optional(),model:text(100).optional(),usageId:uuid.optional(),nutritionSnapshotId:uuid.optional(),fitnessPlan:fitness.optional(),weeklyReport:z.record(z.unknown()).optional(),reports:z.record(key,z.unknown()).optional()});
function bound(v:unknown) {const s=JSON.stringify(v);if(!s||new TextEncoder().encode(s).length>1024*1024) invalid('记录过大。');}
function canonical(value:unknown):string { return JSON.stringify(value,(_k,v)=>v && typeof v==='object' && !Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v); }
async function receipt(v:unknown) {return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,'0')).join('');}
const dietQuery='(SELECT dietary FROM account_profiles WHERE account_id=?)';
const seqQuery='(SELECT updated_at FROM account_profiles WHERE account_id=?)';
type Policy={diet:string|null;seq:string|null;hard:string|null};
async function readPolicy(db:D1Database,a:string){
  const policy=(await db.prepare(`SELECT ${dietQuery} diet,${seqQuery} seq,(SELECT json_object('allergies',ifnull(json_extract(input,'$.allergies'),json('[]')),'exclusions',ifnull(json_extract(input,'$.exclusions'),json('[]')),'lactoseFree',ifnull(json_extract(input,'$.lactoseFree'),0),'dietaryPattern',ifnull(json_extract(input,'$.dietaryPattern'),'omnivore')) FROM active_fitness_inputs WHERE account_id=?) hard`).bind(a,a,a).first<Policy>())!;
  const dietary:DietaryProfile|null=policy.diet?JSON.parse(policy.diet):null;
  const h=JSON.parse(policy.hard??'{}');const hard=fitWithSaved(constraintSchema.parse({...h,lactoseFree:!!h.lactoseFree}),dietary);
  return {policy,dietary,hard};
}
async function prepare(db:D1Database,a:string,id:string,raw:z.infer<typeof snap>,source:'saved'|'copied'|'imported') {
  const p=raw.preferences;
  if(raw.slots.length!==p.days*p.meals.length||raw.slots.some(s=>s.day>=p.days||!p.meals.includes(s.meal))) invalid('餐次不完整。');
  const {policy,dietary,hard}=await readPolicy(db,a);
  const recipes:Recipe[]=raw.slots.map(s=>s.recipe);
  if(raw.extras.length) recipes.push({...recipes[0],title:'自选食材',description:'',steps:[],ingredients:raw.extras});
  if(!recipes.every(r=>allowed(r,p,hard))) throw new ApiError('餐单不符合当前饮食限制。',422,'PROFILE_CONSTRAINT_MISMATCH');
  if(raw.nutritionSnapshotId && !await db.prepare('SELECT 1 FROM nutrition_snapshots WHERE account_id=? AND id=?').bind(a,raw.nutritionSnapshotId).first()) invalid('营养快照无效。');
  let model=raw.method==='ai'&&raw.model?parse(z.string().regex(/^[\w.:/-]{1,100}$/),raw.model):undefined;
  if(raw.usageId){
    if(raw.method!=='ai'||source!=='saved') invalid('用量关联无效。');
    const row=await db.prepare("SELECT model FROM ai_usage WHERE id=? AND account_id=? AND plan_id=? AND status='ok'").bind(raw.usageId,a,id).first<{model:string}>();
    if(!row) invalid('用量关联无效。');model=row!.model;
  }
  const shopping=[...aggregateIngredients(raw.slots,p.people),...raw.extras],ids=new Set(shopping.map(i=>i.id));
  if(ids.size!==shopping.length) invalid('采购条目标识重复。');
  // Never restore a caller's nutrition claims as verified calculations.
  const f=raw.fitnessPlan;
  if(f && (raw.mode!=='fitness'||f.days.length!==p.days||f.days.some((d,i)=>d.day!==i||d.date!==new Date(Date.parse(raw.startDate)+i*86400000).toISOString().slice(0,10)||d.meals.length!==p.meals.length||!p.meals.every(m=>d.meals.some(x=>x.meal===m))))) invalid('健身目标与餐次不符。');
  if(raw.weeklyReport!==undefined){
    if(!f || p.people!==1 || p.days!==7) throw new ApiError('七天报告与餐单不符。',422,'STALE_WEEKLY_REPORT');
    const digest=await weeklyDigest(p,raw.slots,f,raw.weeklyReport);
    const issued=await db.prepare("SELECT 1 FROM weekly_compute_usage WHERE account_id=? AND report_digest=? AND status='ok' LIMIT 1").bind(a,digest).first();
    if(!issued)throw new ApiError('七天报告未由本站为此账号和餐单生成，请重新计算或移除旧报告。',422,'STALE_WEEKLY_REPORT');
  }
  if(f && new Set(raw.slots.map(s=>s.recipe.id)).size!==raw.slots.length) invalid('健身餐次的核算标识重复。');
  if(raw.reports && Object.keys(raw.reports).some(k=>!f||!raw.slots.some(s=>s.recipe.id===k))) invalid();
  const reports=f?Object.fromEntries(raw.slots.map(s=>{
    const target=f.days[s.day].meals.find(m=>m.meal===s.meal)!.target,n=calculateRecipe(s.recipe);
    // Restore bounded original portions, but derive all totals and links from the food database.
    const reported=raw.reports?.[s.recipe.id];
    const original=reported===undefined?null:parse(z.object({ingredients:z.array(z.object({originalName:text(80),unit:text(20),quantity,originalQuantity:quantity})).max(50)}),reported).ingredients;
    if(original && (original.length!==n.ingredients.length||original.some((v,i)=>v.originalName!==n.ingredients[i].originalName||v.unit!==n.ingredients[i].unit||v.quantity!==n.ingredients[i].quantity))) invalid('营养记录与最终食材不符。');
    const before=original?calculateRecipe({...s.recipe,ingredients:s.recipe.ingredients.map((v,i)=>({...v,quantity:original[i].originalQuantity}))}).macros:n.macros;
    return [s.recipe.id,{...n,target,before,after:n.macros,status:n.coverage===1&&!withinTolerance(n.macros,target)?'未达到规划目标':n.status,
      deviation:macroMap(k=>n.macros[k]-target[k]),ingredients:n.ingredients.map((v,i)=>({...v,originalQuantity:original?.[i].originalQuantity??v.quantity})),warnings:['依据保存时的最终份量复算。']}];})):undefined;
  const data={...raw,checked:[...new Set(raw.checked)].filter(k=>ids.has(k)),reports,model,shopping,dietarySnapshot:{dietary,hard},provenance:source==='saved'?(raw.method==='manual'?'manual':raw.usageId?'billed':'unverified'):source};
  bound(data);return {data,policy};
}
type Data=Awaited<ReturnType<typeof prepare>>['data'];
type Envelope={title:string;starred:boolean;receipt:string;data:Data};
async function version(db:D1Database,a:string,id:string,n?:number){
  const row=await db.prepare(`SELECT version,snapshot FROM meal_versions WHERE account_id=? AND plan_id=? ${n===undefined?'ORDER BY version DESC LIMIT 1':'AND version=?'}`).bind(a,id,...n===undefined?[]:[n]).first<{version:number;snapshot:string}>();
  return row?{version:row.version,entry:JSON.parse(row.snapshot) as Envelope}:null;
}

const calculatedValue = z.number().finite().nonnegative();
const macroValues = z.object({kcal:calculatedValue, protein:calculatedValue, carbs:calculatedValue, fat:calculatedValue});
const maybeValue = calculatedValue.nullable();
const effectiveReport = z.object({
  databaseVersion: text(100), status: text(40), coverage: z.number().finite().min(0).max(1),
  target: macros, before: macroValues, after: macroValues,
  perServing: z.object({kcal:maybeValue, protein:maybeValue, carbs:maybeValue, fat:maybeValue}),
  ingredients: z.array(z.object({originalName: text(80), unit: text(20), quantity, originalQuantity: quantity})).min(1).max(50),
  warnings: z.array(z.string()),
});

/** A report must apply to a recipe in this exact persisted version and contain calculated values. */
export async function hasHistoryNutrition(accountId:string, planId:string, n:number) {
  const db = await cloudDb();
  const data = (await version(db,accountId,planId,n))?.entry?.data;
  if (data?.mode !== 'fitness' || !Array.isArray(data.slots)) return false;
  const reports = data.reports;
  const plan = fitness.safeParse(data.fitnessPlan);
  if (!plan.success || !reports || typeof reports !== 'object' || Array.isArray(reports)) return false;
  return data.slots.some(slot => {
    const recipe = slot?.recipe;
    if (!recipe || typeof recipe.id !== 'string' || !Object.hasOwn(reports, recipe.id)) return false;
    const target = plan.data.days.find(day => day.day === slot.day)?.meals.find(meal => meal.meal === slot.meal)?.target;
    const report = effectiveReport.safeParse(reports[recipe.id]);
    return report.success && !!target && macroKeys.every(key => target[key] === report.data.target[key]) &&
      Object.values(report.data.perServing).some(value => value !== null) &&
      Array.isArray(recipe.ingredients) && recipe.ingredients.length === report.data.ingredients.length &&
      report.data.ingredients.every((item,i) => item.originalName === recipe.ingredients[i]?.name &&
        item.unit === recipe.ingredients[i].unit && item.quantity === recipe.ingredients[i].quantity);
  });
}
async function replay(db:D1Database,a:string,id:string,n:number,r:string){const old=await version(db,a,id,n);if(old&&old.entry.receipt!==r) conflict();return old?{id,version:n}:null;}
async function commit(db:D1Database,a:string,id:string,expected:number,e:Envelope,policy?:Policy,weeklyAdmission=false){
  const now=new Date().toISOString(),n=expected+1;
  const guard=(policy?` AND ${dietQuery} IS ? AND ${seqQuery} IS ?`:'')+(weeklyAdmission?` AND EXISTS(SELECT 1 FROM auth_accounts a WHERE a.id=? AND ${EFFECTIVE_PLUS_SQL})`:'');
  const params=[...(policy?[a,policy.diet,a,policy.seq]:[]),...(weeklyAdmission?[a]:[])];
  const write=expected===0?db.prepare(`INSERT INTO meal_history (account_id,id,title,method,mode,version,starred,created_at,updated_at) SELECT ?,?,?,?,?,1,?,?,? WHERE NOT EXISTS(SELECT 1 FROM meal_tombstones WHERE account_id=? AND id=?)${guard} ON CONFLICT(account_id,id) DO NOTHING`).bind(a,id,e.title,e.data.method,e.data.mode,+e.starred,now,now,a,id,...params):
    db.prepare(`UPDATE meal_history SET title=?,method=?,mode=?,version=?,starred=?,updated_at=? WHERE account_id=? AND id=? AND version=?${guard}`).bind(e.title,e.data.method,e.data.mode,n,+e.starred,now,a,id,expected,...params);
  // changes() refers to the immediately preceding statement in this atomic D1 batch.
  const res=await db.batch([write,db.prepare('INSERT INTO meal_versions (account_id,plan_id,version,snapshot,created_at) SELECT ?,?,?,?,? WHERE changes()=1').bind(a,id,n,JSON.stringify(e),now)]);
  if(!res.every(x=>x.success)) throw new Error('history transaction failed');
  if(res[0].meta.changes===1) {
    if (policy && e.data.shopping.some(item => item.quantity > 0) &&
        e.data.provenance !== 'imported' && e.data.provenance !== 'copied') {
      try {
        // A later edit of a copied/imported plan must not grant the original-list milestone.
        const first = expected ? await db.prepare(`SELECT json_extract(snapshot,'$.data.provenance') AS provenance
          FROM meal_versions WHERE account_id=? AND plan_id=? AND version=1`).bind(a,id).first<{provenance:string|null}>() : null;
        if (!expected || ['manual','billed','unverified'].includes(first?.provenance ?? '')) {
          await tryOnboardingTask(a, 'first_shopping_list');
        }
      } catch { console.warn('Onboarding shopping milestone could not verify history provenance.'); }
    }
    return {id,version:n};
  }
  if(weeklyAdmission)await requireWeeklyPlus(db,a);
  return (await replay(db,a,id,n,e.receipt))??conflict();
}
async function save(accountId:string,id:string,title:string,expected:number,input:unknown,source:'saved'|'imported'|'copied',copyId?:string){
  parse(uuid,id);title=parse(titleSchema,title);parse(ver,expected);bound(input);const raw=parse(snap,input);
  if(source!=='saved'){raw.method='manual';delete raw.usageId;delete raw.model;}
  const db=await cloudDb(),r=await receipt(copyId?['copy',copyId]:[source,title,raw]);
  const done=await replay(db,accountId,id,expected+1,r);if(done)return done;
  if(!expected && await db.prepare('SELECT 1 FROM meal_tombstones WHERE account_id=? AND id=?').bind(accountId,id).first()) conflict();
  const old=expected?await version(db,accountId,id,expected):null;if(expected&&!old) conflict();
  const {data,policy}=await prepare(db,accountId,id,raw,source);
  // Existing owners may still check groceries on an already applied, unchanged report.
  // New plans, copies, or a changed weekly report need live authority at the write itself.
  const weeklyAdmission=raw.weeklyReport!==undefined&&(!old?.entry.data.weeklyReport||canonical(old.entry.data.weeklyReport)!==canonical(raw.weeklyReport)||canonical(old.entry.data.slots)!==canonical(raw.slots)||canonical(old.entry.data.preferences)!==canonical(raw.preferences)||canonical(old.entry.data.fitnessPlan)!==canonical(raw.fitnessPlan));
  return commit(db,accountId,id,expected,{data,title,starred:old?.entry.starred??false,receipt:r},policy,weeklyAdmission);
}
/** Trusted importer: imported plans never inherit AI billing associations. */
export function saveHistory(accountId:string,id:string,title:string,expectedVersion:number,snapshot:unknown){return save(accountId,id,title,expectedVersion,snapshot,'imported');}
export async function saveFavorite(a:string,id:string,kind:'recipe'|'combo',title:string,payload:unknown){
  parse(uuid,id);title=parse(titleSchema,title);parse(z.enum(['recipe','combo']),kind);bound(payload);
  const value=canonical(kind==='recipe'?parse(z.object({recipe}),payload):parse(z.object({slots}),payload));
  const db=await cloudDb();const result=await db.prepare('INSERT INTO cloud_favorites (account_id,id,kind,title,payload,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(account_id,id) DO NOTHING').bind(a,id,kind,title,value,new Date().toISOString()).run();
  if(!result.meta.changes&&!await db.prepare('SELECT 1 FROM cloud_favorites WHERE account_id=? AND id=? AND kind=? AND title=? AND payload=?').bind(a,id,kind,title,value).first()) conflict();
  return {id,version:1};
}
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('checkReuse'),id:uuid,preferences:preferencesSchema,slots,extras:z.array(ingredient).max(100)}).strict(),
  z.object({action:z.literal('save'),id:uuid,title:titleSchema,expectedVersion:ver,snapshot:z.unknown()}).strict(),
  z.object({action:z.literal('rename'),id:uuid,title:titleSchema,expectedVersion:ver.min(1)}).strict(),
  z.object({action:z.literal('star'),id:uuid,starred:z.boolean(),expectedVersion:ver.min(1)}).strict(),
  z.object({action:z.literal('delete'),id:uuid,expectedVersion:ver.min(1)}).strict(),
  z.object({action:z.literal('copy'),id:uuid,newId:uuid}).strict(),
  z.object({action:z.literal('favorite'),id:uuid,kind:z.enum(['recipe','combo']),title:titleSchema,payload:z.unknown()}).strict(),
  z.object({action:z.literal('unfavorite'),id:uuid}).strict()]);
export async function mutateHistory(a:string,body:unknown){
  const m=parse(action,body),id=m.id;
  if(m.action==='save')return save(a,id,m.title,m.expectedVersion,m.snapshot,'saved');
  if(m.action==='favorite')return saveFavorite(a,id,m.kind,m.title,m.payload);
  const db=await cloudDb();
  if(m.action==='checkReuse'){
    const {hard}=await readPolicy(db,a),p=m.preferences;
    const reasons=[...new Set([...p.avoid,...hard.allergies,...hard.exclusions,...(hard.lactoseFree?['无乳糖']:[]),...(hard.dietaryPattern==='omnivore'?[]:[hard.dietaryPattern]),...(p.diet==='vegetarian'?['素食']:[])])];
    const conflicts=(rows:Recipe[])=>[...new Set(rows.filter(r=>!allowed(r,p,hard)).map(r=>`${r.title}：无法确认符合${reasons.join('、')||'当前备餐时间'}限制。`))];
    return {menu:conflicts(m.slots.map(s=>s.recipe)),extras:conflicts(m.extras.map(i=>({...m.slots[0].recipe,title:i.name,description:'',steps:[],minutes:1,ingredients:[i]})))};
  }
  if(m.action==='unfavorite'){await db.prepare('DELETE FROM cloud_favorites WHERE account_id=? AND id=?').bind(a,id).run();return {id,version:1};}
  if(m.action==='delete'){
    const results=await db.batch([
      db.prepare('DELETE FROM meal_history WHERE account_id=? AND id=? AND version=?').bind(a,id,m.expectedVersion),
      db.prepare('INSERT INTO meal_tombstones(account_id,id,deleted_at) SELECT ?,?,? WHERE changes()=1').bind(a,id,new Date().toISOString()),
      db.prepare('SELECT version FROM meal_history WHERE account_id=? AND id=?').bind(a,id),
    ]);
    if(!results.every(r=>r.success)) throw new Error('history delete transaction failed');
    if(results[2].results.length) conflict();return {id,version:m.expectedVersion};
  }
  if(m.action==='copy'){
    if(id===m.newId)invalid();const done=await replay(db,a,m.newId,1,await receipt(['copy',id]));if(done)return done;
    const old=(await version(db,a,id))??missing();return save(a,m.newId,old.entry.title,0,old.entry.data,'copied',id);
  }
  const r=await receipt(m),n=m.expectedVersion;const done=await replay(db,a,id,n+1,r);if(done)return done;
  const old=(await version(db,a,id,n))??conflict();return commit(db,a,id,n,{...old.entry,title:m.action==='rename'?m.title:old.entry.title,starred:m.action==='star'?m.starred:old.entry.starred,receipt:r});
}
export async function readHistory(a:string,q:URLSearchParams){
  const db=await cloudDb();if(q.has('id')){
    const id=parse(uuid,q.get('id')),n=q.has('version')?parse(ver.min(1),Number(q.get('version'))):undefined;
    const {version:v,entry}=(await version(db,a,id,n))??missing();return {id,version:v,title:entry.title,snapshot:entry.data};
  }
  const favorites=q.get('favorites')==='1',where=['account_id=?'],args:string[]=[a];
  if(!favorites){if(q.get('q')){where.push('instr(lower(title),lower(?))>0');args.push(parse(text(120),q.get('q')));}
    for(const [k,s] of [['method',method],['mode',mode]] as const)if(q.get(k)){where.push(`${k}=?`);args.push(parse(s,q.get(k)));}}
  // Order by immutable keys, not updated_at: editing an unseen row cannot skip it.
  if(q.has('cursor')){let c:unknown;try{c=JSON.parse(atob(parse(text(512),q.get('cursor'))));}catch{invalid('分页位置无效。');}
    if(favorites){where.push('id < ?');args.push(parse(uuid,c));}else{const [stamp,id]=parse(z.tuple([z.string().datetime(),uuid]),c);where.push('(created_at,id)<(?,?)');args.push(stamp,id);}}
  const filter=where.join(' AND ');
  // Limit the index scan before touching JSON; never transfer snapshot bodies for a history list.
  // Kcal is the per-person total across planned meals, omitted (NULL) for partial or absent reports.
  const sql=favorites?`SELECT id,kind,title,payload,updated_at AS updatedAt FROM cloud_favorites WHERE ${filter} ORDER BY id DESC LIMIT 21`:
    `WITH page AS MATERIALIZED (SELECT * FROM meal_history WHERE ${filter} ORDER BY created_at DESC,id DESC LIMIT 21)
     SELECT h.id,h.title,h.method,h.mode,h.version,h.starred,h.created_at AS createdAt,h.updated_at AS updatedAt,
       json_extract(v.snapshot,'$.data.preferences.days') AS days,
       json_array(json_extract(v.snapshot,'$.data.slots[0].recipe.title'),json_extract(v.snapshot,'$.data.slots[1].recipe.title'),json_extract(v.snapshot,'$.data.slots[2].recipe.title')) AS dishTitles,
       (SELECT CASE WHEN min(json_extract(value,'$.coverage'))=1 THEN round(sum(json_extract(value,'$.after.kcal'))) END FROM json_each(v.snapshot,'$.data.reports')) AS nutritionKcal
     FROM page h JOIN meal_versions v ON v.account_id=h.account_id AND v.plan_id=h.id AND v.version=h.version ORDER BY h.created_at DESC,h.id DESC`;
  const {results}=await db.prepare(sql).bind(...args).all<Record<string,unknown>>();
  const page=results.slice(0,20),last=page.at(-1);return {items:page.map(r=>favorites?{...r,payload:JSON.parse(r.payload as string)}:{...r,starred:!!r.starred,dishTitles:(JSON.parse(r.dishTitles as string) as (string|null)[]).filter(t=>t!==null)}),nextCursor:results.length>20&&last?btoa(JSON.stringify(favorites?last.id:[last.createdAt,last.id])):null};
}
