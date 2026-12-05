import { z } from 'zod';
import { sports, type Sport } from './exercise-energy.ts';
import type { TrainingSession } from './fitness.ts';

const base = { weekday:z.number().int().min(0).max(6), sport:z.enum(Object.keys(sports) as [Sport,...Sport[]]), minutes:z.number().int().min(1).max(480), intensity:z.enum(['low','medium','high']) };
const entry = z.discriminatedUnion('mode', [
  z.object({...base,mode:z.literal('auto')}).strict(),
  z.object({...base,mode:z.literal('manual'),manualKcal:z.number().finite().min(1).max(2000).optional()}).strict(),
]);
const entries = z.array(entry).max(7).refine(ss=>new Set(ss.map(s=>s.weekday)).size===ss.length);
const item = z.object({id:z.number().int().positive().max(1e9),name:z.string().trim().min(1).max(40),sessions:entries}).strict();
export const templateBook = z.object({version:z.literal(1),items:z.array(item).max(20),defaultId:z.number().nullable()}).strict().refine(b=>new Set(b.items.map(t=>t.id)).size===b.items.length && (b.defaultId===null || b.items.some(t=>t.id===b.defaultId)));
export type TemplateBook = z.infer<typeof templateBook>;
export const emptyBook:TemplateBook = {version:1,items:[],defaultId:null};
export function captureSessions(sessions:TrainingSession[],manual:boolean){
  return entries.parse(sessions.map(s=>{
    const legacy=s.mode===undefined && s.activeKcal!==undefined && s.intensity===undefined && s.manualKcal===undefined && !('estimatedKcal' in s);
    const mode=s.mode??(legacy?'manual':'auto'), manualKcal=legacy?s.activeKcal:s.manualKcal;
    return {weekday:s.weekday,sport:s.sport,minutes:s.minutes,intensity:s.intensity??'medium',mode,...(manual && mode==='manual' && manualKcal!==undefined?{manualKcal}:{})};
  }));
}
export const templateKey=(owner:string|null)=>'shike.training-templates.v1.'+(owner===null?'guest':'account.'+encodeURIComponent(owner));
export function decodeBook(raw:string|null):TemplateBook {
  if(raw===null)return emptyBook;
  if(raw.length>65536)throw Error('模板数据过大');
  return templateBook.parse(JSON.parse(raw));
}
export const templateChange='shike:training-templates-changed';
export function clearTemplates(owner:string|null){
  window.localStorage.removeItem(templateKey(owner));
  window.dispatchEvent(new Event(templateChange));
}
