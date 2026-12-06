import { z } from 'zod';
import { cloudAccount, cloudBody, cloudDb } from '@/lib/cloud-boundary';
import { confirmedMemory } from '@/lib/food-memory';
import { fitnessContext, assertAllowed } from '@/lib/fitness-planning';
import { constraintSchema, preferencesSchema, trainingSessionsSchema } from '@/lib/fitness-planning-schema';
import { planningOwner, checkProfileRecipes } from '@/lib/profile-planning';
import { weeklyOptionsSchema } from '@/lib/weekly-options';
import { weeklyDigest } from '@/lib/weekly-proof';
import { optimizeWeek, weeklyPriceNames, weeklyLimits as searchLimits } from '@/lib/weekly-optimizer';
import {costName,prepareWeeklyCost} from '@/lib/weekly-cost';
import {weeklyCostInput} from '@/lib/weekly-cost-input';
import {readOwnedProcurement} from '@/lib/owned-procurement';
import { finishWeekly, requireWeeklyPlus, reserveWeekly, weeklyUnavailable, WeeklyLimitError, type WeeklyOutcome } from '@/lib/weekly-usage';
import { ApiError, jsonResponse } from '@/lib/server-helpers';
import { aiErrorResponse, aiRequestLocale, type AiLocale } from '@/lib/ai-locale-server';

export const dynamic='force-dynamic';
const fitnessSchema=z.object({
  age:z.number(),heightCm:z.number(),weightKg:z.number(),sex:z.enum(['male','female']),
  activity:z.enum(['sedentary','light','active']),goal:z.enum(['maintain','gain','lose','recovery']),
  trainingDays:z.array(z.number()).max(7),trainingCalories:z.number().optional(),startDate:z.string().length(10),
  periodSupport:z.boolean(),confirmed:z.literal(true),
  sessions:trainingSessionsSchema,
  ...constraintSchema.shape,
}).strict();
const inputSchema=z.object({requestId:z.string().uuid().transform(s=>s.toLowerCase()),
  preferences:preferencesSchema.extend({days:z.literal(7),people:z.literal(1)}).strict(),fitness:fitnessSchema,options:weeklyOptionsSchema,pricing:weeklyCostInput.optional()}).strict();
const cancelled=()=>new ApiError('高级优化已取消。',408,'WEEKLY_CANCELLED');
const timeout=()=>new ApiError('高级优化超时，请减少餐次或调整限制重试。',503,'WEEKLY_TIMEOUT');
const unique=(a:string[])=>[...new Set(a)];

export async function POST(request:Request){
  let locale: AiLocale = 'zh-CN';
  try {
    locale=aiRequestLocale(request);
    const account=await cloudAccount(request);
    if(request.headers.get('x-shike-expected-account')!==account.id)throw new ApiError('账号已切换，请刷新后重试。',401,'AUTH_REQUIRED');
    const db=await cloudDb();await requireWeeklyPlus(db,account.id);
    const parsed=inputSchema.safeParse(await cloudBody(request,24*1024));
    if(!parsed.success)throw new ApiError('请核对七天单人健身档案和优化参数。',400,'INVALID_WEEKLY_INPUT');
    const {requestId,preferences,fitness,options,pricing:priceInput}=parsed.data;
    if(priceInput && new Set(priceInput.adjustments.map(a=>costName(a.name))).size!==priceInput.adjustments.length)
      throw new ApiError('同一食材不能重复设置报价。',422,'DUPLICATE_REFERENCE');
    const {account:current,dietary}=await planningOwner(request,preferences);
    if(current?.id!==account.id)throw new ApiError('请登录后使用高级营养优化。',401,'AUTH_REQUIRED');
    const context=fitnessContext(fitness,preferences); // validate confirmed, dated inputs; no client targets, recipes or baseline
    const memory=await confirmedMemory(account.id);
    // The optimizer also consumes the saved dietary profile directly.
    const merged={...options,likes:unique([...options.likes,...memory.filter(m=>m.preference==='like').map(m=>m.ingredient)]).slice(0,24),
      dislikes:unique([...options.dislikes,...memory.filter(m=>m.preference==='dislike').map(m=>m.ingredient)]).slice(0,24)};
    if(request.signal.aborted)throw cancelled();
    await reserveWeekly(db,account.id,requestId,preferences.meals.length*7);
    let digest:string|null=null;
    let outcome:WeeklyOutcome='failed';
    let start:number|null=null;
    try {
      if(request.signal.aborted)throw cancelled();
      const pricing=priceInput?await prepareWeeklyCost(weeklyPriceNames(preferences,fitness,dietary),priceInput,merged.pantry,readOwnedProcurement):undefined;
      start=performance.now(); // Bounded network prefetch is independent of the CPU search deadline.
      const result=optimizeWeek(preferences,fitness,merged,dietary,request.signal,pricing);
      if(request.signal.aborted)throw cancelled();
      if(performance.now()-start>searchLimits.deadlineMs)throw timeout();
      const {slots,fitnessPlan,nutritionReports,weeklyReport}=result;
      for(const {recipe} of slots)assertAllowed(recipe,preferences,context.constraints);
      checkProfileRecipes(slots.map(s=>s.recipe),preferences,dietary);
      if(pricing)await requireWeeklyPlus(db,account.id); // Recheck after potentially slow regional lookups.
      digest=await weeklyDigest(preferences,slots,fitnessPlan,weeklyReport);
      if((await cloudAccount(request)).id!==account.id)throw new ApiError('账号已切换，请重新核实。',401,'AUTH_REQUIRED');
      if(performance.now()-start>searchLimits.deadlineMs)throw timeout();
      if(request.signal.aborted)throw cancelled();
      const response=jsonResponse({slots,fitnessPlan,nutritionReports,weeklyReport});
      outcome='ok';return response;
    }catch(e){
      if(request.signal.aborted){outcome='cancelled';throw cancelled();}
      if((e instanceof ApiError && e.code.includes('TIMEOUT')) || (start!==null && performance.now()-start>searchLimits.deadlineMs)){outcome='timeout';throw timeout();}
      throw e;
    }finally{await finishWeekly(db,account.id,requestId,outcome,digest);}
  }catch(e){
    if(e instanceof ApiError && e.code==='AUTH_REQUIRED')return aiErrorResponse(new ApiError('请登录后使用高级营养优化。',401,'AUTH_REQUIRED'),locale);
    const response=aiErrorResponse(e instanceof ApiError?e:weeklyUnavailable(),locale);
    if(e instanceof WeeklyLimitError && e.retryAfter!==null)response.headers.set('Retry-After',String(e.retryAfter));
    return response;
  }
}
