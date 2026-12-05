import { z } from 'zod';
import { databaseVersion, foods } from './food-database.ts';
import { calculateIngredient, gramFactor, macroKeys, nutrientKeys, normalizeName, type AccountingStatus, type Nutrients } from './nutrition-engine.ts';
export { summarizeDietDay } from './diet-day-summary.ts';

export const categories = ['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料'] as const;
export const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value+'T12:00:00Z')) && new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
export const logDate = z.string().refine(validDate);
export const logMeal = z.enum(['早餐','午餐','晚餐','加餐']);
const byId = new Map(foods.map(f => [f.foodId,f]));
const amount = z.number().finite().min(0).max(50000);
const macroGrams = z.number().finite().min(0).max(100);
const ingredient = z.object({
  name:z.string().trim().min(1).max(50),
  quantity:amount,
  unit:z.string().trim().min(1).max(12),
  category:z.enum(categories),
  edibleGrams:amount.optional(),
  weightBasis:z.enum(['edible','gross']).optional(),
  // User-verified edible grams per named unit, e.g. from a package; never an inferred density.
  confirmedGramsPerUnit:amount.positive().optional(),
  state:z.enum(['raw','cooked','unspecified']).optional(),
  eaten:z.boolean().optional(),
  foodId:z.string().max(64).refine(id=>byId.has(id),'食品编号不存在').optional(),
  labelPer100g:z.object({kcal:z.number().finite().min(0).max(900),protein:macroGrams,carbs:macroGrams,fat:macroGrams}).strict()
    .refine(v=>v.protein+v.carbs+v.fat<=101,'每100克标签的宏量营养素总量不合理').optional(),
}).strict().refine(i=>i.edibleGrams===undefined || (i.quantity===0 ? i.edibleGrams===0 : i.eaten===false || i.edibleGrams>0), '实测可食重量与实际份量不一致');
export const logPayload = z.object({
  status:z.enum(['consumed','skipped']), title:z.string().trim().min(1).max(80), source:z.enum(['planned','manual']),
  planRef:z.object({id:z.string().uuid(),version:z.number().int().positive().safe(),slot:z.string().min(1).max(160)}).strict().optional(),
  recipeId:z.string().min(1).max(128).optional(), ingredients:z.array(ingredient).max(30),
}).strict().superRefine((v,ctx)=>{
  const titleOnly=v.source==='manual' && !v.ingredients.length;
  if(v.status==='consumed'&&!titleOnly&&!v.ingredients.some(i=>i.quantity>0||i.eaten===false))ctx.addIssue({code:z.ZodIssueCode.custom,message:'请填写实际份量或明确标记未食用'});
  if(v.status==='skipped'&&v.ingredients.length!==0)ctx.addIssue({code:z.ZodIssueCode.custom,message:'跳过记录不得包含摄入数量'});
});
const identity={date:logDate,meal:logMeal,id:z.string().uuid().optional(),timezoneOffsetMinutes:z.number().int().min(-840).max(840).optional()};
export const logMutation = z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),...identity,expectedVersion:z.number().int().nonnegative(),payload:logPayload}).strict(),
  z.object({action:z.literal('delete'),...identity,expectedVersion:z.number().int().positive()}).strict(),
]).refine(m=>m.meal!=='加餐'||!!m.id,{path:['id'],message:'加餐必须包含独立记录编号'});
export type LogPayload=z.infer<typeof logPayload>;
export type LogMutation=z.infer<typeof logMutation>;
export type DietLog={id?:string;date:string;meal:z.infer<typeof logMeal>;version:number;payload:LogPayload;result:ReturnType<typeof accountNutrition>;updatedAt:string};

export function ingredientIntake(i:LogPayload['ingredients'][number]):Nutrients {
  const preparationState=i.state==='unspecified' ? undefined : i.state;
  const factor=gramFactor(i.unit);
  const grams=i.edibleGrams ?? (factor===null && i.confirmedGramsPerUnit!==undefined ? i.quantity*i.confirmedGramsPerUnit : undefined);
  const row=calculateIngredient({...i,confirmedFoodId:i.foodId,preparationState,edibleGrams:grams});
  if(!i.labelPer100g)return row.nutrients;
  // The label describes this actual product, not a similarly named catalog row. Do not borrow its micronutrients.
  const result={} as Nutrients;
  for(const k of nutrientKeys)result[k]=null;
  for(const k of macroKeys)result[k]=row.edibleGrams===null ? null : row.edibleGrams/100*i.labelPer100g[k];
  return result;
}
export function accountNutrition(payload:LogPayload): {databaseVersion:string;perServing:Nutrients;missing:Record<keyof Nutrients,number>;coverage:number;status:AccountingStatus}|null {
  if(payload.status==='skipped')return null;
  const rows=payload.ingredients.filter(i=>i.eaten!==false&&i.quantity>0).map(ingredientIntake);
  const explicitZero=!rows.length&&payload.ingredients.length>0;
  const perServing={} as Nutrients, missing={} as Record<keyof Nutrients,number>;
  for(const k of nutrientKeys){
    const values=rows.flatMap(r=>r[k]===null ? [] : [r[k]]);
    perServing[k]=values.length ? values.reduce((a,b)=>a+b,0) : explicitZero ? 0 : null;
    missing[k]=rows.length ? rows.length-values.length : explicitZero ? 0 : 1;
  }
  const coverage=rows.length ? rows.filter(r=>macroKeys.every(k=>r[k]!==null)).length/rows.length : explicitZero ? 1 : 0;
  const status:AccountingStatus=coverage===1?'已核算':macroKeys.some(k=>perServing[k]!==null)?'部分核算':'需要确认食材';
  return {databaseVersion,perServing,coverage,missing,status};
}

export function searchDietFoods(query:string) {
  const q=normalizeName(query);
  if(!q || q.length>80)return [];
  return foods.flatMap(f=>{
    const names=[f.nameZh,f.nameEn,...f.aliases].map(normalizeName);
    return names.some(n=>n.includes(q)) ? [{id:f.foodId,name:f.nameZh,state:f.preparationState,exact:names.includes(q)}] : [];
  }).sort((a,b)=>Number(b.exact)-Number(a.exact)).slice(0,20).map(({id,name,state})=>({id,name,state}));
}
