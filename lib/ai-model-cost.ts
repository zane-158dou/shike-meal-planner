import { z } from 'zod';
import type { TokenUsage } from './ai-usage';

const amount = z.number().int().nonnegative().safe();
const instant = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  .refine(s => Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s);
const dimensions = {
  version: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/), provider: z.enum(['deepseek','qwen']),
  model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/), currency: z.literal('CNY'),
  from: instant, until: instant, output: amount,
};
const card = z.union([z.object({...dimensions,input:amount}).strict(),
  z.object({...dimensions,cacheHit:amount,cacheMiss:amount}).strict()]).refine(c => c.from < c.until);
type Card = z.infer<typeof card>;
export function modelRateSnapshot(raw: string): readonly Card[] {
  if (!raw || raw.length > 65536) return [];
  try {
    const cards = z.array(card).max(256).parse(JSON.parse(raw));
    return new Set(cards.map(c=>c.version)).size === cards.length ? cards : [];
  } catch { return []; }
}

// Counts have already passed readTokenUsage; do not substitute an admission allowance.
export function measuredEstimate(cards: readonly Card[], provider: string, model: unknown, dispatchMs: number, usage: TokenUsage | null) {
  const unknown = { estimatedCostCnyE8: null, pricingVersion: null };
  const matching = cards.filter(c => c.provider === provider && c.model === model &&
    dispatchMs >= Date.parse(c.from) && dispatchMs < Date.parse(c.until));
  if (matching.length !== 1 || !usage || usage.inputTokens === null || usage.outputTokens === null) return unknown;
  const c = matching[0];
  let price = BigInt(usage.outputTokens) * BigInt(c.output);
  if ('input' in c) price += BigInt(usage.inputTokens) * BigInt(c.input);
  else {
    const hit = usage.cacheHitTokens ?? (usage.cacheMissTokens !== null ? usage.inputTokens - usage.cacheMissTokens : null);
    if (hit === null || hit < 0 || hit > usage.inputTokens) return unknown;
    price += BigInt(hit) * BigInt(c.cacheHit) + BigInt(usage.inputTokens - hit) * BigInt(c.cacheMiss);
  }
  // E8 per million tokens. Round half up exactly once per request, never per component.
  const cost = Number((price + BigInt(500000)) / BigInt(1000000));
  return Number.isSafeInteger(cost) ? { estimatedCostCnyE8: cost, pricingVersion: c.version } : unknown;
}
