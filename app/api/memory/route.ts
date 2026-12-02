import {cloudAccount,cloudBody} from '@/lib/cloud-boundary';
import {changeMemory,readMemory,memoryEnabled} from '@/lib/food-memory';
import {errorResponse,jsonResponse} from '@/lib/server-helpers';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{const {id}=await cloudAccount(req);return jsonResponse(new URL(req.url).searchParams.has('consent')?{enabled:await memoryEnabled(id)}:await readMemory(id));}catch(e){return errorResponse(e);}}
export async function POST(req:Request){try{const body=await cloudBody(req,2048);const {id}=await cloudAccount(req);await changeMemory(id,body);return jsonResponse({ok:true});}catch(e){return errorResponse(e);}}
