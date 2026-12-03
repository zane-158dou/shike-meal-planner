import { ApiError } from './server-helpers.ts';
import { foods } from './food-database.ts';
import { normalizeName, resolveIngredient } from './nutrition-engine.ts';
import { containsAvoided, type Preferences, type Recipe } from './meal-engine.ts';
import type { Constraints } from './fitness-planning-schema.ts';
import type { DietaryProfile } from './profile-types.ts';

const aliases: Record<string,string> = { soy:'大豆',soybean:'大豆',黄豆:'大豆',豆制品:'大豆',豆类:'豆',乳糖:'奶',乳制品:'奶', milk:'奶',dairy:'奶',蛋类:'蛋',egg:'蛋',eggs:'蛋',wheat:'小麦',gluten:'麸质',peanut:'花生',peanuts:'花生',nuts:'坚果',鱼类:'鱼',fish:'鱼',shellfish:'甲壳类',seafood:'海鲜',水产:'海鲜',sesame:'芝麻' };
const families: Record<string, RegExp> = {
  酒:/酒|乙醇|wine|alcohol/i,
  大豆:/大豆|黄豆|豆腐|豆浆|酱油|生抽|soy|tofu/i, 豆:/豆|bean|lentil|pea/i,
  奶:/奶|乳|芝士|黄油|milk|cheese|butter|whey|yogurt/i, 牛奶:/奶|乳|芝士|黄油|milk|cheese|butter|whey|yogurt/i,
  蛋奶:/蛋|奶|乳|芝士|黄油|egg|milk|cheese|butter|whey/i, 蛋:/蛋|egg/i, 小麦:/面|麦粉|麦麸|生抽|酱油|wheat|pasta|bread/i, 麸质:/麦|面|生抽|酱油|wheat|barley|rye|pasta|bread/i,
  海鲜:/鱼|虾|蟹|贝|蚝|蛤|牡蛎|鲑|鳕|鳗|鳅|鲈|鱿|章鱼|海参|fish|shrimp|crab|clam|salmon/i, 甲壳类:/虾|蟹|磷虾|shrimp|crab|lobster/i,
  坚果:/坚果|花生|核桃|杏仁|腰果|榛子|松子|开心果|nut|almond/i, 芝麻:/芝麻|香油|sesame/i, 不吃辣:/辣椒|辣油|花椒|chili|chilli/i,
};
const knownTerms = new Set([...foods.flatMap(f => [f.nameZh,f.nameEn,...f.aliases]),...Object.keys(families),...Object.keys(aliases),'猪肉','鸡肉','牛肉','鱼','虾','蟹','花生'].map(normalizeName));
export const recognizedConstraint = (term:string) => knownTerms.has(normalizeName(term));
const plant = /^(大米|糙米|白米|米饭|燕麦|燕麦片|干燕麦片|豆腐|北豆腐|南豆腐|硬豆腐|西兰花|番茄|西红柿|土豆|马铃薯|胡萝卜|菠菜|洋葱|香菇|鲜香菇|香蕉|苹果|橄榄油|菜籽油|花生油|大豆油|食盐|盐|红薯|黄瓜|南瓜|红扁豆|熟鹰嘴豆|大蒜|小葱|黑胡椒)$/;
const meat = /肉|鸡胸|鸡腿|鸡汤|鸡汁|鸭血|鹅肝|猪|牛排|牛腩|羊排|鱼|虾|蟹|蚝|贝|蛤|火腿|培根|明胶|排骨|salmon|chicken|pork|beef/i;

export function allowed(r:Recipe,p:Preferences,c:Constraints) {
  if (r.minutes > (p.diet==='quick'?Math.min(15,p.maxMinutes):p.maxMinutes)) return false;
  const raw=[...p.avoid,...c.allergies,...c.exclusions];
  if (!raw.every(recognizedConstraint)) return false;
  const terms=raw.map(t=>{const n=normalizeName(t);return Object.hasOwn(aliases,n)?aliases[n]:n;});
  const veg=p.diet==='vegetarian'||c.dietaryPattern==='vegetarian', vegan=c.dietaryPattern==='vegan', halal=c.dietaryPattern==='halal';
  if (!terms.length && !c.lactoseFree && !veg && !vegan && !halal) return true;
  const checked=r.ingredients.map(i=>({i,food:resolveIngredient(i,false).food}));
  if (!checked.length || checked.some(x=>!x.food)) return false;
  const evidence=checked.flatMap(({i,food})=>[i.name,food!.nameZh,food!.nameEn,...food!.aliases]);
  const text=[...evidence,r.title,r.description,...r.steps].join('、');
  if (containsAvoided({ingredients:[...evidence,r.title,r.description,...r.steps].map(name=>({name,quantity:1,unit:'g',category:''}))},terms) || terms.some(t=>Object.hasOwn(families,t)&&families[t].test(text))) return false;
  if ((veg||vegan||halal) && (meat.test(text)|| (halal && /酒|料酒|乙醇|wine|alcohol/i.test(text)))) return false;
  if ((c.lactoseFree||vegan) && families.奶.test(text) || vegan && /蛋|蜂蜜|honey|egg/i.test(text)) return false;
  return !(veg||vegan||halal) || checked.every(({food})=>[food!.nameZh,...food!.aliases].some(n=>plant.test(n)||(!vegan && /^(鸡蛋|牛奶|全脂牛奶|脱脂牛奶)$/.test(n))));
}

export function recipeAllowedByProfile(recipe:Recipe,p:Preferences,dietary:DietaryProfile|null):boolean {
  if (!dietary) return true;
  return allowed(recipe,{...p,avoid:[...new Set([...p.avoid,...dietary.defaults.avoid])]},dietary.hard);
}

export function intersect(a:Constraints,b:Constraints):Constraints {
  const patterns=[a.dietaryPattern,b.dietaryPattern];
  const halal=patterns.includes('halal'), vegan=patterns.includes('vegan');
  return {allergies:[...new Set([...a.allergies,...b.allergies])],exclusions:[...new Set([...a.exclusions,...b.exclusions,...(vegan&&halal?['酒']:[])])],
    dietaryPattern:vegan?'vegan':halal?'halal':patterns.includes('vegetarian')?'vegetarian':'omnivore',lactoseFree:a.lactoseFree||b.lactoseFree};
}
export function fitWithSaved(c:Constraints,profile:DietaryProfile|null):Constraints {
  return !profile?c:intersect(c,{...profile.hard,exclusions:[...profile.hard.exclusions,...profile.defaults.avoid]});
}
export function checkProfileRecipes(recipes:Recipe[],p:Preferences,profile:DietaryProfile|null) {
  if (!recipes.every(r=>recipeAllowedByProfile(r,p,profile))) throw new ApiError('无法确认餐单符合已保存的饮食限制，未采用这份方案。',422,'PROFILE_CONSTRAINT_MISMATCH');
}
