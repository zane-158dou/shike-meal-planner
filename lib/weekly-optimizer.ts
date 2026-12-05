import { fitnessContext, fitnessCandidates, createPortionFitter, localFitness, assertAllowed, type Result } from './fitness-planning.ts';
import { checkProfileRecipes, fitWithSaved, allowed, recipeAllowedByProfile } from './profile-policy-server.ts';
import { catalogCandidates, type Preferences, type Recipe, type MealSlot } from './meal-engine.ts';
import { weeklyOptionsSchema, type WeeklyOptions } from './weekly-options.ts';
import { calculateRecipe, defaultTolerance, gramFactor, macroKeys, normalizeName, withinTolerance } from './nutrition-engine.ts';
import { databaseVersion } from './food-database.ts';
import { ApiError } from './server-helpers.ts';
import type { DietaryProfile } from './profile-types.ts';

import type {WeeklyPricing} from './weekly-cost.ts';
import { hasQuantitativeStep } from './nutrition-optimizer.ts';
export const weeklyLimits = { recipes:40, choices:10, beam:6, localPasses:2, deadlineMs:2500 } as const;
const fail = (msg:string):never => {throw new ApiError(msg,422,'NO_WEEKLY_PLAN');};
// Original dishes. All amounts are edible input grams; nutrient values come only from the database.
const original = (id:string,title:string,minutes:number,tags:string[],items:[string,number,string][],steps:string[]):Recipe => ({id,title,description:title,minutes,servings:1,tags,steps,ingredients:items.map(([name,quantity,category])=>({name,quantity,category,unit:'g'})),tone:'green',emoji:'🥣',source:'食刻原创 Fit 菜谱'});
const grain='主食杂粮',veg='蔬菜水果',meat='肉蛋水产',soy='豆奶制品',oil='调味配料';
const extra=[
  original('tofu-congee','南瓜豆腐咸粥',35,['早餐','素食','实惠','高蛋白'],[['大米',65,grain],['硬豆腐',105,soy],['南瓜',90,veg],['橄榄油',5,oil]],['大米加水煮至开花。','加入南瓜丁、豆腐碎炖软，拌入油。']),
  original('chicken-oats','鸡丝菠菜燕麦粥',20,['早餐','高蛋白'],[['燕麦片',70,grain],['鸡胸肉',65,meat],['菠菜',70,veg],['橄榄油',9,oil]],['鸡肉切细丝，加水煮至全熟。','加入燕麦与菠菜煮软，拌入油。']),
  original('lentil-rice','番茄红扁豆焖饭',35,['素食','实惠','高蛋白'],[['大米',55,grain],['红扁豆',60,grain],['硬豆腐',75,soy],['番茄',120,veg],['橄榄油',12,oil]],['淘净大米与扁豆，加入足量水。','倒入切碎的番茄、豆腐和油，焖至豆熟饭软。']),
  original('beef-pasta','番茄牛肉意面',25,['高蛋白'],[['干意大利面',105,grain],['去脂牛胸肉',115,meat],['番茄',160,veg],['橄榄油',12,oil]],['面条煮至熟透后沥水。','牛肉剁碎用油炒熟，加番茄炖成酱汁，拌面。']),
];
// Whitelist of audited equipment alternatives. Unknown catalog steps cannot be certified.
const equipmentById:Record<string,string[][]>={ 'fit-egg-oats':[['蒸锅','带蒸架的锅'],['汤锅','煮锅','蒸锅','带蒸架的锅']], 'tofu-congee':[['电饭煲','汤锅','煮锅']], 'chicken-oats':[['汤锅','煮锅']], 'lentil-rice':[['电饭煲','汤锅','煮锅']], 'beef-pasta':[['汤锅','煮锅'],['炒锅','平底锅']] };
for(const id of ['chicken','tofu','salmon','egg']) equipmentById['fit-'+id]=[['电饭煲','汤锅','煮锅','炒锅'],['炒锅','平底锅']];
const equipmentOK=(id:string,available:string[])=>!available.length || !!equipmentById[id]?.every(group=>group.some(x=>available.includes(x)));
function candidatePool(p:Preferences,constraints:ReturnType<typeof fitWithSaved>){
  const basePool=fitnessCandidates(p,constraints,'');
  return {basePool,candidates:[...catalogCandidates(p,'',extra.filter(r=>allowed(r,p,constraints))),...basePool]};
}
export function weeklyPriceNames(p:Preferences,fitness:unknown,dietary:DietaryProfile|null){
  const {constraints}=fitnessContext(fitness,p);
  return candidatePool(p,fitWithSaved(constraints,dietary)).candidates.filter(c=>recipeAllowedByProfile(c.recipe,p,dietary)&&c.meals.some(m=>p.meals.includes(m))).flatMap(c=>c.recipe.ingredients.map(i=>i.name));
}
type Choice = ReturnType<ReturnType<typeof describe>>;
function describe(o:WeeklyOptions, dietary:DietaryProfile|null) {
  const prices=new Map(o.prices.map(x=>[normalizeName(x.name),x.per100g]));
  const pantry=new Map<string,number|null>();
  for(const name of dietary?.soft.pantry??[]) pantry.set(normalizeName(name),null);
  for(const p of o.pantry) pantry.set(normalizeName(p.name),p.quantity===undefined?null:p.quantity*(gramFactor(p.unit??'')??0));
  const likes=[...o.likes,...(dietary?.soft.liked??[])], dislikes=[...o.dislikes,...(dietary?.soft.disliked??[])];
  return (x:Result)=>{
    const {recipe:r,report}=x;
    let known=0,cost=0,grams=0,knownGrams=0;
    const items=report.ingredients.map((i,itemsIndex)=>{
      const g=i.edibleGrams!, name=normalizeName(i.normalizedName), alias=normalizeName(i.originalName);
      const price=prices.get(name)??prices.get(alias); grams+=g;
      if(price!==undefined){known++;knownGrams+=g;cost+=price*g/100;}
      return {name,grams:g,category:r.ingredients[itemsIndex].category,pantry:pantry.has(name)?pantry.get(name):pantry.get(alias)};
    });
    const terms=[r.title,...r.tags,...r.ingredients.map(i=>i.name)].join('、');
    const affinity=dislikes.some(s=>terms.includes(s))?1:likes.some(s=>terms.includes(s))?0:.5;
    const coverage=knownGrams/Math.max(1,grams);
    // Unknown grams use only the reviewable budget tag, never a guessed price.
    // Smooth bounded cost of the quoted subtotal (10 CNY is a scoring scale, not a market price).
    const budget=coverage*(cost/(cost+10))+(1-coverage)*(r.tags.includes('实惠')?.25:.75);
    const actual=macroKeys.map(k=>report.after[k]), target=macroKeys.map(k=>report.target[k]);
    return {x,items,known,cost,affinity,budget,actual,target,mealDeviation:deviation(actual,target)};
  };
}
const deviation=(a:number[],t:number[])=>a.reduce((s,v,i)=>s+Math.abs(v-t[i])/Math.max(1,t[i])/4,0);
const zeros=()=>[0,0,0,0];
function metrics(path:Choice[], meals:number, w:WeeklyOptions['weights'], maxTime:number,pricing?:WeeklyPricing) {
  const n=path.length, titles=new Set<string>(), items=new Map<string,number>();
  const proteins=new Set<string>(), produce=new Set<string>();
  const total=zeros(),target=zeros(), dayDev:number[]=[]; let da=zeros(),dt=zeros();
  let mins=0,rows=0,known=0,cost=0,budget=0,affinity=0,adjacent=0,pantry=0,mealDev=0;
  for(const [i,c] of path.entries()) {
    const r=c.x.recipe; titles.add(r.title); mins+=r.minutes; known+=c.known; cost+=c.cost; budget+=c.budget; affinity+=c.affinity; mealDev+=c.mealDeviation;
    if(i>=meals && path[i-meals].x.recipe.title===r.title) adjacent++;
    for(const row of c.items){const seen=items.get(row.name)??0;rows++;items.set(row.name,seen+row.grams);
      if(row.category===veg) produce.add(row.name); else if(row.category===soy || row.category===meat) proteins.add(row.name);
      pantry+=row.pantry===null?1:row.pantry===undefined?0:Math.min(row.grams,Math.max(0,row.pantry-seen))/Math.max(1,row.grams);}
    for(let k=0;k<4;k++){total[k]+=c.actual[k];target[k]+=c.target[k];da[k]+=c.actual[k];dt[k]+=c.target[k];}
    if((i+1)%meals===0||i===n-1){dayDev.push(deviation(da,dt));da=zeros();dt=zeros();}
  }
  const avg=dayDev.reduce((a,b)=>a+b,0)/dayDev.length;
  const spread=Math.sqrt(dayDev.reduce((s,d)=>s+(d-avg)**2,0)/dayDev.length);
  const nutritionDeviation=.4*mealDev/n+.3*avg+.2*deviation(total,target)+.1*spread;
  const repeats=n-titles.size, reuse=1-items.size/rows;
  const penalties={nutrition:Math.min(1,nutritionDeviation/.125),budget:budget/n,diversity:.55*repeats/n+.2*adjacent/Math.max(1,n-meals)+.1*affinity/n+.075/Math.max(1,proteins.size)+.075/Math.max(1,produce.size),reuse:.8*(1-reuse)+.2*(1-pantry/rows),efficiency:mins/(n*maxTime)};
  const keys=Object.keys(w) as (keyof typeof w)[], sum=keys.reduce((s,k)=>s+w[k],0);
  const basket=pricing?.evaluate(items);
  if(basket)penalties.budget=basket.penalty;
  return {...(basket?{basket}:{}),objective:keys.reduce((s,k)=>s+w[k]/sum*penalties[k],0),nutritionDeviation,uniqueRecipes:titles.size,repeats,reuse,ingredientKinds:items.size,minutes:mins,priceCoverage:basket?.coverage??known/rows,quotedSubtotal:basket?null:known?cost:null,pantryMatch:pantry/rows,penalties};
}
export type WeeklyMetrics=ReturnType<typeof metrics>;
export function optimizeWeek(p:Preferences,fitness:unknown,raw:WeeklyOptions,dietary:DietaryProfile|null,signal?:AbortSignal,pricing?:WeeklyPricing) {
  const start=performance.now();
  const guard=()=>{if(signal?.aborted || performance.now()-start>weeklyLimits.deadlineMs) fail('搜索已取消或超出计算时限，未应用餐单。');};
  guard();
  const parsed=weeklyOptionsSchema.safeParse(raw); if(!parsed.success) throw new ApiError('优化参数无效，权重不能全为零。',422,'INVALID_WEEKLY_OPTIONS');
  const options=parsed.data;
  if(p.days!==7||p.people!==1) fail('高级规划仅支持一人七天。');
  const {plan,constraints:initial}=fitnessContext(fitness,p), constraints=fitWithSaved(initial,dietary);
  const equipment=options.equipment.length?options.equipment: dietary?.soft.equipment??[];
  const fit=createPortionFitter(guard), toChoice=describe(options,dietary);
  const grid=plan.days.flatMap(d=>d.meals.map(m=>({...m,day:d.day}))), meals=plan.days[0].meals.length;
  const score=(path:Choice[])=>metrics(path,meals,options.weights,p.maxMinutes,pricing);
  // Compare feasible states first, even when the budget weight is zero.
  const rank=(m:WeeklyMetrics)=>m.objective+(m.basket?.blocked?2:0);
  const capOK=(path:Choice[])=>{const counts=new Map<string,number>();return path.every(c=>{const key=c.x.recipe.title, next=(counts.get(key)??0)+1;counts.set(key,next);return next<=options.maxRepeats;});};
  const {basePool,candidates}=candidatePool(p,constraints);
  const compatible=(r:Recipe)=>equipmentOK(r.id,equipment) && (r.servings===1 || !hasQuantitativeStep(r)) && recipeAllowedByProfile(r,p,dietary);
  const verify=(path:Choice[])=>path.length===grid.length && capOK(path) && path.every((c,i)=>{
    const {recipe,report}=c.x; assertAllowed(recipe,p,constraints);
    const key=recipe.id.replace(/^f\d+-\d+-/,'');
    if(!candidates.some(r=>r.recipe.id===key && r.meals.includes(grid[i].meal) && compatible(r.recipe))) return false;
    const accounting=calculateRecipe(recipe);
    return recipeAllowedByProfile(recipe,p,dietary) && report.databaseVersion===databaseVersion && accounting.coverage===1 && report.status==='已核算' && withinTolerance(accounting.macros,grid[i].target,defaultTolerance) && macroKeys.every(k=>accounting.macros[k]===report.after[k] && report.target[k]===grid[i].target[k]);
  });
  // Exactly the free local Fit route, not a greedy imitation. Advanced-only hard limits
  // can disqualify the returned plan, never repair it and call the repaired plan a baseline.
  const basic=localFitness(plan,p,constraints,'',fit,basePool);
  const basicPath=basic?.slots.map(s=>toChoice({recipe:s.recipe,report:basic.nutritionReports[s.recipe.id]}));
  const fair=basic && basicPath && basic.slots.every((s,i)=>s.day===grid[i].day && s.meal===grid[i].meal && equipmentOK(s.recipe.id.replace(/^f\d+-\d+-/,''),equipment)) && verify(basicPath) ? basicPath:null;
  const baseline=fair?score(fair):null;
  const pool=candidates.filter(c=>compatible(c.recipe)).slice(0,weeklyLimits.recipes);
  const choices=grid.map(({target,meal})=>pool.filter(r=>r.meals.includes(meal)).flatMap(r=>{const res=fit(r.recipe,target);return res?[toChoice(res)]:[];}).slice(0,weeklyLimits.choices));
  let best=fair, bestScore=baseline?rank(baseline):Infinity, states=0,iterations=0;
  let beam:{path:Choice[];cost:number}[]=[{path:[],cost:0}];
  for(const available of choices){guard();iterations++;const next:typeof beam=[];
    for(const node of beam) for(const c of available){states++;const path=[...node.path,c];if(capOK(path))next.push({path,cost:rank(score(path))});}
    beam=next.sort((a,b)=>a.cost-b.cost).slice(0,weeklyLimits.beam); if(!beam.length) break;
  }
  if(beam[0]?.path.length===grid.length && beam[0].cost<bestScore){best=beam[0].path;bestScore=beam[0].cost;}
  if(!best) throw new ApiError('未找到完整七天方案：请检查设备、时长、重复上限及可核算菜谱是否覆盖餐次目标。未放宽饮食限制。',422,'NO_WEEKLY_PLAN');
  // Coordinate replacements are scored against the entire week, not the edited day.
  for(let pass=0;pass<weeklyLimits.localPasses;pass++){let changed=false;iterations++;
    for(const [i,available] of choices.entries()){guard();for(const c of available){const path:Choice[]=best.slice();path[i]=c;states++;if(!capOK(path))continue;
      const value=rank(score(path));if(value<bestScore-1e-12){best=path;bestScore=value;changed=true;}
    }}
    // Adjacent-day swaps escape single-replacement traps at a binding repeat cap.
    // Resolve both dishes against their destination targets; never move a stale portion.
    for(let i=meals;i<choices.length;i++){const j=i-meals;
      const a=best[i].x.recipe.title,b=best[j].x.recipe.title;
      const left=choices[j].find(c=>c.x.recipe.title===a);
      const right=choices[i].find(c=>c.x.recipe.title===b);
      if(!left||!right||left.x.recipe.title===right.x.recipe.title) continue;
      const path:Choice[]=best.slice();path[j]=left;path[i]=right;states++;
      const value=rank(score(path));if(value<bestScore-1e-12){best=path;bestScore=value;changed=true;}
    }if(!changed)break;
  }
  guard();if(!verify(best)) fail('最终营养及限制复核未通过。');
  checkProfileRecipes(best.map(c=>c.x.recipe),p,dietary);
  const nutritionReports:Record<string,Result['report']>=Object.create(null);
  const slots:MealSlot[]=best.map(({x},i)=>{const {day,meal}=grid[i],id=`w${i}-${x.recipe.id}`.slice(0,64);nutritionReports[id]=x.report;return {id:`week-${i}`,day,meal,recipe:{...x.recipe,id}};});
  const optimized=score(best),basket=optimized.basket;
  if(pricing&&basket?.blocked){
    const missing=basket.rows.filter(r=>r.costMinor===null).map(r=>r.name).join('、');
    fail(`搜索未找到满足硬预算的完整方案。可核算覆盖率 ${Math.round(basket.coverage*100)}%，已知小计 ${basket.subtotalMinor===null?'无报价':`${pricing.meta.currency} ${(basket.subtotalMinor/100).toFixed(2)}`}。${missing?'待补报价或可食率：'+missing:'已超出预算'}。可调整预算、补充报价或改为参考预算；未更改餐单。`);
  }
  return {slots,fitnessPlan:plan,nutritionReports,weeklyReport:{algorithmVersion:pricing?'bounded-beam-local/cost-1':'bounded-beam-local/1',...(pricing?{pricing:pricing.meta}:{}),databaseVersion,options,optimized,baseline,baselineReason:baseline?null:'基础本地 Fit 未生成满足相同硬约束的完整方案',elapsedMs:Math.round(performance.now()-start),candidates:pool.length,states,iterations}};
}
