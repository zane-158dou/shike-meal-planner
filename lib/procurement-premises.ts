import { malaysiaBrands, officialMalaysiaState } from './malaysia-brands.ts';
import type { ProcurementCategory } from './malaysia-candidates.ts';
import {exactDirectoryChoice} from './malaysia-directory.ts';
import {malaysiaIntents} from './malaysia-search.ts';
import {D1PremiseRepository} from './procurement-d1-premises.ts';
import {StaticPremiseRepository} from './procurement-static-premises.ts';
import type {ProcurementPremiseRepository} from './procurement-premise-repository.ts';

const allowed = new Set(['country', 'state', 'district', 'category', 'brand', 'q', 'limit', 'cursor']);
// Only map categories evidenced by the importer's premise_type classification.
// Plain grocery is distinct from premium-grocery; null means no supporting source type.
const sourceCategories = {
  supermarket:'supermarket', hypermarket:'hypermarket', 'mini-market':'minimarket', 'wet-market':'wet_market',
  'wholesale-market':'wholesale', grocery:'grocery', convenience:'convenience', 'premium-grocery':null,
  'fresh-food':null, 'fruit-vegetable':null, butcher:null, seafood:null, organic:null, other:null,
} satisfies Record<ProcurementCategory, string|null>;
type Category = keyof typeof sourceCategories;
const canonical = new Map<string, Category>();
for (const key of Object.keys(sourceCategories) as Category[]) {
  canonical.set(key,key);
  const source = sourceCategories[key];
  if (source) canonical.set(source,key);
}
const brands = new Set(malaysiaBrands.filter(b => b.enabled).map(b => b.id));
class Invalid extends Error {}
class StaleCursor extends Invalid {}
function invalid(): never { throw new Invalid('Invalid search parameters.'); }
const placeAliases = new Map([
  ['吉隆坡','kuala lumpur'], ['雪兰莪','selangor'], ['雪邦','sepang'], ['赛城','cyberjaya'],
  ['柔佛新山','johor bahru'], ['槟城','pulau pinang'], ['联邦直辖区吉隆坡','kuala lumpur'],
]);
function params(url: string) {
  if (url.length > 4096) invalid();
  const p = new URL(url).searchParams;
  for (const [key, value] of p) {
    if (!allowed.has(key) || p.getAll(key).length !== 1 || !value.trim() || value.length > 160 || /\p{Cc}/u.test(value)) invalid();
  }
  if (p.get('country') !== 'MY') invalid();
  const state = p.has('state') ? officialMalaysiaState(p.get('state')!) ?? invalid() : null;
  const district = p.get('district')?.normalize('NFKC').trim().toLowerCase() ?? null;
  let q = p.get('q')?.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase() ?? null;
  let brand = p.get('brand');
  const rawCategory = p.get('category');
  let category: Category | null = rawCategory ? canonical.get(rawCategory) ?? invalid() : null;
  if ((brand && !brands.has(brand)) ||
      (district && (district.length > 80 || !/^[\p{L}\p{N} .,’'&()/-]+$/u.test(district))) || (q && q.length > 100)) invalid();
  const rawLimit = p.get('limit') ?? '20', limit = Number(rawLimit);
  if (!/^[1-9]\d?$/.test(rawLimit) || limit > 50) invalid();
  const cursor = p.get('cursor');
  if (cursor && !/^[0-9a-f]{64}\.[0-3]\.(?:0|[1-9]\d{0,15})$/.test(cursor)) invalid();
  if (cursor && !Number.isSafeInteger(Number(cursor.split('.')[2]))) invalid();
  if (q) {
    const choice = exactDirectoryChoice(q);
    const intent = choice?.kind==='intent' ? malaysiaIntents.find(item=>item.id===choice.id) : null;
    const queryCategory = intent?.category ? canonical.get(intent.id) ?? canonical.get(intent.category) : null;
    if (!category && queryCategory) {
      category=queryCategory;
      q=null;
    } else if (!brand && choice?.kind==='brand' && /\p{Script=Han}/u.test(q)) {
      brand=choice.id;
      q=null;
    } else {
      q=placeAliases.get(q) ?? q;
    }
  }
  return { state, district, q, brand, category, limit, cursor };
}

async function query(repository: ProcurementPremiseRepository, filters: ReturnType<typeof params>, matchCursorOnly = false) {
  const { state, district, q, brand, category, limit, cursor } = filters;
  const active = await repository.active();
  if (!active) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([repository.kind, active.version, state, district, q, brand, category, limit])));
  const scope = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  const [cursorScope,relevance,sourcePremiseCode] = cursor?.split('.') ?? [];
  if (cursor && cursorScope !== scope) {
    if (matchCursorOnly) return null;
    throw new StaleCursor('Page no longer matches this search. Restart from the first page.');
  }
  const confirmedCategory=category ? sourceCategories[category] : null;
  const results = category && !confirmedCategory ? [] : await repository.find(active.version,
    {state,district,q,brand,category:confirmedCategory,limit},cursor?{relevance:Number(relevance),sourcePremiseCode:Number(sourcePremiseCode)}:null);
  const last = results[limit-1];
  return {stores:results.slice(0,limit).map(({name,address,state,district,brandId,category,sourcePremiseCode}) => ({
    id:`pricecatcher:MY:${sourcePremiseCode}`,name,address,state,district,brandId,category:canonical.get(category) ?? 'other',source:'pricecatcher',sourcePremiseCode})),
    nextCursor:results.length > limit ? `${scope}.${last.relevance}.${last.sourcePremiseCode}` : null,
    updatedAt:active.updatedAt,sourceUpdatedAt:active.sourceUpdatedAt,datasetVersion:active.version,dataSource:repository.kind,status:'ok'};
}

// Best-effort, isolate-local burst protection, not a distributed quota. No persistent IP or search logs.
let windowId = -1, total = 0;
const clients = new Map<string,number>();
function admit(request: Request) {
  const now = Math.floor(Date.now()/60000);
  if (now !== windowId) { clients.clear(); total=0; windowId=now; }
  const key = request.headers.get('cf-connecting-ip')?.slice(0,64) || 'local';
  const count = clients.get(key) ?? 0;
  if (total >= 1200 || count >= 60) return false;
  clients.set(key,count+1); total++; return true;
}
export async function premisesResponse(request: Request, database: () => Promise<D1Database>) {
  const headers = {'Cache-Control':'no-store'};
  try {
    if (!admit(request)) return Response.json({error:'Too many searches. Please retry shortly.'},{status:429,headers:{...headers,'Retry-After':'60'}});
    const filters = params(request.url);
    const fallback = new StaticPremiseRepository();
    // A fallback cursor keeps paging through that snapshot, including after D1 recovers.
    if (filters.cursor) {
      const continuation=await query(fallback,filters,true);
      if (continuation) return Response.json(continuation,{headers});
    }
    let page;
    try {
      page=await query(new D1PremiseRepository(await database()),filters);
    } catch (error) {
      if (error instanceof Invalid) throw error;
    }
    return Response.json(page ?? await query(fallback,filters),{headers});
  } catch (err) {
    return Response.json({error:err instanceof Invalid ? err.message : 'Store search is temporarily unavailable.',
      ...(err instanceof StaleCursor ? {code:'STALE_CURSOR'} : {})}, {status:err instanceof Invalid ? 400 : 503,headers});
  }
}
