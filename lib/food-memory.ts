import {z} from 'zod';
import {ApiError} from './server-helpers';
import {cloudDb} from './cloud-boundary';

export type MemoryRow={ingredient:string;swaps:number;positive:number;negative:number;confirmed:'like'|'dislike'|null};
export type MemoryView={enabled:boolean;items:MemoryRow[]};
const ingredient=z.string().trim().min(1).max(24).regex(/^[\p{L}\p{M} ·-]+$/u).transform(s=>s.toLowerCase());
const mutation=z.discriminatedUnion('action',[
  z.object({action:z.literal('enable'),enabled:z.boolean()}).strict(),z.object({action:z.literal('clear')}).strict(),
  z.object({action:z.literal('forget'),ingredient}).strict(),z.object({action:z.literal('swap'),ingredient}).strict(),
  z.object({action:z.literal('confirm'),ingredient,value:z.enum(['like','dislike'])}).strict(),
]);
export async function memoryEnabled(id:string){const r=await (await cloudDb()).prepare('SELECT enabled FROM account_memory_settings WHERE account_id=?').bind(id).first<{enabled:number}>();return r?.enabled===1;}
export async function readMemory(id:string):Promise<MemoryView>{const db=await cloudDb(); const [enabled,rows]=await Promise.all([memoryEnabled(id),db.prepare('SELECT ingredient,swaps,positive,negative,confirmed FROM food_memory WHERE account_id=? ORDER BY updated_at DESC,ingredient LIMIT 64').bind(id).all<MemoryRow>()]);return {enabled,items:rows.results};}
export async function changeMemory(id:string,raw:unknown){const parsed=mutation.safeParse(raw);if(!parsed.success)throw new ApiError('请填写具体食材并选择有效操作。');const m=parsed.data,db=await cloudDb();
  if(m.action==='enable')await db.prepare('INSERT INTO account_memory_settings(account_id,enabled) VALUES(?,?) ON CONFLICT(account_id) DO UPDATE SET enabled=excluded.enabled').bind(id,+m.enabled).run();
  else if(m.action==='clear')await db.prepare('DELETE FROM food_memory WHERE account_id=?').bind(id).run();
  else if(m.action==='forget')await db.prepare('DELETE FROM food_memory WHERE account_id=? AND ingredient=?').bind(id,m.ingredient).run();
  else {
    const confirmed=m.action==='confirm'?m.value:null;
    const r=await db.prepare(`INSERT INTO food_memory(account_id,ingredient,swaps,positive,negative,confirmed,updated_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM account_memory_settings WHERE account_id=? AND enabled=1)
      AND ((SELECT COUNT(*) FROM food_memory WHERE account_id=?)<64 OR EXISTS(SELECT 1 FROM food_memory WHERE account_id=? AND ingredient=?))
      ON CONFLICT(account_id,ingredient) DO UPDATE SET swaps=min(99,swaps+excluded.swaps),
      positive=CASE WHEN excluded.confirmed IS NULL THEN positive ELSE excluded.positive END,
      negative=CASE WHEN excluded.confirmed IS NULL THEN negative ELSE excluded.negative END,
      confirmed=coalesce(excluded.confirmed,confirmed),updated_at=excluded.updated_at`)
      .bind(id,m.ingredient,+(m.action==='swap'),+(confirmed==='like'),+(confirmed==='dislike'),confirmed,new Date().toISOString(),id,id,id,m.ingredient).run();
    if(!r.meta.changes)throw new ApiError('学习未启用，或已达到 64 种食材上限。',409,'MEMORY_NOT_ACCEPTED');
  }
}
/** Deliberately excludes raw behavior, history, account ID and medical information. */
export async function confirmedMemory(id:string):Promise<{ingredient:string;preference:'like'|'dislike'}[]> {
  const r=await (await cloudDb()).prepare(`SELECT json_group_array(json_object('ingredient',ingredient,'preference',confirmed)) AS summary FROM
    (SELECT ingredient,confirmed FROM food_memory JOIN account_memory_settings USING(account_id)
    WHERE account_id=? AND enabled=1 AND confirmed IN ('like','dislike') ORDER BY updated_at DESC,ingredient LIMIT 8)`).bind(id).first<{summary:string}>();
  return JSON.parse(r?.summary??'[]');
}
