import assert from 'node:assert/strict';
import test from 'node:test';
import { homeNutrition } from '../lib/home-nutrition.ts';

const today = '2026-12-08';
const targets = { kcal: 1800, protein: 90, fat: 60, carbs: 225 };
const current = { days: [{ date: today, target: targets }] };
const slots = [
  { day: 0, recipe: { id: 'yesterday' } },
  { day: 1, recipe: { id: 'breakfast' } },
  { day: 1, recipe: { id: 'lunch' } },
];
const reports = {
  yesterday: { coverage: 1, perServing: { kcal: 999, protein: 99, fat: 99, carbs: 99 } },
  breakfast: { coverage: 0.5, perServing: { kcal: 320, protein: 12, fat: 0, carbs: null } },
};

test('uses only today’s planned per-serving quantities and preserves unknown nutrients and known zero', () => {
  const result = homeNutrition(today, '2026-12-07', slots, reports, current, []);
  assert.deepEqual(result.planned, { kcal: 320, protein: 12, fat: 0, carbs: null });
  assert.equal(result.meals, 2);
  assert.equal(result.partial, true);
  assert.deepEqual(result.target, targets);
});

test('uses a dated profile target independently of the active menu, never a target from another day', () => {
  const other = { days: [{ date: '2026-12-09', target: targets }] };
  const result = homeNutrition(today, '2026-12-09', slots, reports, other, [other, current]);
  assert.deepEqual(result.target, targets);
  assert.equal(result.meals, 0);
  assert.equal(result.planned.kcal, null);
  assert.equal(homeNutrition(today, '', [], {}, null, [other]).target, null);
});

test('an ordinary menu has a meal count but never inherits fitness nutrition', () => {
  const result = homeNutrition(today, '2026-12-07', slots, reports, null, [current]);
  assert.equal(result.meals, 2);
  assert.deepEqual(result.planned, { kcal: null, protein: null, fat: null, carbs: null });
});
