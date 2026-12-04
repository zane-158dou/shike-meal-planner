import { readOwnedProcurement } from '@/lib/owned-procurement';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ resource: string }> }) {
  const { resource } = await context.params;
  return readOwnedProcurement(resource, new URL(request.url).search);
}
