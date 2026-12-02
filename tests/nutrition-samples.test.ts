import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFitnessPlan } from '../lib/fitness.ts';
import { RECIPES } from '../lib/meal-engine.ts';
import { optimizeRecipe } from '../lib/nutrition-optimizer.ts';
import { calculateRecipe, macroKeys, summarizeDay, withinTolerance } from '../lib/nutrition-engine.ts';

// Every listed gram amount is an edible recipe input; no piece, ml or gross
// weight was converted. Wednesday trains; Thursday rests. No live model used.
const profile = { age: 30, sex: 'female', heightCm: 165, weightKg: 60, activity: 'light', trainingDays: [3], trainingCalories: 350, startDate: '2025-07-02', periodSupport: false, confirmed: true };
const base = { ...RECIPES[0], servings: 1, steps: ['洗净切小，分别煮饭并将配菜炒熟。'] };
for (const [goal, protein] of [['gain', '鸡胸肉'], ['lose', '北豆腐']]) {
  test(`${goal}: verify training/rest lunch targets against actual sourced foods`, t => {
    const plan = buildFitnessPlan({ ...profile, goal }, 2, ['午餐']);
    const r = { ...base, title: `${protein}西兰花饭`, ingredients: [
      { name: '大米', quantity: 75, category: '主食杂粮' }, { name: protein, quantity: 120, category: protein === '北豆腐' ? '豆奶制品' : '肉蛋水产' },
      { name: '西兰花', quantity: 120, category: '蔬菜水果' }, { name: '橄榄油', quantity: 8, category: '调味配料' },
    ].map(i => ({ ...i, unit: 'g' })) };
    for (const day of plan.days) {
      const target = day.meals[0].target;
      const { report, recipe } = optimizeRecipe(r, target);
      assert.deepEqual(recipe.ingredients.map(i => i.name), r.ingredients.map(i => i.name));
      assert.deepEqual(report.after, calculateRecipe(recipe).macros);
      for (const [n, i] of recipe.ingredients.entries()) {
        assert.ok(i.quantity >= r.ingredients[n].quantity * .65 - 1e-8);
        assert.ok(i.quantity <= r.ingredients[n].quantity * 1.5 + 1e-8);
      }
      const score = (values: typeof target) => macroKeys.reduce((v, k) => v + (['kcal', 'protein'].includes(k) ? 2 : 1) * ((values[k] - target[k]) / target[k]) ** 2, 0);
      if (report.coverage === 1) assert.ok(score(report.after) <= score(report.before) + 1e-8);
      assert.equal(report.status === '已核算', report.coverage === 1 && withinTolerance(report.after, target));
      assert.ok(summarizeDay(day.target, [report]).unplanned.kcal > 0);
      t.diagnostic(JSON.stringify({ goal, training: day.training, title: r.title, target, before: report.before, after: report.after, coverage: report.coverage, status: report.status }));
    }
  });
}

test('unmodified catalog sample never counts ml as weighed oil', () => {
  const r = RECIPES.find(x => x.id === 'chicken-broccoli-rice')!;
  const { report } = optimizeRecipe(r, { kcal: 620, protein: 38, carbs: 80, fat: 18 });
  const oil = report.ingredients.find(i => i.originalName === '食用油');
  assert.equal(oil?.unit, 'ml'); assert.equal(oil?.edibleGrams, null); assert.ok(report.coverage < 1);
  assert.notEqual(report.status, '已核算');
});
