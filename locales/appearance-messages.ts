import type { Locale } from '../lib/i18n';

export const appearanceMessages = {
  'zh-CN': { legend: '外观主题', light: '白天', dark: '夜晚', system: '跟随系统' },
  en: { legend: 'Appearance Theme', light: 'Light', dark: 'Dark', system: 'Match System' },
} satisfies Record<Locale, Record<'legend' | 'light' | 'dark' | 'system', string>>;
