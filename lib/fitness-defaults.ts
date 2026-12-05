import {z} from 'zod';
import {buildFitnessPlan, validateFitnessProfile} from './fitness';
import {constraintSchema,trainingSessionsSchema} from './fitness-planning-schema';
import type {FitnessDefaults} from './profile-types';

export const fitnessDefaultsSchema=z.object({sensitiveConsent:z.boolean(),input:z.object({
  age:z.number(),heightCm:z.number(),weightKg:z.number(),sex:z.enum(['male','female']),
  activity:z.enum(['sedentary','light','active']),goal:z.enum(['maintain','gain','lose','recovery']),
  trainingDays:z.array(z.number()).max(7),trainingCalories:z.number(),sessions:trainingSessionsSchema,
  confirmed:z.literal(true),periodSupport:z.boolean().optional(),...constraintSchema.shape,
}).strict()}).strict();

/** Canonical, date-free long-term input. Never persist a plan, a note or an unconsented setting. */
export function normalizeFitnessDefaults(raw:unknown):FitnessDefaults {
  const {input,sensitiveConsent}=fitnessDefaultsSchema.parse(raw);
  if(!sensitiveConsent && input.periodSupport!==undefined)throw Error('需要单独同意保存经期设置。');
  const value={...input,startDate:'2000-01-03',periodSupport:input.periodSupport??false};
  buildFitnessPlan(value,1,['晚餐']);
  const {startDate,periodSupport,...body}=validateFitnessProfile(value); void startDate;
  body.trainingDays.sort((a,b)=>a-b); body.sessions?.sort((a,b)=>a.weekday-b.weekday);
  return {input:{...body,allergies:[...new Set(input.allergies)].sort(),exclusions:[...new Set(input.exclusions)].sort(),dietaryPattern:input.dietaryPattern,lactoseFree:input.lactoseFree,...(sensitiveConsent?{periodSupport}:{})},sensitiveConsent};
}
