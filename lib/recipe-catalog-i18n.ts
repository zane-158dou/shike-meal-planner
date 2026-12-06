import catalog from '../locales/recipes/catalog-en.json' with { type: 'json' };
import type { DisplayLocale } from '../locales/grocery/messages.ts';
import { ingredientSearchAliases } from './ingredient-i18n.ts';
import type { Recipe } from './meal-engine.ts';

type RecipeTitleInput = Readonly<Pick<Recipe, 'id' | 'title'>>;
type RecipeTextInput = RecipeTitleInput & Readonly<Pick<Recipe, 'description' | 'source' | 'sourceUrl'>> & {
  readonly steps: readonly string[];
  readonly tags?: readonly string[];
};
type Entry = { title: string; description?: string; steps: readonly string[] };
const entries: Partial<Record<string, Entry>> = catalog.recipes;

function lookup<T>(table: Readonly<Partial<Record<string, T>>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

function englishEntry(id: string): Entry | undefined {
  // Weekly and local fitness planners prefix the ID when they scale a built-in recipe.
  return lookup(entries, id) ?? lookup(entries, id.replace(/^(?:w\d+|f\d+-[012])-/, ''));
}

export function recipeTitle(recipe: RecipeTitleInput, locale: DisplayLocale): string {
  return (locale === 'en' ? englishEntry(recipe.id)?.title : undefined) ?? recipe.title;
}

/** Localize display text only. Keep recipe IDs, ingredients, quantities, and stored data canonical. */
export function recipeDisplay(recipe: RecipeTextInput, locale: DisplayLocale) {
  const entry = locale === 'en' ? englishEntry(recipe.id) : undefined;
  return {
    title: entry?.title ?? recipe.title,
    description: entry ? entry.description ?? catalog.homeCookingDescription.replace('{title}', entry.title) : recipe.description,
    steps: [...(entry?.steps ?? recipe.steps)],
    tags: (recipe.tags ?? []).map(tag => entry ? lookup(catalog.tags, tag) ?? tag : tag),
    source: entry && recipe.source ? lookup(catalog.sources, recipe.source) ?? recipe.source : recipe.source,
    sourceUrl: recipe.sourceUrl,
  };
}

/** Lowercase bilingual title and ingredient terms for case-insensitive substring matching. */
export function recipeSearchTerms(recipe: RecipeTitleInput & {
  readonly ingredients: readonly Readonly<Pick<Recipe['ingredients'][number], 'name'>>[];
}): string[] {
  return [...new Set([
    recipe.title,
    recipeTitle(recipe, 'en'),
    ...recipe.ingredients.flatMap(ingredient => ingredientSearchAliases(ingredient.name)),
  ].map(term => term.toLowerCase()))];
}
