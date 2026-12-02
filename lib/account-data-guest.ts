import { z } from 'zod';
import { preferencesSchema, mealName } from './fitness-planning-schema.ts';

// Shared projection: objects strip unknown properties at every level. No opaque payloads,
// generated offline text, source URLs, connector configuration, biometrics or storage dumps.
const text = (max:number) => z.string().max(max);
const number = z.number().finite().nonnegative().max(10000000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().startsWith(s);});
const fingerprint=z.string().regex(/^[a-z0-9]{1,7}-[a-z0-9]{1,7}$/);
const day=z.number().int().min(0).max(6), people=z.number().int().min(1).max(12);
const strings=(max:number,n:number)=>z.array(text(max)).max(n);
const ingredient=z.object({name:text(80).min(1),quantity:number,unit:text(24),category:text(48)});
const shopping=ingredient.extend({id:text(180),recipes:strings(100,32)});
const common={title:text(100).min(1),description:text(1200),servings:people,minutes:z.number().int().positive().max(1440),steps:strings(1200,64).min(1),ingredients:z.array(ingredient).min(1).max(100),source:text(180).optional()};
const recipe=z.object({...common,id:text(100).min(1),tags:strings(48,30),tone:text(40).default('green'),emoji:text(16).default('🍽️')});
const slot=z.object({id:text(100).min(1),day,meal:mealName,recipe});
const workspace=z.object({version:z.literal(1),preferences:preferencesSchema,slots:z.array(slot).min(1).max(21),startDate:date,checked:strings(180,1000).default([]),extras:z.array(shopping).max(100).default([])});
const macro=number.nullable();
const model=z.object({title:text(180).min(1),scope:z.discriminatedUnion('kind',[z.object({kind:z.literal('plan')}),z.object({kind:z.literal('recipe'),slotId:text(100)}),z.object({kind:z.literal('day'),day})]),people,startDate:date,
  meals:z.array(z.object({...common,id:text(100),recipeId:text(100),day,meal:mealName,date,nutrition:z.object({kcal:macro,protein:macro,carbs:macro,fat:macro}),partial:z.boolean()})).min(1).max(21),
  shopping:z.array(z.object({category:text(48),items:z.array(shopping).max(500)})).max(50)});
const style=z.enum(['classic','minimal','warm']);
export const guestItem=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('workspace'),workspace}), z.object({kind:z.literal('custom'),recipe}),
  z.object({kind:z.literal('favorite'),favorite:z.object({id:z.string().regex(/^[a-z0-9]{1,7}-[a-z0-9]{1,7}-(classic|minimal|warm)$/),model,style})}),
  z.object({kind:z.literal('checks'),id:fingerprint,checked:strings(180,1000)})]);
export type GuestItem=z.infer<typeof guestItem>;
export const MAX_ITEM=384*1024;
export function canonical(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  return JSON.stringify(value);
}
export async function itemIdentity(account:string,item:GuestItem){
  const raw=canonical([1,account,item]); const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
  return {digest,id:`${digest.slice(0,8)}-${digest.slice(8,12)}-5${digest.slice(13,16)}-a${digest.slice(17,20)}-${digest.slice(20,32)}`};
}
export function previewGuest(s:Storage):GuestItem[]{
  const read=(key:string,fallback:string)=>{const raw=s.getItem(key)??fallback;if(raw.length>6*1024*1024)throw Error('旧数据过大。');return JSON.parse(raw);};
  const items:GuestItem[]=[];
  const add=(raw:unknown)=>{const item=guestItem.parse(raw);if(new TextEncoder().encode(JSON.stringify(item)).length>MAX_ITEM||items.length>=400)throw Error('单次导入超出上限。');items.push(item);};
  const w=read('shike.workspace.v1','null');if(w!==null){add({kind:'workspace',workspace:w});for(const r of z.array(z.unknown()).max(120).parse(w.customRecipes??[]))add({kind:'custom',recipe:r});}
  for(const f of z.array(z.unknown()).max(150).parse(read('shike.share.favorites.v1','[]')))add({kind:'favorite',favorite:f});
  const prefix='shike.share.checks.v1.';if(s.length>4096)throw Error('本机记录过多。');
  for(let i=0;i<s.length;i++){const key=s.key(i);if(key?.startsWith(prefix)&&fingerprint.safeParse(key.slice(prefix.length)).success)add({kind:'checks',id:key.slice(prefix.length),checked:read(key,'[]')});}
  return items;
}
export function favoriteSlots(f:Extract<GuestItem,{kind:'favorite'}>){return f.favorite.model.meals.map(m=>({id:m.id,day:m.day,meal:m.meal,recipe:recipe.parse({...m,id:m.recipeId,tags:[]})}));}
