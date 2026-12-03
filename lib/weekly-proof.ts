import type { FitnessPlan } from './fitness.ts';
import type { MealSlot, Preferences } from './meal-engine.ts';

// A compute receipt authenticates the full report and the exact plan it describes.
// Keys are ordered, array order is significant, absent/undefined are equivalent on the wire.
// Checked items, shopping extras and history titles are intentionally not inputs.
export async function weeklyDigest(preferences:Preferences,slots:MealSlot[],fitnessPlan:FitnessPlan,report:unknown){
  const value=JSON.stringify(['shike-weekly-proof-v1',preferences,slots,fitnessPlan,report],(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
}
