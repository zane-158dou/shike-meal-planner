import { protectedGoogleCall } from '@/lib/map-usage';
import { jsonResponse, errorResponse } from '@/lib/server-helpers';

export const dynamic = 'force-dynamic';
export async function POST(request:Request) {
  let cookie:string|undefined;
  let response:Response;
  try {
    // Preserve trusted ingress metadata; never rebuild this request from client headers.
    const {result}=await protectedGoogleCall(request, value=>{cookie=value;});
    response=jsonResponse(result);
  } catch(error) { response=errorResponse(error); }
  if(cookie) response.headers.append('Set-Cookie',cookie);
  return response;
}
