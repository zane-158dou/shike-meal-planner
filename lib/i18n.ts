import en from '../locales/en.json' with { type: 'json' };
import zh from '../locales/zh-CN.json' with { type: 'json' };

export const locales = ['zh-CN', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'zh-CN';
export const localeStorageKey = 'shike.locale.v1';
const dictionaries = { 'zh-CN': zh, en };

export type Translate = (key: string, variables?: Record<string, string | number>) => string;

export function asLocale(value: unknown): Locale | null {
  return value === 'en' || value === 'zh-CN' ? value : null;
}

export function resolveLocale({ selected, account, stored, browser }: {
  selected?: unknown; account?: unknown; stored?: unknown; browser?: string;
}): Locale {
  return asLocale(selected) ?? asLocale(account) ?? asLocale(stored) ??
    (browser?.trim() ? (/^zh(?:-|$)/i.test(browser.trim()) ? 'zh-CN' : 'en') : defaultLocale);
}

function lookup(dictionary: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((value, part) =>
    value && typeof value === 'object' && Object.hasOwn(value, part) ? (value as Record<string, unknown>)[part] : undefined,
    dictionary);
}

export function translator(locale: Locale): Translate {
  return (key, variables = {}) => {
    const value = lookup(dictionaries[locale], key) ?? lookup(zh, key);
    if (typeof value !== 'string') return key;
    return value.replace(/\{(\w+)\}/g, (token, name: string) => Object.hasOwn(variables, name) ? String(variables[name]) : token);
  };
}

export function mapKeywords(locale: Locale): string[] {
  return dictionaries[locale].maps.keywords;
}
