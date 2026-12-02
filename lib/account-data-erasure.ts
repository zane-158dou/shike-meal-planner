import { ApiError } from './server-helpers.ts';

// The new Supabase sb_secret key is only an apikey, not a bearer JWT. No caller-controlled URL.
export function providerRemoval(project:string,adminKey:string,proof:{issuer:string;subject:string},send:typeof fetch=fetch){
  const unavailable=()=>new ApiError('邮箱身份删除服务未配置或暂不可用。',503,'PROVIDER_ERASURE_FAILED');
  let url;try{url=new URL(project);}catch{throw unavailable();}
  if(url.href!==url.origin+'/'||url.protocol!=='https:'||proof.issuer!==url.origin+'/auth/v1'||!/^sb_secret_[\w-]+$/.test(adminKey)||!/^([0-9a-f]{8})(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(proof.subject))throw unavailable();
  return async()=>{const r=await send(`${proof.issuer}/admin/users/${proof.subject}`,{method:'DELETE',headers:{apikey:adminKey},redirect:'manual',signal:AbortSignal.timeout(9000)});if(!r.ok)throw unavailable();};
}
