"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BookOpen, Clock3, Download, RefreshCw, Search, ShoppingBasket, Users, X } from "lucide-react";
import { aggregateIngredients, formatQuantity, type MealSlot, type Recipe } from "@/lib/meal-engine";
import { dateLabel } from "@/lib/menu-calendar";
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
  const oldItems = aggregateIngredients([before], people);
  const newItems = aggregateIngredients([{...before, recipe: after}], people);
  const oldById = new Map(oldItems.map(i => [i.id, i]));
  const newById = new Map(newItems.map(i => [i.id, i]));
  const changes = [...newItems.filter(i => oldById.get(i.id)?.quantity !== i.quantity), ...oldItems.filter(i => !newById.has(i.id))];
  return <details className="swap-changes">
    <summary><ShoppingBasket size={16}/>本餐用料变化 · {changes.length} 项</summary>
    {changes.map(item => <div key={item.id}><span>{item.name}</span><span>{formatQuantity(oldById.get(item.id)?.quantity ?? 0, item.unit)} → {formatQuantity(newById.get(item.id)?.quantity ?? 0, item.unit)}</span></div>)}
  </details>;
}

export function MealDetail(props: Props) {
  const { recipe, origin, people, slots, busy, ready } = props;
  const [stage, setStage] = useState<Stage>(props.initialSwap ? "choose" : "read");
  const [candidate, setCandidate] = useState<Recipe | null>(null);
  const [targetId, setTargetId] = useState("");
  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState("");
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
    read: recipe.title, choose: "替换这餐", search: "从食谱库挑", review: "确认换菜", assign: "加入计划",
  };

  function go(to: Stage) {
    setIssue("");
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

  const slotLabel = target ? `${dateLabel(props.start, target.day)} ${target.meal}` : "";
  const items = stage === "search" ? props.library.filter(r => r.id !== origin?.recipe.id &&
    [r.title, ...r.ingredients.map(i => i.name)].join(" ").includes(query.trim())) : [];

  return <ShikeDialog titleId="recipe-detail-title" className="recipe-modal meal-detail" onDismiss={() => { if (!busy) props.dismiss(); }}>
    <header className="modal-heading">
      {stage !== "read" && <button className="icon-button" aria-label="返回" disabled={busy} onClick={back}><ArrowLeft size={20}/></button>}
      <h2 id="recipe-detail-title" ref={headingRef} tabIndex={-1}>{titles[stage]}</h2>
      <button className="icon-button" aria-label="关闭食谱详情" disabled={busy} onClick={props.dismiss}><X size={21}/></button>
    </header>

    <div ref={body} className="detail-content meal-detail-scroll">
      {stage === "read" && <>
        <div className="detail-meta"><span><Clock3 size={16}/>{recipe.minutes} 分钟</span>
          <span><Users size={16}/>{origin ? `本餐 ${people} 人份` : `${recipe.servings} 人份`}</span>
          {recipe.tags.slice(0, 2).map(tag => <span key={tag}>{tag}</span>)}
        </div>
        {recipe.description && <p>{recipe.description}</p>}
        <nav className="detail-jumps" aria-label="食谱章节">
          <button onClick={() => ingredients.current?.focus()}>看食材</button>
          <button onClick={() => steps.current?.focus()}>看做法</button>
        </nav>
        <div>
          <h3 ref={ingredients} tabIndex={-1}>食材</h3>
          {origin && recipe.servings !== people && <p className="fine-print">原食谱 {recipe.servings} 人份，以下已按本餐人数换算。</p>}
          <div className="detail-ingredients">{recipe.ingredients.map((i,k) => <div key={k}><span>{i.name}</span><b>{formatQuantity(i.quantity * portion / recipe.servings, i.unit)}</b></div>)}</div>
        </div>
        <div><h3 ref={steps} tabIndex={-1}>做法</h3><ol className="cooking-steps">{recipe.steps.map((step,i) => <li key={i}>{step}</li>)}</ol></div>
        {props.nutrition}
        <div className="button-row">{props.favorite}
          <button className="secondary" onClick={props.share}><Download size={16}/>保存与分享食谱</button>
        </div>
      </>}

      {stage === "choose" && origin && <>
        <p className="swap-context">{slotLabel}<strong>{origin.recipe.title}</strong></p>
        {props.fitness ? <p>换菜后会按此餐的营养目标重新核算食材份量。</p> : <div className="swap-choices">
          <button className="secondary" onClick={() => {
            try { preview(props.recommend(origin)); } catch (e) { setIssue((e as Error).message); }
          }}><RefreshCw size={17}/>给我推荐</button>
          <button className="secondary" onClick={() => go("search")}><BookOpen size={17}/>从食谱库挑</button>
        </div>}
      </>}

      {stage === "search" && <>
        <label className="keyword-field"><Search size={17}/><input type="search" aria-label="搜索替换食谱" placeholder="搜索菜名或食材" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <div className="swap-library">{items.map(r => <button key={r.id} onClick={() => preview(r)}><span>{r.title}</span><small>{r.minutes} 分钟</small></button>)}</div>
        {!items.length && <p>没有找到符合当前条件的食谱。</p>}
      </>}

      {stage === "assign" && (slots.length ? <label className="field">要替换哪一餐？
        <select aria-label="选择要替换的餐次" value={targetId} onChange={e => { setTargetId(e.target.value); props.clearError(); }}>
          <option value="" disabled>请选择餐次</option>
          {slots.map(slot => <option key={slot.id} value={slot.id}>{dateLabel(props.start,slot.day)} {slot.meal} · {slot.recipe.title}</option>)}
        </select>
      </label> : <>
        <label className="field">用餐日期<input type="date" value={firstDate} onChange={e => setFirstDate(e.target.value)}/></label>
        <label className="field">餐次<select aria-label="餐次" value={firstMeal} onChange={e => setFirstMeal(e.target.value)}>{["早餐","午餐","晚餐"].map(meal => <option key={meal}>{meal}</option>)}</select></label>
        <p>{recipe.title} · {people} 人份</p>
      </>)}

      {(stage === "review" || stage === "assign") && target && next && <>
        <p className="swap-context">{slotLabel}<span>原菜 · {target.recipe.title}</span><strong>换为 · {next.title}</strong></p>
        {same ? <p>该餐次已使用这道菜。</p> : <ShoppingChanges before={target} after={next} people={people}/>}
      </>}
    </div>

    <footer className="meal-detail-actions">
      {(issue || props.error) && <p className="inline-error" role="alert">{issue || props.error}</p>}
      {isFitLocked && <p className="fine-print">{origin ? "请先确认健身档案，再重新核算这餐。" : "请从健身餐单打开要换的那一餐。"}</p>}
      {stage === "read" && <button className="primary full" disabled={busy || !ready || isFitLocked}
        onClick={() => go(origin ? "choose" : "assign")}>{origin ? "替换这餐" : "加入计划"}</button>}
      {stage === "choose" && props.fitness && origin && <button className="primary full" disabled={busy || isFitLocked}
        onClick={() => props.fitSwap(origin)}>{busy ? "正在核算…" : "确认换餐并核算"}</button>}
      {(stage === "review" || stage === "assign") && next && <button className="primary full"
        disabled={busy || !ready || same || (slots.length ? !target : !firstDate)}
        onClick={() => props.apply(next, target, slots.length ? undefined : {date: firstDate, meal: firstMeal})}>
        {busy ? "正在更新…" : slots.length ? "确认替换" : "加入这餐"}
      </button>}
      {(stage === "choose" || stage === "search") && !props.fitness && <button className="secondary full" onClick={props.dismiss}>取消换菜</button>}
    </footer>
  </ShikeDialog>;
}
