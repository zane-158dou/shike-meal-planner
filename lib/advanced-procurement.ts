import {z} from 'zod';
import {basketSchema,measure,purchase,version} from './procurement-basket.ts';
import type {PriceRecord,PriceSnapshot} from './procurement-snapshot.ts';
import {foods,databaseVersion} from './food-database.ts';

const qty=z.number().finite().min(0).max(1e6);
const index=z.number().int().min(0).max(95);
const lot=z.object({row:index,quantity:qty,unit:z.string().trim().min(1).max(20),used:qty,loss:z.number().min(0).max(100),
  purchased:z.string().date().optional(),expiry:z.string().date().optional(),confirmed:z.boolean()}).strict().refine(l=>l.used<=l.quantity&&(!l.purchased||!l.expiry||l.purchased<=l.expiry));
export const advancedSchema=z.object({basket:basketSchema,id:version,generatedAt:z.string().datetime(),useBy:z.string().date(),
  lots:z.array(lot).max(96),budgetMinor:z.number().int().min(0).max(1e8).optional(),extraStopMinor:z.number().int().min(0).max(1e6),
  sideDish:index.optional(),confirm:version.optional(),planRestricted:z.boolean()}).strict().superRefine((v,c)=>{
    if(v.lots.some(l=>l.row>=v.basket.lines.length)||new Set(v.lots.map(l=>l.row)).size!==v.lots.length||(v.sideDish!==undefined&&v.sideDish>=v.basket.lines.length))c.addIssue({code:'custom',message:'Invalid basket index'});
  });
export type AdvancedInput=z.infer<typeof advancedSchema>;
type Row=PriceSnapshot['rows'][number];
function balance(row:Row,lot:AdvancedInput['lots'][number]|undefined,today:string,useBy:string,quantity=row.line.quantity){
  const u=measure(row.line.unit),s=lot&&measure(lot.unit),gross=u&&(!row.line.ediblePercent||u.unit==='g')?quantity*u.size/(row.line.ediblePercent?row.line.ediblePercent/100:1):null;
  const reason=!lot?'未填写':!lot.confirmed?'未确认':!s||s.unit!==u?.unit?'单位不兼容':lot.purchased&&lot.purchased>today?'尚未购入':lot.expiry&&lot.expiry<useBy?'预计使用前已过期':'已确认';
  const available=reason==='已确认'?(lot!.quantity-lot!.used)*s!.size:0,loss=available*(lot?.loss??0)/100,
    used=Math.min(gross??0,available-loss),net=gross===null?null:Math.max(0,gross-used);
  return {name:row.line.name,unit:u?.unit??row.line.unit,gross,reason,loss,used,remaining:available-loss-used,net};
}
type Balance=ReturnType<typeof balance>;
function option(d:Balance,q:PriceRecord){
  const p=d.net&&purchase({name:d.name,unit:d.unit,quantity:d.net},q.spec,q.mode,q.minor);
  return p?{minor:p.costMinor,packs:p.packs,purchased:p.purchased,leftover:Math.max(0,p.purchased-d.net!),spec:q.spec,date:q.date,source:q.source,
    store:q.store?.premise_code??null,place:q.store?.premise_name??null,address:q.store?.address??null,district:q.store?.district??null,state:q.store?.state??null,product:q.item?.name??null}:null;
}
function choices(s:PriceSnapshot,demands:Balance[]){return s.rows.map((r,i)=>(r.offers??(r.quote?[r.quote]:[])).flatMap(q=>option(demands[i],q)??[]));}
type Options=ReturnType<typeof choices>;
function plan(d:Balance[],opts:Options,stores:number[]|null,budget?:number){
  const rows=d.map((v,i)=>{const options=opts[i].filter(o=>!stores||o.store===null||stores.includes(o.store));
    const buy=(stores?options.sort((a,b)=>a.minor-b.minor||(a.store??0)-(b.store??0)):options)[0]??null;return {...v,buy};});
  const known=rows.filter(r=>r.net===0||r.buy),sum=known.reduce((n,r)=>n+(r.buy?.minor??0),0);
  const subtotal=known.length&&Number.isSafeInteger(sum)?sum:null;
  return {rows,subtotal,coverage:known.length,total:rows.length,stores:[...new Set(rows.flatMap(r=>r.buy?.store?[r.buy.store]:[]))],
    budget:budget===undefined?'未设置':subtotal!==null&&subtotal>budget?'已覆盖小计超预算':known.length===rows.length&&subtotal!==null?'预算内':'缺价，无法判断'};
}
// Reviewed substitutions: raw mass, steamed vegetable side only. Never swap an entire recipe or infer suitability from protein similarity.
const steamedSidePairs:Record<string,string>={'fdc-170379':'fdc-170393','fdc-170393':'fdc-170379'};
const nutrients=['kcal','protein','fat','carbs','fiber'] as const;
export async function optimizeProcurement(s:PriceSnapshot,input:AdvancedInput,restricted:boolean,now=Date.now()){
  const today=new Date(now+8*3600000).toISOString().slice(0,10),by=input.useBy<today?today:input.useBy;
  const lots=new Map(input.lots.map(l=>[l.row,l]));const demands=s.rows.map((r,i)=>balance(r,lots.get(i),today,by));
  const original=plan(demands,choices(s,demands),null,input.budgetMinor);
  let proposal=null, applied=false;
  if(input.sideDish!==undefined&&!restricted&&!input.planRestricted){
    const i=input.sideDish,r=s.rows[i],j=s.rows.findIndex(t=>t.ingredientId===steamedSidePairs[r.ingredientId]),t=s.rows[j];
    const a=foods.find(f=>f.foodId===r.ingredientId),b=foods.find(f=>f.foodId===t?.ingredientId);
    // Both confirmed edible raw masses, no unknown yield/processed product. Compare the same source, store and collection date.
    if(a&&b&&r.calculation?.unit==='g'&&t.calculation?.unit==='g'&&r.line.ediblePercent===100&&t.line.ediblePercent===100&&
      r.preparationState==='raw'&&t.preparationState==='raw'&&nutrients.every(k=>a.per100g[k]!==null&&b.per100g[k]!==null)&&[r,t].every(x=>x.match.method==='manual'||x.match.reviewedIdentity===true)&&
      r.quote?.source===t.quote?.source&&r.quote?.date===t.quote?.date&&r.quote?.store?.premise_code===t.quote?.store?.premise_code){
      const grams=r.calculation.gross,added=Math.max(1,Math.round(grams*Math.min(1.2,Math.max(.8,a.per100g.kcal/b.per100g.kcal))));
      const alternate=[...demands];alternate[i]=balance(r,lots.get(i),today,by,0);alternate[j]=balance(t,lots.get(j),today,by,t.line.quantity+added/measure(t.line.unit)!.size);
      const after=plan(alternate,choices(s,alternate),null,input.budgetMinor);
      if(after.coverage===original.coverage&&after.subtotal!==null&&original.subtotal!==null&&after.subtotal<original.subtotal){
        const evidence={from:r.line.name,to:t.line.name,grams,added,delta:Object.fromEntries(nutrients.map(k=>[k,+(b.per100g[k]!*added/100-a.per100g[k]!*grams/100).toFixed(2)])),
          databaseVersion,foodSources:[a.sourceUrl,b.sourceUrl],before:original.subtotal,after:after.subtotal,quotes:[r.quote!,t.quote!].map(q=>({source:q.source,date:q.date,minor:q.minor,spec:q.spec,url:q.url}))};
        const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([s.snapshotId,input.lots,input.useBy,i,evidence])));
        const token=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');proposal={...evidence,token};
        if(input.confirm===token){applied=true;demands.splice(0,demands.length,...alternate);}
      }
    }
  }
  const opts=choices(s,demands),reference=plan(demands,opts,null,input.budgetMinor);
  // Rank by number of supported rows then premise ID. Cap candidate premises BEFORE enumeration.
  const counts=new Map<number,number>();for(const options of opts)for(const id of new Set(options.map(o=>o.store)))if(id)counts.set(id,(counts.get(id)??0)+1);
  const codes=[...counts.keys()].sort((a,b)=>counts.get(b)!-counts.get(a)!||a-b).slice(0,8);
  type Plan=typeof reference;let single:Plan|null=null,cost:Plan|null=null,balanced:Plan|null=null,examined=0;
  const score=(p:Plan)=>p.subtotal!+Math.max(0,p.stores.length-1)*input.extraStopMinor;
  function consider(ids:number[]){examined++;const p=plan(demands,opts,ids,input.budgetMinor);
    // A constrained subset cannot add coverage. Equal count therefore means the identical row set.
    if(p.coverage!==reference.coverage||p.subtotal===null||!p.stores.length)return;
    if(ids.length===1&&(!single||p.subtotal<single.subtotal!))single=p;
    if(!cost||p.subtotal<cost.subtotal!||(p.subtotal===cost.subtotal&&p.stores.length<cost.stores.length))cost=p;
    if(!balanced||score(p)<score(balanced)||(score(p)===score(balanced)&&p.stores.length<balanced.stores.length))balanced=p;
  }
  for(const id of codes)consider([id]);for(const [i,id] of codes.entries())for(const other of codes.slice(i+1))consider([id,other]);
  const strategies: Array<{labels:string[],plan:Plan}>=[];
  function add(label:string,p:Plan|null){if(!p)return;const existing=strategies.find(x=>x.plan.rows.every((r,i)=>r.buy?.store===p.rows[i].buy?.store&&r.buy?.minor===p.rows[i].buy?.minor));if(existing)existing.labels.push(label);else strategies.push({labels:[label],plan:p});}
  add('当前报价顺序',reference);add('单店优先',single);add('成本优先',cost);add('平衡',balanced);
  return {snapshotId:s.snapshotId,examined,strategies,proposal,applied,baseline:s.knownSubtotalMinor,baselineCoverage:s.coverage.priced,singleAvailable:!!single,
    storeCoverage:counts.size,acceptedStores:codes.length,useBy:by};
}
export type AdvancedResult=Awaited<ReturnType<typeof optimizeProcurement>>;
