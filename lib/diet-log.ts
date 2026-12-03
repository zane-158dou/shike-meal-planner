import { z } from 'zod';
import { calculateRecipe } from './nutrition-engine.ts';
import { mealName } from './fitness-planning-schema.ts';

export const categories = ['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料'] as const;
export const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value+'T12:00:00Z')) && new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
export const logDate = z.string().refine(validDate);
const ingredient = z.object({
  name:z.string().trim().min(1).max(50),
  quantity:z.number().finite().min(0).max(50000),
  unit:z.string().trim().min(1).max(12),
  category:z.enum(categories),
  edibleGrams:z.number().finite().min(0).max(50000).optional(),
}).strict().refine(i=>i.edibleGrams===undefined || (i.quantity===0 ? i.edibleGrams===0 : i.edibleGrams>0), '实测可食重量与实际份量不一致');
export const logPayload = z.object({
  status:z.enum(['consumed','skipped']),
  title:z.string().trim().min(1).max(80),
  source:z.enum(['planned','manual']),
  recipeId:z.string().min(1).max(128).optional(),
  ingredients:z.array(ingredient).max(30),
}).strict().superRefine((v,ctx)=>{
  if(v.status==='consumed'&&!v.ingredients.some(i=>i.quantity>0))ctx.addIssue({code:z.ZodIssueCode.custom,message:'请至少填写一项实际食用的食材'});
  if(v.status==='skipped'&&v.ingredients.length!==0)ctx.addIssue({code:z.ZodIssueCode.custom,message:'跳过记录不得包含摄入数量'});
});
export const logMutation = z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),date:logDate,meal:mealName,expectedVersion:z.number().int().nonnegative(),payload:logPayload}).strict(),
  z.object({action:z.literal('delete'),date:logDate,meal:mealName,expectedVersion:z.number().int().positive()}).strict(),
]);
export type LogPayload=z.infer<typeof logPayload>;
export type LogMutation=z.infer<typeof logMutation>;
export function accountNutrition(payload:LogPayload) {
  if(payload.status==='skipped')return null;
  // Omitting an ingredient is an explicit zero; unmeasured/non-mass inputs are unknown, never zero.
  const r=calculateRecipe({servings:1,ingredients:payload.ingredients.filter(i=>i.quantity>0)});
  return {databaseVersion:r.databaseVersion,perServing:r.perServing,coverage:r.coverage,missing:r.missing,status:r.status};
}
export type DietLog={date:string;meal:string;version:number;payload:LogPayload;result:ReturnType<typeof accountNutrition>;updatedAt:string};
