'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { anonymousPresentation, completeTask, guestOnboardingKey, initialOnboarding, readOnboarding, reduceOnboarding,
  type Command, type State, type Task } from '@/lib/onboarding';

const milestoneEvent = 'shike:onboarding-milestone';
/** Account events invalidate the server snapshot; they never grant milestones. */
export function onboardingMilestone(account: string | null | undefined, task: Task) {
  if (account === undefined) return;
  window.dispatchEvent(new CustomEvent(milestoneEvent, { detail: { account, task } }));
}

type Snapshot = { state: State; ready: boolean; failed: boolean; returning: boolean };
const empty: Snapshot = { state: initialOnboarding(), ready: false, failed: false, returning: false };

function guestState(): { raw: string | null; state: State; returning: boolean } {
  try {
    const raw = localStorage.getItem(guestOnboardingKey);
    const state = raw ? readOnboarding(JSON.parse(raw)) : initialOnboarding();
    const workspace = JSON.parse(localStorage.getItem('shike.workspace.v1') ?? 'null');
    const returning = !raw && (sessionStorage.getItem('shike.onboarding.signed-out') === '1' ||
      (workspace?.version === 1 && (workspace.planSource !== '本地菜谱规划' ||
      !!workspace.checked?.length || !!workspace.extras?.length || !!workspace.customRecipes?.length)));
    if (returning) { state.welcome = 'skipped'; state.checklistDismissed = true; }
    return { raw, state, returning: Boolean(returning) };
  } catch { return { raw: null, state: initialOnboarding(), returning: false }; }
}

function makeStore(account: string | null | undefined) {
  let snapshot = empty;
  let base = initialOnboarding();
  let returning = false;
  let ready = false;
  let failed = false;
  let stop: AbortController | null = null;
  let running = false;
  let refresh = false;
  let guestMerged = false;
  let stagedGuest: { raw: string; command: Command } | null = null;
  const queue: Command[] = [];
  const listeners = new Set<() => void>();
  const publish = () => {
    snapshot = { state: queue.reduce((state, command) => reduceOnboarding(state, command), base), ready, failed, returning };
    listeners.forEach(listener => listener());
  };
  const saveGuest = () => { try { localStorage.setItem(guestOnboardingKey, JSON.stringify(base)); } catch { /* Session-only. */ } };
  const headers = { 'Content-Type': 'application/json', 'X-Shike-Expected-Account': account ?? '' };
  async function pump() {
    if (running || !account || !stop || stop.signal.aborted) return;
    const controller = stop;
    running = true;
    try {
      while (!controller.signal.aborted && (refresh || queue.length || stagedGuest)) {
        const pending = !refresh ? stagedGuest : null;
        const command = !refresh ? pending?.command ?? queue[0] : undefined;
        refresh = false;
        const response = await fetch('/api/onboarding', { ...(command ? { method: 'POST', body: JSON.stringify(command) } : {}),
          cache: 'no-store', mode: 'same-origin', redirect: 'error', headers,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error(String(response.status));
        const envelope = await response.json() as { state: State; returning: boolean };
        if (controller.signal.aborted) break;
        base = readOnboarding(envelope.state);
        returning = envelope.returning === true;
        if (!guestMerged) {
          const guest = guestState();
          guestMerged = true;
          if (guest.raw) stagedGuest = { raw: guest.raw, command: { op: 'merge', state: anonymousPresentation(guest.state) } };
        }
        if (pending) {
          stagedGuest = null;
          try { if (localStorage.getItem(guestOnboardingKey) === pending.raw) localStorage.removeItem(guestOnboardingKey); } catch { /* Already merged. */ }
        } else if (command) queue.shift();
        ready = !stagedGuest;
        failed = false;
        publish();
      }
    } catch {
      if (!controller.signal.aborted) { failed = true; publish(); }
    } finally { running = false; if (stop !== controller && refresh) void pump(); }
  }
  function retry() { if (account) { refresh = true; void pump(); } }
  function connect() {
    if (account === undefined) return;
    stop = new AbortController();
    if (account === null) {
      const guest = guestState(); base = guest.state; returning = guest.returning; ready = true;
      publish();
    } else retry();
    const storage = (event: StorageEvent) => {
      if (account === null && event.key === guestOnboardingKey) { base = guestState().state; publish(); }
    };
    const milestone = (event: Event) => {
      const { account: owner, task } = (event as CustomEvent<{ account: typeof account; task: Task }>).detail;
      if (owner !== account) return;
      if (account) retry();
      else if (ready && account === null) { base = completeTask(base, task); saveGuest(); publish(); }
    };
    window.addEventListener('storage', storage);
    window.addEventListener('focus', retry);
    window.addEventListener('online', retry);
    window.addEventListener(milestoneEvent, milestone);
    return () => {
      stop?.abort(); stop = null;
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', retry);
      window.removeEventListener('online', retry);
      window.removeEventListener(milestoneEvent, milestone);
    };
  }
  return { account, connect, retry, get: () => snapshot, subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    dispatch(command: Command) {
      if (!ready) return;
      if (account === null) { base = reduceOnboarding(base, command); saveGuest(); publish(); }
      else if (account) { queue.push(command); publish(); void pump(); }
    },
  };
}
export type OnboardingStore = ReturnType<typeof makeStore>;
export function useOnboardingStore(account: string | null | undefined) {
  const [held, setHeld] = useState(() => makeStore(account));
  const store = held.account === account ? held : makeStore(account);
  if (store !== held) setHeld(store);
  useEffect(() => store.connect(), [store]);
  return store;
}
const getServerSnapshot = () => empty;
export function useOnboardingSnapshot(store: OnboardingStore) {
  return useSyncExternalStore(store.subscribe, store.get, getServerSnapshot);
}
