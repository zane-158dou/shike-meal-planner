"use client";

import { useState, type ReactNode } from "react";
import { CheckCheck, Copy, Download, Info, MapPin, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { CATEGORIES, formatQuantity, type MealSlot, type ShoppingItem } from "@/lib/meal-engine";
import { ingredientDisplay } from "@/lib/ingredient-i18n";
import { recipeDisplay } from "@/lib/recipe-catalog-i18n";
import { useI18n } from "@/components/i18n-provider";
import { categoryLabel, groceryMessages } from "@/locales/grocery/messages";

type Props = {
  items: (ShoppingItem & {sourceIds: string[]})[];
  slots?: readonly MealSlot[];
  extraIds: Set<string>;
  checked: Set<string>;
  review: Record<string, number>;
  notice: string;
  addDraft: string | null;
  setAddDraft: (value: string | null) => void;
  subtitle: string;
  shopLabel: string;
  pricePanel: ReactNode;
  onShop: () => void;
  onPlan: () => void;
  onToggle: (ids: string[]) => void;
  onAdd: (name: string, quantity: number, unit: string) => boolean;
  onDelete: (ids: string[]) => void;
  onCopy: () => void;
  onDownload: () => void;
  onReset: () => void;
  onUndo?: () => void;
};

export function ShoppingList(props: Props) {
  const { locale } = useI18n();
  const msg = groceryMessages[locale];
  const { items, checked, review } = props;
  const [purchased, setPurchased] = useState(false);
  const [more, setMore] = useState(false);
  const adding = props.addDraft !== null;
  const [source, setSource] = useState<string | null>(null);
  const bought = items.filter(item => checked.has(item.id)).length;
  const pending = items.length - bought;
  const filtered = items.filter(item => checked.has(item.id) === purchased);
  const reconfirm = filtered.filter(item => !purchased && review[item.id] !== undefined);
  const groups = [
    { id: "reconfirm", label: msg.reconfirm, items: reconfirm },
    ...CATEGORIES.map(id => ({ id, label: categoryLabel(id, locale), items: filtered.filter(item =>
      item.category === id && (purchased || review[item.id] === undefined)) })),
  ];
  // Aggregation only retains raw source titles. If a title is ambiguous, leave it unchanged.
  const sourceTitles = new Map<string, string>();
  if (source !== null) for (const {recipe} of props.slots ?? []) {
    const title = recipeDisplay(recipe, locale).title;
    const previous = sourceTitles.get(recipe.title);
    sourceTitles.set(recipe.title, previous === undefined || previous === title ? title : recipe.title);
  }

  return <>
    <header className="page-heading shopping-heading" data-tour="shopping-list">
      <div><h1>{msg.title}</h1><p>{props.subtitle}</p></div>
      <button className="secondary" aria-expanded={more} aria-controls="shopping-more" onClick={() => setMore(!more)}>
        <MoreHorizontal size={18} aria-hidden="true"/>{msg.more}
      </button>
    </header>
    {more && <div className="shopping-more" id="shopping-more">
      <button className="subtle" onClick={props.onCopy}><Copy size={16}/>{msg.copy}</button>
      <button className="subtle" onClick={props.onDownload}><Download size={16}/>{msg.download}</button>
      {bought > 0 && <button className="subtle" onClick={() => { props.onReset(); setPurchased(false); }}>{msg.reset}</button>}
      {props.onUndo && <button className="subtle" onClick={props.onUndo}>{msg.undo}</button>}
    </div>}
    <div className="shopping-layout">
      <div className="shopping-list">
        <div className="shopping-summary" aria-label={msg.progress}>
          <div className="progress-info"><strong>{msg.pendingCount(pending)}</strong><span>{msg.boughtCount(bought, items.length)}</span></div>
          <progress value={bought} max={items.length || 1} aria-label={msg.purchasedItems}/>
        </div>
        <div className="shopping-toolbar">
          <div className="shopping-segments" role="group" aria-label={msg.itemStatus}>
            <button aria-pressed={!purchased} onClick={() => setPurchased(false)}>{msg.pending}</button>
            <button aria-pressed={purchased} onClick={() => setPurchased(true)}>{msg.purchased}</button>
          </div>
          <button className="subtle" aria-expanded={adding} onClick={() => props.setAddDraft(adding ? null : "")}>
            {adding ? <X size={16}/> : <Plus size={16}/>}{adding ? msg.collapse : msg.addItem}
          </button>
        </div>
        {adding && <form className="add-item-form" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          if (props.onAdd(String(data.get("name") ?? ""), Number(data.get("quantity")), String(data.get("unit") ?? "").trim() || "份")) {
            props.setAddDraft(null);
            setPurchased(false);
          }
        }}>
          <label>{msg.ingredient}<input name="name" defaultValue={props.addDraft ?? ""} placeholder={msg.example} required maxLength={50}/></label>
          <label>{msg.quantity}<input name="quantity" type="number" defaultValue="1" min="0.01" step="any" required/></label>
          <label>{msg.unit}<input name="unit" placeholder={msg.defaultUnit} maxLength={10}/></label>
          <button className="primary" type="submit">{msg.add}</button>
        </form>}
        {props.notice && <p className="purchase-notice">{props.notice}</p>}
        {groups.filter(group => group.items.length).map(group => <section className="ingredient-group" key={group.id}>
          <h2>{group.label}<small>{msg.itemCount(group.items.length)}</small></h2>
          {group.items.map(item => {
            const extraSources = item.sourceIds.filter(id => props.extraIds.has(id));
            const name = ingredientDisplay(item.name, locale);
            return <div className={purchased ? "ingredient-row done" : "ingredient-row"} key={item.id}>
              <label><input type="checkbox" checked={purchased} onChange={() => props.onToggle(item.sourceIds)} aria-label={msg.purchasedItem(name)}/>
                <span className="ingredient-copy"><b>{name}</b>
                  {!purchased && review[item.id] !== undefined && <small>{msg.previousQuantity(formatQuantity(review[item.id], item.unit, locale))}</small>}
                </span>
                <strong>{formatQuantity(item.quantity, item.unit, locale)}</strong>
              </label>
              {extraSources.length > 0 && <button className="icon-button row-tool" aria-label={msg.removeItem(name)} title={msg.removeExtraQuantity} onClick={() => props.onDelete(extraSources)}><Trash2 size={16}/></button>}
              <button className="icon-button row-tool" aria-label={msg.sources(name)} aria-expanded={source === item.id}
                    onClick={() => setSource(source === item.id ? null : item.id)}><Info size={16}/></button>
              {source === item.id && <p className="row-source">{msg.usedIn(item.recipes.map(name => extraSources.length && name === groceryMessages['zh-CN'].customSource ? msg.customSource : sourceTitles.get(name) ?? name))}</p>}
            </div>;
          })}
        </section>)}
        {!filtered.length && <div className="all-done"><CheckCheck size={22}/>
          <h3>{purchased ? msg.noPurchased : items.length ? msg.allDone : msg.noItems}</h3>
          <button className="subtle" onClick={purchased ? () => setPurchased(false) : props.onPlan}>{purchased ? msg.viewPending : msg.backToPlan}</button>
        </div>}
      </div>
      <aside className="shopping-destinations">
        <button className="secondary" onClick={props.onShop}><MapPin size={17}/>{props.shopLabel}</button>
        {props.pricePanel}
      </aside>
    </div>
  </>;
}
