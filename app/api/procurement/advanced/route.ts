import {cloudAccount,cloudBody,cloudDb} from '@/lib/cloud-boundary';
import {EFFECTIVE_PLUS_SQL} from '@/lib/entitlements';
import {ApiError,errorResponse,jsonResponse} from '@/lib/server-helpers';
import {readOwnedProcurement} from '@/lib/owned-procurement';
import {buildPriceSnapshot} from '@/lib/procurement-snapshot';
import {advancedSchema,optimizeProcurement} from '@/lib/advanced-procurement';
import {getDietaryForAccount,getSavedFitnessConstraints} from '@/lib/profile-store';

export async function POST(request:Request){
  try{
    const owner=await cloudAccount(request);
    if(request.headers.get('x-shike-expected-account')!==owner.id)throw new ApiError('请重新确认账号。',401,'AUTH_REQUIRED');
    const db=await cloudDb();
    if(!await db.prepare(`SELECT 1 FROM auth_accounts a WHERE a.id=? AND ${EFFECTIVE_PLUS_SQL}`).bind(owner.id).first())throw new ApiError('高级采购需要有效 Plus。',403,'PLUS_REQUIRED');
    const parsed=advancedSchema.safeParse(await cloudBody(request,65536));
    if(!parsed.success)throw new ApiError('请核对库存、日期和预算。',400,'INVALID_OPTIONS');
    const v=parsed.data,now=Date.now(),age=now-Date.parse(v.generatedAt);
    const stale=()=>new ApiError('清单或报价已变更，请重新核价。',409,'STALE_SNAPSHOT');
    if(age<0||age>1800000)throw stale();
    const s=await buildPriceSnapshot(v.basket,readOwnedProcurement,now,{generatedAt:v.generatedAt,account:owner.id});
    if(v.id!==s.snapshotId)throw stale();
    let blocked=true;
    if(v.sideDish!==undefined){const [p,f]=await Promise.all([getDietaryForAccount(owner.id),getSavedFitnessConstraints(owner.id)]);
      // Fail closed for unstructured exclusions/allergies; pure vegetables otherwise meet supported patterns.
      blocked=!!(p?.defaults.avoid.length||[p?.hard,f].some(h=>h&&(h.allergies.length||h.exclusions.length)));}
    const result=await optimizeProcurement(s,v,blocked,now);
    if(v.confirm&&!result.applied)throw new ApiError('替换条件已变化，请重新比较。',409,'STALE_SUBSTITUTION');
    return jsonResponse(result);
  }catch(e){return errorResponse(e);}
}
