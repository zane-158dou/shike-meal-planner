import test from 'node:test';
import assert from 'node:assert/strict';
import {checksPrefix, favoritesKey,readShareArchive,restoreShareArchive} from '../lib/recipe-archive.ts';
import {buildRecipeExport,recipeExportText} from '../lib/recipe-export.ts';
import {RECIPES} from '../lib/meal-engine.ts';
function memoryStorage():Storage {
  const map=new Map<string,string>();
  return {get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)},removeItem:k=>{map.delete(k)},clear:()=>map.clear()};
}
const model=buildRecipeExport({slots:[{id:'one',recipe:RECIPES[0],meal:'晚餐',day:0}],scope:{kind:'plan'},people:2,startDate:'2026-01-01'});
test('收藏、份数和勾选可备份恢复，不复制其他应用数据',()=>{
  const a=memoryStorage(),b=memoryStorage();
  a.setItem(favoritesKey,JSON.stringify([{id:'test',model,style:'minimal'}]));
  a.setItem(checksPrefix+'a-b',JSON.stringify(['番茄']));a.setItem('other','private');b.setItem('other','keep');
  const data=readShareArchive(a);assert.ok(!JSON.stringify(data).includes('private'));
  restoreShareArchive(b,data);assert.deepEqual(readShareArchive(b),data);assert.equal(b.getItem('other'),'keep');
  assert.throws(()=>restoreShareArchive(b,{favorites:[],checks:{invalid:'corrupt'}}));assert.deepEqual(readShareArchive(b),data);
});
test('简洁版保留步骤，健身版优先显示实际营养',()=>{
  const simple=recipeExportText(model,'minimal'),fitness=recipeExportText(model,'warm');
  assert.ok(simple.includes(RECIPES[0].steps[0]));assert.ok(!simple.includes('【分类采购清单】'));
  assert.ok(fitness.indexOf('能量 未知')<fitness.indexOf('食材：'));
});

test('favorites retain their original export language, IDs, and offline text on backup restore',()=>{
  const storage=memoryStorage();
  const checkedId=model.shopping[0].items[0].id, checkKey='a-b';
  restoreShareArchive(storage,{favorites:[{id:'legacy',model,style:'classic'},
    {id:'english',model,style:'warm',locale:'en',offlineText:'Saved snapshot: '+model.meals[0].title}],checks:{[checkKey]:[checkedId]}});
  const archive=readShareArchive(storage);
  assert.equal(archive.favorites[0].locale,undefined);
  assert.match(archive.favorites[0].offlineText!,/多日饮食计划/);
  assert.equal(archive.favorites[1].locale,'en');
  assert.equal(archive.favorites[1].offlineText,'Saved snapshot: '+model.meals[0].title);
  assert.deepEqual(archive.favorites.map(f=>f.id),['legacy','english']);
  assert.deepEqual(archive.checks,{[checkKey]:[checkedId]});
});
