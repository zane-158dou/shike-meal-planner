import {findIngredient} from '@/lib/ingredient-catalogue';
import {englishUnit,type DisplayLocale} from '@/locales/grocery/messages';

// Only translate recognized shopping-list data. Never rewrite the canonical line or official product text.
export function ingredientLabel(name: string, locale: DisplayLocale) {
  return locale==='en' ? findIngredient(name)?.en[0] ?? name : name;
}

export function unitLabel(unit: string, quantity: number, locale: DisplayLocale) {
  return locale==='en' ? englishUnit(unit,quantity) : unit;
}
