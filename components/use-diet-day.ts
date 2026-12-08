'use client';

import { useEffect, useState } from 'react';
import type { DietLog } from '@/lib/diet-log';
import { request } from '@/lib/diet-log-client';

type DayEntry = { account: string; date: string; records: DietLog[]; readAt: number; error?: Error };

// The workspace owns today's copy across Home and Records. Other dates live with their editor.
export function useDietDay(account: string | null | undefined, date: string, enabled: boolean, onOverview = false) {
  const [entry, setEntry] = useState<DayEntry | null>(null);
  const state = entry && entry.account === account && entry.date === date ? entry : null;
  const loaded = state !== null;
  useEffect(() => {
    if (!enabled || !account) return;
    function refreshIfStale() {
      if (document.visibilityState === 'visible') {
        setEntry(previous => previous && Date.now() - previous.readAt > 60_000 ? null : previous);
      }
    }
    refreshIfStale();
    // Only Home revalidates on tab focus. An open meal editor must keep its unsaved portions.
    if (onOverview) {
      document.addEventListener('visibilitychange', refreshIfStale);
      return () => document.removeEventListener('visibilitychange', refreshIfStale);
    }
  }, [account, enabled, onOverview]);
  useEffect(() => {
    if (!enabled || !account || !date || loaded) return;
    const controller = new AbortController();
    request(account, '/api/diet-logs?date=' + encodeURIComponent(date), undefined, controller.signal)
      .then(({ records }) => {
        if (!controller.signal.aborted) setEntry({ account, date, records, readAt: Date.now() });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setEntry({ account, date, records: [], error, readAt: Date.now() });
      });
    return () => controller.abort();
  }, [account, date, enabled, loaded]);

  function update(meal: DietLog['meal'], id: string | undefined, next: DietLog | null) {
    setEntry(previous => {
      if (!previous || previous.account !== account || previous.date !== date) return previous;
      const rest = previous.records.filter(row => meal === '加餐' ? row.id !== id : row.meal !== meal);
      return { ...previous, readAt: Date.now(), records: next ? [...rest, next] : rest };
    });
  }
  return { date, state, update, reload: () => setEntry(null) };
}

export type DietDayData = ReturnType<typeof useDietDay>;
