import {cloudAccount,cloudDb} from '@/lib/cloud-boundary';
import {membershipView} from '@/lib/entitlements';
import {getDeveloperPoolPolicy} from '@/lib/ai-pool-policy';
import {errorResponse,jsonResponse} from '@/lib/server-helpers';
export const dynamic='force-dynamic';
export async function GET(request:Request){
  try{const account=await cloudAccount(request);const {env}=await import('cloudflare:workers');
    return jsonResponse(await membershipView(await cloudDb(),account.id,getDeveloperPoolPolicy(env)));
  }catch(e){return errorResponse(e);}
}
