import type { TrainingSession } from './fitness.ts';
import { estimateActiveKcal } from './exercise-energy.ts';

export const weekdays = [1, 2, 3, 4, 5, 6, 0];
export const dayName = (day: number) => '周' + '日一二三四五六'[day];
export const frequencies = [[1], [2, 5], [1, 3, 5], [1, 2, 4, 6], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], weekdays];
export const defaultTraining = (weekday: number): TrainingSession => ({ weekday, sport: 'strength', minutes: 30, mode: 'auto', intensity: 'medium' });

export function frequencyDays(sessions: TrainingSession[], days: number[]) {
  return weekdays.filter(d => days.includes(d)).map(d => sessions.find(s => s.weekday === d) ?? defaultTraining(d));
}

// Rebuild from the editable fields: never copy a stale derived activeKcal into auto mode.
export function applyTraining(sessions: TrainingSession[], source: TrainingSession, days: number[]): TrainingSession[] {
  return weekdays.flatMap(weekday => {
    if (!days.includes(weekday)) return sessions.filter(s => s.weekday === weekday);
    const mode = source.mode ?? (source.activeKcal === undefined ? 'auto' : 'manual');
    return [{ weekday, sport: source.sport, minutes: source.minutes, intensity: source.intensity ?? 'medium', mode,
      ...(mode === 'manual' ? { manualKcal: source.manualKcal ?? source.activeKcal } : {}) }];
  });
}

export function previousTraining(sessions: TrainingSession[], day: number) {
  for (let offset = 1; offset < 7; offset++) {
    const found = sessions.find(s => s.weekday === (day + 7 - offset) % 7);
    if (found) return found;
  }
}

export function energySummary(s: TrainingSession, weight: number) {
  const minutesValid = Number.isInteger(s.minutes) && s.minutes >= 1 && s.minutes <= 480;
  const estimate = minutesValid ? estimateActiveKcal(weight, s.minutes, s.sport, s.intensity) : undefined;
  const manual = s.mode === 'manual' || (!s.mode && s.activeKcal !== undefined);
  const final = manual ? s.manualKcal ?? s.activeKcal : estimate;
  return { estimate, manual, final, valid: minutesValid && final !== undefined && Number.isFinite(final) && final >= 1 && final <= 2000 };
}
