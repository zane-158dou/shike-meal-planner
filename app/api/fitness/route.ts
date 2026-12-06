import { z } from 'zod';
import { mealName, preferencesSchema, recipeSchema } from '@/lib/fitness-planning-schema';
import { assertAllowed, fitnessContext, fitnessCandidates, selectLocal } from '@/lib/fitness-planning';
import { planningOwner, fitWithSaved, checkProfileRecipes } from '@/lib/profile-planning';
import { calculateRecipe, macroMap, withinTolerance } from '@/lib/nutrition-engine';
import { optimizeRecipe } from '@/lib/nutrition-optimizer';
import { ApiError, jsonResponse, readJson } from '@/lib/server-helpers';
import { aiErrorResponse, aiRequestLocale, type AiLocale } from '@/lib/ai-locale-server';
export const dynamic = 'force-dynamic';
const input = z.object({ action:z.enum(['replace','recalculate']), preferences:preferencesSchema, fitness:z.unknown(), day:z.number().int().min(0).max(6), meal:mealName, recipe:recipeSchema });

export async function POST(request:Request) {
  let locale: AiLocale = 'zh-CN';
  try {
    locale=aiRequestLocale(request);
    const parsed=input.safeParse(await readJson(request));
    if(!parsed.success) throw new ApiError('请提供需要重新核算或替换的餐次和菜谱。',400,'INVALID_FITNESS_REQUEST');
    const {preferences,fitness,day,meal,action,recipe:r}=parsed.data;
    const {dietary}=await planningOwner(request,preferences);
    const {plan:fitnessPlan,constraints:temporary}=fitnessContext(fitness,preferences);
    const constraints=fitWithSaved(temporary,dietary);
    const target=fitnessPlan.days[day]?.meals.find(m=>m.meal===meal)?.target;
    if(!target) throw new ApiError('该餐次不在当前计划内。',400,'INVALID_FITNESS_SLOT');
    const recipe={...r,emoji:r.emoji||'🍲',tone:r.tone||'green'};
    if(action==='replace') {
      const candidate=selectLocal(fitnessCandidates(preferences,constraints,''),day,meal,target,new Set(),'',r.title);
      if(!candidate) throw new ApiError('没有另一份符合当前限制和目标的本地菜谱。',422,'NO_LOCAL_FITNESS_PLAN');
      checkProfileRecipes([candidate.recipe],preferences,dietary);
      return jsonResponse({...candidate,fitnessPlan,nutritionReports:{[candidate.recipe.id]:candidate.report}});
    }
    assertAllowed(recipe,preferences,constraints);
    checkProfileRecipes([recipe],preferences,dietary);
    // Recalculate the requested quantities verbatim, rather than optimizing away the user's edit.
    try { optimizeRecipe(recipe,target); } // Run the same culinary portion guards as generation.
    catch { throw new ApiError('食材份量超出可用范围。',422,'INFEASIBLE_PORTIONS'); }
    const actual=calculateRecipe(recipe), {coverage,ingredients,perServing,totals,missing,databaseVersion,macros}=actual;
    const status=coverage===1 && !withinTolerance(macros,target)?'未达到规划目标':actual.status;
    const warning=locale==='en'?'Only known subtotals are included when ingredient weights or contents are unconfirmed.':'未确认的重量或成分只计入已知小计。';
    const report={databaseVersion,target,before:macros,after:macros,coverage,ingredients:ingredients.map(i=>({...i,originalQuantity:i.quantity})),status,warnings:coverage<1?[warning]:[],perServing,totals,missing,deviation:macroMap(k=>macros[k]-target[k])};
    return jsonResponse({recipe,report,fitnessPlan,nutritionReports:{[recipe.id]:report}});
  } catch(e) { return aiErrorResponse(e,locale); }
}
