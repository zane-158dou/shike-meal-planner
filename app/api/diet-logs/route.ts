import { cloudAccount, cloudBody, cloudDb } from '@/lib/cloud-boundary';
import { logDate, logMutation } from '@/lib/diet-log';
import { listDietLogs, mutateDietLog } from '@/lib/diet-log-store';
import { ApiError, errorResponse, jsonResponse } from '@/lib/server-helpers';
export const dynamic='force-dynamic';
export async function GET(request:Request){
  try{
    const account=await cloudAccount(request);
    const date=logDate.safeParse(new URL(request.url).searchParams.get('date'));
    if(!date.success)throw new ApiError('请选择有效日期。');
    return jsonResponse({records:await listDietLogs(await cloudDb(),account.id,date.data)});
  }catch(e){return errorResponse(e);}
}
export async function POST(request:Request){
  try{
    const account=await cloudAccount(request);
    const input=logMutation.safeParse(await cloudBody(request,32*1024));
    if(!input.success)throw new ApiError('请核对日期、实际份量及记录内容。',400,'INVALID_DIET_LOG');
    // Accept the latest local calendar day globally (UTC+14), not a future planned meal.
    if(input.data.action==='save'&&input.data.date>new Date(Date.now()+14*3600000).toISOString().slice(0,10))throw new ApiError('不能提前记录尚未发生的餐食。');
    return jsonResponse(await mutateDietLog(await cloudDb(),account.id,input.data));
  }catch(e){return errorResponse(e);}
}
