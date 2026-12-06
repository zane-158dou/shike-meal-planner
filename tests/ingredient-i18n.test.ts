import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHINESE_RECIPES } from '../lib/chinese-recipes.ts';
import { bowls } from '../lib/fitness-planning.ts';
import { ingredientsCatalogue } from '../lib/ingredient-catalogue.ts';
import {
  ingredientDisplay, ingredientIdentity, ingredientMatchesQuery, ingredientSearchAliases, searchIngredients,
} from '../lib/ingredient-i18n.ts';
import { aggregateIngredients, groupShoppingRows, RECIPES } from '../lib/meal-engine.ts';
import { calculateRecipe } from '../lib/nutrition-engine.ts';

const known = (name: string) => {
  const entry = ingredientIdentity(name);
  assert.ok(entry, `Missing display identity: ${name}`);
  return entry;
};

test('each distinct built-in recipe ingredient has round-trip Chinese and English labels', () => {
  const names = new Set([...RECIPES, ...CHINESE_RECIPES, ...bowls].flatMap(r => r.ingredients.map(i => i.name)));
  for (const name of names) {
    const entry = known(name);
    const zh = ingredientDisplay(name, 'zh-CN');
    const en = ingredientDisplay(name, 'en');
    assert.match(zh, /\p{Script=Han}/u, name);
    assert.match(en, /[A-Za-z]/, name);
    assert.doesNotMatch(en, /\p{Script=Han}/u, name);
    assert.equal(known(zh), entry, name);
    assert.equal(known(en), entry, name);
  }
});

test('labels and full normalized aliases resolve across both locales', () => {
  assert.equal(ingredientDisplay('  ＴＯＭＡＴＯＥＳ ', 'zh-CN'), '番茄');
  assert.equal(ingredientDisplay('西紅柿', 'en'), 'tomato');
  assert.equal(ingredientDisplay('食 鹽', 'en'), 'salt');
  assert.equal(ingredientDisplay('GarAM', 'zh-CN'), '盐');
  assert.equal(ingredientDisplay('鲜河粉', 'en'), 'fresh flat rice noodles');
  assert.equal(known('courgette'), known('西葫芦'));
  assert.equal(known('pak choi'), known('小白菜'));
  assert.equal(known('香油'), known('芝麻油'));
});

test('prep, cut, species and variety remain distinct even when procurement groups them', () => {
  for (const [first, second] of [
    ['大米', '熟米饭'], ['熟豌豆', '冷冻豌豆'], ['虾', '虾仁'], ['鸡腿肉', '鸡腿'], ['鸡腿', 'chicken drumstick'],
    ['豆腐', '硬豆腐'], ['北豆腐', '硬豆腐'], ['三文鱼', '养殖三文鱼'], ['番茄', '小番茄'], ['番茄酱', 'tomato sauce'],
    ['白菜', '小白菜'], ['青椒', '青辣椒'], ['豆瓣酱', '纯植物豆瓣酱'], ['红葱头', 'red onion'],
    ['羊肉', 'goat meat'], ['意大利面', 'spaghetti'], ['米线', '鲜河粉'], ['芝麻酱', 'tahini'],
  ]) {
    assert.notEqual(known(first).key, known(second).key, `${first} / ${second}`);
    assert.notEqual(ingredientDisplay(first, 'en'), ingredientDisplay(second, 'en'));
  }
});

test('procurement aliases are searchable without forcing ambiguous terms into an identity', () => {
  for (const { zh, en, ms } of ingredientsCatalogue) {
    for (const alias of [...zh, ...en, ...ms]) assert.ok(searchIngredients(alias).length, alias);
  }
  for (const term of ['white rice', 'Chinese cabbage', 'bawang merah', 'daging kambing']) {
    assert.equal(ingredientIdentity(term), undefined);
    assert.equal(ingredientDisplay(term, 'zh-CN'), term);
    assert.ok(searchIngredients(term).length >= 2, term);
  }
  assert.equal(searchIngredients('tomato')[0]?.key, '番茄');
  assert.deepEqual(searchIngredients('cooked rice').map(entry => entry.key), ['熟米饭']);
  assert.deepEqual(searchIngredients(' '), []);
  assert.ok(ingredientSearchAliases('白飯').includes('cooked rice'));
  assert.ok(ingredientMatchesQuery('豆瓣酱', 'chilli bean'));
  assert.ok(ingredientMatchesQuery('西紅柿', ' TOMAT '));
  assert.ok(!ingredientMatchesQuery('大米', 'cooked rice'));
});

test('unknown input is returned verbatim and remains searchable as entered', () => {
  for (const raw of ['  Grandma’s 豆腐 (A-17)  ', '山里自种辣椒-试验品', '__proto__', 'tomato' + ' '.repeat(512) + 'jam']) {
    assert.equal(ingredientIdentity(raw), undefined);
    assert.equal(ingredientDisplay(raw, 'en'), raw);
    assert.equal(ingredientDisplay(raw, 'zh-CN'), raw);
    assert.deepEqual(ingredientSearchAliases(raw), [raw]);
  }
  assert.ok(ingredientMatchesQuery('Grandma’s 豆腐 (A-17)', 'A-17'));
  assert.ok(ingredientMatchesQuery('Grandma’s 豆腐 (A-17)', '豆腐'));
  assert.ok(ingredientMatchesQuery('Grandma’s 豆腐 (A-17)', '  '));
  assert.ok(!ingredientMatchesQuery('Grandma’s 豆腐 (A-17)', 'firm tofu'));
});

test('rendering labels does not rewrite recipes, shopping IDs or groups, or nutrient inputs', () => {
  const recipe = RECIPES[0];
  const slots = [{ id: 'test-0', day: 0, meal: '午餐', recipe }];
  const original = structuredClone(recipe);
  const items = aggregateIngredients(slots, 3);
  const checked = new Set([items[0].id]);
  const shopping = structuredClone(items);
  const groups = groupShoppingRows(items, checked);
  const nutrition = calculateRecipe(recipe);
  for (const locale of ['en', 'zh-CN'] as const) {
    for (const { name } of [...recipe.ingredients, ...items]) assert.ok(ingredientDisplay(name, locale));
  }
  assert.deepEqual(recipe, original);
  assert.deepEqual(items, shopping);
  assert.deepEqual(aggregateIngredients(slots, 3), shopping);
  assert.deepEqual(groupShoppingRows(items, checked), groups);
  assert.deepEqual(calculateRecipe(recipe), nutrition);
});
