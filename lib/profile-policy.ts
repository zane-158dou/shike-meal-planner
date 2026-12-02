import { containsAvoided, type Preferences, type Recipe } from './meal-engine.ts';
import type { DietaryProfile } from './profile-types.ts';

/** Cheap candidate prefilter only. The Worker resolves canonical foods before adoption. */
export function recipeAllowedByProfile(recipe:Recipe,p:Preferences,dietary:DietaryProfile|null):boolean {
  if (!dietary) return true;
  const {hard}=dietary;
  const avoid=[...p.avoid,...dietary.defaults.avoid,...hard.allergies,...hard.exclusions];
  if (hard.lactoseFree || hard.dietaryPattern==='vegan') avoid.push('奶','乳','黄油','奶酪');
  if (hard.dietaryPattern==='vegan') avoid.push('蛋','蜂蜜');
  if (hard.dietaryPattern==='vegetarian'||hard.dietaryPattern==='vegan') avoid.push('肉','鱼','虾','蟹','鸡胸','鸡腿','排骨');
  if (hard.dietaryPattern==='halal') avoid.push('猪','酒');
  return !containsAvoided(recipe,avoid);
}
