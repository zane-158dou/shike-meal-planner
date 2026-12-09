'use client';

import type { ReactNode } from 'react';
import { Activity, BookOpen, ChevronRight, CircleUserRound, Crown, Leaf, Settings2, SunMoon, type LucideIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { appearanceMessages } from '@/locales/appearance-messages';
import { useI18n } from './i18n-provider';
import { LanguageSwitcher } from './language-switcher';
import type { ProfileTab } from './personal-center';
import css from './mine-overview.module.css';

function Row({ icon: Icon, label, onClick, value }: { icon: LucideIcon; label: string; value?: string; onClick: () => void }) {
  return <button type="button" className={css.row} data-value={value ? true : undefined} onClick={onClick} aria-haspopup="dialog">
    <Icon size={18} aria-hidden="true"/><span>{label}</span>{value && <small>{value}</small>}<ChevronRight size={16} aria-hidden="true"/>
  </button>;
}

export function MineOverview({ member, nickname, openAccount, openSettings, openAppearance, favorites, history, membership }: {
  member: string | null | undefined; nickname?: string; openAccount: (tab?: ProfileTab) => void;
  openSettings: () => void; openAppearance: () => void; favorites: () => void; history: ReactNode; membership: ReactNode;
}) {
  const { t, locale } = useI18n();
  const { theme } = useTheme();
  const appearance = appearanceMessages[locale][theme === 'light' || theme === 'dark' ? theme : 'system'];
  return <div className={css.page}>
    <section className={css.identity}>
      <CircleUserRound size={34} aria-hidden="true"/>
      <div><h1>{t('profile.title')}</h1>{nickname && <p>{nickname}</p>}</div>
      <button type="button" aria-haspopup="dialog" onClick={()=>openAccount('overview')}>
        {t(member ? 'mine.account' : 'shellCopy.signIn')}<ChevronRight size={16} aria-hidden="true"/>
      </button>
    </section>
    <section className={css.group}>
      <h2>{t('mine.member')}</h2>
      {membership && <div className={css.quota}>{membership}</div>}
      <Row icon={Crown} label={t('mine.manage')} onClick={()=>openAccount('membership')}/>
    </section>
    <section className={css.group}>
      <h2>{t('mine.health')}</h2>
      <Row icon={Activity} label={t('mine.fitness')} onClick={()=>openAccount('fitness')}/>
      <Row icon={Leaf} label={t('mine.diet')} onClick={()=>openAccount('diet')}/>
    </section>
    <section className={css.group}>
      <h2>{t('mine.preferences')}</h2>
      <LanguageSwitcher/>
      <Row icon={SunMoon} value={appearance} label={t('mine.appearance')} onClick={openAppearance}/>
      <Row icon={Settings2} label={t('shellCopy.backups')} onClick={openSettings}/>
      {!member && <Row icon={BookOpen} label={t('shellCopy.localFavorites')} onClick={favorites}/>}
      {history}
    </section>
  </div>;
}
