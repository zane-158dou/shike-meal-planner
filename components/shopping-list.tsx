"use client";

import { useState, type ReactNode } from "react";
import { CheckCheck, Copy, Download, Info, MapPin, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { CATEGORIES, formatQuantity, type ShoppingItem } from "@/lib/meal-engine";

type Props = {
  items: (ShoppingItem & {sourceIds: string[]})[];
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
    { name: "需重新确认", items: reconfirm },
    ...CATEGORIES.map(name => ({ name, items: filtered.filter(item =>
      item.category === name && (purchased || review[item.id] === undefined)) })),
  ];

  return <>
    <header className="page-heading shopping-heading">
      <div><h1>采购清单</h1><p>{props.subtitle}</p></div>
      <button className="secondary" aria-expanded={more} aria-controls="shopping-more" onClick={() => setMore(!more)}>
        <MoreHorizontal size={18} aria-hidden="true"/>更多
      </button>
    </header>
    {more && <div className="shopping-more" id="shopping-more">
      <button className="subtle" onClick={props.onCopy}><Copy size={16}/>复制清单</button>
      <button className="subtle" onClick={props.onDownload}><Download size={16}/>下载</button>
      {bought > 0 && <button className="subtle" onClick={() => { props.onReset(); setPurchased(false); }}>重置勾选</button>}
      {props.onUndo && <button className="subtle" onClick={props.onUndo}>撤销重置</button>}
    </div>}
    <div className="shopping-layout">
      <div className="shopping-list">
        <div className="shopping-summary" aria-label="采购进度">
          <div className="progress-info"><strong>{pending} 项待买</strong><span>已买 {bought} / {items.length} 项</span></div>
          <progress value={bought} max={items.length || 1} aria-label="已采购食材"/>
        </div>
        <div className="shopping-toolbar">
          <div className="shopping-segments" role="group" aria-label="食材状态">
            <button aria-pressed={!purchased} onClick={() => setPurchased(false)}>待买</button>
            <button aria-pressed={purchased} onClick={() => setPurchased(true)}>已买</button>
          </div>
          <button className="subtle" aria-expanded={adding} onClick={() => props.setAddDraft(adding ? null : "")}>
            {adding ? <X size={16}/> : <Plus size={16}/>}{adding ? "收起" : "添加食材"}
          </button>
        </div>
        {adding && <form className="add-item-form" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          if (props.onAdd(String(data.get("name") ?? ""), Number(data.get("quantity")), String(data.get("unit") ?? ""))) {
            props.setAddDraft(null);
            setPurchased(false);
          }
        }}>
          <label>食材<input name="name" defaultValue={props.addDraft ?? ""} placeholder="例如：苹果" required maxLength={50}/></label>
          <label>数量<input name="quantity" type="number" defaultValue="1" min="0.01" step="any" required/></label>
          <label>单位<input name="unit" defaultValue="份" maxLength={10}/></label>
          <button className="primary" type="submit">添加</button>
        </form>}
        {props.notice && <p className="purchase-notice">{props.notice}</p>}
        {groups.filter(group => group.items.length).map(group => <section className="ingredient-group" key={group.name}>
          <h2>{group.name}<small>{group.items.length} 项</small></h2>
          {group.items.map(item => {
            const extraSources = item.sourceIds.filter(id => props.extraIds.has(id));
            return <div className={purchased ? "ingredient-row done" : "ingredient-row"} key={item.id}>
              <label><input type="checkbox" checked={purchased} onChange={() => props.onToggle(item.sourceIds)} aria-label={"已买到" + item.name}/>
                <span className="ingredient-copy"><b>{item.name}</b>
                  {!purchased && review[item.id] !== undefined && <small>原计划用量 {formatQuantity(review[item.id], item.unit)}</small>}
                </span>
                <strong>{formatQuantity(item.quantity, item.unit)}</strong>
              </label>
              {extraSources.length > 0 && <button className="icon-button row-tool" aria-label={"删除自定义食材" + item.name} title="移除此行的额外采购量" onClick={() => props.onDelete(extraSources)}><Trash2 size={16}/></button>}
              <button className="icon-button row-tool" aria-label={`查看${item.name}用于哪些菜`} aria-expanded={source === item.id}
                    onClick={() => setSource(source === item.id ? null : item.id)}><Info size={16}/></button>
              {source === item.id && <p className="row-source">用于 {item.recipes.join("、")}</p>}
            </div>;
          })}
        </section>)}
        {!filtered.length && <div className="all-done"><CheckCheck size={22}/>
          <h3>{purchased ? "还没有已买食材" : items.length ? "食材买齐了，回家开饭吧。" : "这份计划暂时没有待采购的食材。"}</h3>
          <button className="subtle" onClick={purchased ? () => setPurchased(false) : props.onPlan}>{purchased ? "查看待买食材" : "回到用餐计划"}</button>
        </div>}
      </div>
      <aside className="shopping-destinations">
        <button className="secondary" onClick={props.onShop}><MapPin size={17}/>{props.shopLabel}</button>
        {props.pricePanel}
      </aside>
    </div>
  </>;
}
