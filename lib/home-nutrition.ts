import type { NutritionTarget } from './fitness';
import { menuDayOffset } from './menu-calendar.ts';

const nutrients = ['kcal', 'protein', 'fat', 'carbs'] as const;
type Amounts = Record<keyof NutritionTarget, number | null>;
type DatedTargets = { days: { date: string; target: NutritionTarget }[] };
type MealReport = { coverage: number; perServing?: Partial<Amounts> };

export function homeNutrition(
  date: string,
  menuStart: string,
  slots: readonly { day: number; recipe: { id: string } }[],
  reports: Record<string, MealReport | undefined>,
  fitnessPlan: DatedTargets | null,
  profilePlans: readonly DatedTargets[],
) {
  const offset = menuDayOffset(menuStart, date);
  const meals = slots.filter(slot => slot.day === offset);
  const fitnessDay = fitnessPlan?.days.find(day => day.date === date);
  let target = fitnessDay?.target ?? null;
  for (const plan of profilePlans) {
    if (target) break;
    target = plan.days.find(day => day.date === date)?.target ?? null;
  }

  const planned: Amounts = { kcal: null, protein: null, fat: null, carbs: null };
  let partial = false;
  if (fitnessDay) {
    for (const slot of meals) {
      const report = reports[slot.recipe.id];
      if (report?.coverage !== 1) partial = true;
      for (const key of nutrients) {
        const value = report?.perServing?.[key];
        if (value == null || !Number.isFinite(value) || value < 0) partial = true;
        else planned[key] = (planned[key] ?? 0) + value;
      }
    }
  }
  return { target, planned, partial, meals: meals.length };
}
