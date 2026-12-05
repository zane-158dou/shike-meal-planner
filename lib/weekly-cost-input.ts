import {z} from 'zod';
import {currencyFor,procurementLineSchema,regionSchema} from './procurement-basket.ts';

// Clients may supply reference prices and matching decisions, never official records.
export const weeklyCostInput=z.object({region:regionSchema,mode:z.enum(['soft','hard']),
  budgetMinor:z.number().int().positive().max(100_000_000),
  adjustments:z.array(procurementLineSchema.omit({unit:true,quantity:true})).max(64),
}).strict().refine(v=>v.adjustments.every(a=>!a.reference||a.reference.currency===currencyFor(v.region.country)), 'Currency mismatch');
export type WeeklyCostInput=z.infer<typeof weeklyCostInput>;
