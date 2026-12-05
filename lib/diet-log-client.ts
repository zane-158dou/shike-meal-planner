// Browser-safe wire schemas. Do not import the server-only nutrition catalog here.
import { z } from 'zod';
import type { LogMutation } from './diet-log.ts';
const number=z.number().finite().nonnegative();
const nutrients=<T extends z.ZodTypeAny>(n:T)=>z.object({kcal:n,protein:n,carbs:n,fat:n,fiber:n,iron:n,calcium:n,vitaminC:n,sodium:n});
const result=z.object({databaseVersion:z.string().min(1),perServing:nutrients(number.nullable()),coverage:number.max(1),missing:nutrients(number.int()),status:z.enum(['已核算','部分核算','需要确认食材'])});
const ingredient=z.object({
  name:z.string().trim().min(1).max(50),quantity:number.max(50000),unit:z.string().min(1).max(12),
  category:z.enum(['蔬菜水果','肉蛋水产','主食杂粮','豆奶制品','调味配料']),edibleGrams:number.max(50000).optional(),
  weightBasis:z.enum(['edible','gross']).optional(),confirmedGramsPerUnit:number.positive().max(50000).optional(),
  state:z.enum(['raw','cooked','unspecified']).optional(),eaten:z.boolean().optional(),foodId:z.string().min(1).max(64).optional(),
  labelPer100g:z.object({kcal:number.max(900),protein:number.max(100),carbs:number.max(100),fat:number.max(100)}).optional(),
});
const payload=z.object({title:z.string().min(1),status:z.enum(['consumed','skipped']),source:z.enum(['planned','manual']),planRef:z.object({id:z.string().uuid(),version:number.int().positive(),slot:z.string().max(160)}).optional(),recipeId:z.string().optional(),ingredients:z.array(ingredient).max(30)});
const record=z.object({date:z.string().date(),meal:z.enum(['早餐','午餐','晚餐','加餐']),version:number.int().positive(),payload,result:result.nullable(),updatedAt:z.string().datetime(),id:z.string().uuid().optional()});
const list=z.object({records:z.array(record)}),save=z.object({record}),remove=z.object({deleted:z.literal(true)});
const errorBody=z.object({error:z.string().trim().min(1).max(300),code:z.string().optional()});
export async function readDietResponse<S extends z.ZodTypeAny>(response:Response,schema:S):Promise<z.output<S>> {
  const json=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json';
  const value:unknown=json?await response.json().catch(()=>null):null;
  if(!response.ok){const e=errorBody.safeParse(value);throw new Error(e.success?e.data.error:'饮食记录服务暂不可用，请重试。');}
  const parsed=schema.safeParse(value);
  if(!parsed.success)throw new Error('饮食记录响应无效，请重新读取。');
  return parsed.data;
}
export function request(account:string,path:string,body?:undefined,signal?:AbortSignal):Promise<z.infer<typeof list>>;
export function request(account:string,path:string,body:Extract<LogMutation,{action:'save'}>,signal?:AbortSignal):Promise<z.infer<typeof save>>;
export function request(account:string,path:string,body:Extract<LogMutation,{action:'delete'}>,signal?:AbortSignal):Promise<z.infer<typeof remove>>;
export async function request(account:string,path:string,body?:LogMutation,signal?:AbortSignal){
  const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',headers:{'X-Shike-Expected-Account':account,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});
  if(!body)return readDietResponse(response,list);
  if(body.action==='save')return readDietResponse(response,save);
  return readDietResponse(response,remove);
}
