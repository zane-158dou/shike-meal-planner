import { insights, shiftDay, reportWindow } from './diet-insights.ts';
import { readConfirmedPeriod } from './diet-insights-store.ts';
import { ApiError, errorResponse, jsonResponse } from './server-helpers.ts';
import type { DietLog } from './diet-log.ts';

type Row=Pick<DietLog,'date'|'meal'|'payload'|'result'>;
export type Candidate={id:string;change:{kind:'like';name:string}|{kind:'efficiency';value:85};evidence:string;confidence:'中等'|'较高'};
export function recentWindow(params:URLSearchParams,now:string){
  if([...params.keys()].some(k=>!['days','zone','end'].includes(k)||params.getAll(k).length!==1))throw new ApiError('区间参数无效。');
  const n=params.get('days')??'7';if(n!=='7'&&n!=='30')throw new ApiError('请选择最近 7 或 30 天。');
  const q=new URLSearchParams(params);q.delete('days');const w=reportWindow(q,now);
  return {...w,start:shiftDay(w.end,1-Number(n)),length:Number(n)};
}
export function propose(w:ReturnType<typeof recentWindow>,rows:Row[],targets:Parameters<typeof insights>[2],now:string){
  const r=insights(w,rows,targets,now),minDays=Math.ceil(w.length*.55),minSample=Math.ceil(minDays*.6);
  const complete=r.days.filter(d=>d.unrecorded===0),recorded=new Set(complete.map(d=>d.date));
  const coverage={recordedDays:r.recordedDays,fullDays:complete.length,requiredDays:minDays,nutrition:r.nutritionCoverage,targetDays:r.targetDays};
  const candidates:Candidate[]=[];
  if(complete.length>=minDays && (r.nutritionCoverage??0)>=.75){
    const foodDays=new Map<string,Set<string>>(),skipDays=new Set<string>(),plannedDays=new Set<string>();
    for(const {date,payload,meal} of rows){
      if(!recorded.has(date)||meal==='加餐')continue;
      if(payload.source==='planned'){plannedDays.add(date);if(payload.status==='skipped')skipDays.add(date);}
      if(payload.status!=='consumed')continue;
      for(const item of payload.ingredients){
        if(!item.name||item.name.length>50||/[,，、;；\n]/.test(item.name)||item.eaten===false||!(item.quantity>0)||item.edibleGrams===0)continue;
        const dates=foodDays.get(item.name)??new Set<string>();dates.add(date);foodDays.set(item.name,dates);
      }
    }
    const confidence=(n:number)=>n>=Math.max(6,Math.ceil(w.length*.7))?'较高' as const:'中等' as const;
    for(const [name,days] of [...foodDays].filter(([,ds])=>ds.size>=minSample&&ds.size>=complete.length*.6).sort(([a,x],[b,y])=>y.size-x.size||(a<b?-1:a>b?1:0)).slice(0,3)){
      candidates.push({id:'like:'+name,change:{kind:'like',name},confidence:confidence(days.size),evidence:`${complete.length} 个三餐已记录日中，有 ${days.size} 天明确记录食用了${name}（实际份量大于零）。是否希望优先安排？`});
    }
    if(skipDays.size>=minSample&&skipDays.size>=plannedDays.size*.5)candidates.push({id:'efficiency',change:{kind:'efficiency',value:85},confidence:'中等',evidence:`${plannedDays.size} 个有计划餐记录的完整日中，${skipDays.size} 天明确跳过计划餐。原因未知；如果是时间紧，可试用更快的菜谱。`});
  }
  return {window:w,coverage,candidates};
}
export type Proposal=ReturnType<typeof propose> & {version:string};
export async function nextCycleResponse(request:Request,owner:(r:Request)=>Promise<{id:string}>,database:()=>Promise<D1Database>,now=new Date().toISOString()){
  try{
    const {id}=await owner(request);if(request.headers.get('X-Shike-Expected-Account')!==id)throw new ApiError('账号已切换，请重新读取。',401,'AUTH_REQUIRED');
    const w=recentWindow(new URL(request.url).searchParams,now),{records,targets}=await readConfirmedPeriod(await database(),id,w,now);
    const data=propose(w,records,targets,now);
    const revisions=records.map(r=>[r.id,r.version,r.updatedAt]);
    const targetRevisions=[...new Set(targets.map(t=>`${t.snapshotId}:${t.revision}`))].sort();
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([id,data,revisions,targetRevisions])));
    const version=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    const expected=request.headers.get('X-Shike-Suggestion-Version');if(expected!==null&&expected!==version)throw new ApiError('记录或建议已变化，请重新读取并选择。',409,'STALE_SUGGESTIONS');
    return jsonResponse({...data,version});
  }catch(e){return errorResponse(e instanceof ApiError?e:new ApiError('下一周期建议暂不可用。',503));}
}
