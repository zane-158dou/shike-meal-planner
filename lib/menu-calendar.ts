import type { DisplayLocale } from '../locales/grocery/messages.ts';
import { recipeMessages } from '../locales/recipes/messages.ts';

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateLabel(start: string, day: number, locale: DisplayLocale = 'zh-CN'): string {
  const date = new Date(`${start}T12:00:00`);
  date.setDate(date.getDate() + day);
  if (Number.isNaN(date.getTime())) return recipeMessages[locale].day(day + 1);
  if (locale === 'en') return date.toLocaleDateString(locale, {weekday: 'short', month: 'short', day: 'numeric'});
  return `${date.getMonth() + 1}月${date.getDate()}日 ${date.toLocaleDateString(locale, {weekday: 'short'})}`;
}

// Both keys describe local calendar dates. UTC midnight keeps DST changes out of the day offset.
export function menuDayOffset(start: string, current: string): number {
  return (Date.parse(current) - Date.parse(start)) / 86_400_000;
}

export function defaultMenuDay(days: number[], todayOffset: number): number {
  if (!Number.isFinite(todayOffset)) return days[0] ?? 0;
  return days.find(day => day >= todayOffset) ?? days.at(-1) ?? 0;
}
