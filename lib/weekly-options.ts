import { z } from 'zod';

const weight = z.number().finite().min(0).max(100);
const weights = z.object({ nutrition: weight, budget: weight, diversity: weight, reuse: weight, efficiency: weight }).strict().refine(w => Object.values(w).some(v => v > 0), '至少一个权重须大于零');
const name = z.string().trim().min(1).max(50);
const terms = z.array(name).max(24);
export const weeklyOptionsSchema = z.object({
  weights, preset: name, maxRepeats: z.number().int().min(1).max(21), // maximum occurrences per recipe, including the first meal
  pantry: z.array(z.object({ name, quantity: z.number().finite().nonnegative().max(100000).optional(), unit: z.string().trim().min(1).max(12).optional() }).strict()).max(40),
  prices: z.array(z.object({ name, per100g: z.number().finite().nonnegative().max(10000) }).strict()).max(40),
  equipment: terms, likes: terms, dislikes: terms,
}).strict();
export type WeeklyOptions = z.infer<typeof weeklyOptionsSchema>;
const mix = (nutrition:number,budget:number,diversity:number,reuse:number,efficiency:number) => ({nutrition,budget,diversity,reuse,efficiency});
export const weeklyPresets: Record<string,WeeklyOptions['weights']> = {
  '营养优先':mix(100,40,70,50,50), '经济实惠':mix(80,100,50,90,60),
  '高效备餐':mix(80,60,40,90,100), '均衡多样':mix(90,60,100,60,60),
};
export const defaultWeeklyOptions:WeeklyOptions = { weights:mix(100,60,70,80,60), preset:'默认', maxRepeats:7, pantry:[], prices:[], equipment:[], likes:[], dislikes:[] };
