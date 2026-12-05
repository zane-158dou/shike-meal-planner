import { cloudDb } from '@/lib/cloud-boundary';
import { ownedPremises } from '@/lib/owned-procurement';
import { premisesResponse } from '@/lib/procurement-premises';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return await ownedPremises(request) ?? premisesResponse(request, cloudDb);
}
