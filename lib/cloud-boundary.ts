import {requireAccount} from './auth-session';
import {ApiError,boundedText} from './server-helpers';

export async function cloudAccount(request:Request) {
  const account=await requireAccount(request),expected=request.headers.get('x-shike-expected-account');
  if(expected!==null&&expected!==account.id) throw new ApiError('账号已切换，请刷新后重试。',401,'AUTH_REQUIRED');
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if(((request.method!=='GET'||origin!==null)&&origin!==new URL(request.url).origin)||(site!==null&&site!=='same-origin')) throw new ApiError('请从本站发起请求。',403,'ORIGIN_MISMATCH');
  return account;
}
export async function cloudBody(request:Request,maxBytes=128*1024):Promise<Record<string,unknown>> {
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new ApiError('请使用 JSON。',415,'JSON_REQUIRED');
  const raw=await boundedText(request,maxBytes);
  try {const v:unknown=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v as Record<string,unknown>;}catch{throw new ApiError('无效的 JSON 对象。',400,'INVALID_JSON');}
}
export async function cloudDb():Promise<D1Database> {
  const {env}=await import('cloudflare:workers');if(!env.DB)throw new ApiError('云端存储不可用。',503,'CLOUD_UNAVAILABLE');return env.DB;
}
