import type { NutritionTarget } from './fitness.ts';
import type { Ingredient, Recipe } from './meal-engine.ts';
import { calculateRecipe, defaultTolerance, gramFactor, macroKeys, macroMap, withinTolerance } from './nutrition-engine.ts';
import type { AccountingStatus, MeasuredIngredient } from './nutrition-engine.ts';

// Product cooking bounds per person per meal, not clinical intake limits. Do not
// introduce substitutions: dietary eligibility is checked before optimization.
function portionRule(item: Ingredient, standardName: string) {
  const name = `${item.name} ${standardName}`;
  if (/(?:食盐|海盐|碘盐|^盐\s|\bsalt\b)/i.test(name)) return { cap: 2.5, fixed: true };
  if (/(?:酱油|蚝油|生抽|老抽|鱼露|soy sauce)/i.test(name)) return { cap: 15, fixed: true };
  if (/(?:食用油|橄榄油|芝麻油|花生油|菜籽油|葵花籽油|大豆油|黄油|植物油|油\s|\boil\b|butter)/i.test(name)) return { cap: 15, fixed: false };
  if (/胡椒|香料|咖喱粉|孜然|花椒|辣椒粉|五香粉/.test(name)) return { cap: 5, fixed: true };
  if (item.category === '调味配料') return { cap: 20, fixed: true };
  return { cap: item.category === '肉蛋水产' ? 250 : 400, fixed: false };
}
// A text recipe can contain divided amounts, implied references and timing. If
// there is a quantitative direction, freeze the batch rather than rewrite text
// with a guessed weight, oven time, or ingredient association.
const quantitativeStep = /(?:\d|[一二两三四五六七八九十百半数几]+)\s*(?:千克|公斤|斤|克|毫升|升|勺|匙|杯|个|颗|片|块|碗|份|成|分钟|小时|秒|[kmg]g?\b|ml\b|min\b)|\d+\s*[:：/%]|一半/i;
export const hasQuantitativeStep = (r:Recipe) => r.steps.some(s => quantitativeStep.test(s));
export type OptimizationOptions = { tolerance?: NutritionTarget; allowedIngredient?: (item: Ingredient) => boolean };
export function optimizeRecipe(recipe: Recipe, target: NutritionTarget, options: OptimizationOptions = {}) {
  const tolerance = options.tolerance ?? defaultTolerance;
  if (macroKeys.some(k => !Number.isFinite(target[k]) || target[k] < 0 || !Number.isFinite(tolerance[k]) || tolerance[k] < 0) || target.kcal <= 0) throw new Error('营养目标或容差无效');
  if (!recipe.ingredients.length || recipe.ingredients.some(i => !i.name.trim() || !Number.isFinite(i.quantity) || i.quantity < 0 || options.allowedIngredient?.(i) === false)) throw new Error('无可行解：食材不符合硬约束或数量无效');
  const before = calculateRecipe(recipe);
  const frozen = hasQuantitativeStep(recipe);
  const warnings = before.ingredients.filter(i => !i.complete).map(i => `${i.originalName}：${!i.foodId ? '未确认成分记录' : i.edibleGrams === null ? '缺少可食重量，不换算体积、毛重或件数' : '宏量营养字段缺失'}，仅计入已知值。`);
  if (frozen) warnings.push('步骤含明确用量或时间，保留原份量以免指令失效。');
  const ingredients = recipe.ingredients.map(i => ({ ...i }));
  // Factors multiply the existing batch, not the serving count. Never add or
  // remove foods. Measure only mass units, never infer liquid density.
  const upper = ingredients.map((item: MeasuredIngredient, idx) => {
    const row = before.ingredients[idx], rule = portionRule(item, row.normalizedName);
    const mass = gramFactor(item.unit);
    const volume = /^(ml|毫升)$/i.test(item.unit) ? 1 : /^(l|升)$/i.test(item.unit) ? 1000 : null;
    const measured = row.edibleGrams ?? (volume !== null ? item.quantity * volume : mass !== null ? item.quantity * mass : null);
    if ((measured !== null && measured / recipe.servings > (volume !== null && rule.cap >= 250 ? 1000 : rule.cap)) || (measured === null && item.quantity / recipe.servings > 20)) throw new Error(`无可行解：${item.name}原始份量超过烹饪保护范围，请核对单位或修改菜谱`);
    if (frozen || rule.fixed || !row.complete || !row.edibleGrams || mass === null || item.edibleGrams !== undefined) return 1;
    return Math.min(1.5, rule.cap * recipe.servings / row.edibleGrams);
  });
  const factors = upper.map(() => 1);
  const actual = { ...before.macros };
  // Separable bounded coordinate descent. Incomplete meals do not chase a
  // deficit using unknown calories: they may only reduce observed excess.
  const score = (values: NutritionTarget) => macroKeys.reduce((s,k) => {
    const diff = (values[k] - target[k]) / Math.max(target[k], 1);
    return s + (k === 'kcal' || k === 'protein' ? 2 : 1) * (before.coverage < 1 ? Math.max(0, diff) : diff) ** 2;
  }, 0);
  const adjustable = ingredients.map((i, n) => !frozen && before.ingredients[n].complete && !!before.ingredients[n].edibleGrams && gramFactor(i.unit) !== null && (i as MeasuredIngredient).edibleGrams === undefined && !portionRule(i, before.ingredients[n].normalizedName).fixed);
  for (const step of [.1, .05, .025, .01]) {
    for (let sweep = 0; sweep < 12 && !withinTolerance(actual, target, tolerance); sweep++) {
      let changed = false;
      for (let n = 0; n < factors.length; n++) {
        if (!adjustable[n]) continue;
        const start = factors[n];
        let best = start, cost = score(actual) + .015 * (start - 1) ** 2;
        const vector = macroMap(k => (before.ingredients[n].nutrients[k] ?? 0) / recipe.servings);
        for (const trial of [Math.max(.65, start - step), Math.min(upper[n], start + step)]) {
          const next = macroMap(k => actual[k] + (trial - start) * vector[k]);
          const candidate = score(next) + .015 * (trial - 1) ** 2;
          if (candidate < cost - 1e-12) { best = trial; cost = candidate; }
        }
        if (best !== start) { for (const k of macroKeys) actual[k] += (best - start) * vector[k]; factors[n] = best; changed = true; }
      }
      if (!changed) break;
    }
  }
  ingredients.forEach((i, n) => { if (factors[n] !== 1) i.quantity *= factors[n]; });
  const result = { ...recipe, ingredients };
  const after = calculateRecipe(result);
  let status: AccountingStatus = after.status;
  if (status === '已核算' && !withinTolerance(after.macros, target, tolerance)) {
    status = adjustable.some(Boolean) ? '未达到规划目标' : '无可行解';
    warnings.push('在现有食材、份量和步骤限制下未达到容差；返回当前结果，不擅自替换食材。');
  }
  return { recipe: result, report: { databaseVersion: after.databaseVersion, target: { ...target }, before: before.macros, after: after.macros, status, coverage: after.coverage, ingredients: after.ingredients.map((i, n) => ({ ...i, originalQuantity: recipe.ingredients[n].quantity })), warnings, perServing: after.perServing, totals: after.totals, missing: after.missing, deviation: macroMap(k => after.macros[k] - target[k]) } };
}
export type OptimizationReport = ReturnType<typeof optimizeRecipe>['report'];
