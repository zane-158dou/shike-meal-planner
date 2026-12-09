'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, BarChart3, BookOpen, Check, ChevronDown, ChevronRight, ChevronUp, CircleHelp, ClipboardCheck, Compass, Heart, Leaf, ListChecks, MapPin, RotateCcw, ShoppingBasket, Sparkles, Target, Utensils, X, type LucideIcon } from 'lucide-react';
import { goals, journeys, onboardingFlags as flags, orderedTasks, progress, tasks, taskStatus, taskTour, tours, welcomeCount, welcomeFinished,
  canSuggestPlus, type Goal, type GoalChoice, type OnboardingView, type State, type Task, type TourId } from '@/lib/onboarding';
import { useOnboardingSnapshot, type OnboardingStore } from './onboarding-client';
import { useI18n } from './i18n-provider';
import { LanguageSwitcher } from './language-switcher';
import { ShikeDialog } from './shike-dialog';
import css from './onboarding.module.css';

const goalIcons = { fitness: Heart, healthy: Leaf, budget: ShoppingBasket, daily: Utensils, explore: Compass };
const introductions = ['welcome', 'fitness', 'planner', 'shopping'];
const autoTours: Partial<Record<OnboardingView, TourId>> = { fit: 'fitness', planner: 'planner', shopping: 'shopping', map: 'stores', records: 'logging', insights: 'insights', plan: 'nutrition' };
const accountTours = new Set<TourId>(['insights', 'logging']);
const headingId = 'shike-onboarding-title';

function Welcome({ store, state }: { store: OnboardingStore; state: State }) {
  const { t, locale } = useI18n();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const step = state.welcomeStep;
  const id = introductions[step];
  const skip = () => store.dispatch({ op: 'welcome-end', status: 'skipped' });
  const move = (next: number) => {
    if (next >= 0 && next < welcomeCount) store.dispatch({ op: 'welcome-step', step: next });
  };
  return <ShikeDialog className={css.welcome} titleId={headingId} onDismiss={skip}>
    <div className={css.toolbar}><span><Image src="/favicon.svg" width={28} height={28} alt="" unoptimized/> {t('common.brand')}</span><LanguageSwitcher compact/></div>
    <div className={css.intro} onTouchStart={e => { const point = e.touches[0]; touchStart.current = { x: point.clientX, y: point.clientY }; }}
      onTouchEnd={e => { const point = e.changedTouches[0], origin = touchStart.current; touchStart.current = null;
        if (origin && Math.abs(point.clientX - origin.x) > 52 && Math.abs(point.clientY - origin.y) < 42) move(step + (point.clientX < origin.x ? 1 : -1)); }}
      onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(step + (e.key === 'ArrowLeft' ? -1 : 1)); } }}>
      <div className={css.art}><Image src={step === 0 ? '/editorial-kitchen.webp' : `/onboarding/${id}-${locale}.webp`} width={850} height={500}
        alt={step > 0 ? t(`onboarding.intro.${id}.alt`) : ''} unoptimized/></div>
      <div className={css.copy}>
        <div className={css.dots} aria-label={t('onboarding.step', { step: step + 1, total: welcomeCount })}>
          {introductions.map((name, index) => <button type="button" key={name} aria-current={step === index ? 'step' : undefined}
            aria-label={t('onboarding.step', { step: index + 1, total: welcomeCount })} onClick={() => move(index)}/>)}</div>
        <div aria-live="polite"><h2 id={headingId}>{t(`onboarding.intro.${id}.title`)}</h2><p>{t(`onboarding.intro.${id}.body`)}</p></div>
        <div className={css.actions}>{step > 0 && <button type="button" className="secondary" onClick={() => move(step - 1)}><ArrowLeft size={16} aria-hidden="true"/>{t('onboarding.back')}</button>}
          <button type="button" className="primary" onClick={() => step + 1 === welcomeCount ? store.dispatch({ op: 'welcome-end', status: 'completed' }) : move(step + 1)}>
            {t(step === 0 ? 'onboarding.start' : step + 1 === welcomeCount ? 'onboarding.finishWelcome' : 'onboarding.next')}<ArrowRight size={16} aria-hidden="true"/></button>
          <button type="button" className="subtle" onClick={skip}>{t('onboarding.skipWelcome')}</button></div>
      </div>
    </div>
  </ShikeDialog>;
}

function GoalSelection({ initial, dismiss, save }: { initial: GoalChoice | null; dismiss: () => void; save: (choice: GoalChoice | null) => void }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Goal[]>(initial?.selected ?? []);
  const [primary, setPrimary] = useState<Goal | undefined>(initial?.primary);
  const choose = (goal: Goal) => {
    const next = selected.includes(goal) ? selected.filter(id => id !== goal) : [...selected, goal];
    setSelected(next); if (!primary || !next.includes(primary)) setPrimary(next[0]);
  };
  return <ShikeDialog className={css.goals} titleId={headingId} onDismiss={dismiss}>
    <div className={css.toolbar}><span>{t('onboarding.goalLabel')}</span><LanguageSwitcher compact/></div>
    <h2 id={headingId}>{t('onboarding.goalTitle')}</h2><p>{t('onboarding.goalBody')}</p>
    <div className={css.goalGrid}>{goals.map(goal => { const Icon = goalIcons[goal]; return <button type="button" key={goal}
      className="secondary" aria-pressed={selected.includes(goal)} onClick={() => choose(goal)}><Icon size={18} aria-hidden="true"/>{t(`onboarding.goals.${goal}`)}</button>; })}</div>
    {selected.length > 1 && <label className={css.primaryGoal}>{t('onboarding.primaryGoal')}<select value={primary} onChange={e => setPrimary(e.currentTarget.value as Goal)}>
      {selected.map(goal => <option key={goal} value={goal}>{t(`onboarding.goals.${goal}`)}</option>)}</select></label>}
    <div className={css.actions}><button type="button" className="primary" disabled={!primary} onClick={() => primary && save({ selected, primary })}>{t('onboarding.saveGoal')}</button>
      <button type="button" className="subtle" onClick={initial ? dismiss : () => save(null)}>{t(initial ? 'common.cancel' : 'onboarding.skipGoals')}</button></div>
  </ShikeDialog>;
}

type Rect = { left: number; top: number; width: number; height: number };
function useTarget(target: string, enabled: boolean) {
  const [match, setMatch] = useState<{ key: string; rect: Rect | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0, active: Element | null = null, observer: ResizeObserver | undefined;
    const measure = () => {
      const node = [...document.querySelectorAll(`[data-tour="${target}"]`)].find(element => element.getClientRects().length > 0);
      if (node && active !== node) {
        active = node; observer?.disconnect(); observer = new ResizeObserver(schedule); observer.observe(node);
        node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        return schedule();
      }
      const rect = node?.getBoundingClientRect();
      if (rect) {
        const left = Math.max(4, rect.left - 5), top = Math.max(4, rect.top - 5);
        const width = Math.min(window.innerWidth - 4, rect.right + 5) - left;
        const height = Math.min(window.innerHeight - 5, rect.bottom + 5) - top;
        setMatch({ key: target, rect: width > 0 && height > 0 ? { left, top, width, height } : null });
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const root = document.getElementById('workspace');
    const mutations = new MutationObserver(schedule);
    if (root) mutations.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open', 'data-tour'] });
    const timeout = setTimeout(() => { setMatch(current => current?.key === target ? current : { key: target, rect: null }); }, 1600);
    window.addEventListener('resize', schedule); window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.visualViewport?.addEventListener('resize', schedule);
    schedule();
    return () => { cancelAnimationFrame(frame); clearTimeout(timeout); observer?.disconnect(); mutations.disconnect();
      window.removeEventListener('resize', schedule); window.removeEventListener('scroll', schedule, true); window.visualViewport?.removeEventListener('resize', schedule); };
  }, [target, enabled]);
  return enabled && match?.key === target ? match : null;
}

function Spotlight({ id, step, ready, blocked, back, next, skip, exit, hasBack }: { id: TourId; step: number; ready: boolean; blocked: boolean;
  back: () => void; next: () => void; skip: () => void; exit: () => void; hasBack: boolean }) {
  const { t } = useI18n();
  const def = tours[id];
  const hit = useTarget(def.target, ready && !blocked);
  const ref = useRef<HTMLDialogElement>(null);
  const go = !!hit && !blocked;
  useEffect(() => {
    const dialog = ref.current;
    if (!go || !dialog) return;
    const origin = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true }); };
  }, [go]);
  if (!go) return null;
  const rect = hit.rect;
  const anchorY = rect?.top ?? 0;
  const side = rect && rect.left + rect.width + 372 < window.innerWidth ? 'right' : rect && rect.left > 372 ? 'left' : 'vertical';
  const position = side === 'right' && rect ? { left: rect.left + rect.width + 14, top: `clamp(12px, ${anchorY}px, calc(100% - 285px))` }
    : side === 'left' && rect ? { left: rect.left - 366, top: `clamp(12px, ${anchorY}px, calc(100% - 285px))` }
    : rect ? { left: `clamp(12px, ${rect.left}px, calc(100% - 364px))`, ...(rect.top > 285 ? { bottom: window.innerHeight - rect.top + 12 } : { top: `min(${rect.top + rect.height + 12}px, calc(100% - 285px))` }) } : undefined;
  const text = def.steps[step];
  return <dialog ref={ref} className={css.spotlight} aria-labelledby={headingId} aria-describedby="shike-tour-body"
    onCancel={e => { e.preventDefault(); exit(); }}>
    {rect ? <div className={css.cutout} style={rect} aria-hidden="true"/> : <div className={css.shade} aria-hidden="true"/>}
    <div className={css.tip} style={position}>
      <div className={css.toolbar}><small>{t('onboarding.step', { step: step + 1, total: def.steps.length })}</small><LanguageSwitcher compact/>
        <button type="button" className="icon-button" aria-label={t('onboarding.exitTour')} onClick={exit}><X size={18} aria-hidden="true"/></button></div>
      <h2 id={headingId}>{t(`onboarding.tours.${text}.title`)}</h2><p id="shike-tour-body">{t(rect ? `onboarding.tours.${text}.body` : `onboarding.missing.${id}`)}</p>
      <div className={css.actions}>{hasBack && <button type="button" className="secondary" onClick={back}>{t('onboarding.back')}</button>}
        {rect && <button type="button" className="primary" onClick={next}>{t(step + 1 < def.steps.length ? 'onboarding.next' : 'onboarding.done')}</button>}
        <button type="button" className="subtle" onClick={skip}>{t('onboarding.skipTour')}</button></div>
    </div>
  </dialog>;
}

function busyNow() {
  const focused = document.activeElement;
  return !!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [role="menu"]:not([hidden])') ||
    (focused instanceof HTMLElement && focused.matches('input, textarea, select, [contenteditable="true"]'));
}

const guideEntries = [
  ['fitness', Heart], ['planner', Utensils], ['nutrition', Leaf], ['shopping', ShoppingBasket],
  ['stores', MapPin], ['logging', ClipboardCheck], ['insights', BarChart3],
] as const;

function HelpAction({ label, icon: Icon, onClick, refined, kind }: {
  label: string; icon: LucideIcon; onClick: () => void; refined: boolean; kind: 'tool' | 'guide';
}) {
  return <button type="button" className={refined ? css.helpRow : kind === 'tool' ? 'secondary' : 'subtle'} onClick={onClick}>
    {refined && <Icon className={css.rowIcon} size={18} aria-hidden="true"/>}
    <span>{label}</span>{refined && <ChevronRight className={css.rowEnd} size={16} aria-hidden="true"/>}
  </button>;
}

function HelpCenter({ refined, restart, edit, reopen, plus, launch }: {
  refined: boolean; restart: () => void; edit: () => void; reopen: () => void; plus?: () => void; launch: (id: TourId) => void;
}) {
  const { t } = useI18n();
  const [showGuides, setShowGuides] = useState(false);
  return <section className={refined ? css.helpCard : css.checklist} aria-label={t('onboarding.help')}>
    <h2>{t('onboarding.help')}</h2>
    <div className={refined ? css.helpTools : css.actions}>
      {flags.welcome && <HelpAction refined={refined} kind="tool" icon={RotateCcw} label={t('onboarding.restart')} onClick={restart}/>}
      <HelpAction refined={refined} kind="tool" icon={Target} label={t('onboarding.editGoal')} onClick={edit}/>
      {flags.checklist && <HelpAction refined={refined} kind="tool" icon={ListChecks} label={t('onboarding.reopen')} onClick={reopen}/>}
      {plus && <HelpAction refined={refined} kind="tool" icon={Sparkles} label={t('onboarding.plus.open')} onClick={plus}/>}
    </div>
    {flags.tours && <>
      {refined && <button type="button" className={css.showGuides} aria-expanded={showGuides} aria-controls="shike-help-guides" onClick={() => setShowGuides(!showGuides)}>
        <BookOpen className={css.rowIcon} size={18} aria-hidden="true"/><span>{t(showGuides ? 'onboarding.hideGuides' : 'onboarding.showGuides')}</span>
        <ChevronDown className={css.rowEnd} size={16} aria-hidden="true"/>
      </button>}
      <ul id="shike-help-guides" className={refined ? css.guideList : css.helpList} data-expanded={showGuides}>
        {guideEntries.map(([id, icon]) => <li key={id}><HelpAction refined={refined} kind="guide" icon={icon}
          label={t(`onboarding.helpTours.${id}`)} onClick={() => launch(id)}/></li>)}
      </ul>
    </>}
    <details className={refined ? css.faq : undefined}>
      <summary>{refined && <CircleHelp className={css.rowIcon} size={18} aria-hidden="true"/>}<span>{t('onboarding.faqTitle')}</span>
        {refined && <ChevronDown className={css.rowEnd} size={16} aria-hidden="true"/>}</summary>
      <p>{t('onboarding.faq')}</p>
    </details>
  </section>;
}

export function OnboardingUI({ store, view, navigate, busy, ai, maps, hasNutrition, openPlus, compactHome = false, helpHost }: { store: OnboardingStore; view: string; compactHome?: boolean; helpHost?: HTMLDivElement | null; navigate: (view: OnboardingView) => void;
  busy: boolean; ai: boolean; maps: boolean; hasNutrition: boolean; openPlus: () => void }) {
  const { t, ready: localeReady } = useI18n();
  const { state, ready, failed, returning } = useOnboardingSnapshot(store);
  const [active, setActive] = useState<State['cursor']>(null);
  const [transient, setTransient] = useState<'welcome' | 'goals' | 'edit' | null>(null);
  const [collapseChoice, setCollapsed] = useState<boolean | null>(null);
  const collapsed = collapseChoice ?? compactHome;
  const [suppressed, setSuppressed] = useState(false);
  const resumed = useRef(false);
  const lastModule = useRef<string | null>(null);
  const [notice, setNotice] = useState(false);
  const canStart = ready && localeReady && !busy;
  const path = state.goal ? journeys[state.goal.primary] : [];
  const pending = path.slice(state.journeyIndex).find(id => !state.tourStatus[id]);
  const launch = (id: TourId, step = 0, move = true) => {
    const cursor = { id, step }; setActive(cursor); store.dispatch({ op: 'cursor', cursor });
    if (move && tours[id].view !== view) navigate(tours[id].view);
  };
  const end = (status: 'completed' | 'skipped') => {
    if (!active) return;
    lastModule.current = view;
    store.dispatch({ op: 'tour-end', id: active.id, status });
    setActive(null);
  };
  const exit = () => { end('skipped'); setSuppressed(true); };
  useEffect(() => {
    if (!active || tours[active.id].view === view) return;
    const timer = setTimeout(() => { setActive(null); store.dispatch({ op: 'cursor', cursor: null }); }, 0);
    return () => clearTimeout(timer);
  }, [active, store, view]);
  useEffect(() => {
    if (!canStart || transient || active) return;
    const timer = setTimeout(() => {
      if (busyNow()) return;
      if (flags.welcome && !welcomeFinished(state) && (!returning || state.welcome === 'active')) { setTransient('welcome'); return; }
      if (flags.welcome && state.welcome === 'completed' && state.goalStatus === 'new' && !returning) { setTransient('goals'); return; }
      if (!flags.tours || suppressed || (returning && !state.goal)) return;
      if (state.cursor && !resumed.current) {
        resumed.current = true; setActive(state.cursor);
        if (tours[state.cursor.id].view !== view) navigate(tours[state.cursor.id].view);
        return;
      }
      const id = autoTours[view as OnboardingView];
      if (lastModule.current === view || !id || (id === 'nutrition' && !hasNutrition) || (id === 'planner' && !ai) ||
        (id === 'stores' && !maps) || (accountTours.has(id) && !store.account) || state.goal?.primary === 'explore' ||
        (state.welcome === 'skipped' && state.goalStatus === 'new') || state.tourStatus[id]) return;
      setActive({ id, step: 0 }); store.dispatch({ op: 'cursor', cursor: { id, step: 0 } });
    }, 220);
    return () => clearTimeout(timer);
  }, [active, ai, canStart, hasNutrition, maps, navigate, returning, state, store, suppressed, transient, view]);
  const saveGoal = (choice: GoalChoice | null) => {
    store.dispatch({ op: 'goal', value: choice }); setTransient(null);
    if (choice?.primary === 'explore') navigate('plan');
    else if (flags.tours && choice && journeys[choice.primary][0]) launch(journeys[choice.primary][0]);
  };
  const unavailable = (task: Task) => task === 'first_plan_generated' ? !ai : task === 'first_store_search' ? !maps :
    (task === 'profile_completed' || task === 'first_meal_logged') && !store.account;
  const summary = progress(tasks.map(task => taskStatus(state, task, unavailable(task))));
  const checklist = ready && flags.checklist && !state.checklistDismissed && !transient && (welcomeFinished(state) || !flags.welcome);
  const finishNotice = () => { setNotice(true); setCollapsed(false); };
  const expanded = !collapsed && (!summary.finished || notice);
  const help = ready && flags.help && view === 'mine' && <HelpCenter refined={compactHome}
    restart={() => { setActive(null); setSuppressed(false); store.dispatch({ op: 'restart' }); setTransient('welcome'); }}
    edit={() => setTransient('edit')} reopen={() => { store.dispatch({ op: 'checklist', dismissed: false }); navigate('plan'); }}
    plus={store.account || compactHome ? openPlus : undefined} launch={launch}/>;
  return <>
    {failed && view === 'mine' && <p role="status">{t('onboarding.syncFailed')} <button type="button" className="subtle" onClick={store.retry}>{t('common.retry')}</button></p>}
    {checklist && view === 'plan' && <section className={css.checklist} data-home-checklist={compactHome || undefined} aria-label={t('onboarding.checklist')}>
      <div className={css.toolbar}><h2>{t('onboarding.checklist')}</h2>
        <button type="button" className="icon-button" aria-expanded={expanded} aria-controls="shike-onboarding-tasks" aria-label={t(expanded ? 'onboarding.collapse' : 'onboarding.expand')}
          onClick={() => summary.finished && !notice ? finishNotice() : setCollapsed(!collapsed)}>{expanded ? <ChevronUp size={19}/> : <ChevronDown size={19}/>}</button>
        <button type="button" className="icon-button" aria-label={t('onboarding.dismissChecklist')} onClick={() => store.dispatch({ op: 'checklist', dismissed: true })}><X size={18}/></button></div>
      <p role="status">{t(summary.finished ? 'onboarding.allDone' : 'onboarding.progress', { done: summary.done, total: summary.total })}</p>
      <progress value={summary.percent} max={100} aria-label={t('onboarding.checklist')}/>
      <ul id="shike-onboarding-tasks" className={css.taskList} hidden={!expanded}>{orderedTasks(state.goal?.primary).map(task => {
        const status = taskStatus(state, task, unavailable(task)), id = taskTour[task];
        return <li key={task} data-status={status}><div className={css.taskCopy}><strong>{status === 'completed' && <Check size={16} aria-hidden="true"/>}{t(`onboarding.tasks.${task}`)}</strong><small>{t(status === 'not_applicable' ? `onboarding.unavailable.${task}` : `onboarding.status.${status}`)}</small></div>
          {status !== 'completed' && status !== 'not_applicable' && <div className={css.actions}><button type="button" className="secondary" onClick={() => {
            store.dispatch({ op: 'task', id: task, status: 'in_progress' }); if (flags.tours) launch(id); else navigate(tours[id].view);
          }}>{t('onboarding.continue')}</button>{status !== 'skipped' && <button type="button" className="subtle" onClick={() => store.dispatch({ op: 'task', id: task, status: 'skipped' })}>{t('onboarding.skipTask')}</button>}</div>}</li>;
      })}</ul>
    </section>}
    {ready && flags.tours && pending && view !== 'mine' && !transient && !active && !busy &&
      <button type="button" className="secondary" onClick={() => launch(pending)}>{t('onboarding.continueJourney')}</button>}
    {compactHome ? helpHost && createPortal(help, helpHost) : help}
    {transient === 'welcome' && !welcomeFinished(state) && <Welcome store={{ ...store, dispatch(command) {
      store.dispatch(command); if (command.op === 'welcome-end') { setTransient(command.status === 'completed' && state.goalStatus === 'new' ? 'goals' : null); if (command.status === 'skipped') setSuppressed(true); }
    } }} state={state}/>}
    {(transient === 'goals' || transient === 'edit') && <GoalSelection initial={state.goal} save={saveGoal} dismiss={() => { if (transient === 'goals') store.dispatch({ op: 'goal', value: null }); setTransient(null); }}/>}
    {!transient && active && flags.tours && <Spotlight key={active.id} id={active.id} step={active.step} ready={tours[active.id].view === view}
      blocked={busy} exit={exit} skip={() => end('skipped')}
      hasBack={active.step > 0} back={() => launch(active.id, active.step - 1, false)}
      next={() => { if (active.step + 1 < tours[active.id].steps.length) launch(active.id, active.step + 1, false); else end('completed'); }}/>}
  </>;
}
let plusShownInPage = false;
export function ContextualPlusHint({ store, data, relevant, open }: { store: OnboardingStore;
  data: Parameters<typeof canSuggestPlus>[0]; relevant: boolean; open: () => void }) {
  const { t } = useI18n();
  const { ready, state } = useOnboardingSnapshot(store);
  const [show, setShow] = useState(false);
  const eligible = canSuggestPlus(data, null, 0);
  useEffect(() => {
    if (!flags.plus || !ready || !eligible || !relevant || !welcomeFinished(state) || show || plusShownInPage) return;
    const timer = setTimeout(() => {
      if (busyNow() || !canSuggestPlus(data, state.plusHint, Date.now())) return;
      try {
        if (sessionStorage.getItem('shike.onboarding.plus-shown')) return;
        sessionStorage.setItem('shike.onboarding.plus-shown', '1');
      } catch { /* Use same-page fallback if storage is blocked. */ }
      plusShownInPage = true; setShow(true); store.dispatch({ op: 'plus-hint', status: 'seen' });
    }, 300);
    return () => clearTimeout(timer);
  }, [data, eligible, ready, relevant, show, state, store]);
  if (!show || !eligible || !relevant) return null;
  const act = (status: 'opened' | 'dismissed') => {
    setShow(false); store.dispatch({ op: 'plus-hint', status }); if (status === 'opened') open();
  };
  return <aside className={css.checklist} aria-label={t('onboarding.plus.title')}>
    <div className={css.toolbar}><h3>{t('onboarding.plus.title')}</h3>
      <button type="button" className="icon-button" onClick={() => act('dismissed')} aria-label={t('onboarding.plus.dismiss')}><X size={18} aria-hidden="true"/></button></div>
    <p>{t('onboarding.plus.body')}</p><button type="button" className="secondary" onClick={() => act('opened')}>{t('onboarding.plus.open')}</button>
  </aside>;
}
