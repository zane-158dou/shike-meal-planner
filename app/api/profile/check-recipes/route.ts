import { z } from 'zod';
import { planningOwner, checkProfileRecipes } from '@/lib/profile-planning';
import { preferencesSchema, recipeSchema } from '@/lib/fitness-planning-schema';
import { ApiError, readJson, errorResponse, jsonResponse } from '@/lib/server-helpers';

const schema=z.object({preferences:preferencesSchema,recipes:z.array(recipeSchema).min(1).max(21)}).strict();
export async function POST(request:Request) {
  try {
    const parsed=schema.safeParse(await readJson(request));
    if (!parsed.success) throw new ApiError('餐单格式不正确，未能检查。',400,'INVALID_RECIPE_CHECK');
    const {account,dietary}=await planningOwner(request,parsed.data.preferences);
    if (!account) throw new ApiError('请登录后检查账号饮食限制。',401,'AUTH_REQUIRED');
    checkProfileRecipes(parsed.data.recipes.map(r=>({...r,emoji:r.emoji??'',tone:r.tone??''})),parsed.data.preferences,dietary);
    return jsonResponse({ok:true});
  } catch (e) { return errorResponse(e); }
}
