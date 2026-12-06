import { ApiError } from './server-helpers';

type AccountLocale = 'en' | 'zh-CN';
export type LocalePreference = { locale: AccountLocale | null };

export function isAccountLocale(value: unknown): value is AccountLocale {
  return value === 'en' || value === 'zh-CN';
}

async function stored<T>(action: (db: D1Database) => Promise<T>): Promise<T> {
  try {
    const { env } = await import('cloudflare:workers');
    if (!env.DB) throw new Error('Missing DB binding');
    return await action(env.DB);
  } catch {
    throw new ApiError('语言偏好服务暂不可用。', 503, 'LOCALE_UNAVAILABLE');
  }
}

/** Callers must pass the authenticated account ID, never a client-supplied ID. */
export function getAccountLocale(accountId: string): Promise<LocalePreference> {
  return stored(async db => {
    const row = await db.prepare('SELECT locale FROM account_locales WHERE account_id=?')
      .bind(accountId).first<{ locale: AccountLocale }>();
    return { locale: row?.locale ?? null };
  });
}

export function putAccountLocale(accountId: string, locale: AccountLocale): Promise<{ locale: AccountLocale }> {
  return stored(async db => {
    const result = await db.prepare(`INSERT INTO account_locales(account_id,locale) VALUES(?,?)
      ON CONFLICT(account_id) DO UPDATE SET locale=excluded.locale`).bind(accountId, locale).run();
    if (!result.success) throw new Error('Locale write failed');
    return { locale };
  });
}
