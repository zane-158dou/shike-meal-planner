"use client";

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FitnessPlan, NutritionTarget } from '@/lib/fitness';

const nutrients = [['kcal', '热量'], ['protein', '蛋白质'], ['carbs', '碳水'], ['fat', '脂肪']] as const;
function values(target: NutritionTarget) {
  return nutrients.map(([key]) => <td key={key}>{target[key]}</td>);
}
const columns = nutrients.map(([key, name]) => <th key={key} scope="col">{name}<small>{key === 'kcal' ? 'kcal' : 'g'}</small></th>);

export function FitnessTargetReview({plan, profileSummary, hasTraining}: {plan: FitnessPlan; profileSummary: string; hasTraining: boolean}) {
  const [index, select] = useState(0);
  const day = plan.days[index] ?? plan.days[0];
  const assigned = (key: keyof NutritionTarget) => day.meals.reduce((sum, m) => sum + m.target[key], 0);
  const remainder = Object.fromEntries(nutrients.map(([key]) => [key, Math.max(0, day.target[key] - assigned(key))])) as NutritionTarget;
  return <div className="target-review">
    <p className="target-profile">{profileSummary} · 共 {plan.days.length} 天</p>
    <div className="target-dates" role="group" aria-label="选择营养目标日期">
      {plan.days.map((d, i) => <button type="button" key={d.date} aria-pressed={d.date === day.date} onClick={() => select(i)}>
        <time dateTime={d.date}>{d.date.slice(5).replace('-', '/')}</time><span>{d.training ? '训练日' : '休息日'}</span>
      </button>)}
    </div>
    <div className="target-spread">
      <section className="target-total" aria-label={`${day.date} 全天营养目标`}>
        <h3>{day.training ? '训练日' : '休息日'}全天目标</h3>
        <p className="target-energy">{day.target.kcal.toLocaleString('zh-CN')} <span>kcal</span></p>
        <dl>{nutrients.slice(1).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{day.target[key]} <span>g</span></dd></div>)}</dl>
      </section>
      <section className="target-meals">
        <h3>餐次分配</h3><table><caption className="visually-hidden">{day.date} 各餐营养规划目标</caption>
          <thead><tr><th scope="col">餐次</th>{columns}</tr></thead>
          <tbody>{day.meals.map(m => <tr key={m.meal}><th scope="row">{m.meal}</th>{values(m.target)}</tr>)}</tbody>
          {day.meals.length < 3 && <tfoot><tr><th scope="row">已规划</th>{nutrients.map(([key]) => <td key={key}>{assigned(key)}</td>)}</tr><tr><th scope="row">未规划</th>{values(remainder)}</tr></tfoot>}
        </table><p>按全天目标分配，并非菜谱实测值。</p>
      </section>
    </div>
    <details className="target-basis"><summary>查看估算依据<ChevronDown aria-hidden="true" size={18}/></summary>
      <dl><div><dt>静息代谢（BMR）</dt><dd>{plan.bmr} kcal</dd></div><div><dt>周均消耗（TDEE）</dt><dd>{plan.averageTdee} kcal</dd></div></dl>
      <p>用 Mifflin–St Jeor 公式估算静息代谢，再乘以日常活动系数。训练日另计当天记录的活动热量。早餐、午餐、晚餐分别按全天目标的 25%、35%、40% 分配，各项独立取整。</p>
      <table><caption>每日参考目标</caption><thead><tr><th scope="col">类型</th>{columns}</tr></thead><tbody><tr><th scope="row">休息日</th>{values(plan.rest)}</tr>{hasTraining && <tr><th scope="row">训练日均</th>{values(plan.training)}</tr>}</tbody></table>
    </details>
    <p className="fine-print">生成将替换当前菜单并同步采购。身体档案仅用于服务端复算；外部模型只接收营养目标、餐次和饮食偏好与限制。</p>
  </div>;
}
