import { ingredientLabels, ingredientRelatedSearchTerms } from '../locales/ingredients.ts';
import type { DisplayLocale } from '../locales/grocery/messages.ts';
import { ingredientKey } from './ingredient-catalogue.ts';

/** Presentation identity only. Never use this key for persisted rows, grouping or nutrition. */
export type IngredientIdentity = Readonly<{
  key: string;
  zh: string;
  en: string;
  aliases: readonly string[];
}>;

const identities: IngredientIdentity[] = ingredientLabels.map(([zh, en, ...aliases]) =>
  Object.freeze({ key: zh, zh, en, aliases: Object.freeze(aliases) }),
);
const related: Partial<Record<string, readonly string[]>> = ingredientRelatedSearchTerms;
const aliases = (entry: IngredientIdentity) => [entry.zh, entry.en, ...entry.aliases];
const searchTerms = (entry: IngredientIdentity) => [...aliases(entry), ...(related[entry.key] ?? [])];
const index = identities.map(entry => ({ entry, keys: searchTerms(entry).map(ingredientKey) }));
const byAlias = new Map<string, IngredientIdentity>();
for (const entry of identities) {
  for (const key of aliases(entry).map(ingredientKey)) {
    const existing = byAlias.get(key);
    if (!key || (existing && existing !== entry)) throw new Error(`Invalid ingredient display alias: ${key}`);
    byAlias.set(key, entry);
  }
}

/** Exact normalized alias lookup; partial search never assigns a display identity. */
export function ingredientIdentity(name: string): IngredientIdentity | undefined {
  // The shared normalizer is bounded; do not translate a truncated custom name.
  return name.length <= 512 ? byAlias.get(ingredientKey(name)) : undefined;
}

export function ingredientDisplay(name: string, locale: DisplayLocale): string {
  const entry = ingredientIdentity(name);
  return entry ? (locale === 'en' ? entry.en : entry.zh) : name;
}

/** Bilingual labels and discovery terms, together with the original input. */
export function ingredientSearchAliases(name: string): readonly string[] {
  const entry = ingredientIdentity(name);
  return entry ? [...new Set([name, ...searchTerms(entry)])] : [name];
}

function matches(key: string, query: string): boolean {
  // Chinese generally has no word spaces. Latin phrase matches start at a word
  // boundary, so “cooked rice” doesn't also match “uncooked rice”.
  return /^\p{Script=Han}/u.test(query)
    ? key.includes(query)
    : key.startsWith(query) || key.includes(` ${query}`);
}

/** Filter existing rows using original terms and bilingual aliases. A blank filter matches all. */
export function ingredientMatchesQuery(name: string, query: string): boolean {
  if (!query.trim()) return true;
  const key = ingredientKey(query);
  return !!key && ingredientSearchAliases(name).some(alias => matches(ingredientKey(alias), key));
}

/** Suggest display identities for a nonblank query, with exact matches first. */
export function searchIngredients(query: string): IngredientIdentity[] {
  const key = ingredientKey(query);
  if (!key) return [];
  const exact = byAlias.get(key);
  return [
    ...(exact ? [exact] : []),
    ...index.filter(row => row.entry !== exact && row.keys.some(alias => matches(alias, key))).map(row => row.entry),
  ];
}
