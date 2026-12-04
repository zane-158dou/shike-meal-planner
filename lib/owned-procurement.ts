import { runtimeSecret } from './server-helpers';
import { normalizeProcurementText } from './procurement-normalization';

const paths = new Map([
  ['health', 'health'], ['premises', 'premises'], ['items', 'items'], ['prices', 'prices'],
  ['compare', 'compare'], ['status', 'dataset/status'],
]);
const locations = new Set(['kota warisan', '哥打华丽山', 'sepang', '雪邦', 'cyberjaya', '赛城', 'nilai', '汝来']);
const catalogueHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function readOwnedProcurement(resource: string, search: string) {
  const path = paths.get(resource);
  if (!path) return Response.json({ error: 'NOT_FOUND' }, { status: 404, headers: catalogueHeaders });
  if (search.length > 1600) return Response.json({ error: 'INVALID_QUERY' }, { status: 400, headers: catalogueHeaders });
  const binding = await runtimeSecret('SHIKE_PROCUREMENT_API_ORIGIN');
  if (!binding) return Response.json({ error: 'PROCUREMENT_NOT_CONFIGURED' }, { status: 503, headers: catalogueHeaders });
  try {
    const origin = new URL(binding);
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === '127.0.0.1')) {
      throw new Error('Invalid procurement service origin');
    }
    const url = new URL('/api/v1/' + path, origin);
    url.search = search;
    // Forward only the public catalogue query. Site cookies and identity never leave this worker.
    const response = await fetch(url, { signal: AbortSignal.timeout(5500), redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) throw new Error('Unexpected catalogue redirect');
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw new Error('Invalid catalogue response');
    const headers = new Headers({ ...catalogueHeaders, 'Content-Type': 'application/json; charset=utf-8' });
    const retry = response.headers.get('Retry-After');
    if (retry) headers.set('Retry-After', retry);
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    console.warn('Procurement service request failed', resource, error instanceof Error ? error.name : 'Unknown');
    return Response.json({ error: 'DATA_TEMPORARILY_UNAVAILABLE' }, { status: 503, headers: catalogueHeaders });
  }
}

type OfficialPremise = {
  premise_code: number;
  name: string;
  address: string;
  state: string;
  district: string;
  brand_id: string | null;
  premise_type: string;
};
const categoryByType = new Map([
  ['pasar raya / supermarket', 'supermarket'], ['hypermarket', 'hypermarket'], ['pasar mini', 'mini-market'],
  ['pasar basah', 'wet-market'], ['borong', 'wholesale-market'], ['kedai runcit', 'grocery'],
  ['kedai serbaneka', 'convenience'],
]);

export async function ownedPremises(request: Request) {
  const filters = new URL(request.url).searchParams;
  const valid = new Set(['country', 'state', 'district', 'category', 'brand', 'q', 'limit', 'cursor']);
  if (filters.get('country') !== 'MY' ||
      [...filters].some(([key]) => !valid.has(key) || filters.getAll(key).length !== 1)) return null;
  const cursor = filters.get('cursor');
  if (cursor && !cursor.startsWith('worker.')) return null;
  filters.delete('country');
  filters.delete('cursor');
  const place = filters.get('q');
  if (place && locations.has(normalizeProcurementText(place))) {
    filters.set('area', place);
    filters.delete('q');
  }
  filters.sort();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(filters.toString()));
  const scope = Array.from(new Uint8Array(hash).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const stale = () => Response.json({ code: 'STALE_CURSOR', error: 'Restart from the first page.' },
    { status: 400, headers: catalogueHeaders });
  if (cursor) {
    const continuation = /^worker\.([a-f0-9]{24})\.([a-f0-9]{64})\.(\d{1,3})$/.exec(cursor);
    if (!continuation || continuation[1] !== scope) return stale();
    filters.set('version', continuation[2]);
    filters.set('page', continuation[3]);
  }
  try {
    const response = await readOwnedProcurement('premises', filters.toString());
    if (!response.ok) return cursor ? stale() : null;
    const page: { rows: OfficialPremise[]; nextPage: number | null; version: string; syncedAt: string } = await response.json();
    return Response.json({
      stores: page.rows.map((store) => ({
        id: 'pricecatcher:MY:' + store.premise_code,
        name: store.name,
        address: store.address,
        state: store.state,
        district: store.district,
        brandId: store.brand_id,
        category: categoryByType.get(store.premise_type.trim().toLowerCase()) ?? 'other',
        source: 'pricecatcher',
        sourcePremiseCode: store.premise_code,
      })),
      nextCursor: page.nextPage ? ['worker', scope, page.version, page.nextPage].join('.') : null,
      updatedAt: page.syncedAt,
      sourceUpdatedAt: null,
      datasetVersion: page.version,
      dataSource: 'worker',
      status: 'ok',
    }, { headers: catalogueHeaders });
  } catch {
    return cursor ? stale() : null;
  }
}
