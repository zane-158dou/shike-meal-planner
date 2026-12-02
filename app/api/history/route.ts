import { cloudAccount, cloudBody } from '@/lib/cloud-boundary';
import { mutateHistory, readHistory } from '@/lib/history-store';
import { errorResponse, jsonResponse } from '@/lib/server-helpers';

export async function GET(request:Request) {
  try { const {id}=await cloudAccount(request);return jsonResponse(await readHistory(id,new URL(request.url).searchParams)); }
  catch(error){ return errorResponse(error); }
}
export async function POST(request:Request) {
  try { const {id}=await cloudAccount(request);return jsonResponse(await mutateHistory(id,await cloudBody(request,1024*1024))); }
  catch(error){ return errorResponse(error); }
}
