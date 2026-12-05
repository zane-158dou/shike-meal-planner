import type {DietLog} from './diet-log.ts';
import {ingredientIntake} from './diet-log.ts';
import {calculateRecipe,macroKeys,normalizeName,resolveIngredient} from './nutrition-engine.ts';
import {databaseVersion} from './food-database.ts';
import type {Recipe} from './meal-engine.ts';
export type Actual=Pick<DietLog,'date'|'meal'|'payload'|'result'>&Partial<Pick<DietLog,'updatedAt'>>;
export type Planned={date:string;meal:string;plan:string;version:number;slot:string;recipe:Pick<Recipe,'id'|'servings'|'ingredients'>;created:string};
const groups:Record<string,string>={'Fruits and Fruit Juices':'水果','Vegetables and Vegetable Products':'蔬菜','Pork Products':'肉类','Poultry Products':'肉类','Beef Products':'肉类','Lamb, Veal, and Game Products':'肉类','Cereal Grains and Pasta':'主食','Baked Products':'主食','Breakfast Cereals':'主食','Nut and Seed Products':'坚果及种子','Finfish and Shellfish Products':'鱼虾水产','Dairy and Egg Products':'蛋奶','Legumes and Legume Products':'豆类及制品'};
export function dietStructure(logs:Actual[]){
 const names=new Set<string>(),categories=new Map<string,number>(),protein=new Map<string,number>();let obs=0,unknownMeals=0;
 const micros={fiber:{sum:0,n:0},calcium:{sum:0,n:0},iron:{sum:0,n:0},vitaminC:{sum:0,n:0},sodium:{sum:0,n:0}};
 for(const {payload:p,result} of logs){if(p.status!=='consumed')continue;if(!p.ingredients.length)unknownMeals++;
  const count=p.ingredients.filter(i=>i.eaten!==false&&i.quantity>0).length;
  for(const k of Object.keys(micros) as (keyof typeof micros)[]){const val=result?.perServing[k];if(count&&val!=null){micros[k].sum+=val;micros[k].n+=Math.max(0,count-result!.missing[k]);}}
  for(const i of p.ingredients){if(i.eaten===false||i.quantity<=0)continue;obs++;const f=resolveIngredient({...i,confirmedFoodId:i.foodId,preparationState:i.state==='unspecified'?undefined:i.state},false).food;
   const name=f?.nameZh??normalizeName(i.name),category=f?(groups[f.category]??'其他已识别'):i.category+'（记录分类）';names.add(name);categories.set(category,(categories.get(category)??0)+1);
   if(result?.databaseVersion===databaseVersion){const n=ingredientIntake(i);if(n.protein!==null&&n.protein>0)protein.set(name,(protein.get(name)??0)+n.protein);}
  }
 }
 return {observations:obs,unknownMeals,diversity:names.size,categories:[...categories].sort((a,b)=>b[1]-a[1]),protein:[...protein].sort((a,b)=>b[1]-a[1]).slice(0,5),nutrients:Object.entries(micros).map(([key,{sum,n}])=>({key,n,total:obs+unknownMeals,knownSum:n>0&&n/(obs+unknownMeals)>=0.8?sum:null}))};
}
export function comparePlans(plans:Planned[],logs:Actual[]){
 const rows=[];const groups=Map.groupBy(plans,p=>`${p.date}:${p.meal}`);const used=new Set<Actual>();
 for(const candidates of groups.values()){const first=candidates[0],r=logs.find(l=>l.date===first.date&&l.meal===first.meal),ref=r?.payload.planRef;
  const linked=candidates.find(p=>ref&&r?.updatedAt&&p.created<=r.updatedAt&&p.plan===ref.id&&p.version===ref.version&&p.slot===ref.slot);
  // Multiple independent saved plans for this meal are not a single baseline.
  if(!linked&&new Set(candidates.map(p=>p.plan)).size!==1)continue;
  const p=linked??candidates.reduce((a,b)=>a.version>b.version?a:b);if(r)used.add(r);
  const planned=p.recipe.ingredients.map(i=>({name:i.name,unit:i.unit,quantity:Number((i.quantity/p.recipe.servings).toFixed(4))}));
  const actual=linked&&r?r.payload.ingredients.map(i=>({name:i.name,unit:i.unit,quantity:i.eaten===false?0:i.quantity,edibleGrams:i.edibleGrams})):null;
  const signature=(items:typeof planned,amount:boolean)=>JSON.stringify(items.map(i=>JSON.stringify([normalizeName(i.name),i.unit,...amount?[i.quantity]:[]])).sort());
  const same=actual&&signature(planned,false)===signature(actual,false),samePortion=same&&signature(planned,true)===signature(actual!,true)&&r!.payload.ingredients.every(i=>i.edibleGrams===undefined&&i.weightBasis!=='gross'&&i.confirmedGramsPerUnit===undefined);
  const status=!r?'尚未记录':!linked?'无法可靠匹配':r.payload.status==='skipped'?'明确跳过':r.payload.source!=='planned'||r.payload.recipeId!==p.recipe.id||!same?'替换餐食':samePortion?'按计划食用':'份量或称重已修改';
  const calc=calculateRecipe(p.recipe);rows.push({date:p.date,meal:p.meal,version:p.version,created:p.created,status,planned,actual,plannedMacros:Object.fromEntries(macroKeys.map(k=>[k,calc.missing[k]===0?calc.perServing[k]:null])),actualMacros:linked&&r?r.payload.status==='skipped'?{kcal:0,protein:0,carbs:0,fat:0}:r.result?.perServing??null:null});
 }
 const comparable=rows.filter(r=>!['尚未记录','无法可靠匹配'].includes(r.status)).length;
 return {rows,identifiable:rows.length,comparable,asPlanned:rows.filter(r=>r.status==='按计划食用').length,unmatched:logs.filter(l=>!used.has(l)&&l.meal!=='加餐').length,snacks:logs.filter(l=>l.meal==='加餐'&&l.payload.status==='consumed').length};
}
