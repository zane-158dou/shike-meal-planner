"use client";

import { useState } from "react";
import { Activity, ChevronDown, Sparkles, LoaderCircle } from "lucide-react";
import { buildFitnessPlan, type FitnessProfile, type FitnessPlan, type NutritionTarget } from "@/lib/fitness";
import type { Preferences } from "@/lib/meal-engine";

const weekdays = [{id:1,label:"一"},{id:2,label:"二"},{id:3,label:"三"},{id:4,label:"四"},{id:5,label:"五"},{id:6,label:"六"},{id:0,label:"日"}];
const mealNames = ["早餐","午餐","晚餐"];
type Props = { startDate: string; busy: boolean; generating: boolean; ready: boolean; available: boolean; error: string; onSettings: () => void; onGenerate: (preferences: Preferences, profile: FitnessProfile) => Promise<void> };

function Target({ target }: { target: NutritionTarget }) {
  return <span>{target.kcal} kcal · 蛋白质 {target.protein}g · 碳水 {target.carbs}g · 脂肪 {target.fat}g</span>;
}

export function FitnessPanel({startDate,busy,generating,ready,available,error,onSettings,onGenerate}: Props) {
  const [open,setOpen] = useState(false);
  const [age,setAge] = useState("");
  const [weight,setWeight] = useState("");
  const [height,setHeight] = useState("");
  const [sex,setSex] = useState<"male"|"female"|"">("");
  const [goal,setGoal] = useState<FitnessProfile["goal"]>("maintain");
  const [activity,setActivity] = useState<FitnessProfile["activity"]>("sedentary");
  const [trainingDays,setTrainingDays] = useState<number[]>([]);
  const [calories,setCalories] = useState("");
  const [periodSupport,setPeriodSupport] = useState(false);
  const [days,setDays] = useState(3);
  const [meals,setMeals] = useState<string[]>(mealNames);
  const [diet,setDiet] = useState("balanced");
  const [avoid,setAvoid] = useState("");
  const [minutes,setMinutes] = useState(30);
  const [budget,setBudget] = useState("0");
  const [confirmed,setConfirmed] = useState(false);
  const profile = {age:Number(age),heightCm:Number(height),weightKg:Number(weight),sex,goal,activity,trainingDays,
    trainingCalories:trainingDays.length ? Number(calories) : 0,startDate,periodSupport,confirmed};
  let plan: FitnessPlan | null = null;
  let validation = "";
  try { plan = buildFitnessPlan(profile, days, meals); }
  catch (e) { validation = (e as Error).message; }
  const exclusions = [...new Set(avoid.split(/[,，、;；\n]/).map(v=>v.trim()).filter(Boolean))];
  const badPreferences = exclusions.length > 20 || exclusions.some(v=>v.length>40) || !budget.trim() || !Number.isFinite(Number(budget)) || Number(budget)<0 || Number(budget)>10000;
  return <section className="fit-panel">
    <button type="button" className="fit-header" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      <span className="fit-icon"><Activity size={20}/></span><span className="fit-heading"><strong>食刻 Fit · 健身饮食规划</strong><span>训练日和休息日的餐食目标</span></span>
      <ChevronDown className={open?"fit-chevron fit-chevron-open":"fit-chevron"} size={20}/>
    </button>
    {open&&<div className="fit-body">
      <div className="fit-fields">
        <div className="field"><label htmlFor="fit-age">年龄（岁）</label><input id="fit-age" type="number" inputMode="numeric" min={19} max={78} value={age} placeholder="例如 25" onChange={e=>setAge(e.target.value)}/></div>
        <div className="field"><label htmlFor="fit-sex">生理性别（公式）</label><select id="fit-sex" value={sex} onChange={e=>setSex(e.target.value as typeof sex)}><option value="">请选择</option><option value="male">男性公式</option><option value="female">女性公式</option></select></div>
        <div className="field"><label htmlFor="fit-weight">体重（kg）</label><input id="fit-weight" type="number" inputMode="decimal" min={30} max={250} step=".1" value={weight} placeholder="例如 65" onChange={e=>setWeight(e.target.value)}/></div>
        <div className="field"><label htmlFor="fit-height">身高（cm）</label><input id="fit-height" type="number" inputMode="decimal" min={120} max={220} step=".1" value={height} placeholder="例如 170" onChange={e=>setHeight(e.target.value)}/></div>
        <div className="field"><label htmlFor="fit-goal">健身目标</label><select id="fit-goal" value={goal} onChange={e=>setGoal(e.target.value as typeof goal)}><option value="maintain">维持体重</option><option value="gain">增肌</option><option value="lose">温和减脂</option></select></div>
        <div className="field"><label htmlFor="fit-activity">非训练日常活动</label><select id="fit-activity" value={activity} onChange={e=>setActivity(e.target.value as typeof activity)}><option value="sedentary">久坐为主</option><option value="light">轻度走动</option><option value="active">较多走动</option></select></div>
      </div>
      <fieldset className="field"><legend>每周训练日 · {trainingDays.length} 次</legend><div className="fit-weekdays">{weekdays.map(d=><button key={d.id} type="button" aria-label={"周"+d.label} aria-pressed={trainingDays.includes(d.id)} className={trainingDays.includes(d.id)?"selected":""} onClick={()=>setTrainingDays(old=>old.includes(d.id)?old.filter(v=>v!==d.id):[...old,d.id])}>{d.label}</button>)}</div><small>以每个选中日一次训练估算；按实际星期生成计划。</small></fieldset>
      {trainingDays.length>0&&<div className="field"><label htmlFor="fit-calories">单次额外运动消耗（kcal）</label><input id="fit-calories" type="number" min={1} max={2000} inputMode="numeric" value={calories} placeholder="手表或训练设备记录的活动热量" onChange={e=>setCalories(e.target.value)}/><small>填活动热量，不填含静息消耗的总热量；不同训练日暂用同一估值。</small></div>}
      <div className="fit-fields">
        <div className="field"><label htmlFor="fit-days">规划天数</label><select id="fit-days" value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} 天</option>)}</select></div>
        <div className="field"><label htmlFor="fit-diet">饮食方式</label><select id="fit-diet" value={diet} onChange={e=>setDiet(e.target.value)}><option value="balanced">家常均衡</option><option value="protein">高蛋白</option><option value="vegetarian">蛋奶素</option></select></div>
        <div className="field"><label htmlFor="fit-minutes">每餐备餐时间</label><select id="fit-minutes" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}>{[15,30,45,60].map(n=><option key={n} value={n}>{n} 分钟以内</option>)}</select></div>
        <div className="field"><label htmlFor="fit-budget">预算参考（元）</label><input id="fit-budget" type="number" min={0} max={10000} value={budget} onChange={e=>setBudget(e.target.value)}/><small>0 表示不限制</small></div>
      </div>
      <fieldset className="field"><legend>安排餐次</legend><div className="meal-toggles">{mealNames.map(m=><button key={m} type="button" className={meals.includes(m)?"selected":""} aria-pressed={meals.includes(m)} onClick={()=>setMeals(old=>old.includes(m)?old.length>1?old.filter(v=>v!==m):old:[...old,m])}>{m}</button>)}</div><small>开始日期：{startDate || "正在准备"}；可在下方计划中更改。早餐、午餐、晚餐目标比例为 25%、35%、40%，只选一餐不会分配全天热量。</small></fieldset>
      <div className="field"><label htmlFor="fit-avoid">忌口或过敏食材（选填）</label><input id="fit-avoid" value={avoid} maxLength={300} onChange={e=>setAvoid(e.target.value)} placeholder="例如：花生、乳制品、海鲜"/><small>系统过滤已知食材名称，无法保证无交叉接触；严重过敏需自行核实包装及操作环境。</small></div>
      <label className="fit-check"><input type="checkbox" checked={periodSupport} onChange={e=>setPeriodSupport(e.target.checked)}/><span><b>经期饮食照顾（选填）</b><small>优先温和、易接受的均衡餐食及含铁食材；不自动改变热量或诊断症状。</small></span></label>
      <label className="fit-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span><b>我确认适用本功能</b><small>仅适合 19–78 岁健康成年人一般饮食规划，不适用于妊娠、哺乳、进食障碍或需要医疗营养管理的人群。估算不替代医生或注册营养师。</small></span></label>
      {plan&&<div className="fit-results" aria-live="polite">
        <div className="fit-metrics"><div><small>BMR / 静息能量估算</small><b>{plan.bmr}<em> kcal</em></b></div><div><small>周平均 TDEE 估算</small><b>{plan.averageTdee}<em> kcal</em></b></div></div>
        <div className="fit-targets"><div><b>休息日目标</b><Target target={plan.rest}/></div>{trainingDays.length>0&&<div><b>训练日目标</b><Target target={plan.training}/></div>}</div>
        <details className="fit-schedule"><summary>查看每日与餐次营养目标（{plan.days.length} 天）</summary>{plan.days.map(d=><div key={d.day} className="fit-day"><b>{d.date.slice(5)} · {d.training?"训练日":"休息日"}</b><Target target={d.target}/>{d.meals.map(m=><div key={m.meal}><small>{m.meal} · </small><Target target={m.target}/></div>)}</div>)}</details>
        <p className="fine-print">以上为规划目标，而非实际菜谱营养值。计算使用 Mifflin–St Jeor 静息能量公式、非训练活动系数和额外活动热量；个体需求会有差异。</p>
      </div>}
      {!plan&&confirmed&&<p className="inline-error" role="alert">{validation}</p>}
      {badPreferences&&<p className="inline-error" role="alert">请检查预算与忌口数量（最多 20 项，每项 40 字）。</p>}
      <p className="fine-print">生成时身体输入仅用于食刻服务端复算；外部模型只接收营养目标、选定餐次及饮食偏好。健身档案不写入本地存储或备份。生成结果会替换当前用餐计划，并同步采购清单。</p>
      <button type="button" className="primary full" disabled={busy||!ready||!plan||badPreferences} onClick={()=>{
        if (!available) { onSettings(); return; }
        void onGenerate({people:1,days,meals,diet,avoid:exclusions,maxMinutes:minutes,budget:Number(budget)},profile as FitnessProfile);
      }}>{generating?<LoaderCircle size={17} className="spin"/>:<Sparkles size={17}/>} {generating?"正在生成健身餐…":!available&&ready?"连接 AI 后生成":"AI 生成并替换当前计划"}</button>
      {error&&<p className="inline-error" role="alert">{error}</p>}
    </div>}
  </section>;
}
