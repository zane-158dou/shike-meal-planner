import test from 'node:test';
import assert from 'node:assert/strict';
import {RECIPES, formatQuantity, shoppingText, type MealSlot} from '../lib/meal-engine.ts';
import {recipeDisplay} from '../lib/recipe-catalog-i18n.ts';
import {buildRecipeExport,recipeExportTitle,recipeExportText,recipeExportIcs,recipeExportPngPages, printRecipeExport} from '../lib/recipe-export.ts';
import {dateLabel} from '../lib/menu-calendar.ts';

const r=RECIPES[0];
const slots:MealSlot[]=[{id:'c',day:1,meal:'早餐',recipe:r},{id:'b',day:0,meal:'晚餐',recipe:r},{id:'a',day:0,meal:'午餐',recipe:r}];
const base={slots,people:3,startDate:'2024-02-28'};
const plan=()=>buildRecipeExport({...base,scope:{kind:'plan'}});
test('范围、日期和餐次排序、采购分类与份数缩放共用同一快照',()=>{
  const full=plan(),day=buildRecipeExport({...base,scope:{kind:'day',day:0}}),one=buildRecipeExport({...base,scope:{kind:'recipe',slotId:'c'}});
  assert.deepEqual(full.meals.map(m=>m.id),['a','b','c']);assert.deepEqual(day.meals.map(m=>m.id),['a','b']);
  assert.equal(one.meals[0].date,'2024-02-29');assert.equal(one.meals[0].ingredients[0].quantity,600);
  assert.equal(r.ingredients[0].quantity,400);assert.equal(slots[0].id,'c');
  for(const [index,doc] of [one,day,full].entries())assert.equal(doc.shopping.find(g=>g.category==='蔬菜水果')?.items.find(i=>i.name==='番茄')?.quantity,600*(index+1));
  assert.throws(()=>buildRecipeExport({...base,startDate:'2024-02-30',scope:{kind:'plan'}}));
  assert.throws(()=>buildRecipeExport({...base,scope:{kind:'day',day:9}}));
});
test('未知、已知零与已知小计不混用，预览与文本保留步骤和食材',()=>{
  const text=recipeExportText(buildRecipeExport({...base,scope:{kind:'recipe',slotId:'c'},reports:{[r.id]:{perServing:{protein:0,kcal:56,carbs:null},missing:{kcal:1}}}}));
  for(const part of ['仅列已知小计','碳水 未知','能量 168 kcal','蛋白质 0 g','脂肪 未知','番茄 600 g',r.steps[0],'分类采购清单'])assert.ok(text.includes(part),part);
  assert.match(recipeExportText(plan()),/能量 未知/);
});
test('ICS 转义、多字节折行、闰日、稳定 UID 与本地餐次时间',()=>{
  const model=plan();model.meals[0].title='配菜,;\\\n测试🥦'.repeat(30);
  const src=recipeExportIcs(model,new Date('2025-01-01T00:00:00Z'));
  assert.ok(src.split('\r\n').every(l=>Buffer.byteLength(l)<=75));
  const text=src.replace(/\r\n /g,'');assert.equal(text.match(/BEGIN:VEVENT/g)?.length,3);
  for(const part of ['DTSTART:20240229T080000','DTSTART:20240228T120000','DTSTAMP:20250101T000000Z','配菜\\,\\;\\\\\\n测试🥦','UID:20240228-a@shike.local'])assert.ok(text.includes(part),part);
});
test('PNG 长计划分多页；不预编码下一页，复用并释放画布',async()=>{
  const draws:string[]=[];let encodes=0,allocated=0;
  const canvas={width:0,height:0,getContext:()=>({fillRect(){},fillText(s:string){draws.push(s);},measureText:()=>({width:32})}),toBlob:(cb:(b:Blob)=>void)=>{encodes++;cb(new Blob(['png'],{type:'image/png'}));}};
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){allocated++;return canvas;}}});
  try {
    const model=plan();model.meals[0].steps.push('翻面'.repeat(3000)+'收尾');
    const pages=recipeExportPngPages(model,'warm');assert.equal(encodes,0);const first=await pages.next();
    assert.equal(first.value.type,'image/png');assert.equal(encodes,1);assert.equal(canvas.width,1440);assert.equal(canvas.height,2048);
    for await(const blob of pages)assert.equal(blob.type,'image/png');
    assert.ok(encodes>2);assert.equal(allocated,1);assert.ok(draws.join('').includes('收尾'));assert.equal(canvas.width,0);
    const cancel=recipeExportPngPages(model);await cancel.next();await cancel.return(undefined);assert.equal(canvas.height,0);
  } finally {Reflect.deleteProperty(globalThis,'document');}
});
test('打印被拦截时提供可操作的提示',()=>{
  Object.defineProperty(globalThis,'window',{configurable:true,value:{open:()=>null}});
  try{assert.throws(()=>printRecipeExport(plan(),'minimal'),/允许弹窗/);}finally{Reflect.deleteProperty(globalThis,'window');}
});

test('English and Chinese exports render the same canonical snapshot without changing IDs, quantities or source objects',()=>{
  const model=buildRecipeExport({...base,scope:{kind:'plan'}},'en');
  const canonical=JSON.stringify(plan()), raw=JSON.stringify(slots);
  assert.equal(JSON.stringify(model),canonical);
  const english=recipeDisplay(r,'en');
  const text=recipeExportText(model,'classic','en');
  for(const part of ['Multi-Day Meal Plan','[2024-02-28 Lunch]',english.title,english.steps[0],english.description,'Ingredients:',
    'Energy unknown','known values only','[Shopping List by Category]','Fruit & Vegetables','chicken egg 4.5 pcs'])assert.ok(text.includes(part),part);
  for(const part of [r.title,r.steps[0],r.description,'鸡蛋'])assert.ok(!text.includes(part),part);
  assert.ok(recipeExportText(model,'warm','en').indexOf('Nutrition (')<recipeExportText(model,'warm','en').indexOf('Ingredients:'));
  assert.ok(!recipeExportText(model,'minimal','en').includes('Shopping List by Category'));
  const stamp=new Date('2025-01-01T00:00:00Z');
  const ics=recipeExportIcs(model,stamp,'en').replace(/\r\n /g,'');
  for(const part of ['SUMMARY:Lunch · '+english.title,'Ingredients:','UID:20240228-a@shike.local','DTSTART:20240228T120000'])assert.ok(ics.includes(part),part);
  assert.deepEqual(ics.match(/^UID:.*$/gm),recipeExportIcs(model,stamp).match(/^UID:.*$/gm));
  const items=model.shopping.flatMap(g=>g.items), eggs=items.find(i=>i.name==='鸡蛋')!;
  assert.equal(eggs.unit,'个');
  assert.match(shoppingText(items,new Set([eggs.id]),'en'),/Meat, Eggs & Seafood\n\[x\] chicken egg · 13.5 pcs/);
  assert.match(shoppingText(items,new Set([eggs.id]),'zh-CN'),/肉蛋水产\n\[x\] 鸡蛋 · 13.5个/);
  const one=buildRecipeExport({...base,scope:{kind:'recipe',slotId:'c'}});
  assert.equal(recipeExportTitle(one,'en'),english.title);
  assert.equal(recipeExportTitle(one,'zh-CN'),r.title);
  assert.equal(JSON.stringify(model),canonical);
  assert.equal(JSON.stringify(slots),raw);
  assert.equal(formatQuantity(1,'自定义量','en'),'1 自定义量');
  assert.equal(formatQuantity(1,'份','en'),'1 portion');
  assert.equal(formatQuantity(1,'份'),'1份');
  assert.match(dateLabel('2024-02-28',1,'en'),/Thu.*Feb.*29/);
  assert.equal(dateLabel('',1,'en'),'Day 2');
  assert.equal(dateLabel('',1),'第 2 天');
  assert.throws(()=>buildRecipeExport({...base,startDate:'2024-02-30',scope:{kind:'plan'}},'en'),/Invalid plan start date/);
});

test('custom recipes round-trip through persisted export JSON and colliding ingredient labels do not merge checks',()=>{
  const custom={...r,id:'custom-dish',title:'家传自定义菜名',description:'保留自定义说明。',steps:['保留自定义步骤。'],source:'家庭笔记',ingredients:[
    {name:'番茄',quantity:100,unit:'g',category:'蔬菜水果'},
    {name:'tomatoes',quantity:150,unit:'g',category:'蔬菜水果'},
    {name:'家传特制配料',quantity:5,unit:'g',category:'蔬菜水果'},
  ]};
  const snapshot=buildRecipeExport({slots:[{...slots[0],recipe:custom}],people:2,startDate:base.startDate,scope:{kind:'recipe',slotId:'c'}});
  const restored=JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
  const rendered=recipeExportText(restored,'classic','en');
  for(const value of [custom.title,custom.description,custom.steps[0],custom.source,'家传特制配料'])assert.ok(rendered.includes(value),value);
  const items=restored.shopping[0].items, tomato=items.find(i=>i.name==='番茄')!, alias=items.find(i=>i.name==='tomatoes')!;
  assert.notEqual(tomato.id,alias.id);
  const checked=shoppingText(items,new Set([tomato.id]),'en');
  assert.match(checked,/\[x\] tomato · 100 g/);
  assert.match(checked,/\[ \] tomato · 150 g/);
  assert.equal(JSON.stringify(restored),JSON.stringify(snapshot));
});

test('English PNG and print include localized headings and recipe text',async()=>{
  const draws:string[]=[];
  const canvas={width:0,height:0,getContext:()=>({fillRect(){},fillText(s:string){draws.push(s);},measureText:()=>({width:8})}),toBlob:(cb:(b:Blob)=>void)=>cb(new Blob(['png'],{type:'image/png'}))};
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>canvas}});
  const nodes:{tag:string;textContent:string}[]=[];
  const doc={documentElement:{lang:''},title:'',createElement:(tag:string)=>({tag,textContent:''}),head:{appendChild(){}},body:{appendChild(el:typeof nodes[number]){nodes.push(el);}}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{open:()=>({document:doc,focus(){},print(){}})}});
  try {
    const model=plan();
    for await (const blob of recipeExportPngPages(model,'classic','en')) assert.equal(blob.type,'image/png');
    assert.ok(draws.includes('SHIKE  /  TABLE NOTES'));
    assert.ok(draws.includes('Page 1'));
    const step=recipeDisplay(r,'en').steps[0];
    assert.ok(draws.join('').includes(step));
    printRecipeExport(model,'classic','en');
    assert.equal(doc.documentElement.lang,'en');
    assert.equal(doc.title,'Multi-Day Meal Plan');
    assert.ok(nodes.some(el=>el.tag==='h2'&&el.textContent.startsWith('[2024-02-28 Lunch]')));
    assert.ok(nodes.some(el=>el.tag==='p'&&el.textContent.includes(step)));
  } finally {Reflect.deleteProperty(globalThis,'document');Reflect.deleteProperty(globalThis,'window');}
});
