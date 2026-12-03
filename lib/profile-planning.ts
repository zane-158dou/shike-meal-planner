import { getAccount } from './auth-session';
import { getDietaryForAccount, getSavedFitnessConstraints } from './profile-store';
import { recognizedConstraint, intersect } from './profile-policy-server';
export { fitWithSaved, checkProfileRecipes } from './profile-policy-server';
import { ApiError } from './server-helpers';
import type { Preferences } from './meal-engine';
export async function planningOwner(request:Request,preferences:Preferences) {
  const account=await getAccount(request);
  const expected=request.headers.get('x-shike-expected-account');
  if (expected!==null && expected!==account?.id) throw new ApiError('账号已切换，请重新载入档案。',401,'AUTH_REQUIRED');
  if (!account && (request.headers.get('cookie')||'').split(';').some(s=>s.trim().startsWith('__Host-shike_session='))) throw new ApiError('会话已过期，请重新登录后生成。',401,'AUTH_REQUIRED');
  if (!account) return {account:null,dietary:null};
  const [saved,fit]=await Promise.all([getDietaryForAccount(account.id),getSavedFitnessConstraints(account.id)]);
  let dietary=saved;
  if (fit && (fit.allergies.length||fit.exclusions.length||fit.lactoseFree||fit.dietaryPattern!=='omnivore')) {
    dietary=saved?{...saved,hard:intersect(saved.hard,fit)}:{defaults:preferences,hard:fit,soft:{liked:[],disliked:[],pantry:[],cuisines:[],equipment:[],methods:[],flavors:[],skill:''}};
  }
  if (dietary && ![...dietary.defaults.avoid,...dietary.hard.exclusions,...dietary.hard.allergies].every(recognizedConstraint)) throw new ApiError('已保存的硬限制含无法识别的名称；请在我的食刻中填写具体食品名称。',422,'UNKNOWN_FOOD_CONSTRAINT');
  return {account,dietary};
}
