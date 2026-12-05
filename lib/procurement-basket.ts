import { z } from 'zod';
import {malaysiaStates,malaysiaDistricts,malaysiaBrands} from './malaysia-brands.ts';

const text = z.string().trim().min(1).max(80).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const amount = z.number().finite().positive().max(1_000_000);
const code = z.number().int().positive().max(999999999);
export const version = z.string().regex(/^[0-9a-f]{64}$/);
export const product = z.object({item_code:code, name:text, unit:text, item_group:text});
export type Product = z.infer<typeof product>;
export const regionSchema = z.object({country:z.enum(['MY','CN']), state:text.optional(), district:text.optional(),
  area:z.enum(['Sepang','Kota Warisan','Cyberjaya','Nilai']).optional(), brand:text.optional(), premise:code.optional(),
  maxAgeDays:z.number().int().min(1).max(62)}).strict().refine(r=>r.country==='CN'?(!r.area&&!r.premise&&!r.brand):
  (!r.state||malaysiaStates.includes(r.state))&&(!r.district||!!r.state&&malaysiaDistricts(r.state).includes(r.district))&&
  (!r.brand||malaysiaBrands.some(b=>b.enabled&&b.id===r.brand)), 'Unknown public region filter');
export const procurementLineSchema = z.object({name:text, unit:text, quantity:amount, ediblePercent:z.number().min(1).max(100).optional(),
  confirmation:z.object({code, version, mode:z.enum(['bulk','pack'])}).strict().optional(),
  reference:z.object({minor:z.number().int().positive().max(10_000_000), currency:z.enum(['MYR','CNY']),
    spec:text, mode:z.enum(['bulk','pack']), date:z.string().date()}).strict().optional()}).strict();
export const basketSchema = z.object({region:regionSchema, lines:z.array(procurementLineSchema).min(1).max(96)}).strict().refine(
  b=>b.lines.every(l=>!l.reference||l.reference.currency===currencyFor(b.region.country)), 'Currency mismatch');
export type Basket = z.infer<typeof basketSchema>;
export type Line = Basket['lines'][number];
export const currencyFor = (country:'MY'|'CN'):'MYR'|'CNY' => country==='MY'?'MYR':'CNY';
const units:Record<string,[string,number]> = Object.fromEntries(Object.entries({
  g:['g','克'],kg:['kg','千克','公斤'],ml:['ml','毫升'],l:['l','升'],piece:['个','件','粒','只','枚','biji','pcs','piece'],
  bag:['袋','bag'],box:['盒','box'],can:['罐','can'],bottle:['瓶','bottle'],
}).flatMap(([key,names])=>names.map(name=>[name,[key==='kg'?'g':key==='l'?'ml':key,['kg','l'].includes(key)?1000:1]])));
export function measure(spec:string){
  const m=/^\s*(\d+(?:\.\d+)?)?\s*([\p{L}]+)\s*$/u.exec(spec.normalize('NFKC').toLowerCase());
  const unit=m&&Object.hasOwn(units,m[2])&&units[m[2]], n=Number(m?.[1]??1);
  return unit&&n>0&&n<=1e6?{unit:unit[0],size:n*unit[1]}:null;
}
/** Before matching products, combine identical raw names and compatible dimensions from plan + extras. Never merge confirmed quotes. */
export function aggregateDemand(items:Line[]):Line[]{
  const grouped=new Map<string,Line>(),result:Line[]=[];
  for(const item of items){const m=measure(item.unit),key=JSON.stringify([item.name.normalize('NFKC').trim().toLowerCase(),m?.unit??item.unit]);
    if(item.confirmation||item.reference||item.ediblePercent!==undefined){result.push({...item});continue;}
    const prior=grouped.get(key);if(prior){prior.quantity+=item.quantity*(m?.size??1)/(measure(prior.unit)?.size??1);}
    else{const copy={...item};grouped.set(key,copy);result.push(copy);}
  }return result;
}
export function purchase(line:Line,spec:string,mode:'bulk'|'pack',minor:number){
  const consumed=measure(line.unit), priced=measure(spec);
  if(!consumed||!priced||consumed.unit!==priced.unit||(line.ediblePercent!==undefined&&consumed.unit!=='g'))return null;
  if(mode==='bulk'&&!['g','ml'].includes(priced.unit))return null; // discrete items cannot be sold as fractional packages
  const consumedQuantity=line.quantity*consumed.size, gross=consumedQuantity/(line.ediblePercent===undefined?1:line.ediblePercent/100);
  const ratio=gross/priced.size, packs=mode==='pack'?Math.ceil(Number(ratio.toPrecision(14))):null;
  const costMinor=Math.round((packs??ratio)*minor);
  return Number.isSafeInteger(costMinor)?{unit:priced.unit,consumedQuantity,edibleQuantity:line.ediblePercent===undefined?null:consumedQuantity,
    gross,pricedQuantity:priced.size,packs,purchased:(packs??ratio)*priced.size,costMinor}:null;
}
export function fresh(date:string,days:number,now:number){
  const today=Math.floor((now+8*3600000)/86400000), parsed=Date.parse(date+'T00:00:00Z');
  if(!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==date)return false;
  const age=today-parsed/86400000;return age>=0&&age<days;
}
