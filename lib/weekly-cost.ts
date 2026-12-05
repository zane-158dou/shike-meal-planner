import {gramFactor,normalizeName,resolveIngredient} from './nutrition-engine.ts';
import {purchase} from './procurement-basket.ts';
import {buildPriceSnapshot,type ReadPublic} from './procurement-snapshot.ts';
import {ApiError} from './server-helpers.ts';
import type {WeeklyCostInput} from './weekly-cost-input.ts';
import type {WeeklyOptions} from './weekly-options.ts';

export const costName=(name:string)=>normalizeName(resolveIngredient({name,category:'',unit:'g',quantity:1},false).food?.nameZh??name);
export async function prepareWeeklyCost(names:string[],input:WeeklyCostInput,pantry:WeeklyOptions['pantry'],read:ReadPublic,now=Date.now()){
  const adjustments=new Map(input.adjustments.map(a=>[costName(a.name),a]));
  if(adjustments.size!==input.adjustments.length)throw new ApiError('同一食材不能重复设置报价。',422,'DUPLICATE_REFERENCE');
  const lines=[...new Set(names.map(costName))].sort().map(name=>({...adjustments.get(name),name,quantity:1,unit:'g'}));
  if(!lines.length)throw new ApiError('没有符合限制的候选食材。',422,'NO_WEEKLY_PLAN');
  const start=performance.now();let reads=0;
  const snapshot=await buildPriceSnapshot({region:input.region,lines},read,now,{onRead:()=>{reads++;}});
  const meta={snapshotId:snapshot.snapshotId,dataVersion:snapshot.dataVersion,mappingVersion:snapshot.mappingVersion,generatedAt:snapshot.generatedAt,
    region:snapshot.region,currency:snapshot.currency,budgetMinor:input.budgetMinor,mode:input.mode,upstreamReads:reads,prefetchedIngredients:lines.length,prefetchMs:Math.round(performance.now()-start)};
  const byName=new Map(snapshot.rows.map(r=>[r.line.name,r]));
  const stock=new Map<string,number>();
  // Only user-confirmed, measured edible stock; unquantified pantry tags never reduce demand.
  for(const p of pantry){const factor=gramFactor(p.unit??'');if(factor&&p.quantity)stock.set(costName(p.name),p.quantity*factor);}
  function evaluate(demand:Map<string,number>){
    const rows=Array.from(demand,([name,edibleGrams])=>{
      const usedStock=Math.min(edibleGrams,stock.get(name)??0),net=edibleGrams-usedStock;
      const r=byName.get(name),q=r?.status==='priced'?r.quote:undefined;
      // Nutritional demand is edible weight. Never silently treat shop gross weight as edible.
      const calculation=net&&q&&r?.line.ediblePercent?purchase({...r.line,quantity:net},q.spec,q.mode,q.minor):null;
      return {name,edibleGrams,usedStock,net,ediblePercent:r?.line.ediblePercent,quote:q,calculation,leftoverGross:calculation?calculation.purchased-calculation.gross:null,
        status:!net?'stock':calculation?'priced':q&&!r?.line.ediblePercent?'unknown-yield':r?.status??'no-quote',costMinor:net===0?0:calculation?.costMinor??null};
    });
    const known=rows.filter(r=>r.costMinor!==null),coverage=known.length/rows.length;
    const sum=known.reduce((s,r)=>s+r.costMinor!,0),subtotalMinor=known.length&&Number.isSafeInteger(sum)?sum:null;
    const totalMinor=coverage===1?subtotalMinor:null,over=totalMinor!==null&&totalMinor>meta.budgetMinor;
    const ratio=sum/meta.budgetMinor;
    return {rows,coverage,subtotalMinor,totalMinor,withinBudget:totalMinor===null?null:!over,
      penalty:(1-coverage)+coverage*ratio/(1+ratio),blocked:meta.mode==='hard'&&(totalMinor===null||over)};
  }
  return {meta,evaluate};
}
export type WeeklyPricing=Awaited<ReturnType<typeof prepareWeeklyCost>>;
