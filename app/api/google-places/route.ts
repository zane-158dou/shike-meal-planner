import { protectedGoogleCall } from '@/lib/map-usage';
import { jsonResponse, errorResponse } from '@/lib/server-helpers';
import { tryOnboardingTask } from '@/lib/onboarding-store';

export const dynamic = 'force-dynamic';
export async function POST(request:Request) {
  let cookie:string|undefined;
  let response:Response;
  try {
    // Preserve trusted ingress metadata; never rebuild this request from client headers.
    const {result,accountId}=await protectedGoogleCall(request, value=>{cookie=value;});
    const expected = request.headers.get('X-Shike-Expected-Account');
    if ('places' in result && result.places.length && (expected === null || expected === accountId)) {
      await tryOnboardingTask(accountId, 'first_store_search');
    }
    response=jsonResponse(result);
  } catch(error) { response=errorResponse(error); }
  if(cookie) response.headers.append('Set-Cookie',cookie);
  return response;
}
