import { aggregateIngredients, formatQuantity, type MealSlot, type ShoppingItem } from './meal-engine.ts';

export type RecipeExportStyle = 'classic' | 'minimal' | 'warm';
export type RecipeExportScope = {kind:'recipe'; slotId:string} | {kind:'day'; day:number} | {kind:'plan'};
const macros = ['kcal', 'protein', 'carbs', 'fat'] as const;
type Macro = typeof macros[number];
type MacroValues = Record<Macro, number | null>;
type Report = {perServing?: Partial<MacroValues>; missing?: Partial<Record<Macro,number>>; coverage?:number};
export type RecipeExportInput = { slots:readonly MealSlot[]; people:number; startDate:string; scope:RecipeExportScope; reports?:Readonly<Record<string,Report>> };

function calendarDate(start:string, offset:number) {
  const date = new Date(`${start}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(+date) || date.toISOString().slice(0,10)!==start) throw new Error('计划开始日期无效');
  if (!Number.isSafeInteger(offset) || offset<0) throw new Error('计划天数无效');
  date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
}
const mealOrder = (s:string) => ({'早餐':0,'午餐':1,'晚餐':2}[s] ?? 3);
/** Only the selected slots are copied, scaled and aggregated. Never import the server food database. */
export function buildRecipeExport({slots,people,startDate,scope,reports}:RecipeExportInput) {
  const selected = slots.filter(s=>scope.kind==='plan' || (scope.kind==='day' ? s.day===scope.day : s.id===scope.slotId))
    .sort((a,b)=>a.day-b.day || mealOrder(a.meal)-mealOrder(b.meal));
  if (!selected.length) throw new Error('所选范围没有可导出的餐次');
  const shopping = aggregateIngredients(selected,people);
  const meals = selected.map(({id,day,meal,recipe:r})=>{
    if (!(r.servings>0 && Number.isFinite(r.servings))) throw new Error('菜谱份数无效');
    const report=reports?.[r.id];
    const nutrition={} as MacroValues;
    for (const k of macros) {
      const v=report?.perServing?.[k];
      nutrition[k]=typeof v==='number' && Number.isFinite(v) && v>=0 ? v*people : null;
    }
    const partial=macros.some(k=>(report?.missing?.[k]??0)>0 || nutrition[k]===null) || (report?.coverage??1)<1;
    return {id,day,meal,date:calendarDate(startDate,day),recipeId:r.id,title:r.title,description:r.description,minutes:r.minutes,
      servings:people,steps:[...r.steps],source:r.source,sourceUrl:r.sourceUrl,nutrition,partial,
      ingredients:r.ingredients.map(i=>({...i,quantity:i.quantity*people/r.servings}))};
  });
  const groups:{category:string;items:ShoppingItem[]}[]=[];
  for (const item of shopping) {
    let group=groups.find(g=>g.category===item.category);
    if (!group) groups.push(group={category:item.category,items:[]});
    group.items.push(item);
  }
  const title=scope.kind==='recipe'?meals[0].title:scope.kind==='day'?`${meals[0].date} 单日食谱`:'多日饮食计划';
  return {title,scope,people,startDate,meals,shopping:groups};
}
export type RecipeExportModel = ReturnType<typeof buildRecipeExport>;
export type RecipeExportMeal = RecipeExportModel['meals'][number];
const labels = ['能量','蛋白质','碳水','脂肪'];
function detail(m:RecipeExportMeal) {
  const nutrition=macros.map((k,i)=>`${labels[i]} ${m.nutrition[k]===null?'未知':`${Number(m.nutrition[k].toFixed(1))} ${i?'g':'kcal'}`}`).join(' · ');
  return [`${m.servings} 人份 · ${m.minutes} 分钟`,m.description,`食材：${m.ingredients.map(i=>`${i.name} ${formatQuantity(i.quantity,i.unit)}`).join('、')}`,
    '做法：',...m.steps.map((s,i)=>`${i+1}. ${s}`),`营养（${m.servings} 人份${m.partial?'，仅列已知小计':''}）：${nutrition}`,
    ...(m.source||m.sourceUrl?[`来源：${[m.source,m.sourceUrl].filter(Boolean).join(' ')}`]:[])];
}
export function recipeExportText(model:RecipeExportModel, style:RecipeExportStyle='classic') {
  const rows=[model.title,`${model.meals[0].date} 至 ${model.meals[model.meals.length-1].date} · ${model.people} 人 · ${model.meals.length} 餐`];
  for (const m of model.meals) {
    const contents = detail(m).filter(Boolean);
    const ordered = style === 'warm' ? [...contents.filter(s=>s.startsWith('营养（')), ...contents.filter(s=>!s.startsWith('营养（'))] : contents;
    rows.push('', `【${m.date} ${m.meal}】${m.title}`, ...ordered.filter(s=>style!=='minimal' || (s!==m.description && !s.startsWith('来源：'))));
  }
  if (style === 'minimal') return rows.join('\n');
  rows.push('','【分类采购清单】');
  for (const g of model.shopping) rows.push(g.category,...g.items.map(i=>`□ ${i.name}　${formatQuantity(i.quantity,i.unit)}`));
  return rows.join('\n');
}
function icsValue(s:string) {return s.replace(/\\/g,'\\\\').replace(/\r\n|[\n\r]/g,'\\n').replace(/[,;]/g,'\\$&');}
/** RFC 5545 lines are folded by UTF-8 octets, not JS code units. */
function fold(s:string) {
  let out='',bytes=0;
  for(const c of s) {
    const cp=c.codePointAt(0)!;const size=cp<128?1:cp<2048?2:cp<65536?3:4;
    if(bytes+size>75){out+='\r\n ';bytes=1;} out+=c;bytes+=size;
  }
  return out;
}
export function recipeExportIcs(model:RecipeExportModel,now=new Date()) {
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Shike//Recipe Plan//ZH','CALSCALE:GREGORIAN'];
  for (const m of model.meals) {
    const date=m.date.replace(/-/g,'');const hour:Record<string,string>={'早餐':'080000','午餐':'120000','晚餐':'180000'};
    rows.push('BEGIN:VEVENT',`UID:${date}-${encodeURIComponent(m.id)}@shike.local`,`DTSTAMP:${stamp}`);
    if(Object.hasOwn(hour,m.meal)) rows.push(`DTSTART:${date}T${hour[m.meal]}`,`DURATION:PT${Math.max(1,Math.round(m.minutes))}M`);
    else rows.push(`DTSTART;VALUE=DATE:${date}`);
    rows.push(`SUMMARY:${icsValue(`${m.meal} · ${m.title}`)}`,`DESCRIPTION:${icsValue(detail(m).join('\n'))}`,'END:VEVENT');
  }
  return [...rows,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
export { printRecipeExport, recipeExportPngPages } from './recipe-render.ts';
