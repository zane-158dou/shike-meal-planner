import { foods } from './food-database.ts';
import { buildFitnessPlan, type FitnessPlan, type NutritionTarget } from './fitness.ts';
import { constraintSchema, type Constraints } from './fitness-planning-schema.ts';
import { catalogCandidates, RECIPES, type MealSlot, type Preferences, type Recipe } from './meal-engine.ts';
import { allowed, recognizedConstraint } from './profile-policy-server.ts';
import { optimizeRecipe } from './nutrition-optimizer.ts';
import { ApiError } from './server-helpers.ts';
import { calculateRecipe } from './nutrition-engine.ts';

export const notice = '按列明的食材筛选；请自行核对包装、交叉接触与清真认证。营养值是估算。';
export function fitnessContext(raw:unknown,p:Preferences) {
  const c = constraintSchema.safeParse(raw);
  if (!c.success || p.people !== 1) throw new ApiError('请检查单人健身档案及结构化饮食限制。',400,'INVALID_FITNESS_PROFILE');
  if (![...c.data.allergies,...c.data.exclusions,...p.avoid].every(recognizedConstraint)) throw new ApiError('有无法识别的忌口名称；请改用具体食品名称。',422,'UNKNOWN_FOOD_CONSTRAINT');
  try { return {plan:buildFitnessPlan(raw,p.days,p.meals),constraints:c.data}; }
  catch(e) { throw new ApiError((e as Error).message,400,'INVALID_FITNESS_PROFILE'); }
}
export function admissibleFoods(p:Preferences,c:Constraints,note='') {
  const relevant=new Set([...bowls.flatMap(r=>r.ingredients.map(i=>i.name)),...catalogCandidates(p,note).slice(0,8).flatMap(r=>r.recipe.ingredients.map(i=>i.name))]);
  return foods.filter(f=>[f.nameZh,...f.aliases].some(n=>relevant.has(n)||note.includes(n)) && allowed({id:'',title:'',description:'',tags:[],ingredients:[{name:f.nameZh,category:f.category,quantity:1,unit:'g'}],servings:1,steps:[],minutes:1,tone:'',emoji:''},p,c)).slice(0,40).map(f=>({foodId:f.foodId,name:f.nameZh,category:f.category,preparationState:f.preparationState}));
}
export function assertAllowed(r:Recipe,p:Preferences,c:Constraints,ai=false) {
  if (r.servings!==1 || !allowed(r,p,c)) throw new ApiError('无法根据已列食材确认此餐符合饮食限制。',ai?502:422,ai?'AI_CONSTRAINT_MISMATCH':'FITNESS_CONSTRAINT_MISMATCH');
}
// Original one-serving, edible-weight recipes. Gram quantities are preparation inputs, never nutrient estimates.
export const bowls:Recipe[] = [
  ['chicken','鸡胸肉','西兰花'],['tofu','硬豆腐','胡萝卜'],['salmon','养殖三文鱼','菠菜'],['egg','鸡蛋','番茄'],
].map(([id,protein,veg])=>({id:'fit-'+id,title:`${protein}${veg}饭`,description:`大米搭配${protein}和${veg}。`,servings:1,minutes:30,tags:['家常','高蛋白',...(['tofu','egg'].includes(id)?['素食']:[])],steps:[`将大米淘洗后加水煮熟。`,`洗净${veg}并切小，备好${protein}。`,`用油将${protein}炒至熟透，再炒熟${veg}，配米饭食用。`],ingredients:[{name:'大米',quantity:110,category:'主食杂粮'},{name:protein,quantity:145,category:id==='tofu'?'豆奶制品':'肉蛋水产'},{name:veg,quantity:150,category:'蔬菜水果'},{name:'橄榄油',quantity:10,category:'调味配料'}].map(i=>({...i,unit:'g'})),tone:'green',emoji:'🍚',source:'食刻内置菜谱'}));
bowls.push({id:'fit-egg-oats',title:'牛奶燕麦配煮蛋香蕉',description:'热燕麦粥配鸡蛋与香蕉。',servings:1,minutes:15,tags:['早餐','素食','高蛋白'],ingredients:[{name:'燕麦片',quantity:60,category:'主食杂粮'},{name:'全脂牛奶',quantity:200,category:'豆奶制品'},{name:'鸡蛋',quantity:85,category:'肉蛋水产'},{name:'香蕉',quantity:65,category:'蔬菜水果'}].map(i=>({...i,unit:'g'})),steps:['鸡蛋打散蒸至完全凝固。','牛奶和燕麦片小火煮软，搭配蒸蛋及香蕉。'],tone:'green',emoji:'🥣',source:'食刻内置菜谱'});
export const fitnessCandidates=(p:Preferences,c:Constraints,note:string)=>[...catalogCandidates(p,note,bowls.filter(r=>allowed(r,p,c))),...catalogCandidates(p,note,RECIPES.filter(r=>allowed(r,p,c)))];
export type Result=ReturnType<typeof optimizeRecipe>;
// Request-local memo; day and slot ID do not enter portion search or accounting.
export function createPortionFitter(guard = () => {}) {
  const memo = new Map<Recipe, { one:Recipe; complete:boolean; targets:Map<string,Result|null> }>();
  return (r:Recipe, target:NutritionTarget) => {
    guard();
    let entry=memo.get(r);
    if (!entry) {
      const one={...r,servings:1,ingredients:r.ingredients.map(i=>({...i,quantity:i.quantity/r.servings}))};
      entry={one,complete:calculateRecipe(one).coverage===1,targets:new Map()}; memo.set(r,entry);
    }
    if (!entry.complete) return null; // scaling cannot resolve a missing composition or unit
    const key=JSON.stringify(target);
    if (!entry.targets.has(key)) {
      let result:Result|null=null;
      try { const x=optimizeRecipe(entry.one,target); if(x.report.status==='已核算' && x.report.coverage===1) result=x; }
      catch(e) { if (!(e instanceof Error && e.message.startsWith('无可行解'))) throw e; }
      entry.targets.set(key,result);
    }
    return entry.targets.get(key) ?? null;
  };
}
export function selectLocal(pool:ReturnType<typeof fitnessCandidates>, day:number, meal:string, target:NutritionTarget, used:Set<string>, note='', skipTitle='', fit=createPortionFitter()): Result | null {
  for (const {recipe:r} of [...pool].sort((a,b)=>Number(used.has(a.recipe.title))-Number(used.has(b.recipe.title))).filter(x=>x.meals.includes(meal))) {
    if(r.title===skipTitle || (note && ![r.title,...r.tags,...r.ingredients.map(i=>i.name)].some(s=>s===note.trim()))) continue;
    const result=fit(r,target);
    if(result) return {...result,recipe:{...result.recipe,id:`f${day}-${['早餐','午餐','晚餐'].indexOf(meal)}-${r.id}`.slice(0,64)}};
  }
  return null;
}
export function localFitness(plan:FitnessPlan,p:Preferences,c:Constraints,note:string,fit=createPortionFitter(),pool=fitnessCandidates(p,c,note)) {
  const used=new Set<string>(), slots:MealSlot[]=[], nutritionReports:Record<string,Result['report']>=Object.create(null);
  for(const d of plan.days) for(const {meal,target} of d.meals){
    const result=selectLocal(pool,d.day,meal,target,used,note,'',fit);
    if(!result) return null;
    const {recipe,report}=result; used.add(recipe.title); nutritionReports[recipe.id]=report;
    slots.push({id:`fit-${d.day}-${meal}`,day:d.day,meal,recipe});
  }
  return {recipes:slots.map(s=>s.recipe),slots,fitnessPlan:plan,nutritionReports,source:'local',explanation:`采用本地菜谱，按餐次目标优化份量。${notice}`,usage:null};
}
