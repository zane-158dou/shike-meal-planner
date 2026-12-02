import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateIngredient, calculateRecipe, macroMap, resolveIngredient, summarizeDay, withinTolerance } from '../lib/nutrition-engine.ts';
import type { MeasuredIngredient } from '../lib/nutrition-engine.ts';
import { optimizeRecipe } from '../lib/nutrition-optimizer.ts';
import { aggregateIngredients, RECIPES } from '../lib/meal-engine.ts';
import type { Recipe } from '../lib/meal-engine.ts';
import { foods } from '../lib/food-database.ts';

const item = (name: string, quantity = 100, unit = 'g'): MeasuredIngredient => ({ name, quantity, unit, category: '蔬菜水果' });
const recipe = (...ingredients: MeasuredIngredient[]): Recipe => ({ ...RECIPES[0], title: '测试拼盘', ingredients, servings: 1, steps: ['洗净并装盘。'] });
const target = { kcal: 500, protein: 26, carbs: 67, fat: 15 };

test('exact curated synonyms share provenance; state, cut and ID cannot silently replace a food', () => {
  const tomato = calculateIngredient(item('番茄'));
  assert.ok(tomato.foodId);
  assert.ok(tomato.sourceUrl?.startsWith('https://'));
  assert.equal(calculateIngredient(item(' 西红柿 ')).foodId, tomato.foodId);
  assert.equal(calculateIngredient({ ...item('番茄'), preparationState: '非当前状态' }).foodId, null);
  assert.equal(calculateIngredient({ ...item('番茄'), confirmedFoodId: 'invented-id' }).foodId, null);
  assert.equal(calculateIngredient({ ...item('黑洞牌未知配料'), confirmedFoodId: tomato.foodId }).foodId, null);
  const ambiguous = resolveIngredient(item('未知部位番茄'));
  assert.equal(ambiguous.food, undefined);
  assert.ok(ambiguous.candidates.length);
  assert.equal(calculateIngredient(item('熟鸡胸肉')).foodId === calculateIngredient(item('生鸡胸肉')).foodId && !!calculateIngredient(item('熟鸡胸肉')).foodId, false);
});

test('source record times edible weight, then batch divided exactly once', () => {
  const row = calculateIngredient(item('番茄'));
  const food = foods.find(f => f.foodId === row.foodId);
  assert.ok(food);
  assert.equal(row.nutrients.kcal, food.per100g.kcal);
  assert.ok(food.per100g.kcal && food.per100g.protein);
  const batch = calculateRecipe({ servings: 2, ingredients: [item('番茄', .12, 'kg'), item('西红柿', 80)] });
  assert.equal(batch.coverage, 1);
  assert.ok(Math.abs(batch.totals.kcal! - food.per100g.kcal * 2) < 1e-10);
  assert.ok(Math.abs(batch.macros.protein - food.per100g.protein) < 1e-10);
});

test('unknown measure, gross weight or missing food never pretends to supply zero nutrition', () => {
  for (const unit of ['ml', '个', '杯', '适量']) assert.equal(calculateIngredient(item('番茄', 1, unit)).edibleGrams, null);
  assert.equal(calculateIngredient({ ...item('番茄'), weightBasis: 'gross' }).edibleGrams, null);
  assert.equal(calculateIngredient({ ...item('番茄', 1, '个'), edibleGrams: 87 }).edibleGrams, 87);
  const incomplete = calculateRecipe(recipe(item('番茄'), item('黑洞牌未知配料')));
  assert.equal(incomplete.coverage, .5);
  assert.equal(incomplete.status, '部分核算');
  assert.equal(incomplete.missing.fat, 1);
  assert.equal(incomplete.ingredients[1].nutrients.fat, null);
});

test('optimizer improves known meal within cooking bounds, is deterministic and purchases exactly its output', () => {
  const r = recipe(item('番茄', 200)); r.servings = 2;
  const before = calculateRecipe(r).macros;
  const goal = macroMap(k => before[k] * 1.4);
  const result = optimizeRecipe(r, goal);
  assert.deepEqual(result, optimizeRecipe(r, goal));
  assert.equal(r.ingredients[0].quantity, 200);
  assert.ok(result.recipe.ingredients[0].quantity > 200 && result.recipe.ingredients[0].quantity <= 300);
  assert.ok(withinTolerance(result.report.after, goal));
  assert.deepEqual(calculateRecipe(result.recipe).macros, result.report.after);
  const shopping = aggregateIngredients([{ id: 'a', day: 0, meal: '午餐', recipe: result.recipe }], 1);
  assert.ok(Math.abs(shopping[0].quantity - result.recipe.ingredients[0].quantity / 2) < .01);
});

test('explicit weights and heating durations freeze portions; no fabricated feasible result', () => {
  for (const step of ['加入100克番茄。', '先加入一半，余量稍后放入。', '炖15分钟。']) {
    const r = recipe(item('番茄')); r.steps = [step];
    const result = optimizeRecipe(r, target);
    assert.deepEqual(result.recipe.steps, [step]); assert.equal(result.recipe.ingredients[0].quantity, 100);
    assert.equal(result.report.status, '无可行解');
  }
});

test('invalid input, excluded ingredients and oversized oil/salt fail closed; missing items remain visible', () => {
  for (const i of [item('番茄', NaN), item('盐', 20), item('食用油', 40, 'ml'), item('番茄', -2)]) assert.throws(() => optimizeRecipe(recipe(i), target));
  assert.throws(() => optimizeRecipe(recipe(item('鸡蛋')), target, { allowedIngredient: i => !['鸡蛋', '牛奶'].includes(i.name) }));
  const r = recipe(item('番茄'), item('未知食物', 1, '个'));
  const result = optimizeRecipe(r, target);
  assert.deepEqual(result.recipe.ingredients, r.ingredients);
  assert.equal(result.report.status, '部分核算'); assert.ok(result.report.warnings.length);
});

test('daily targets, allocated targets and known estimates remain distinct', () => {
  const meal = { target, after: target, status: '已核算' as const, coverage: 1 };
  const daily = macroMap(k => target[k] * 3);
  const day = summarizeDay(daily, [meal, meal]);
  assert.deepEqual(day.unplanned, target); assert.equal(day.actual.kcal, 1000); assert.equal(day.deviation.fat, 0);
  assert.equal(day.scope, '仅评价已规划餐次');
  assert.equal(summarizeDay(daily, [{ ...meal, coverage: .9, status: '部分核算' }]).status, '部分核算');
  assert.equal(summarizeDay(daily, []).status, '需要确认食材');
});
