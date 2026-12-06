'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { asLocale, defaultLocale, localeStorageKey, resolveLocale, translator, type Locale, type Translate } from '@/lib/i18n';

type Account = string | null;
type Choice = { owner: Account; locale: Locale };
type AccountLocale = { owner: string; locale: Locale | null };
type I18n = {
  ready: boolean;
  locale: Locale; t: Translate; setLocale: (locale: Locale) => void;
  setAccount: (member: Account) => void;
  syncFailed: boolean; retrySync: () => void;
};
const I18nContext = createContext<I18n | null>(null);

function accountHeaders(account: string) {
  return { 'Content-Type': 'application/json', 'X-Shike-Expected-Account': account };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [member, setMember] = useState<Account>(null);
  const memberRef = useRef<Account>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [remote, setRemote] = useState<AccountLocale | null>(null);
  const [device, setDevice] = useState<{ stored?: unknown; browser?: string } | null>(null);
  const [syncFailed, setSyncFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const initial = setTimeout(() => {
      let stored: unknown;
      try { stored = localStorage.getItem(localeStorageKey); } catch { /* Session-only preference. */ }
      setDevice({ stored, browser: navigator.language });
    }, 0);
    return () => clearTimeout(initial);
  }, []);

  const setAccount = useCallback((next: Account) => {
    const previous = memberRef.current;
    if (previous === next) return;
    memberRef.current = next;
    setChoice(current => previous === null && current?.owner === null && next ? { ...current, owner: next } : null);
    setRemote(null);
    setMember(next);
    setSyncFailed(false);
  }, []);

  useEffect(() => {
    if (!member) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    void fetch('/api/locale', { headers: accountHeaders(member), cache: 'no-store', mode: 'same-origin', redirect: 'error', signal })
      .then(async response => response.ok ? await response.json() : null)
      .then(data => {
        const stored = data && typeof data === 'object' && 'locale' in data ? asLocale(data.locale) : null;
        if (!signal.aborted && memberRef.current === member) setRemote({ owner: member, locale: stored });
      }).catch(() => { /* Keep the local/browser fallback available offline. */ });
    return () => controller.abort();
  }, [member]);

  useEffect(() => {
    if (!member || choice?.owner !== member) return;
    let superseded = false;
    // Serialize saves so an earlier request cannot overtake a newer selection.
    writes.current = writes.current.then(async () => {
      if (superseded || memberRef.current !== member) return;
      try {
        const response = await fetch('/api/locale', {
          method: 'PUT', headers: accountHeaders(member), body: JSON.stringify({ locale: choice.locale }),
          mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error('Locale save failed');
        if (!superseded && memberRef.current === member) setSyncFailed(false);
      } catch {
        if (!superseded && memberRef.current === member) setSyncFailed(true);
      }
    });
    return () => { superseded = true; };
  }, [member, choice, attempt]);

  const setLocale = useCallback((selected: Locale) => {
    if (!asLocale(selected)) return;
    setChoice({ owner: memberRef.current, locale: selected });
    setDevice(current => ({ ...current, stored: selected }));
    setSyncFailed(false);
    try { localStorage.setItem(localeStorageKey, selected); } catch { /* Session-only preference. */ }
  }, []);
  const retrySync = useCallback(() => { setSyncFailed(false); setAttempt(value => value + 1); }, []);
  const locale = resolveLocale({ ...device, account: remote?.owner === member ? remote.locale : null, selected: choice?.owner === member ? choice.locale : null });
  const t = useMemo(() => translator(locale), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t('settings.metaTitle');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('settings.metaDescription'));
  }, [locale, t]);
  const ready = device !== null;
  const value = useMemo(() => ({ ready, locale, t, setLocale, setAccount, syncFailed, retrySync }), [ready, locale, t, setLocale, setAccount, syncFailed, retrySync]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n requires I18nProvider');
  return context;
}

export function LocaleSyncNotice() {
  const { t, syncFailed, retrySync } = useI18n();
  return syncFailed ? <p role="status">{t('errors.localeSave')} <button className="subtle" onClick={retrySync}>{t('common.retry')}</button></p> : null;
}

export { defaultLocale };
