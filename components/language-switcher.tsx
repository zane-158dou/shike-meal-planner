'use client';

import { Globe } from 'lucide-react';
import { asLocale } from '@/lib/i18n';
import { useI18n } from './i18n-provider';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { ready, locale, t, setLocale } = useI18n();
  return (
    <label className={`language-switcher${compact ? ' language-switcher--compact' : ''}`}>
      <Globe size={17} aria-hidden="true" />
      {!compact && <span>{t('common.language')}</span>}
      <select aria-label={t('common.language')} disabled={!ready} value={locale} onChange={event => {
        const selected = asLocale(event.currentTarget.value);
        if (selected) setLocale(selected);
      }}>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
        <option value="en" lang="en">English</option>
      </select>
    </label>
  );
}
