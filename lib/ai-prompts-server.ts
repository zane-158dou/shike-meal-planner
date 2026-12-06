import type { AiLocale } from './ai-locale-server';
import type { InsightsReport } from './diet-insights';
import { show, weeklyFacts } from './insights-presentation';

export function planLanguageInstruction(locale: AiLocale): string {
  if (locale === 'zh-CN') return '';
  return '\nWrite the generated recipe titles, descriptions, tags, cooking steps, and plan explanation in natural English, regardless of the input language. For those prose fields, replace the Chinese examples with English text. Keep JSON keys, recipe IDs, schedule meal values (早餐 / 午餐 / 晚餐), ingredient category values, and ingredient units in their specified wire format. Use canonical Chinese ingredient names in ingredients[].name for dietary checks and nutrition lookup, copying names from foods exactly when provided; use their English names in the recipe prose. Catalog entries are existing recipes: reference them by ID without rewriting or translating them.';
}

export function weeklyDisplayFacts(report: InsightsReport, locale: AiLocale): ReturnType<typeof weeklyFacts> {
  if (locale === 'zh-CN') return weeklyFacts(report);
  const { recordedDays, comparableDays, metrics: { protein } } = report;
  return {
    coverage: `Days with food records: ${recordedDays} of 7. A day without records does not mean zero intake.`,
    target: `Days with complete nutrition data and a historical target: ${comparableDays}. Other days are not assessed against targets.`,
    protein: protein.count && protein.knownMean !== null
      ? `Average known protein subtotal: ${show(protein.knownMean)} g per day (days with known data: ${protein.count}). This is not necessarily the actual full-day intake.`
      : 'There are no known protein subtotals to compare.',
  };
}
