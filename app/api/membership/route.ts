import {cloudAccount,cloudDb} from '@/lib/cloud-boundary';
import {membershipView} from '@/lib/entitlements';
import {getDeveloperPoolPolicy} from '@/lib/ai-pool-policy';
import {errorResponse,jsonResponse} from '@/lib/server-helpers';
import {alipaySettings} from '@/lib/payment-service';
import {shikePlus} from '@/lib/payments';
export const dynamic='force-dynamic';
export async function GET(request:Request){
  try{const account=await cloudAccount(request);const {env}=await import('cloudflare:workers');
    const membership=await membershipView(await cloudDb(),account.id,getDeveloperPoolPolicy(env));
    const settings=await alipaySettings();
    if(settings?.origin!==new URL(request.url).origin)return jsonResponse(membership);
    return jsonResponse({...membership,purchaseAvailable:true,
      plans:membership.plans.map(plan=>({...plan,priceMinor:plan.tier==='plus'?shikePlus.amountMinor:null}))});
  }catch(e){return errorResponse(e);}
}
