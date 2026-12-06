import { aggregateIngredients, formatQuantity, type MealSlot, type ShoppingItem } from './meal-engine.ts';
import { ingredientDisplay } from './ingredient-i18n.ts';
import { recipeDisplay } from './recipe-catalog-i18n.ts';
import { categoryLabel, type DisplayLocale } from '../locales/grocery/messages.ts';
import { mealLabel, recipeMessages } from '../locales/recipes/messages.ts';
import { exportMessages } from '../locales/recipes/export.ts';

export type RecipeExportStyle = 'classic' | 'minimal' | 'warm';
export type RecipeExportScope = {kind:'recipe'; slotId:string} | {kind:'day'; day:number} | {kind:'plan'};
const macros = ['kcal', 'protein', 'carbs', 'fat'] as const;
type Macro = typeof macros[number];
type MacroValues = Record<Macro, number | null>;
type Report = {perServing?: Partial<MacroValues>; missing?: Partial<Record<Macro,number>>; coverage?:number};
export type RecipeExportInput = { slots:readonly MealSlot[]; people:number; startDate:string; scope:RecipeExportScope; reports?:Readonly<Record<string,Report>> };

function calendarDate(start:string, offset:number, locale:DisplayLocale) {
  const date = new Date(`${start}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(+date) || date.toISOString().slice(0,10)!==start) throw new Error(exportMessages[locale].badDate);
  if (!Number.isSafeInteger(offset) || offset<0) throw new Error(exportMessages[locale].badDay);
  date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
}
const mealOrder = (s:string) => ({'早餐':0,'午餐':1,'晚餐':2}[s] ?? 3);
/** Only the selected slots are copied, scaled and aggregated. Never import the server food database. */
export function buildRecipeExport({slots,people,startDate,scope,reports}:RecipeExportInput, locale:DisplayLocale='zh-CN') {
  const msg=exportMessages[locale];
  const selected = slots.filter(s=>scope.kind==='plan' || (scope.kind==='day' ? s.day===scope.day : s.id===scope.slotId))
    .sort((a,b)=>a.day-b.day || mealOrder(a.meal)-mealOrder(b.meal));
  if (!selected.length) throw new Error(msg.noMeals);
  if (!Number.isInteger(people) || people<1 || people>8) throw new Error(msg.badPeople);
  const shopping = aggregateIngredients(selected,people);
  const meals = selected.map(({id,day,meal,recipe:r})=>{
    if (!(r.servings>0 && Number.isFinite(r.servings))) throw new Error(msg.badServings);
    const report=reports?.[r.id];
    const nutrition={} as MacroValues;
    for (const k of macros) {
      const v=report?.perServing?.[k];
      nutrition[k]=typeof v==='number' && Number.isFinite(v) && v>=0 ? v*people : null;
    }
    const partial=macros.some(k=>(report?.missing?.[k]??0)>0 || nutrition[k]===null) || (report?.coverage??1)<1;
    return {id,day,meal,date:calendarDate(startDate,day,locale),recipeId:r.id,title:r.title,description:r.description,minutes:r.minutes,
      servings:people,steps:[...r.steps],source:r.source,sourceUrl:r.sourceUrl,nutrition,partial,
      ingredients:r.ingredients.map(i=>({...i,quantity:i.quantity*people/r.servings}))};
  });
  const groups:{category:string;items:ShoppingItem[]}[]=[];
  for (const item of shopping) {
    let group=groups.find(g=>g.category===item.category);
    if (!group) groups.push(group={category:item.category,items:[]});
    group.items.push(item);
  }
  // Keep model data canonical: favorites and shopping tick IDs are based on its fingerprint.
  const zh=exportMessages['zh-CN'];
  const title=scope.kind==='recipe'?meals[0].title:scope.kind==='day'?zh.day(meals[0].date):zh.plan;
  return {title,scope,people,startDate,meals,shopping:groups};
}
export type RecipeExportModel = ReturnType<typeof buildRecipeExport>;
export type RecipeExportMeal = RecipeExportModel['meals'][number];
/** Adapt the raw, persisted meal snapshot only when producing display text. */
export function recipeExportMealDisplay(meal:RecipeExportMeal, locale:DisplayLocale) {
  const {recipeId:id,title,description,steps,source,sourceUrl}=meal;
  return recipeDisplay({id,title,description,steps,source,sourceUrl},locale);
}
export function recipeExportTitle(model:RecipeExportModel, locale:DisplayLocale='zh-CN') {
  const zh=exportMessages['zh-CN'], msg=exportMessages[locale];
  if (model.scope?.kind==='plan' && model.title===zh.plan) return msg.plan;
  if (model.scope?.kind==='day' && model.title===zh.day(model.meals[0].date)) return msg.day(model.meals[0].date);
  if (model.scope?.kind==='recipe' && model.title===model.meals[0].title) return recipeExportMealDisplay(model.meals[0],locale).title;
  return model.title;
}
function detail(m:RecipeExportMeal, locale:DisplayLocale, style:RecipeExportStyle='classic') {
  const msg=exportMessages[locale], labels=recipeMessages[locale];
  const display=recipeExportMealDisplay(m,locale);
  const nutrition=macros.map(k=>`${msg.macros[k]} ${m.nutrition[k]===null?msg.unknown:`${Number(m.nutrition[k].toFixed(1))} ${k==='kcal'?'kcal':'g'}`}`).join(' · ');
  const nutritionRow=`${msg.nutrition(m.servings,m.partial)}${nutrition}`;
  return [
    ...(style==='warm'?[nutritionRow]:[]),
    `${labels.servings(m.servings)} · ${labels.minutes(m.minutes)}`,
    ...(style!=='minimal'?[display.description]:[]),
    `${msg.ingredients}${m.ingredients.map(i=>`${ingredientDisplay(i.name,locale)} ${formatQuantity(i.quantity,i.unit,locale)}`).join(msg.separator)}`,
    msg.directions,...display.steps.map((s,i)=>`${i+1}. ${s}`),
    ...(style!=='warm'?[nutritionRow]:[]),
    ...(style!=='minimal'&&(display.source||m.sourceUrl)?[`${msg.source}${[display.source,m.sourceUrl].filter(Boolean).join(' ')}`]:[]),
  ];
}
export function recipeExportText(model:RecipeExportModel, style:RecipeExportStyle='classic', locale:DisplayLocale='zh-CN') {
  const msg=exportMessages[locale];
  const rows=[recipeExportTitle(model,locale),msg.range(model.meals[0].date,model.meals[model.meals.length-1].date,model.people,model.meals.length)];
  for (const m of model.meals) {
    rows.push('',msg.heading(m.date,mealLabel(m.meal,locale),recipeExportMealDisplay(m,locale).title),...detail(m,locale,style).filter(Boolean));
  }
  if (style === 'minimal') return rows.join('\n');
  rows.push('',msg.shopping);
  for (const g of model.shopping) rows.push(categoryLabel(g.category,locale),...g.items.map(i=>`□ ${ingredientDisplay(i.name,locale)}${locale==='en'?'  ':'　'}${formatQuantity(i.quantity,i.unit,locale)}`));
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
export function recipeExportIcs(model:RecipeExportModel,now=new Date(),locale:DisplayLocale='zh-CN') {
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const rows=['BEGIN:VCALENDAR','VERSION:2.0',`PRODID:-//Shike//Recipe Plan//${locale==='en'?'EN':'ZH'}`,'CALSCALE:GREGORIAN'];
  for (const m of model.meals) {
    const date=m.date.replace(/-/g,'');const hour:Record<string,string>={'早餐':'080000','午餐':'120000','晚餐':'180000'};
    rows.push('BEGIN:VEVENT',`UID:${date}-${encodeURIComponent(m.id)}@shike.local`,`DTSTAMP:${stamp}`);
    if(Object.hasOwn(hour,m.meal)) rows.push(`DTSTART:${date}T${hour[m.meal]}`,`DURATION:PT${Math.max(1,Math.round(m.minutes))}M`);
    else rows.push(`DTSTART;VALUE=DATE:${date}`);
    rows.push(`SUMMARY:${icsValue(`${mealLabel(m.meal,locale)} · ${recipeExportMealDisplay(m,locale).title}`)}`,`DESCRIPTION:${icsValue(detail(m,locale).join('\n'))}`,'END:VEVENT');
  }
  return [...rows,'END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}
export { printRecipeExport, recipeExportPngPages } from './recipe-render.ts';
