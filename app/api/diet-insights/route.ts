import { cloudAccount, cloudDb } from '@/lib/cloud-boundary';
import { reportWindow } from '@/lib/diet-insights';
import { readInsights } from '@/lib/diet-insights-store';
import { ApiError, errorResponse, jsonResponse } from '@/lib/server-helpers';
export const dynamic='force-dynamic';
export async function GET(request:Request){
  try{
    const account=await cloudAccount(request);
    if(request.headers.get('X-Shike-Expected-Account')!==account.id)throw new ApiError('账号已切换，请重新打开洞察。',401,'AUTH_REQUIRED');
    const now=new Date().toISOString(),w=reportWindow(new URL(request.url).searchParams,now);
    return jsonResponse(await readInsights(await cloudDb(),account.id,w,now));
  }catch(e){return errorResponse(e instanceof ApiError?e:new ApiError('洞察服务暂不可用，请稍后重试。',503,'INSIGHTS_UNAVAILABLE'));}
}
