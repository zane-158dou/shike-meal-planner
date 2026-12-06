import assert from 'node:assert/strict';
import test from 'node:test';
import catalog from '../locales/recipes/catalog-en.json' with { type: 'json' };
import { RECIPES } from '../lib/meal-engine.ts';
import { bowls } from '../lib/fitness-planning.ts';
import { recipeDisplay, recipeSearchTerms, recipeTitle } from '../lib/recipe-catalog-i18n.ts';

const han = /\p{Script=Han}/u;

test('the English catalog covers every built-in recipe and every instruction', () => {
  const builtIn = [...RECIPES, ...bowls];
  const ids = builtIn.map(recipe => recipe.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(Object.keys(catalog.recipes).sort(), ids.sort());
  for (const recipe of builtIn) {
    const { title, description, tags, steps, source } = recipeDisplay(recipe, 'en');
    assert.equal(tags.length, recipe.tags.length, recipe.id);
    assert.equal(steps.length, recipe.steps.length, recipe.id);
    for (const text of [title, description, source ?? '', ...tags, ...steps]) {
      assert.ok(text.trim(), `${recipe.id}: missing English text`);
      assert.doesNotMatch(text, han, recipe.id);
    }
    if (recipe.id.startsWith('cn-')) {
      assert.equal(recipe.description, `${recipe.title}，2 人份家常备餐参考。`, recipe.id);
      assert.ok(description.includes(title) && description.includes('for two'), recipe.id);
    }
  }
});

test('representative recipes retain their preparation details and doneness cues', () => {
  const tomato = RECIPES.find(recipe => recipe.id === 'tomato-egg-rice')!;
  const mapo = RECIPES.find(recipe => recipe.id === 'cn-mapo-tofu')!;
  const tomatoEn = recipeDisplay(tomato, 'en');
  assert.equal(tomatoEn.title, 'Tomato and Egg Rice Bowl');
  assert.match(tomatoEn.steps[0], /rice cooker's fill marks/);
  assert.match(tomatoEn.steps[3], /eggs are fully cooked/);
  const mapoEn = recipeDisplay(mapo, 'en');
  assert.match(mapoEn.steps[1], /chili bean paste, and Sichuan peppercorns/);
  assert.match(mapoEn.steps[2], /starch slurry/);
  assert.equal(mapoEn.source, 'Shike recipe collection');
});

test('Chinese text and unknown recipes are preserved without sharing mutable arrays', () => {
  const original = RECIPES[0];
  const before = structuredClone(original);
  function textOf({ title, description, tags, steps, source, sourceUrl }: typeof original) {
    return { title, description, tags, steps, source, sourceUrl };
  }
  const localized = recipeDisplay(original, 'zh-CN');
  assert.deepEqual(localized, textOf(before));
  localized.steps.pop();
  localized.tags.pop();
  const english = recipeDisplay(original, 'en');
  english.steps.pop();
  assert.equal(recipeDisplay(original, 'en').steps.length, original.steps.length);
  assert.deepEqual(original, before);
  const custom = { ...before, id: 'constructor', title: '家里的菜', sourceUrl: 'https://example.com/my-recipe' };
  assert.deepEqual(recipeDisplay(custom, 'en'), textOf(custom));
});

test('planner copies and export-like text projections resolve by recipe ID', () => {
  const original = RECIPES[0];
  const weekly = { ...original, id: `w12-${original.id}` };
  const fitness = { ...original, id: `f2-1-${original.id}` };
  assert.deepEqual(recipeDisplay(weekly, 'en'), recipeDisplay(original, 'en'));
  assert.deepEqual(recipeDisplay(fitness, 'en'), recipeDisplay(original, 'en'));
  const { id, title, description, steps, source } = original;
  assert.equal(recipeTitle({ id, title }, 'zh-CN'), title);
  assert.equal(recipeDisplay({ id, title, description, steps, source }, 'en').title, recipeTitle({ id, title }, 'en'));
});

test('search terms include both dish names and bilingual ingredient aliases', () => {
  const recipe = RECIPES[0];
  const terms = recipeSearchTerms(recipe);
  for (const expected of ['番茄鸡蛋盖饭', 'tomato and egg rice bowl', '西红柿', 'scallion']) {
    assert.ok(terms.includes(expected), expected);
  }
  assert.equal(new Set(terms).size, terms.length);
});
