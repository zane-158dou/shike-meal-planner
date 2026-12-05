import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RECIPES} from '../lib/meal-engine.ts';
import {bowls} from '../lib/fitness-planning.ts';
import {findIngredient,ingredientsCatalogue,matchesProduct,suggestIngredients} from '../lib/ingredient-catalogue.ts';

test('every built-in ingredient has unambiguous trilingual aliases independent of quotes',()=>{
  for(const recipe of [...RECIPES,...bowls])for(const {name} of recipe.ingredients)assert.ok(findIngredient(name),name);
  for(const entry of ingredientsCatalogue)for(const lang of ['zh','en','ms'] as const){
    assert.ok(entry[lang].length);for(const alias of entry[lang])assert.equal(findIngredient(alias),entry,alias);
  }
  for(const alias of ['食 鹽','盐','ＳＡＬＴ',' table   salt ','GARAM','garam halus'])assert.equal(findIngredient(alias)?.zh[0],'盐');
  for(const [zh,en,ms] of [['雞蛋','EGGS','telur ayam'],['蘿蔔','daikon','lobak putih'],['馬鈴薯','potatoes','ubi kentang'],['魚','FISH','ikan'],['麵粉','flour','tepung gandum']]){
    const entry=findIngredient(en);assert.ok(entry);assert.equal(findIngredient(zh==='蘿蔔'?'白蘿蔔':zh),entry);assert.equal(findIngredient(ms),entry);
  }
  assert.ok(suggestIngredients('shiitake').length);assert.equal(findIngredient('fresh shiitake')?.patterns.length,0);
});
test('official product names, not prepared dishes or flavour text, determine candidates',()=>{
  const salt=findIngredient('garam')!;assert.ok(matchesProduct(salt,'GARAM HALUS BIASA (PELBAGAI JENAMA)','BARANGAN BERBUNGKUS'));
  assert.ok(!matchesProduct(salt,'MENTEGA SCS (SALTED)','BARANGAN BERBUNGKUS'));
  assert.ok(!matchesProduct(findIngredient('鲈鱼')!,'IKAN SIAKAP GORENG (SAIZ SEDERHANA)','MAKANAN SIAP MASAK'));
  assert.ok(!matchesProduct(findIngredient('tomato')!,'SARDIN CAP AYAM (SOS TOMATO)','BARANGAN BERBUNGKUS'));
});
