import {fitnessDefaultsSchema,normalizeFitnessDefaults} from './fitness-defaults';
import type { FitnessDefaults } from './profile-types';
import { z } from 'zod';
import { constraintSchema, preferencesSchema, trainingSessionsSchema } from './fitness-planning-schema';
import { buildFitnessPlan, validateFitnessProfile } from './fitness';
import type { DietaryProfile, NutritionSnapshot, ProfileData } from './profile-types';
import { ApiError } from './server-helpers';
import { tryOnboardingTask } from './onboarding-store';

const terms = z.array(z.string().trim().min(1).max(40)).max(20);
const dietarySchema = z.object({
  defaults: preferencesSchema.strict(), hard: z.object({
    allergies: constraintSchema.shape.allergies.removeDefault(), exclusions: constraintSchema.shape.exclusions.removeDefault(),
    dietaryPattern: constraintSchema.shape.dietaryPattern.removeDefault(), lactoseFree: constraintSchema.shape.lactoseFree.removeDefault(),
  }).strict(),
  soft: z.object({ liked: terms, disliked: terms, pantry: terms, cuisines: terms, equipment: terms,
    methods: terms, flavors: terms, skill: z.string().trim().max(40) }).strict(),
}).strict();
const defaultsPatchSchema = z.object({
  defaults: dietarySchema.shape.defaults,
  softPatch: dietarySchema.shape.soft.partial().optional(),
}).strict();
const emptySoft: DietaryProfile['soft'] = { liked: [], disliked: [], pantry: [], cuisines: [], equipment: [], methods: [], flavors: [], skill: '' };
const patchSchema = z.object({ nickname: z.string().trim().max(40).optional(), dietary: dietarySchema.optional(),
  fitness: z.object({ age: z.number(), heightCm: z.number(), weightKg: z.number(), sex: z.string(), activity: z.string(),
    goal: z.string(), trainingDays: z.array(z.number()).max(7), trainingCalories: z.number().optional(), startDate: z.string(),
    periodSupport: z.boolean(), confirmed: z.literal(true),
    sessions: trainingSessionsSchema,
    ...constraintSchema.partial().shape,
  }).strict().optional(),
}).strict().refine(v => Object.keys(v).length > 0);

// Separate strict patch: a map preference cannot carry region, coordinates, or other profile edits.
const mapPatchSchema = z.object({mapMode:z.enum(['auto','amap','google'])}).strict();
function preparePatch(raw: unknown) {
  const live=z.object({fitnessDefaults:fitnessDefaultsSchema.nullable()}).strict();
  const parsed = z.union([live,mapPatchSchema, patchSchema, defaultsPatchSchema]).safeParse(raw);
  if (!parsed.success) throw new ApiError('档案字段或长度不正确。');
  if ('fitnessDefaults' in parsed.data) {
    try {return {fitnessDefaults:parsed.data.fitnessDefaults && normalizeFitnessDefaults(parsed.data.fitnessDefaults)};}
    catch {throw new ApiError('健身档案或保存授权无效。');}
  }
  if ('defaults' in parsed.data || 'mapMode' in parsed.data) return parsed.data;
  const { nickname, dietary, fitness } = parsed.data;
  if (!fitness) return { nickname, dietary };
  try {
    const input = validateFitnessProfile(fitness);
    input.trainingDays.sort((a,b) => a-b);
    input.sessions?.sort((a,b) => a.weekday-b.weekday);
    // The engine validates physical inputs; retain validated optional dietary fields it doesn't consume.
    if (fitness.allergies !== undefined) input.allergies = [...new Set(fitness.allergies)].sort();
    if (fitness.exclusions !== undefined) input.exclusions = [...new Set(fitness.exclusions)].sort();
    if (fitness.dietaryPattern !== undefined) input.dietaryPattern = fitness.dietaryPattern;
    if (fitness.lactoseFree !== undefined) input.lactoseFree = fitness.lactoseFree;
    return { nickname, dietary, input, result: buildFitnessPlan(input, 7, ['早餐','午餐','晚餐']) };
  } catch (e) { throw new ApiError(e instanceof Error ? e.message : '健身档案数据不正确。'); }
}

async function stored<T>(fn: (db: D1Database) => Promise<T>): Promise<T> {
  try {
    const { DB } = (await import('cloudflare:workers')).env;
    if (!DB) throw new Error('missing D1 binding');
    return await fn(DB);
  }
  catch(e) { if(e instanceof ApiError)throw e;throw new ApiError('档案服务暂不可用。', 503, 'PROFILE_UNAVAILABLE'); }
}

/** Trusted server callers must pass the authenticated account, never a request-supplied ID. */
export function getDietaryForAccount(id: string): Promise<DietaryProfile|null> {
  return stored(async db => {
    const row = await db.prepare('SELECT dietary FROM account_profiles WHERE account_id=?').bind(id).first<{dietary:string|null}>();
    return row?.dietary ? JSON.parse(row.dietary) : null;
  });
}

// Project only dietary constraints from a saved Fit input; never pass biometrics into ordinary planning.
export function getSavedFitnessConstraints(accountId:string) {
  return stored(async db=>{
    const row=await db.prepare(`SELECT json_extract(input,'$.allergies') AS allergies, json_extract(input,'$.exclusions') AS exclusions,
      json_extract(input,'$.dietaryPattern') AS pattern, json_extract(input,'$.lactoseFree') AS lactose
      FROM active_fitness_inputs WHERE account_id=? AND input IS NOT NULL`).bind(accountId).first<{allergies:string|null;exclusions:string|null;pattern:string|null;lactose:number|null}>();
    return row?constraintSchema.parse({allergies:JSON.parse(row.allergies??'[]'),exclusions:JSON.parse(row.exclusions??'[]'),dietaryPattern:row.pattern??'omnivore',lactoseFree:!!row.lactose}):null;
  });
}

const decodeSnapshot = (r:Pick<Row,'id'|'createdAt'|'formulaVersion'|'input'|'result'>):NutritionSnapshot => ({
  id:r.id, createdAt:r.createdAt, formulaVersion:r.formulaVersion, input:JSON.parse(r.input), result:JSON.parse(r.result),
});

/** Stable lookup for a saved plan, including snapshots older than the history window. */
export function getNutritionSnapshotForAccount(id:string, snapshotId:string):Promise<NutritionSnapshot|null> {
  return stored(async db => {
    const row = await db.prepare(`SELECT id,created_at AS createdAt,formula_version AS formulaVersion,input,result
      FROM nutrition_snapshots WHERE account_id=? AND id=?`).bind(id,snapshotId).first<Row>();
    return row ? decodeSnapshot(row) : null;
  });
}
type Row = { nickname:string; mapMode:ProfileData['mapMode']; dietary:string|null; updatedAt:string; id:string; createdAt:string; formulaVersion:string; input:string; result:string };
type LiveRow = { fitnessDefaults:string|null };
async function finish(db:D1Database, id:string, writes:D1PreparedStatement[], guarded=false):Promise<ProfileData> {
  const rows = await db.batch<Row & LiveRow>([...writes,
    db.prepare('SELECT nickname,map_mode AS mapMode,dietary,fitness_defaults AS fitnessDefaults,updated_at AS updatedAt FROM account_profiles WHERE account_id=?').bind(id),
    db.prepare(`SELECT id,created_at AS createdAt,formula_version AS formulaVersion,input,result FROM nutrition_snapshots
      WHERE account_id=? ORDER BY seq DESC LIMIT 20`).bind(id),
  ]);
  if (rows.some(r => !r.success)) throw new Error('profile transaction');
  const p = rows[writes.length].results[0];
  if(guarded && !rows[0].meta.changes) throw new ApiError('另一设备已更新档案，请重新读取后再编辑。',409,'PROFILE_VERSION_CONFLICT');
  const history = rows[writes.length+1].results.map(decodeSnapshot);
  const current = history[0] ?? null;
  const live:Partial<FitnessDefaults>|null=p?.fitnessDefaults?JSON.parse(p.fitnessDefaults):null;
  return { nickname:p?.nickname ?? '', mapMode:p?.mapMode ?? null, dietary:p?.dietary ? JSON.parse(p.dietary) : null, updatedAt:p?.updatedAt ?? null,
    ...(live?.input?{fitnessDefaults:live as FitnessDefaults}:{}),fitness:live?(live.input?{...live.input,startDate:new Date().toISOString().slice(0,10),periodSupport:live.input.periodSupport??false}:null):current?.input??null,current,history };
}

export const getProfile = (id:string) => stored(db => finish(db,id,[]));
export async function putProfile(id:string, raw:unknown, expected:string|null=null,zone:string|null=null) {
  const patch = preparePatch(raw);
  return stored(async db => {
    const now = new Date().toISOString();
    const guard=`WHERE ? IS NULL OR ?=coalesce((SELECT updated_at FROM account_profiles WHERE account_id=?),'empty')`;
    const nextTime=`CASE WHEN excluded.updated_at>updated_at THEN excluded.updated_at ELSE strftime('%Y-%m-%dT%H:%M:%fZ',updated_at,'+0.001 seconds') END`;
    if ('fitnessDefaults' in patch) {
      if(!expected)throw new ApiError('需要档案版本。',409,'PROFILE_VERSION_CONFLICT');
      const write=db.prepare(`INSERT INTO account_profiles(account_id,fitness_defaults,updated_at) SELECT ?,?,? ${guard}
        ON CONFLICT(account_id) DO UPDATE SET fitness_defaults=excluded.fitness_defaults,updated_at=${nextTime}`)
        .bind(id,JSON.stringify(patch.fitnessDefaults??{}),now,expected,expected,id);
      const profile = await finish(db,id,[write],true);
      if (patch.fitnessDefaults) await tryOnboardingTask(id, 'profile_completed');
      return profile;
    }
    if ('mapMode' in patch) {
      if (!expected) throw new ApiError('需要档案版本。', 409, 'PROFILE_VERSION_CONFLICT');
      const write = db.prepare(`INSERT INTO account_profiles(account_id,map_mode,updated_at) SELECT ?,?,? ${guard}
        ON CONFLICT(account_id) DO UPDATE SET map_mode=excluded.map_mode,updated_at=${nextTime}`)
        .bind(id,patch.mapMode,now,expected,expected,id);
      return finish(db,id,[write],true);
    }
    if ('defaults' in patch) {
      const { defaults, softPatch = {} } = patch;
      const initial: DietaryProfile = { defaults, hard: constraintSchema.parse({}), soft: { ...emptySoft, ...softPatch } };
      // Apply the patch to the live row, not the possibly stale profile last read by this tab.
      const write = db.prepare(`INSERT INTO account_profiles(account_id,dietary,updated_at) SELECT ?,?,? ${guard}
        ON CONFLICT(account_id) DO UPDATE SET dietary=json_set(coalesce(account_profiles.dietary,excluded.dietary),
          '$.defaults', json_extract(excluded.dietary,'$.defaults'),
          '$.soft', json_patch(coalesce(json_extract(account_profiles.dietary,'$.soft'),json_extract(excluded.dietary,'$.soft')),?)),
          updated_at=${nextTime}`).bind(id,JSON.stringify(initial),now,expected,expected,id,JSON.stringify(softPatch));
      return finish(db,id,[write],expected!==null);
    }
    const writes = [db.prepare(`INSERT INTO account_profiles(account_id,nickname,dietary,updated_at) SELECT ?,coalesce(?,''),?,? ${guard}
      ON CONFLICT(account_id) DO UPDATE SET nickname=coalesce(?,nickname),dietary=coalesce(excluded.dietary,dietary),${patch.input?'fitness_defaults=NULL,':''}updated_at=${nextTime}`)
      .bind(id, patch.nickname ?? null, patch.dietary ? JSON.stringify(patch.dietary) : null, now, expected,expected,id,patch.nickname ?? null)];
    if (patch.input) {
      const input = JSON.stringify(patch.input);
      // Freeze the confirmation civil day at write time. Never reinterpret it in a later viewer's zone.
      let confirmedCivilDate:string|undefined;
      if(zone!==null){try{if(!zone||zone.length>80)throw Error();confirmedCivilDate=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));}catch{throw new ApiError('时区无效。');}}
      // Compare and append inside the same D1 batch: identical concurrent saves cannot duplicate history.
      writes.push(db.prepare(`INSERT INTO nutrition_snapshots(id,account_id,created_at,formula_version,input,result)
        SELECT ?,?,?,?,?,? WHERE changes()=1 AND ? IS NOT (SELECT input FROM nutrition_snapshots WHERE account_id=? ORDER BY seq DESC LIMIT 1)`)
        .bind(crypto.randomUUID(),id,now,'mifflin-shike-v1',input,JSON.stringify({...patch.result,confirmedCivilDate,confirmationZone:zone??undefined}),input,id));
    }
    const profile = await finish(db,id,writes,expected!==null);
    if (patch.dietary || patch.input) await tryOnboardingTask(id, 'profile_completed');
    return profile;
  });
}
