import { cloudAccount,cloudBody,cloudDb } from '../../../lib/cloud-boundary';
import { getAuthProvider } from '../../../lib/auth-provider';
import { reserveAuthAttempt,sessionCookie } from '../../../lib/auth-session';
import { ApiError,errorResponse,jsonResponse,runtimeSecret } from '../../../lib/server-helpers';
import { favoriteSlots, MAX_ITEM, type GuestItem } from '../../../lib/account-data-guest';
import { importItem,exportPage,authorizeErase,eraseLocal } from '../../../lib/account-data-store';
import { providerRemoval } from '../../../lib/account-data-erasure';
import { saveHistory,saveFavorite } from '../../../lib/history-store';

async function materialize(a:string,id:string,item:GuestItem){
  if(item.kind==='workspace'){
    const {preferences,slots,startDate,extras,checked}=item.workspace;
    await saveHistory(a,id,`游客餐单 · ${startDate}`,0,{preferences,slots,startDate,extras,checked,method:'manual',mode:'ordinary'});
    // Import known v1 defaults only. Never infer health values, and never replace an existing dietary profile.
    const dietary={defaults:preferences,hard:{allergies:[],exclusions:[],dietaryPattern:'omnivore',lactoseFree:false},soft:{liked:[],disliked:[],pantry:[],cuisines:[],equipment:[],methods:[],flavors:[],skill:''}};
    await (await cloudDb()).prepare(`INSERT INTO account_profiles(account_id,dietary,updated_at) VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET dietary=excluded.dietary,updated_at=excluded.updated_at WHERE account_profiles.dietary IS NULL`).bind(a,JSON.stringify(dietary),new Date().toISOString()).run();
  }else if(item.kind==='custom'){await saveFavorite(a,id,'recipe',item.recipe.title,{recipe:item.recipe});}
  else if(item.kind==='favorite'){
    const slots=favoriteSlots(item),single=item.favorite.model.scope.kind==='recipe'&&slots.length===1;
    await saveFavorite(a,id,single?'recipe':'combo',item.favorite.model.title,single?{recipe:slots[0].recipe}:{slots});
  }
}
export async function GET(request:Request){try{
  const account=await cloudAccount(request),q=new URL(request.url).searchParams,db=await cloudDb();
  if(q.get('view')==='export')return jsonResponse(await exportPage(db,account.id,q.get('cursor')));
  if(q.get('view')==='status')return jsonResponse({counts:(await db.prepare('SELECT status,count(*) AS count FROM account_imports WHERE account_id=? GROUP BY status').bind(account.id).all()).results});
  throw new ApiError('未知的数据操作。');
}catch(e){return errorResponse(e);}}
export async function POST(request:Request){try{
  const a=await cloudAccount(request),body=await cloudBody(request,MAX_ITEM+512);
  if(body.action==='import')return jsonResponse(await importItem(await cloudDb(),a.id,body.consent,body.item,materialize));
  if(body.action==='delete-otp'){await reserveAuthAttempt(request,a.email,'otp');await (await getAuthProvider()).requestOtp(a.email);return jsonResponse({ok:true});}
  if(body.action!=='delete'||body.confirmation!=='永久注销我的账号'||typeof body.code!=='string'||!/^\d{6,10}$/.test(body.code))throw new ApiError('请输入完整的注销确认和邮箱验证码。');
  await reserveAuthAttempt(request,a.email,'verify');const proof=await (await getAuthProvider()).verifyOtp(a.email,body.code),db=await cloudDb();
  await authorizeErase(db,a,proof);
  const remove=providerRemoval(await runtimeSecret('SUPABASE_URL'),await runtimeSecret('SUPABASE_SECRET_KEY'),proof);
  await eraseLocal(db,a.id,proof);
  let pending=false;try{await remove();await db.prepare('DELETE FROM provider_erasure_queue WHERE issuer=? AND subject=?').bind(proof.issuer,proof.subject).run();}catch{pending=true;}
  const r=jsonResponse({deleted:true,providerPending:pending},pending?202:200);r.headers.set('Set-Cookie',sessionCookie(null));return r;
}catch(e){return errorResponse(e);}}
