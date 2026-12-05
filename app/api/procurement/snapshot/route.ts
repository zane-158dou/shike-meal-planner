import {cloudAccount,cloudBody,cloudDb} from '@/lib/cloud-boundary';
import {EFFECTIVE_PLUS_SQL} from '@/lib/entitlements';
import {ApiError,errorResponse,jsonResponse} from '@/lib/server-helpers';
import {readOwnedProcurement} from '@/lib/owned-procurement';
import {basketSchema} from '@/lib/procurement-basket';
import {buildPriceSnapshot} from '@/lib/procurement-snapshot';

export async function POST(request:Request){
  try{
    const owner=await cloudAccount(request);
    if(request.headers.get('x-shike-expected-account')!==owner.id)throw new ApiError('请重新确认账号。',401,'AUTH_REQUIRED');
    const db=await cloudDb();
    if(!await db.prepare(`SELECT 1 FROM auth_accounts a WHERE a.id=? AND ${EFFECTIVE_PLUS_SQL}`).bind(owner.id).first())
      throw new ApiError('采购价格快照需要有效的 Plus 权益。基础清单可继续使用。',403,'PLUS_REQUIRED');
    const parsed=basketSchema.safeParse(await cloudBody(request,32768));
    if(!parsed.success)throw new ApiError('请核对清单、地区、币种、采价日期和计价规格。',400,'INVALID_BASKET');
    return jsonResponse(await buildPriceSnapshot(parsed.data,readOwnedProcurement,Date.now(),undefined,owner.id));
  }catch(error){return errorResponse(error);}
}
