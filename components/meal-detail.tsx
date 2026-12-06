"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BookOpen, Clock3, Download, RefreshCw, Search, ShoppingBasket, Users, X } from "lucide-react";
import { aggregateIngredients, formatQuantity, type MealSlot, type Recipe } from "@/lib/meal-engine";
import { ingredientDisplay } from "@/lib/ingredient-i18n";
import { recipeDisplay, recipeSearchTerms } from "@/lib/recipe-catalog-i18n";
import { dateLabel } from "@/lib/menu-calendar";
import { useI18n } from "@/components/i18n-provider";
import { mealLabel, mealNames, recipeMessages } from "@/locales/recipes/messages";
import { ShikeDialog } from "./shike-dialog";

type Stage = "read" | "choose" | "search" | "review" | "assign";
export type FirstMeal = { date: string; meal: string };

type Props = {
  recipe: Recipe;
  origin?: MealSlot;
  start: string;
  people: number;
  slots: MealSlot[];
  library: Recipe[];
  firstMeal: string;
  initialSwap: boolean;
  fitness: boolean;
  canFitSwap: boolean;
  busy: boolean;
  ready: boolean;
  error: string;
  clearError: () => void;
  nutrition?: ReactNode;
  favorite?: ReactNode;
  recommend: (slot: MealSlot) => Recipe;
  apply: (recipe: Recipe, target: MealSlot | undefined, first?: FirstMeal) => void;
  fitSwap: (slot: MealSlot) => void;
  share: () => void;
  dismiss: () => void;
};

function ShoppingChanges({ before, after, people }: { before: MealSlot; after: Recipe; people: number }) {
  const { locale } = useI18n();
  const oldItems = aggregateIngredients([before], people);
  const newItems = aggregateIngredients([{...before, recipe: after}], people);
  const oldById = new Map(oldItems.map(i => [i.id, i]));
  const newById = new Map(newItems.map(i => [i.id, i]));
  const changes = [...newItems.filter(i => oldById.get(i.id)?.quantity !== i.quantity), ...oldItems.filter(i => !newById.has(i.id))];
  return <details className="swap-changes">
    <summary><ShoppingBasket size={16}/>{recipeMessages[locale].changes(changes.length)}</summary>
    {changes.map(item => <div key={item.id}><span>{ingredientDisplay(item.name, locale)}</span><span>{formatQuantity(oldById.get(item.id)?.quantity ?? 0, item.unit, locale)} → {formatQuantity(newById.get(item.id)?.quantity ?? 0, item.unit, locale)}</span></div>)}
  </details>;
}

export function MealDetail(props: Props) {
  const { locale } = useI18n();
  const msg = recipeMessages[locale];
  const { recipe, origin, people, slots, busy, ready } = props;
  const display = recipeDisplay(recipe, locale);
  const [stage, setStage] = useState<Stage>(props.initialSwap ? "choose" : "read");
  const [candidate, setCandidate] = useState<Recipe | null>(null);
  const [targetId, setTargetId] = useState("");
  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState(false);
  const [firstDate, setFirstDate] = useState(props.start);
  const [firstMeal, setFirstMeal] = useState(props.firstMeal);
  const body = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const ingredients = useRef<HTMLHeadingElement>(null);
  const steps = useRef<HTMLHeadingElement>(null);
  const target = origin ?? slots.find(slot => slot.id === targetId);
  const next = stage === "review" ? candidate : recipe;
  const same = target?.recipe.id === next?.id;
  const portion = origin ? people : recipe.servings;
  const isFitLocked = props.fitness && (!origin || !props.canFitSwap);
  const titles: Record<Stage, string> = {
    read: display.title, choose: msg.swapMeal, search: msg.pick, review: msg.reviewSwap, assign: msg.assign,
  };

  function go(to: Stage) {
    setIssue(false);
    props.clearError();
    setStage(to);
    requestAnimationFrame(() => {
      body.current?.scrollTo(0, 0);
      headingRef.current?.focus({preventScroll: true});
    });
  }

  function preview(choice: Recipe) {
    setCandidate(choice);
    go("review");
  }

  function back() {
    if (stage === "read" || (stage === "choose" && props.initialSwap)) props.dismiss();
    else if (stage === "search" || stage === "review") go("choose");
    else go("read");
  }

  const slotLabel = target ? `${dateLabel(props.start, target.day, locale)} ${mealLabel(target.meal, locale)}` : "";
  const keyword = query.trim().toLowerCase();
  const items = stage === "search" ? props.library.filter(r => r.id !== origin?.recipe.id &&
    recipeSearchTerms(r).some(term => term.includes(keyword))) : [];

  return <ShikeDialog titleId="recipe-detail-title" className="recipe-modal meal-detail" onDismiss={() => { if (!busy) props.dismiss(); }}>
    <header className="modal-heading">
      {stage !== "read" && <button className="icon-button" aria-label={msg.back} disabled={busy} onClick={back}><ArrowLeft size={20}/></button>}
      <h2 id="recipe-detail-title" ref={headingRef} tabIndex={-1}>{titles[stage]}</h2>
      <button className="icon-button" aria-label={msg.closeDetail} disabled={busy} onClick={props.dismiss}><X size={21}/></button>
    </header>

    <div ref={body} className="detail-content meal-detail-scroll">
      {stage === "read" && <>
        <div className="detail-meta"><span><Clock3 size={16}/>{msg.minutes(recipe.minutes)}</span>
          <span><Users size={16}/>{origin ? msg.mealServings(people) : msg.servings(recipe.servings)}</span>
          {display.tags.slice(0, 2).map((tag, index) => <span key={index}>{tag}</span>)}
        </div>
        {display.description && <p>{display.description}</p>}
        <nav className="detail-jumps" aria-label={msg.sections}>
          <button onClick={() => ingredients.current?.focus()}>{msg.jumpIngredients}</button>
          <button onClick={() => steps.current?.focus()}>{msg.jumpSteps}</button>
        </nav>
        <div>
          <h3 ref={ingredients} tabIndex={-1}>{msg.ingredients}</h3>
          {origin && recipe.servings !== people && <p className="fine-print">{msg.scaled(recipe.servings)}</p>}
          <div className="detail-ingredients">{recipe.ingredients.map((i,k) => <div key={k}><span>{ingredientDisplay(i.name, locale)}</span><b>{formatQuantity(i.quantity * portion / recipe.servings, i.unit, locale)}</b></div>)}</div>
        </div>
        <div><h3 ref={steps} tabIndex={-1}>{msg.steps}</h3><ol className="cooking-steps">{display.steps.map((step,i) => <li key={i}>{step}</li>)}</ol></div>
        {props.nutrition}
        <div className="button-row">{props.favorite}
          <button className="secondary" onClick={props.share}><Download size={16}/>{msg.saveRecipe}</button>
        </div>
      </>}

      {stage === "choose" && origin && <>
        <p className="swap-context">{slotLabel}<strong>{recipeDisplay(origin.recipe, locale).title}</strong></p>
        {props.fitness ? <p>{msg.fitnessSwap}</p> : <div className="swap-choices">
          <button className="secondary" onClick={() => {
            try { preview(props.recommend(origin)); } catch { setIssue(true); }
          }}><RefreshCw size={17}/>{msg.recommend}</button>
          <button className="secondary" onClick={() => go("search")}><BookOpen size={17}/>{msg.pick}</button>
        </div>}
      </>}

      {stage === "search" && <>
        <label className="keyword-field"><Search size={17}/><input type="search" aria-label={msg.searchSwap} placeholder={msg.searchRecipes} value={query} onChange={event => setQuery(event.target.value)}/></label>
        <div className="swap-library">{items.map(r => <button key={r.id} onClick={() => preview(r)}><span>{recipeDisplay(r, locale).title}</span><small>{msg.minutes(r.minutes)}</small></button>)}</div>
        {!items.length && <p>{msg.noMatch}</p>}
      </>}

      {stage === "assign" && (slots.length ? <label className="field">{msg.whichMeal}
        <select aria-label={msg.chooseMeal} value={targetId} onChange={e => { setTargetId(e.target.value); props.clearError(); }}>
          <option value="" disabled>{msg.selectMeal}</option>
          {slots.map(slot => <option key={slot.id} value={slot.id}>{dateLabel(props.start, slot.day, locale)} {mealLabel(slot.meal, locale)} · {recipeDisplay(slot.recipe, locale).title}</option>)}
        </select>
      </label> : <>
        <label className="field">{msg.mealDate}<input type="date" value={firstDate} onChange={e => setFirstDate(e.target.value)}/></label>
        <label className="field">{msg.meal}<select aria-label={msg.meal} value={firstMeal} onChange={e => setFirstMeal(e.target.value)}>{mealNames.map(meal => <option key={meal} value={meal}>{mealLabel(meal, locale)}</option>)}</select></label>
        <p>{display.title} · {msg.servings(people)}</p>
      </>)}

      {(stage === "review" || stage === "assign") && target && next && <>
        <p className="swap-context">{slotLabel}<span>{msg.oldRecipe(recipeDisplay(target.recipe, locale).title)}</span><strong>{msg.newRecipe(recipeDisplay(next, locale).title)}</strong></p>
        {same ? <p>{msg.sameRecipe}</p> : <ShoppingChanges before={target} after={next} people={people}/>}
      </>}
    </div>

    <footer className="meal-detail-actions">
      {(issue || props.error) && <p className="inline-error" role="alert">{issue ? msg.recommendFailed : props.error}</p>}
      {isFitLocked && <p className="fine-print">{origin ? msg.confirmFitnessProfile : msg.openFitnessMeal}</p>}
      {stage === "read" && <button className="primary full" disabled={busy || !ready || isFitLocked}
        onClick={() => go(origin ? "choose" : "assign")}>{origin ? msg.swapMeal : msg.assign}</button>}
      {stage === "choose" && props.fitness && origin && <button className="primary full" disabled={busy || isFitLocked}
        onClick={() => props.fitSwap(origin)}>{busy ? msg.calculating : msg.confirmFitnessSwap}</button>}
      {(stage === "review" || stage === "assign") && next && <button className="primary full"
        disabled={busy || !ready || same || (slots.length ? !target : !firstDate)}
        onClick={() => props.apply(next, target, slots.length ? undefined : {date: firstDate, meal: firstMeal})}>
        {busy ? msg.updating : slots.length ? msg.confirmSwap : msg.addThisMeal}
      </button>}
      {(stage === "choose" || stage === "search") && !props.fitness && <button className="secondary full" onClick={props.dismiss}>{msg.cancelSwap}</button>}
    </footer>
  </ShikeDialog>;
}
