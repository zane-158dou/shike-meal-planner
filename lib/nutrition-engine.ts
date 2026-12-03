import { foods, databaseVersion } from './food-database.ts';
import type { NutritionTarget } from './fitness.ts';
import type { Ingredient, Recipe } from './meal-engine.ts';

export const macroKeys = ['kcal', 'protein', 'carbs', 'fat'] as const;
export const nutrientKeys = [...macroKeys, 'fiber', 'iron', 'calcium', 'vitaminC', 'sodium'] as const;
type Nutrient = typeof nutrientKeys[number];
export type Nutrients = Record<Nutrient, number | null>;
export type Food = { foodId: string; nameZh: string; nameEn: string; aliases: readonly string[]; category: string; preparationState: string; sourceUrl: string; per100g: Nutrients };
export type AccountingStatus = '已核算' | '部分核算' | '需要确认食材' | '未达到规划目标' | '无可行解';
// Explicit measurement (whole recipe, not per serving) or user-confirmed catalog ID.
export type MeasuredIngredient = Ingredient & { edibleGrams?: number; weightBasis?: 'edible' | 'gross'; preparationState?: string; confirmedFoodId?: string };
export const normalizeName = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const names = (food: Food) => [food.nameZh, food.nameEn, ...food.aliases].map(normalizeName).filter(Boolean);
const catalog: readonly Food[] = foods;
const indexed = catalog.map(food => ({ food, names: names(food) }));
const exactIndex = new Map<string,typeof indexed>();
for (const row of indexed) for (const name of new Set(row.names)) {
  const bucket=exactIndex.get(name); if (bucket) bucket.push(row); else exactIndex.set(name,[row]);
}

export function resolveIngredient(item: MeasuredIngredient, suggestions=true) {
  const query = normalizeName(item.name);
  const stateOk = (f: Food) => !item.preparationState || normalizeName(item.preparationState) === normalizeName(f.preparationState);
  const exact = (exactIndex.get(query) ?? []).filter(r => stateOk(r.food));
  const classified = exact.filter(r => normalizeName(r.food.category) === normalizeName(item.category));
  const eligible = classified.length ? classified : exact;
  // Policy checks only consume .food. Fuzzy candidates cannot produce a food
  // without explicit ID confirmation, so do not enumerate them for those calls.
  const similar = eligible.length || (!suggestions && !item.confirmedFoodId) ? eligible : indexed.filter(r => stateOk(r.food) && query.length >= 2 && r.names.some(n => n.length >= 2 && (n.includes(query) || query.includes(n))));
  const food = item.confirmedFoodId ? similar.find(r => r.food.foodId === item.confirmedFoodId)?.food : eligible.length === 1 ? eligible[0].food : undefined;
  const candidates = (food ? [] : similar.slice(0, 5)).map(({ food: f }) => ({ foodId: f.foodId, nameZh: f.nameZh, preparationState: f.preparationState, reason: eligible.length ? '同名记录，请核对部位、状态及加工方式' : '名称部分重合，不能据此核算' }));
  return { food, candidates, matchStatus: food ? (item.confirmedFoodId ? '已确认' : '精确匹配') : candidates.length ? '待确认' : '未匹配' };
}
export function gramFactor(unit: string) {
  const map: Record<string, number> = { g: 1, '克': 1, kg: 1000, '千克': 1000, '公斤': 1000, '斤': 500 };
  const key = normalizeName(unit);
  return Object.hasOwn(map, key) ? map[key] : null;
}
const finiteWeight = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export function calculateIngredient(item: MeasuredIngredient) {
  const { food, candidates, matchStatus } = resolveIngredient(item);
  const factor = gramFactor(item.unit);
  const grams = !finiteWeight(item.quantity) ? null : item.edibleGrams !== undefined ? (finiteWeight(item.edibleGrams) ? item.edibleGrams : null) : item.weightBasis === 'gross' || factor === null ? null : item.quantity * factor;
  const edibleGrams = finiteWeight(grams) ? grams : null;
  const nutrients = {} as Nutrients;
  for (const k of nutrientKeys) {
    const value = food?.per100g[k];
    nutrients[k] = edibleGrams !== null && finiteWeight(value) ? edibleGrams / 100 * value : null;
  }
  return { originalName: item.name, normalizedName: food?.nameZh ?? normalizeName(item.name), quantity: item.quantity, unit: item.unit, edibleGrams, foodId: food?.foodId ?? null, preparationState: food?.preparationState ?? null, sourceUrl: food?.sourceUrl ?? null, matchStatus, candidates, nutrients, complete: macroKeys.every(k => nutrients[k] !== null) };
}
export const macroMap = (fn: (k: keyof NutritionTarget) => number): NutritionTarget => ({ kcal: fn('kcal'), protein: fn('protein'), carbs: fn('carbs'), fat: fn('fat') });
export const defaultTolerance: NutritionTarget = { kcal: .1, protein: .1, carbs: .15, fat: .15 };
export const withinTolerance = (actual: NutritionTarget, target: NutritionTarget, tolerance = defaultTolerance) => macroKeys.every(k => Math.abs(actual[k] - target[k]) <= target[k] * tolerance[k] + 1e-9);
export function calculateRecipe(recipe: Pick<Recipe, 'servings' | 'ingredients'>) {
  if (!Number.isSafeInteger(recipe.servings) || recipe.servings <= 0) throw new Error('菜谱份数无效');
  const ingredients = recipe.ingredients.map(calculateIngredient);
  // Each total is a known subtotal, null when there are no observations. Missing counts travel with it.
  const totals = {} as Nutrients, perServing = {} as Nutrients, missing = {} as Record<Nutrient, number>;
  for (const k of nutrientKeys) {
    const values = ingredients.flatMap(i => i.nutrients[k] === null ? [] : [i.nutrients[k]]);
    totals[k] = values.length ? values.reduce((a, b) => a + b, 0) : null;
    perServing[k] = totals[k] === null ? null : totals[k]! / recipe.servings;
    missing[k] = ingredients.length - values.length;
  }
  const coverage = ingredients.length ? ingredients.filter(i => i.complete).length / ingredients.length : 0;
  const status: AccountingStatus = coverage === 1 ? '已核算' : ingredients.some(i => macroKeys.some(k => i.nutrients[k] !== null)) ? '部分核算' : '需要确认食材';
  return { databaseVersion, ingredients, totals, perServing, missing, coverage, status, macros: macroMap(k => perServing[k] ?? 0) };
}
export type DailyMeal = { target: NutritionTarget; after: NutritionTarget; coverage: number; status: AccountingStatus };
export function summarizeDay(dailyTarget: NutritionTarget, meals: readonly DailyMeal[], tolerance = defaultTolerance) {
  const sum = (field: 'after' | 'target') => macroMap(k => meals.reduce((s, m) => s + m[field][k], 0));
  const plannedTarget = sum('target'), actual = sum('after');
  const unplanned = macroMap(k => Math.max(0, dailyTarget[k] - plannedTarget[k]));
  const deviation = macroMap(k => actual[k] - plannedTarget[k]);
  const coverage = meals.length ? meals.reduce((s,m) => s + m.coverage, 0) / meals.length : 0;
  const status: AccountingStatus = meals.some(m => m.status === '无可行解') ? '无可行解' : !meals.length || meals.every(m => m.status === '需要确认食材') ? '需要确认食材' : coverage < 1 ? '部分核算' : withinTolerance(actual, plannedTarget, tolerance) ? '已核算' : '未达到规划目标';
  return { dailyTarget, plannedTarget, actual, unplanned, deviation, coverage, status, scope: '仅评价已规划餐次' };
}
