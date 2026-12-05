// Browser-safe: aggregate stored accounting results without loading the food catalog.
import type { DietLog } from './diet-log.ts';

const macros=['kcal','protein','carbs','fat'] as const;
type Macro=typeof macros[number];
export function summarizeDietDay(records:readonly Pick<DietLog,'meal'|'payload'|'result'>[]) {
  const consumed=records.filter(r=>r.payload.status==='consumed');
  const skipped=records.length-consumed.length;
  const regular:Record<string,string>={早餐:'早餐',午餐:'午餐',晚餐:'晚餐',breakfast:'早餐',lunch:'午餐',dinner:'晚餐'};
  const unrecorded=3-new Set(records.flatMap(r=>Object.hasOwn(regular,r.meal)?[regular[r.meal]]:[])).size;
  const totals:Record<Macro,number|null>={kcal:null,protein:null,carbs:null,fat:null};
  const macroCoverage={kcal:0,protein:0,carbs:0,fat:0};
  let slots=0,complete=0;
  for(const {payload,result} of consumed){
    // A title-only meal counts as one unknown observation; all explicitly uneaten as one known zero.
    const count=Math.max(1,payload.ingredients.filter(i=>i.eaten!==false && i.quantity>0).length);
    slots+=count;
    complete+=count*(result?.coverage??0);
    for(const k of macros){
      const value=result?.perServing?.[k];
      if(value==null||!Number.isFinite(value)||value<0)continue;
      totals[k]=(totals[k]??0)+value;
      // Older saved accounting may have a subtotal but no denominator; retain the subtotal only.
      const missing=result?.missing?.[k];
      if(missing!==undefined && Number.isInteger(missing)&&missing>=0)macroCoverage[k]+=Math.max(0,count-missing);
    }
  }
  for(const k of macros){
    macroCoverage[k]=slots?macroCoverage[k]/slots:skipped?1:0;
    if(!slots&&skipped)totals[k]=0;
  }
  return {recorded:records.length,consumed:consumed.length,skipped,unrecorded,totals,macroCoverage,coverage:slots?complete/slots:skipped?1:0,observationCount:slots,knownObservations:complete};
}
