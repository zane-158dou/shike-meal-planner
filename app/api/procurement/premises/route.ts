import { cloudDb } from '@/lib/cloud-boundary';
import { premisesResponse } from '@/lib/procurement-premises';

export const dynamic = 'force-dynamic';

// Public read-only catalogue. No session, geolocation, provider key or paid lookup.
export function GET(request: Request) {
  return premisesResponse(request, cloudDb);
}
