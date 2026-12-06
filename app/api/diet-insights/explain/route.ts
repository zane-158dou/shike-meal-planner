import {z} from 'zod';
import {cloudAccount,cloudBody,cloudDb} from '@/lib/cloud-boundary';
import {ApiError,jsonResponse,runtimeSecret} from '@/lib/server-helpers';
import {aiErrorResponse,aiRequestLocale,type AiLocale} from '@/lib/ai-locale-server';
import {weeklyDisplayFacts} from '@/lib/ai-prompts-server';
import {reportWindow} from '@/lib/diet-insights';
import {readInsights} from '@/lib/diet-insights-store';
import {weeklyFacts,weeklyVersion,renderWeekly} from '@/lib/insights-presentation';
import {reserveSharedCall,settleSharedCall} from '@/lib/ai-usage-store';
import {DEFAULT_DEEPSEEK_MODEL as model,planTokenBudget,readTokenUsage} from '@/lib/ai-usage';
import {fetchPlanProvider} from '@/lib/ai-usage-provider';
import {modelRateSnapshot,measuredEstimate} from '@/lib/ai-model-cost';
export const dynamic='force-dynamic';
const input=z.object({consent:z.literal(true),version:z.string().min(1).max(256),requestId:z.string().uuid(),end:z.string().length(10),zone:z.string().min(1).max(80)}).strict();
export async function POST(request:Request){
 let locale:AiLocale='zh-CN';
 try{
 locale=aiRequestLocale(request);
 const a=await cloudAccount(request);if(a.id!==request.headers.get('X-Shike-Expected-Account'))throw new ApiError('账号已切换。',401);
 const body=input.safeParse(await cloudBody(request,1024));if(!body.success)throw new ApiError('需要明确同意发送本周统计摘要。');
 if(await runtimeSecret('INSIGHTS_AI_ENABLED')!=='true')throw new ApiError('AI 周报未启用，仍可查看统计。',503,'AI_DISABLED');
 const {end,zone,requestId}=body.data,now=new Date().toISOString(),w=reportWindow(new URLSearchParams({end,zone}),now);
 const report=await readInsights(await cloudDb(),a.id,w,now);if(!report.recordedDays)throw new ApiError('没有本周记录，无需调用 AI。',422);
 if(weeklyVersion(report)!==body.data.version)throw new ApiError('统计已变更，请刷新报告后重新确认。',409,'INSIGHTS_STALE');
 const facts=weeklyFacts(report),messages=[{role:'system',content:'Choose 1–3 useful observations from these verified weekly facts in priority order. Return only JSON {"focus":["coverage","target","protein"]}, selecting keys only. Do not invent observations or diagnoses.'},{role:'user',content:JSON.stringify(facts)}];
 const key=await runtimeSecret('DEEPSEEK_API_KEY');if(!key)throw new ApiError('AI 服务未配置。',503);const cards=modelRateSnapshot(await runtimeSecret('AI_MODEL_RATE_CARDS_JSON'));
 const entry=await reserveSharedCall({accountId:a.id,provider:'deepseek',model,requestId,tokens:planTokenBudget(messages)!.inputAllowance+128,plusOnly:true});let result:Record<string,unknown>|undefined,sent:number|null=null,outcome='UPSTREAM_ERROR';
 try{result=await fetchPlanProvider('deepseek','https://api.deepseek.com/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages,max_tokens:128,response_format:{type:'json_object'},thinking:{type:'disabled'}})},v=>{result=v;},()=>{sent=Date.now();});
 const choice=(result.choices as {message?:{content?:unknown}}[]|undefined)?.[0];const explanation=renderWeekly(choice?.message?.content,locale==='en'?weeklyDisplayFacts(report,locale):facts);outcome='ok';return jsonResponse({explanation,generatedAt:now});
 }catch(e){if(e instanceof ApiError)outcome=e.code;throw e;}finally{const usage=readTokenUsage(result?.usage);await settleSharedCall(entry,result,usage,outcome,{feature:'insights',dispatched:sent!==null,estimate:sent===null?null:measuredEstimate(cards,'deepseek',result?.model,sent,usage)});}
 }catch(e){return aiErrorResponse(e,locale);}}
