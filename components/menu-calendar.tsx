"use client";

import { Clock3, RefreshCw } from "lucide-react";
import type { MealSlot } from "@/lib/meal-engine";
import { RECIPES } from "@/lib/meal-engine";
import { recipeDisplay } from "@/lib/recipe-catalog-i18n";
import { dateLabel } from "@/lib/menu-calendar";
import { useI18n } from "@/components/i18n-provider";
import { mealLabel, recipeMessages } from "@/locales/recipes/messages";
import { FoodArt } from "./food-art";

type Props = {
  start: string;
  days: number[];
  slots: MealSlot[];
  selected: number | "all";
  todayOffset: number;
  busy: boolean;
  select: (day: number | "all") => void;
  open: (slot: MealSlot) => void;
  replace: (slot: MealSlot) => void;
};

export function MenuCalendar({ start, days, slots, selected, todayOffset, busy, select, open, replace }: Props) {
  const { locale } = useI18n();
  const msg = recipeMessages[locale];
  const visibleDays = selected === "all" ? days : [selected];
  return <>
    {days.length > 1 && <div className="menu-calendar" role="group" aria-label={msg.dates}>
      {days.map(day => {
        const date = new Date(`${start}T12:00:00`);
        date.setDate(date.getDate() + day);
        const valid = Number.isFinite(date.getTime());
        return <button key={day} aria-pressed={selected === day}
          aria-label={dateLabel(start, day, locale)} onClick={() => select(day)}>
          <small>{day === todayOffset ? msg.today : valid ? date.toLocaleDateString(locale, {weekday: "short"}) : msg.date}</small>
          <b>{valid ? `${date.getMonth() + 1}/${date.getDate()}` : day + 1}</b>
        </button>;
      })}
      <button className="menu-all-dates" aria-pressed={selected === "all"} onClick={() => select("all")}>{msg.allDates}</button>
    </div>}
    <div className={selected === "all" ? "menu-days" : "menu-days single-day"}>
      {visibleDays.map(day => <section className="menu-day" key={day} aria-label={dateLabel(start, day, locale)}>
        <div className="day-heading"><h2>{dateLabel(start, day, locale)}</h2></div>
        {slots.filter(slot => slot.day === day).map(slot => {
          const cover = RECIPES.find(recipe => recipe.id === slot.recipe.id && recipe.title === slot.recipe.title);
          const { title } = recipeDisplay(slot.recipe, locale);
          return <article key={slot.id} className="recipe-card menu-recipe">
            {cover && <span className="menu-thumb" aria-hidden="true"><FoodArt recipe={cover}/></span>}
            <div className="menu-recipe-copy">
              <div className="meal-meta"><span>{mealLabel(slot.meal, locale)}</span><span><Clock3 size={14} aria-hidden="true"/>{msg.minutes(slot.recipe.minutes)}</span></div>
              <button className="recipe-title" aria-haspopup="dialog" onClick={() => open(slot)}>{title}</button>
            </div>
            <button className="subtle swap-action" aria-label={msg.replace(title)}
              aria-haspopup="dialog" disabled={busy} onClick={() => replace(slot)}>
              <RefreshCw size={15} aria-hidden="true"/>{msg.swap}
            </button>
          </article>;
        })}
      </section>)}
    </div>
  </>;
}
