import { foods } from './food-database.ts';
import { buildFitnessPlan, type FitnessPlan, type NutritionTarget } from './fitness.ts';
import { constraintSchema, type Constraints } from './fitness-planning-schema.ts';
import { catalogCandidates, containsAvoided, RECIPES, type MealSlot, type Preferences, type Recipe } from './meal-engine.ts';
import { resolveIngredient, normalizeName } from './nutrition-engine.ts';
import { optimizeRecipe } from './nutrition-optimizer.ts';
import { ApiError } from './server-helpers';

export const notice = '按列明的食材筛选；请自行核对包装、交叉接触与清真认证。营养值是估算。';
const aliases: Record<string,string> = { soy:'大豆',soybean:'大豆',黄豆:'大豆',豆类:'豆',乳糖:'奶', milk:'奶',dairy:'奶',蛋类:'蛋',egg:'蛋',eggs:'蛋',wheat:'小麦',gluten:'麸质',peanut:'花生',peanuts:'花生',nuts:'坚果',鱼类:'鱼',fish:'鱼',shellfish:'甲壳类',seafood:'海鲜',sesame:'芝麻' };
const families: Record<string, RegExp> = {
  大豆:/大豆|黄豆|豆腐|豆浆|酱油|生抽|soy|tofu/i, 豆:/豆|bean|lentil|pea/i,
  奶:/奶|乳|芝士|黄油|milk|cheese|butter|whey|yogurt/i, 牛奶:/奶|乳|芝士|黄油|milk|cheese|butter|whey|yogurt/i,
  蛋:/蛋|egg/i, 小麦:/面|麦粉|麦麸|生抽|酱油|wheat|pasta|bread/i, 麸质:/麦|面|生抽|酱油|wheat|barley|rye|pasta|bread/i,
  海鲜:/鱼|虾|蟹|贝|蚝|蛤|牡蛎|鲑|鳕|鳗|鳅|鲈|鱿|章鱼|海参|fish|shrimp|crab|clam|salmon/i, 甲壳类:/虾|蟹|磷虾|shrimp|crab|lobster/i,
  坚果:/坚果|花生|核桃|杏仁|腰果|榛子|松子|开心果|nut|almond/i, 芝麻:/芝麻|香油|sesame/i,
};
const knownTerms = new Set([...foods.flatMap(f => [f.nameZh,f.nameEn,...f.aliases]),...Object.keys(families), ...Object.keys(aliases), '蛋奶','乳制品','豆制品','猪肉','鸡肉','牛肉','鱼','虾','蟹','不吃辣','水产','花生'].map(normalizeName));
const termsOf = (p:Preferences,c:Constraints) => [...p.avoid,...c.allergies,...c.exclusions].map(t => { const n=normalizeName(t); return Object.hasOwn(aliases,n)?aliases[n]:n; });
export function fitnessContext(raw:unknown,p:Preferences) {
  const c = constraintSchema.safeParse(raw);
  if (!c.success || p.people !== 1) throw new ApiError('请检查单人健身档案及结构化饮食限制。',400,'INVALID_FITNESS_PROFILE');
  if ([...c.data.allergies,...c.data.exclusions,...p.avoid].some(t => !knownTerms.has(normalizeName(t)))) throw new ApiError('有无法识别的忌口名称；请改用具体食品名称。',422,'UNKNOWN_FOOD_CONSTRAINT');
  try { return {plan:buildFitnessPlan(raw,p.days,p.meals),constraints:c.data}; }
  catch(e) { throw new ApiError((e as Error).message,400,'INVALID_FITNESS_PROFILE'); }
}
const plant = /^(大米|糙米|白米|米饭|燕麦|燕麦片|干燕麦片|豆腐|北豆腐|南豆腐|硬豆腐|西兰花|番茄|西红柿|土豆|马铃薯|胡萝卜|菠菜|洋葱|香菇|鲜香菇|香蕉|苹果|橄榄油|菜籽油|花生油|大豆油|食盐|盐|红薯|黄瓜|南瓜|红扁豆|熟鹰嘴豆|大蒜|小葱|黑胡椒)$/;
const meat = /肉|鸡胸|鸡腿|鸡汤|鸡汁|鸭血|鹅肝|猪|牛排|牛腩|羊排|鱼|虾|蟹|蚝|贝|蛤|火腿|培根|明胶|排骨|salmon|chicken|pork|beef/i;
function allowed(r:Recipe,p:Preferences,c:Constraints) {
  if (r.minutes > (p.diet==='quick'?Math.min(15,p.maxMinutes):p.maxMinutes)) return false;
  const terms=termsOf(p,c);
  const sensitive=terms.length || c.lactoseFree || c.dietaryPattern!=='omnivore' || p.diet==='vegetarian';
  if (!sensitive) return true;
  const checked=r.ingredients.map(i=>({i,food:resolveIngredient(i).food}));
  if (checked.some(x=>!x.food)) return false;
  const evidence=checked.flatMap(({i,food})=>[i.name,food!.nameZh,food!.nameEn,...food!.aliases]);
  const text=[...evidence,r.title,r.description,...r.steps].join('、');
  if (containsAvoided({ingredients:[...evidence,r.title,r.description,...r.steps].map(name=>({name,quantity:1,unit:'g',category:''}))},terms) || terms.some(t => Object.hasOwn(families,t) && families[t].test(text))) return false;
  const veg=p.diet==='vegetarian'||c.dietaryPattern==='vegetarian', vegan=c.dietaryPattern==='vegan', halal=c.dietaryPattern==='halal';
  if ((veg||vegan||halal) && (meat.test(text)|| (halal && /酒|料酒|乙醇|wine|alcohol/i.test(text)))) return false;
  if ((c.lactoseFree||vegan) && families.奶.test(text) || vegan && /蛋|蜂蜜|honey|egg/i.test(text)) return false;
  return !(veg||vegan||halal) || checked.every(({food})=>[food!.nameZh,...food!.aliases].some(n=>plant.test(n)||(!vegan && /^(鸡蛋|牛奶|全脂牛奶|脱脂牛奶)$/.test(n))));
}
export function admissibleFoods(p:Preferences,c:Constraints,note='') {
  const relevant=new Set([...bowls.flatMap(r=>r.ingredients.map(i=>i.name)),...catalogCandidates(p,note).slice(0,8).flatMap(r=>r.recipe.ingredients.map(i=>i.name))]);
  return foods.filter(f=>[f.nameZh,...f.aliases].some(n=>relevant.has(n)||note.includes(n)) && allowed({id:'',title:'',description:'',tags:[],ingredients:[{name:f.nameZh,category:f.category,quantity:1,unit:'g'}],servings:1,steps:[],minutes:1,tone:'',emoji:''},p,c)).slice(0,40).map(f=>({foodId:f.foodId,name:f.nameZh,category:f.category,preparationState:f.preparationState}));
}
export function assertAllowed(r:Recipe,p:Preferences,c:Constraints,ai=false) {
  if (r.servings!==1 || !allowed(r,p,c)) throw new ApiError('无法根据已列食材确认此餐符合饮食限制。',ai?502:422,ai?'AI_CONSTRAINT_MISMATCH':'FITNESS_CONSTRAINT_MISMATCH');
}
// Original one-serving, edible-weight recipes. Gram quantities are preparation inputs, never nutrient estimates.
const bowls:Recipe[] = [
  ['chicken','鸡胸肉','西兰花'],['tofu','硬豆腐','胡萝卜'],['salmon','养殖三文鱼','菠菜'],['egg','鸡蛋','番茄'],
].map(([id,protein,veg])=>({id:'fit-'+id,title:`${protein}${veg}饭`,description:`大米搭配${protein}和${veg}。`,servings:1,minutes:30,tags:['家常','高蛋白',...(['tofu','egg'].includes(id)?['素食']:[])],steps:[`将大米淘洗后加水煮熟。`,`洗净${veg}并切小，备好${protein}。`,`用油将${protein}炒至熟透，再炒熟${veg}，配米饭食用。`],ingredients:[{name:'大米',quantity:110,category:'主食杂粮'},{name:protein,quantity:145,category:id==='tofu'?'豆奶制品':'肉蛋水产'},{name:veg,quantity:150,category:'蔬菜水果'},{name:'橄榄油',quantity:10,category:'调味配料'}].map(i=>({...i,unit:'g'})),tone:'green',emoji:'🍚',source:'食刻内置菜谱'}));
bowls.push({id:'fit-egg-oats',title:'牛奶燕麦配煮蛋香蕉',description:'热燕麦粥配鸡蛋与香蕉。',servings:1,minutes:15,tags:['早餐','素食','高蛋白'],ingredients:[{name:'燕麦片',quantity:60,category:'主食杂粮'},{name:'全脂牛奶',quantity:200,category:'豆奶制品'},{name:'鸡蛋',quantity:85,category:'肉蛋水产'},{name:'香蕉',quantity:65,category:'蔬菜水果'}].map(i=>({...i,unit:'g'})),steps:['鸡蛋打散蒸至完全凝固。','牛奶和燕麦片小火煮软，搭配蒸蛋及香蕉。'],tone:'green',emoji:'🥣',source:'食刻内置菜谱'});
export const fitnessCandidates=(p:Preferences,c:Constraints,note:string)=>[...catalogCandidates(p,note,bowls.filter(r=>allowed(r,p,c))),...catalogCandidates(p,note,RECIPES.filter(r=>allowed(r,p,c)))];
export type Result=ReturnType<typeof optimizeRecipe>;
export function selectLocal(pool:ReturnType<typeof fitnessCandidates>, day:number, meal:string, target:NutritionTarget, used:Set<string>, note='', skipTitle=''): Result | null {
  for (const {recipe:r} of [...pool].sort((a,b)=>Number(used.has(a.recipe.title))-Number(used.has(b.recipe.title))).filter(x=>x.meals.includes(meal))) {
    if(r.title===skipTitle || (note && ![r.title,...r.tags,...r.ingredients.map(i=>i.name)].some(s=>s===note.trim()))) continue;
    const one={...r,id:`f${day}-${['早餐','午餐','晚餐'].indexOf(meal)}-${r.id}`.slice(0,64),servings:1,ingredients:r.ingredients.map(i=>({...i,quantity:i.quantity/r.servings}))};
    try {
      const result=optimizeRecipe(one,target);
      if(result.report.status==='已核算' && result.report.coverage===1) return result;
    } catch (e) { if (!(e instanceof Error && e.message.startsWith('无可行解'))) throw e; }
  }
  return null;
}
export function localFitness(plan:FitnessPlan,p:Preferences,c:Constraints,note:string) {
  const pool=fitnessCandidates(p,c,note), used=new Set<string>(), slots:MealSlot[]=[], nutritionReports:Record<string,Result['report']>=Object.create(null);
  for(const d of plan.days) for(const {meal,target} of d.meals){
    const result=selectLocal(pool,d.day,meal,target,used,note);
    if(!result) return null;
    const {recipe,report}=result; used.add(recipe.title); nutritionReports[recipe.id]=report;
    slots.push({id:`fit-${d.day}-${meal}`,day:d.day,meal,recipe});
  }
  return {recipes:slots.map(s=>s.recipe),slots,fitnessPlan:plan,nutritionReports,source:'local',explanation:`采用本地菜谱，按餐次目标优化份量。${notice}`,usage:null};
}
