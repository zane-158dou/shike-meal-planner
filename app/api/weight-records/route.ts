import {cloudAccount,cloudBody,cloudDb} from '@/lib/cloud-boundary';
import {reportWindow} from '@/lib/diet-insights';
import {readWeights,writeWeight} from '@/lib/weight-records';
import {ApiError,errorResponse,jsonResponse} from '@/lib/server-helpers';
export const dynamic='force-dynamic';
async function owner(r:Request){const a=await cloudAccount(r);if(a.id!==r.headers.get('X-Shike-Expected-Account'))throw new ApiError('请重新打开账号。',401);return a.id;}
export async function GET(r:Request){try{const a=await owner(r),w=reportWindow(new URL(r.url).searchParams,new Date().toISOString());return jsonResponse({records:await readWeights(await cloudDb(),a,w.start,w.end)});}catch(e){return errorResponse(e);}}
export async function POST(r:Request){try{const a=await owner(r);return jsonResponse(await writeWeight(await cloudDb(),a,await cloudBody(r,2048),new Date().toISOString()));}catch(e){return errorResponse(e);}}
