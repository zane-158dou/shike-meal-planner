import { z } from 'zod';
import { sports, type Sport } from './exercise-energy.ts';

// Transport only; validateFitnessProfile resolves modes and recomputes energy.
export const trainingSessionsSchema = z.array(z.object({
  weekday:z.number(), sport:z.enum(Object.keys(sports) as [Sport,...Sport[]]), minutes:z.number(),
  mode:z.enum(['auto','manual']).optional(), intensity:z.enum(['low','medium','high']).optional(),
  manualKcal:z.number().optional(), activeKcal:z.number().optional(), estimatedKcal:z.number().optional(),
}).strict()).max(7).optional();

export const mealName = z.enum(['早餐', '午餐', '晚餐']);
const terms = z.array(z.string().trim().min(1).max(40)).max(20);
export const preferencesSchema = z.object({
  people: z.number().int().min(1).max(8), days: z.number().int().min(1).max(7),
  meals: z.array(mealName).min(1).max(3).refine(a => new Set(a).size === a.length),
  diet: z.enum(['balanced', 'protein', 'vegetarian', 'quick']), avoid: terms,
  maxMinutes: z.number().int().min(10).max(180), budget: z.number().finite().min(0).max(100_000),
});
export const recipeSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/), title: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(400), servings: z.number().int().min(1).max(8), minutes: z.number().int().min(1).max(180),
  tags: z.array(z.string().trim().min(1).max(20)).max(8), ingredients: z.array(z.object({
    name: z.string().trim().min(1).max(50), quantity: z.number().finite().positive().max(50_000),
    unit: z.string().trim().min(1).max(12), category: z.enum(['蔬菜水果', '肉蛋水产', '主食杂粮', '豆奶制品', '调味配料']),
  })).min(2).max(25), steps: z.array(z.string().trim().min(2).max(400)).min(2).max(12),
  tone: z.string().max(30).optional(), emoji: z.string().max(12).optional(),
});
export const constraintSchema = z.object({
  allergies: terms.default([]), exclusions: terms.default([]),
  dietaryPattern: z.enum(['omnivore','vegetarian','vegan','halal']).default('omnivore'),
  lactoseFree: z.boolean().default(false),
});
export type Constraints = z.infer<typeof constraintSchema>;
