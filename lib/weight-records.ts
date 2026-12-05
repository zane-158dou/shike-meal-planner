import {z} from 'zod';
import {logDate} from './diet-log.ts';
import {civilDay} from './diet-insights.ts';
import {ApiError} from './server-helpers.ts';
const base={date:logDate.refine(d=>d>='0001-02-01'),zone:z.string().min(1).max(80)};
const mutation=z.discriminatedUnion('action',[
 z.object({...base,action:z.literal('save'),expected:z.string().uuid().nullable(),value:z.number().finite().positive().max(1500),unit:z.enum(['kg','lb']),note:z.string().trim().max(200)}).strict(),
 z.object({...base,action:z.literal('delete'),expected:z.string().uuid()}).strict()]);
export type Weight={date:string;value:number;unit:'kg'|'lb';note:string;revision:string;updated_at:string};
export async function writeWeight(db:D1Database,a:string,body:unknown,now:string){
 const parsed=mutation.safeParse(body);if(!parsed.success)throw new ApiError('请核对体重记录内容。');const m=parsed.data;
 if(m.action==='save'&&m.date>civilDay(now,m.zone))throw new ApiError('不能提前记录体重。');
 const rev=crypto.randomUUID();const stmt=m.action==='delete'?db.prepare('DELETE FROM weight_records WHERE account_id=? AND date=? AND revision=?').bind(a,m.date,m.expected):m.expected===null?db.prepare('INSERT INTO weight_records(account_id,date,value,unit,note,revision,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(a,m.date,m.value,m.unit,m.note,rev,now):db.prepare('UPDATE weight_records SET value=?,unit=?,note=?,revision=?,updated_at=? WHERE account_id=? AND date=? AND revision=?').bind(m.value,m.unit,m.note,rev,now,a,m.date,m.expected);
 const r=await stmt.run();if(!r.success)throw new ApiError('体重保存失败。',503);if(r.meta.changes!==1)throw new ApiError('记录有变更，请重新读取。',409);return {saved:true};
}
export async function readWeights(db:D1Database,a:string,start:string,end:string){const r=await db.prepare('SELECT date,value,unit,note,revision,updated_at FROM weight_records WHERE account_id=? AND date BETWEEN ? AND ? ORDER BY date').bind(a,start,end).all<Weight>();if(!r.success)throw new ApiError('无法读取记录。',503);return r.results;}
