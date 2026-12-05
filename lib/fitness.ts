/**
 * Deterministic, general-wellness planning estimates for healthy adults.
 * REE (often labelled BMR): Mifflin et al., 1990, PMID 2305711.
 * Protein reference: ISSN position stand, PMID 28642676.
 * Activity multipliers, goal adjustments and meal shares are product heuristics,
 * not clinical prescriptions. Training calories must be incremental active kcal.
 */
import { sports, intensities, estimateActiveKcal, type Sport, type Intensity } from './exercise-energy.ts';
export { sports };
export type TrainingSession = { weekday:number; sport:Sport; minutes:number; mode?:'auto'|'manual'; intensity?:Intensity; manualKcal?:number; activeKcal?:number };
export type FitnessProfile = {
  age: number; heightCm: number; weightKg: number;
  sex: "male" | "female";
  activity: "sedentary" | "light" | "active";
  goal: "maintain" | "gain" | "lose" | "recovery";
  sessions?: TrainingSession[];
  allergies?: string[]; exclusions?: string[]; dietaryPattern?: "omnivore" | "vegetarian" | "vegan" | "halal"; lactoseFree?: boolean;
  trainingDays: number[]; // JS weekday: 0 = Sunday, 1 = Monday
  trainingCalories: number;
  startDate: string; // local calendar date, YYYY-MM-DD
  periodSupport: boolean;
  confirmed: boolean;
};
export type NutritionTarget = { kcal: number; protein: number; carbs: number; fat: number };
export type FitnessPlan = {
  bmr: number; averageTdee: number; restTdee: number; trainingTdee: number;
  rest: NutritionTarget; training: NutritionTarget;
  days: { day: number; date: string; training: boolean; target: NutritionTarget; meals: { meal: string; target: NutritionTarget }[] }[];
  periodSupport: boolean;
};
const ACTIVITY = { sedentary: 1.2, light: 1.35, active: 1.5 } as const;
const MEAL_SHARE: Record<string, number> = { "早餐": .25, "午餐": .35, "晚餐": .40 };
const numberIn = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const integerIn = (v: unknown, min: number, max: number): v is number => numberIn(v, min, max) && Number.isInteger(v);

function dateFrom(value: unknown): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("请选择有效的计划开始日期。");
  const date = new Date(value + "T12:00:00Z");
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new Error("请选择有效的计划开始日期。");
  return date;
}

export function validateFitnessProfile(raw: unknown): FitnessProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("请填写健身档案。");
  const p = raw as Record<string, unknown>;
  if (p.confirmed !== true) throw new Error("请先确认适用人群和营养估算说明。");
  if (!integerIn(p.age, 19, 78) || !numberIn(p.heightCm, 120, 220) || !numberIn(p.weightKg, 30, 250))
    throw new Error("请输入有效的成年年龄（19–78 岁）、身高（120–220 cm）及体重（30–250 kg）。");
  if (p.sex !== "male" && p.sex !== "female") throw new Error("请选择代谢公式所需的生理性别。");
  if (p.activity !== "sedentary" && p.activity !== "light" && p.activity !== "active") throw new Error("请选择非训练日常活动水平。");
  if (p.goal !== "maintain" && p.goal !== "gain" && p.goal !== "lose" && p.goal !== "recovery") throw new Error("请选择健身目标。");
  if (!Array.isArray(p.trainingDays) || p.trainingDays.length > 7 || p.trainingDays.some(d => !integerIn(d, 0, 6)) || new Set(p.trainingDays).size !== p.trainingDays.length)
    throw new Error("训练日必须是互不重复的周一至周日。");
  const trainingDays = p.trainingDays, weightKg = p.weightKg;
  let sessions:TrainingSession[]|undefined;
  if (p.sessions !== undefined) {
    if (!Array.isArray(p.sessions) || p.sessions.length !== trainingDays.length || new Set(p.sessions.map(s=>s?.weekday)).size !== p.sessions.length) throw new Error('每个训练日须有且仅有一次训练记录。');
    sessions = p.sessions.map(s=>{
      if (!s || !trainingDays.includes(s.weekday) || typeof s.sport !== 'string' || !Object.hasOwn(sports,s.sport) || !integerIn(s.minutes,1,480)) throw new Error('请核对训练日、运动类型和时长（1–480 分钟）。');
      const base = {weekday:s.weekday, sport:s.sport as Sport, minutes:s.minutes};
      if (s.mode === undefined && s.activeKcal !== undefined && s.intensity === undefined && s.manualKcal === undefined && s.estimatedKcal === undefined) {
        if (!numberIn(s.activeKcal,1,2000)) throw new Error('训练额外活动热量须为 1–2000 kcal。');
        return {...base,activeKcal:s.activeKcal}; // legacy device record
      }
      const mode = s.mode === undefined ? 'auto' : s.mode, intensity = s.intensity === undefined ? 'medium' : s.intensity;
      if ((mode !== 'auto' && mode !== 'manual') || typeof intensity !== 'string' || !Object.hasOwn(intensities,intensity)) throw new Error('请选择有效的消耗模式和强度。');
      const activeKcal = mode === 'auto' ? estimateActiveKcal(weightKg,s.minutes,base.sport,intensity as Intensity) : s.manualKcal;
      if (!numberIn(activeKcal,1,2000)) throw new Error('本次额外活动热量须为 1–2000 kcal。请核对时长与强度，或填写设备记录的活动热量。');
      return {...base,mode,intensity:intensity as Intensity,activeKcal,...(mode==='manual'?{manualKcal:activeKcal}:{})};
    });
  }
  const uniform = p.trainingCalories === undefined && (sessions || !trainingDays.length) ? 0 : p.trainingCalories;
  if (!numberIn(uniform, !sessions && trainingDays.length ? 1 : 0, 2000))
    throw new Error("有训练安排时，请输入每次训练额外消耗的有效热量（1–2000 kcal）。");
  if (p.goal === "lose" && p.weightKg / ((p.heightCm / 100) ** 2) < 18.5)
    throw new Error("目前体重偏低，不提供减脂热量方案。建议选择维持或咨询营养专业人员。");
  dateFrom(p.startDate);
  if (typeof p.periodSupport !== "boolean") throw new Error("请选择是否需要额外饮食照顾。");
  return {
    age: p.age, heightCm: p.heightCm, weightKg: p.weightKg,
    sex: p.sex, activity: p.activity, goal: p.goal,
    trainingDays: [...trainingDays] as number[], trainingCalories: trainingDays.length ? uniform : 0,
    ...(sessions ? {sessions} : {}),
    startDate: p.startDate as string, periodSupport: p.periodSupport, confirmed: true,
  };
}

export function buildFitnessPlan(raw: unknown, days: number, meals: string[]): FitnessPlan {
  const p = validateFitnessProfile(raw);
  if (!integerIn(days, 1, 7) || !Array.isArray(meals) || !meals.length || meals.length > 3 ||
      meals.some(m => !Object.hasOwn(MEAL_SHARE, m)) || new Set(meals).size !== meals.length)
    throw new Error("请选择 1–7 天且互不重复的早餐、午餐或晚餐。");
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === "male" ? 5 : -161);
  if (bmr < 800) throw new Error("当前身体数据超出本功能的实用估算范围，请咨询专业人员。");
  const restTdee = bmr * ACTIVITY[p.activity];
  const activeFor = (weekday: number) => p.sessions?.find(s=>s.weekday===weekday)?.activeKcal ?? p.trainingCalories;
  const weekly = p.trainingDays.reduce((n,day)=>n+activeFor(day),0);
  const trainingTdee = restTdee + (p.trainingDays.length ? weekly/p.trainingDays.length : 0);
  const averageTdee = restTdee + weekly / 7;
  const proteinPerKg = p.trainingDays.length ? (["maintain","recovery"].includes(p.goal) ? 1.6 : 1.8) : 1.4;
  const targetFor = (tdee: number): NutritionTarget => {
    const adjustment = p.goal === "lose" ? -Math.min(300, tdee * .10) : p.goal === "gain" ? Math.min(200, tdee * .08) : 0;
    // Conservative product guard, not a guarantee of adequate energy availability.
    const kcal = Math.round(Math.max(bmr, tdee + adjustment));
    const protein = Math.round(p.weightKg * proteinPerKg);
    const fat = Math.round(kcal * .28 / 9);
    const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
    if (carbs <= 0 || protein * 4 > kcal * .35) throw new Error("身体数据与营养目标不适合当前通用估算方法，请咨询营养专业人员。");
    return { kcal, protein, carbs, fat };
  };
  const rest = targetFor(restTdee), training = targetFor(trainingTdee);
  const portion = (target: NutritionTarget, share: number): NutritionTarget => ({
    kcal: Math.round(target.kcal * share),
    protein: Math.round(target.protein * share),
    carbs: Math.round(target.carbs * share),
    fat: Math.round(target.fat * share),
  });
  const start = dateFrom(p.startDate);
  return {
    bmr: Math.round(bmr), averageTdee: Math.round(averageTdee), restTdee: Math.round(restTdee), trainingTdee: Math.round(trainingTdee),
    rest, training, periodSupport: p.periodSupport,
    days: Array.from({ length: days }, (_, day) => {
      const date = new Date(start.valueOf());
      date.setUTCDate(date.getUTCDate() + day);
      const isTraining = p.trainingDays.includes(date.getUTCDay());
      const target = isTraining ? targetFor(restTdee + activeFor(date.getUTCDay())) : rest;
      return { day, date: date.toISOString().slice(0, 10), training: isTraining, target,
        meals: Object.keys(MEAL_SHARE).filter(m => meals.includes(m)).map(meal => ({ meal, target: portion(target, MEAL_SHARE[meal]) })) };
    }),
  };
}
