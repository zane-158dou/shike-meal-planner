import { cloudAccount, cloudDb } from '@/lib/cloud-boundary';
import { nextCycleResponse } from '@/lib/next-cycle';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>nextCycleResponse(request,cloudAccount,cloudDb);
