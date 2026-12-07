import { cloudAccount, cloudBody, cloudDb } from '@/lib/cloud-boundary';
import { logDate, logMutation } from '@/lib/diet-log';
import { listDietLogs, mutateDietLog } from '@/lib/diet-log-store';
import { ApiError, errorResponse, jsonResponse } from '@/lib/server-helpers';
import { tryOnboardingTask } from '@/lib/onboarding-store';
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
    // JS getTimezoneOffset is UTC minus local time (UTC+14 ... UTC-12).
    // Without a legacy client's offset its actual day is unknowable: use UTC,
    // which may differ by one day near midnight. Offsets are client assertions.
    const offset=input.data.timezoneOffsetMinutes??0;
    if(!Number.isInteger(offset)||offset < -840||offset > 720)throw new ApiError('时区偏移不正确。',400,'INVALID_DIET_LOG');
    const today=new Date(Date.now()-offset*60_000).toISOString().slice(0,10);
    if(input.data.action==='save'&&input.data.date>today)throw new ApiError('不能提前记录尚未发生的餐食。',400,'FUTURE_DIET_LOG');
    const saved = await mutateDietLog(await cloudDb(),account.id,input.data);
    if (saved.record?.payload.status === 'consumed') await tryOnboardingTask(account.id, 'first_meal_logged');
    return jsonResponse(saved);
  }catch(e){return errorResponse(e);}
}
