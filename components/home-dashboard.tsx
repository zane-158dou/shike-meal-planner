'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { Activity, ArrowRight, CalendarDays, ChevronRight, Leaf, MapPin, ShoppingBasket } from 'lucide-react';
import { useI18n } from './i18n-provider';
import type { DietDayData } from './use-diet-day';
import { summarizeDietDay } from '@/lib/diet-day-summary';
import type { homeNutrition } from '@/lib/home-nutrition';
import { localDay } from '@/lib/menu-calendar';
import { isWeaveFox } from '@/lib/site-runtime';
import styles from './home-dashboard.module.css';

export function useBetaHomeClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const host = window.location.hostname;
    if (isWeaveFox || !['beta.meal-shike.website', 'localhost', '127.0.0.1', '[::1]'].includes(host)) return;
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
      clearTimeout(timer);
      const time = new Date();
      setNow(time);
      const nextHour = new Date(time);
      nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
      timer = setTimeout(sync, nextHour.getTime() - time.getTime());
    }
    function onVisible() { if (document.visibilityState === 'visible') sync(); }
    sync();
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  return now;
}

type HomeRoute = 'planner' | 'records' | 'shopping' | 'map' | 'fit';
type Navigate = (route: HomeRoute) => void;
type Summary = ReturnType<typeof homeNutrition>;
const macroKeys = ['protein', 'fat', 'carbs'] as const;

function fill(amount: number | null, target?: number) {
  return amount !== null && target && target > 0 ? Math.min(100, amount / target * 100) : 0;
}

export function HomeOverview({ now, nickname, member, menu, intake, navigate, jumpToMenu }: {
  now: Date; nickname?: string; member: string | null | undefined; menu: Summary; intake: DietDayData;
  navigate: Navigate; jumpToMenu: () => void;
}) {
  const { locale, t } = useI18n();
  const [mode, setMode] = useState<'actual' | 'planned'>('actual');
  const hour = now.getHours();
  const greeting = t('home.' + (hour < 5 || hour >= 18 ? 'evening' : hour < 11 ? 'morning' : hour < 14 ? 'noon' : 'afternoon'));
  const counts = intake.state && !intake.state.error ? summarizeDietDay(intake.state.records) : null;
  const actual = mode === 'actual';
  const values = actual ? counts?.totals : menu.planned;
  const energy = values?.kcal ?? null;
  const format = (n: number | null | undefined) => n == null ? '—' : Math.round(n).toLocaleString(locale);
  const goal = menu.target;
  const goalLabel = goal ? t('home.target', {amount: format(goal.kcal)}) : t('home.noTarget');

  function intakeNote() {
    if (!actual) {
      if (!menu.meals) return t('home.noPlan');
      if (!Object.values(menu.planned).some(value => value !== null)) return t('home.unassessed');
      return t(menu.partial ? 'home.partial' : 'home.plannedHint');
    }
    if (member === null) return t('home.guest');
    if (intake.state?.error) return t('home.loadFailed');
    if (!counts) return t('home.loading');
    if (!counts.recorded) return t('home.empty');
    if (!counts.consumed) return t('home.skipped');
    if (Object.values(counts.totals).every(value => value === null)) return t('home.unknown');
    return counts.coverage < 1 ? t('home.partial') : t('home.logged', {count: counts.recorded});
  }

  return <div className={styles.overview}>
    <section className={styles.welcome} aria-labelledby="home-greeting">
      <time dateTime={localDay(now)}><CalendarDays size={15} aria-hidden="true"/>{now.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'long' })}</time>
      <h2 id="home-greeting">{nickname?.trim()
        ? <>{t('home.greetingLead', {greeting})}<bdi>{nickname.trim()}</bdi></>
        : greeting}</h2>
      <div className={styles.welcomeFoot}>
        {menu.meals ? <button type="button" aria-controls="menu-heading" onClick={jumpToMenu}>
          {t('home.mealsToday', { count: menu.meals })}<ChevronRight size={15} aria-hidden="true"/>
        </button> : <span>{t('home.noMeals')}</span>}
        <button type="button" onClick={() => navigate('planner')}>{t(menu.meals ? 'home.editMenu' : 'home.planMenu')}<ArrowRight size={15} aria-hidden="true"/></button>
      </div>
    </section>
    <section className={styles.nutrition} aria-labelledby="home-nutrition">
      <div className={styles.cardHead}><h2 id="home-nutrition"><Leaf size={19} aria-hidden="true"/>{t('home.nutrition')}</h2>
        <div className={styles.switcher} role="group" aria-label={t('home.source')}>
          {(['actual','planned'] as const).map(source => <button type="button" aria-pressed={mode === source}
            key={source} onClick={() => setMode(source)}>{t('home.' + source)}</button>)}
        </div>
      </div>
      <div className={styles.metrics}>
        <div className={styles.energy}>
          <div className={styles.ring} style={{ '--fill': fill(energy, goal?.kcal) + '%' } as CSSProperties}
            role="img" aria-label={t('home.energy') + ' · ' + t('home.' + mode) + ' ' + format(energy) + ' kcal · ' + goalLabel}>
            <div aria-hidden="true"><strong>{format(energy)}</strong><span>kcal</span></div>
          </div>
          <span className={styles.goal}>{goalLabel}</span>
        </div>
        <dl className={styles.macros}>
          {macroKeys.map(key => <div key={key} className={styles.macro} data-nutrient={key}>
            <dt>{t('home.' + key)}</dt>
            <dd aria-label={goal ? t('home.targetRatio', {value: format(values?.[key]) + ' g', goal: format(goal[key]) + ' g'}) : undefined}>
              <b>{format(values?.[key])}</b>{goal && <span> / {format(goal[key])}</span>} g
            </dd>
            <dd className={styles.track} aria-hidden="true"><i style={{ width: fill(values?.[key] ?? null, goal?.[key]) + '%' }}/></dd>
          </div>)}
        </dl>
      </div>
      <div className={styles.note}><p>{intakeNote()}</p>
        {actual && intake.state?.error
          ? <button type="button" onClick={intake.reload}>{t('common.retry')}<ChevronRight size={14} aria-hidden="true"/></button>
          : <button type="button" onClick={actual ? () => navigate('records') : jumpToMenu}>
            {t(actual ? 'home.records' : 'home.jumpMenu')}<ChevronRight size={14} aria-hidden="true"/>
          </button>}
      </div>
    </section>
  </div>;
}

export function HomeQuickLinks({ remaining, hasItems, navigate }: { remaining: number; hasItems: boolean; navigate: Navigate }) {
  const { t } = useI18n();
  return <section className={styles.quickLinks} aria-label={t('home.quick')}>
    {([{ route: 'shopping', Icon: ShoppingBasket }, { route: 'map', Icon: MapPin }, { route: 'fit', Icon: Activity }] as const).map(({ route, Icon }) =>
      <button key={route} type="button" aria-labelledby={`home-link-${route}`} onClick={() => navigate(route)}>
        <span className={styles.quickIcon}><Icon size={19} aria-hidden="true"/></span>
        <span><span id={`home-link-${route}`}>{t(route === 'shopping' && hasItems ? 'plannerControls.viewList' : 'home.' + route)}</span>{route === 'shopping' && <small>{remaining ? t('plannerControls.remaining', {count: remaining}) : t(hasItems ? 'plannerControls.allReady' : 'home.noList')}</small>}</span>
        <ChevronRight className={styles.quickArrow} size={16} aria-hidden="true"/>
      </button>)}
  </section>;
}
