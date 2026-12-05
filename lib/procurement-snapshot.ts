import {z} from 'zod';
import aliases from '../procurement/ingredient-aliases.json' with {type:'json'};
import {resolveIngredient} from './nutrition-engine.ts';
import {normalizeProcurementText as normalize} from './procurement-normalization.ts';
import {basketSchema,currencyFor,fresh,product,purchase,version,type Basket,type Line,type Product} from './procurement-basket.ts';

const reviewed = new Map([
  ['tomato',{id:'fdc-170457',code:114,name:'TOMATO'}],['timun',{id:'fdc-168409',code:113,name:'TIMUN'}],
  ['lobak merah',{id:'fdc-170393',code:109,name:'LOBAK MERAH'}],['brokoli',{id:'fdc-170379',code:1479,name:'BROKOLI'}],
  ['kangkung',{id:'ingredient:kangkung',code:1559,name:'KANGKUNG'}],
]);
const officialUrl='https://data.gov.my/data-catalogue/pricecatcher';
function identify(name:string){
  const food=resolveIngredient({name,category:'',quantity:1,unit:'g'},false).food;
  const n=normalize(name), names=new Set([n,...(food?.preparationState==='raw'?[food.nameZh,...food.aliases].map(normalize):[])]);
  const matches=aliases.filter(group=>group.flat().some(a=>names.has(normalize(a))));
  // Only send terms from the maintained public dictionary. Never forward arbitrary basket text.
  const terms=[...new Set(matches.map(group=>String(group[0])))];
  const q=terms.length===1?terms[0]:terms.every(t=>t.startsWith('ayam '))&&terms.length?'ayam':terms.includes('kentang')?'kentang':null;
  return {q,id:food?.foodId||(q&&reviewed.get(q)?.id)||'ingredient:'+ (q??n),preparationState:food?.preparationState??null};
}
const quoteRow=z.object({item_code:z.number().int(),item_name:z.string(),unit:z.string(),price_sen:z.number().int().positive().max(10000000),
  collected_on:z.string().date(),premise_code:z.number().int().positive(),premise_name:z.string().min(1).max(240),address:z.string().max(500).optional(),state:z.string(),district:z.string(),brand_id:z.string().nullable()});
function withinArea(p:z.infer<typeof quoteRow>,area:Basket['region']['area']){
  if(!area)return true;
  const state=normalize(p.state);if(area==='Sepang')return state==='selangor'&&normalize(p.district)==='sepang';
  const states=area==='Nilai'?['negeri sembilan']:area==='Cyberjaya'?['selangor',normalize('W.P. Putrajaya')]:['selangor'];
  return states.includes(state)&&(' '+normalize([p.premise_name,p.address,p.district].filter(Boolean).join(' '))+' ').includes(' '+normalize(area)+' ');
}
export type PriceRecord={source:'PriceCatcher'|'user',url:string|null,currency:'MYR'|'CNY',minor:number,spec:string,date:string,
  mode:'pack'|'bulk',store?:z.infer<typeof quoteRow>,item?:Product};
type Match={method:'none'|'reviewed'|'confirmed'|'manual',candidates:Product[],selected?:Product,reviewedIdentity?:boolean};
type Result={status:'priced'|'unknown-unit'|'no-quote'|'confirm'|'unavailable'|'unmapped'|'stale'|'limit',match:Match,quote?:PriceRecord,offers?:PriceRecord[],calculation?:ReturnType<typeof purchase>};
const empty:Match={method:'none',candidates:[]};
export interface ProcurementPriceProvider { resolve(line:Line):Promise<Result> }
function priced(line:Line,match:Match,quote:PriceRecord):Result{
  const calculation=purchase(line,quote.spec,quote.mode,quote.minor);
  return {status:calculation?'priced':'unknown-unit',quote,match,calculation};
}
export class UserReferencePriceProvider implements ProcurementPriceProvider {
  readonly region:Basket['region'];readonly now:number;
  constructor(region:Basket['region'],now:number){this.region=region;this.now=now;}
  async resolve(line:Line):Promise<Result>{
    const ref=line.reference;if(!ref)return {status:'no-quote',match:empty};
    if(!fresh(ref.date,this.region.maxAgeDays,this.now))return {status:'stale',match:empty};
    return priced(line,{method:'manual',candidates:[]},{...ref,source:'user',url:null});
  }
}
export type ReadPublic=(resource:string,search:string)=>Promise<Response>;
const cachesByReader=new WeakMap<ReadPublic,Map<string,{expires:number,data:unknown}>>();
class Limit extends Error {}
function publicReader(read:ReadPublic,onRead?:()=>void){
  const pageCache=cachesByReader.get(read)??new Map<string,{expires:number,data:unknown}>();cachesByReader.set(read,pageCache);
  const pending=new Map<string,Promise<unknown>>();let reads=0;const deadline=Date.now()+10000;
  return (resource:string,params:Record<string,string>)=>{
    const search=new URLSearchParams(params).toString(), key=resource+'?'+search,cached=pageCache.get(key);
    if(cached&&cached.expires>Date.now())return Promise.resolve(cached.data);
    const prior=pending.get(key);if(prior)return prior;
    if(reads>=21||Date.now()>deadline)throw new Limit();reads++;onRead?.();
    const next=(async()=>{const res=await read(resource,search);if(!res.ok)throw Error('Catalogue unavailable');
      const data:unknown=await res.json();if(pageCache.size>=128)pageCache.delete(pageCache.keys().next().value!);
      pageCache.set(key,{expires:Date.now()+30000,data});return data;})();
    pending.set(key,next);return next;
  };
}
class PriceCatcherProvider implements ProcurementPriceProvider {
  readonly region:Basket['region'];readonly dataVersion:string;readonly get:ReturnType<typeof publicReader>;readonly now:number;
  constructor(region:Basket['region'],dataVersion:string,get:ReturnType<typeof publicReader>,now:number){
    this.region=region;this.dataVersion=dataVersion;this.get=get;this.now=now;
  }
  async resolve(line:Line):Promise<Result>{
    const {q,id,preparationState}=identify(line.name);if(!q)return {status:'unmapped',match:empty};
    const v=this.dataVersion, schema=z.object({version:z.literal(v),rows:z.array(product).max(12)});
    const page=schema.parse(await this.get('items',{q,limit:'12',version:v}));
    // Search also finds flavoured/prepared products (e.g. sardines in tomato sauce).
    const rows=page.rows.filter(i=>normalize(i.name)===q||normalize(i.name).startsWith(q+' '));
    const trusted=reviewed.get(q), exact=rows.find(i=>id===trusted?.id&&(!preparationState||preparationState==='raw')&&i.item_code===trusted?.code&&i.name===trusted.name&&i.unit==='1kg'&&i.item_group==='BARANGAN SEGAR');
    const confirmed=line.confirmation?.version===v&&rows.find(i=>i.item_code===line.confirmation?.code);
    const item=line.confirmation?confirmed:exact;
    const match:Match={method:item?(confirmed?'confirmed':'reviewed'):'none',candidates:rows,selected:item||undefined,reviewedIdentity:!!item&&item===exact};
    if(!item)return {status:rows.length?'confirm':'unmapped',match};
    const r=this.region, params:Record<string,string>={item_code:String(item.item_code),version:v,max_age_days:String(r.maxAgeDays),limit:'8',sort:'recent'};
    for(const key of ['state','district','area','brand'] as const)if(r[key])params[key]=r[key];
    if(r.premise)params.premise_code=String(r.premise);
    const {rows:prices}=z.object({version:z.literal(v),rows:z.array(quoteRow).max(8)}).parse(await this.get('prices',params));
    const scoped=prices.filter(p=>p.item_code===item.item_code&&p.item_name===item.name&&p.unit===item.unit&&
      withinArea(p,r.area)&&(!r.premise||p.premise_code===r.premise)&&(!r.brand||p.brand_id===r.brand)&&
      (!r.state||normalize(p.state)===normalize(r.state))&&(!r.district||normalize(p.district)===normalize(r.district)));
    const offers:PriceRecord[]=scoped.filter(p=>fresh(p.collected_on,r.maxAgeDays,this.now)).map(p=>({source:'PriceCatcher',url:officialUrl,currency:'MYR',minor:p.price_sen,spec:item.unit,date:p.collected_on,
      mode:confirmed?line.confirmation!.mode:'bulk',store:p,item}));
    if(!offers.length)return {status:scoped.length?'stale':'no-quote',match};
    return {...priced(line,match,offers[0]),offers};
  }
}
function freezeSnapshot<T>(value:T):T {
  if(value!==null&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freezeSnapshot(child);
    Object.freeze(value);
  }
  return value;
}
export async function buildPriceSnapshot(input:Basket,read:ReadPublic,now=Date.now(),options:{generatedAt?:string;account?:string;onRead?:()=>void}={}){
  const {generatedAt=new Date(now).toISOString(),account='',onRead}=options;
  const {region,lines}=basketSchema.parse(input),get=publicReader(read,onRead),manual=new UserReferencePriceProvider(region,now);
  let dataVersion:string|null=null;
  if(region.country==='MY'&&lines.some(l=>!l.reference&&identify(l.name).q))try{
    dataVersion=z.object({version}).parse(await get('status',{})).version;
  }catch{/* Retain manual prices and explicit unavailability. */}
  const provider=dataVersion&&new PriceCatcherProvider(region,dataVersion,get,now);
  const evaluate=async(line:Line)=>{
    const identity=identify(line.name);let result:Result;
    try{result=line.reference?await manual.resolve(line):region.country==='CN'?{status:'no-quote',match:empty}:
      !identity.q?{status:'unmapped',match:empty}:provider?await provider.resolve(line):{status:'unavailable',match:empty};}
    catch(e){result={status:e instanceof Limit?'limit':'unavailable',match:empty};}
    return {ingredientId:identity.id,preparationState:identity.preparationState,line,...result};
  };
  const rows:Array<Awaited<ReturnType<typeof evaluate>>>=[];let cursor=0;
  await Promise.all(Array.from({length:3},async()=>{while(cursor<lines.length){const i=cursor++;rows[i]=await evaluate(lines[i]);}}));
  const pricedRows=rows.filter(r=>r.calculation), known=pricedRows.reduce((n,r)=>n+r.calculation!.costMinor,0);
  const snapshot={schemaVersion:1,mappingVersion:'my-reviewed-1',generatedAt,region,currency:currencyFor(region.country),dataVersion,rows,
    coverage:{priced:pricedRows.length,total:rows.length,official:pricedRows.filter(r=>r.quote?.source==='PriceCatcher').length},
    knownSubtotalMinor:pricedRows.length&&Number.isSafeInteger(known)?known:null};
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([account,snapshot])));
  return freezeSnapshot({...snapshot,snapshotId:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')});
}
export type PriceSnapshot=Awaited<ReturnType<typeof buildPriceSnapshot>>;
