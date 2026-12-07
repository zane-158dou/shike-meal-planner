"use client";

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FitnessPlan, NutritionTarget } from '@/lib/fitness';
import { useI18n } from '@/components/i18n-provider';
import { mealLabel } from '@/locales/recipes/messages';

const nutrients = ['kcal', 'protein', 'carbs', 'fat'] as const;
const messages = {
  'zh-CN': {
    nutrients: ['热量', '蛋白质', '碳水', '脂肪'], days: (n: number) => `共 ${n} 天`, dates: '选择营养目标日期',
    training: '训练日', rest: '休息日', totalLabel: (date: string) => `${date} 全天营养目标`,
    total: (training: boolean) => `${training ? '训练日' : '休息日'}全天目标`, distribution: '餐次分配',
    caption: (date: string) => `${date} 各餐营养规划目标`, meal: '餐次', planned: '已规划', unplanned: '未规划',
    notMeasured: '按全天目标分配，并非菜谱实测值。', estimate: '查看估算依据', bmr: '静息代谢（BMR）', tdee: '周均消耗（TDEE）',
    method: '用 Mifflin–St Jeor 公式估算静息代谢，再乘以日常活动系数。训练日另计当天记录的活动热量。早餐、午餐、晚餐分别按全天目标的 25%、35%、40% 分配，各项独立取整。',
    references: '每日参考目标', type: '类型', trainingAverage: '训练日均',
    privacy: '生成将替换当前菜单并同步采购。身体档案仅用于服务端复算；外部模型只接收营养目标、餐次和饮食偏好与限制。',
  },
  en: {
    nutrients: ['Energy', 'Protein', 'Carbs', 'Fat'], days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'} total`, dates: 'Choose a date for nutrition targets',
    training: 'Training day', rest: 'Rest day', totalLabel: (date: string) => `Full-day nutrition targets for ${date}`,
    total: (training: boolean) => training ? 'Full-day targets for a training day' : 'Full-day targets for a rest day', distribution: 'Targets by meal',
    caption: (date: string) => `Planned nutrition targets by meal for ${date}`, meal: 'Meal', planned: 'Planned', unplanned: 'Unplanned',
    notMeasured: 'Allocated from the full-day targets, not measured recipe values.', estimate: 'How these estimates were calculated', bmr: 'Basal metabolic rate (BMR)', tdee: 'Weekly average daily energy expenditure (TDEE)',
    method: 'We estimate resting metabolism with the Mifflin–St Jeor equation and multiply it by your daily activity factor. Recorded active calories are added on training days. Breakfast, lunch and dinner receive 25%, 35% and 40% of the full-day target, respectively. Each value is rounded separately.',
    references: 'Daily reference targets', type: 'Day type', trainingAverage: 'Training-day average',
    privacy: 'Generating a plan replaces the current menu and updates the shopping list. Your body profile is only used for recalculation on the server. The external model receives only nutrition targets, meal selections, and dietary preferences and restrictions.',
  },
};
function values(target: NutritionTarget) {
  return nutrients.map(key => <td key={key}>{target[key]}</td>);
}

export function FitnessTargetReview({plan, profileSummary, hasTraining}: {plan: FitnessPlan; profileSummary: string; hasTraining: boolean}) {
  const { locale } = useI18n();
  const msg = messages[locale];
  const columns = nutrients.map((key, i) => <th key={key} scope="col">{msg.nutrients[i]}<small>{key === 'kcal' ? 'kcal' : 'g'}</small></th>);
  const [index, select] = useState(0);
  const day = plan.days[index] ?? plan.days[0];
  const assigned = (key: keyof NutritionTarget) => day.meals.reduce((sum, m) => sum + m.target[key], 0);
  const remainder = Object.fromEntries(nutrients.map(key => [key, Math.max(0, day.target[key] - assigned(key))])) as NutritionTarget;
  return <div className="target-review" data-tour="nutrition-targets">
    <p className="target-profile">{profileSummary} · {msg.days(plan.days.length)}</p>
    <div className="target-dates" role="group" aria-label={msg.dates}>
      {plan.days.map((d, i) => <button type="button" key={d.date} aria-pressed={d.date === day.date} onClick={() => select(i)}>
        <time dateTime={d.date}>{d.date.slice(5).replace('-', '/')}</time><span>{d.training ? msg.training : msg.rest}</span>
      </button>)}
    </div>
    <div className="target-spread">
      <section className="target-total" aria-label={msg.totalLabel(day.date)}>
        <h3>{msg.total(day.training)}</h3>
        <p className="target-energy">{day.target.kcal.toLocaleString(locale)} <span>kcal</span></p>
        <dl>{nutrients.slice(1).map((key, i) => <div key={key}><dt>{msg.nutrients[i + 1]}</dt><dd>{day.target[key]} <span>g</span></dd></div>)}</dl>
      </section>
      <section className="target-meals">
        <h3>{msg.distribution}</h3><table><caption className="visually-hidden">{msg.caption(day.date)}</caption>
          <thead><tr><th scope="col">{msg.meal}</th>{columns}</tr></thead>
          <tbody>{day.meals.map(m => <tr key={m.meal}><th scope="row">{mealLabel(m.meal, locale)}</th>{values(m.target)}</tr>)}</tbody>
          {day.meals.length < 3 && <tfoot><tr><th scope="row">{msg.planned}</th>{nutrients.map(key => <td key={key}>{assigned(key)}</td>)}</tr><tr><th scope="row">{msg.unplanned}</th>{values(remainder)}</tr></tfoot>}
        </table><p>{msg.notMeasured}</p>
      </section>
    </div>
    <details className="target-basis"><summary>{msg.estimate}<ChevronDown aria-hidden="true" size={18}/></summary>
      <dl><div><dt>{msg.bmr}</dt><dd>{plan.bmr} kcal</dd></div><div><dt>{msg.tdee}</dt><dd>{plan.averageTdee} kcal</dd></div></dl>
      <p>{msg.method}</p>
      <table><caption>{msg.references}</caption><thead><tr><th scope="col">{msg.type}</th>{columns}</tr></thead><tbody><tr><th scope="row">{msg.rest}</th>{values(plan.rest)}</tr>{hasTraining && <tr><th scope="row">{msg.trainingAverage}</th>{values(plan.training)}</tr>}</tbody></table>
    </details>
    <p className="fine-print">{msg.privacy}</p>
  </div>;
}
