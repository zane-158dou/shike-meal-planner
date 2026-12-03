import { malaysiaBrands, officialMalaysiaState } from './malaysia-brands.ts';
import type { ProcurementCategory } from './malaysia-candidates.ts';

const allowed = new Set(['country', 'state', 'district', 'category', 'brand', 'q', 'limit', 'cursor']);
// Only map categories evidenced by the importer's premise_type classification.
// Plain grocery is distinct from premium-grocery; null means no supporting source type.
const sourceCategories = {
  supermarket:'supermarket', hypermarket:'hypermarket', 'mini-market':'minimarket', 'wet-market':'wet_market',
  'wholesale-market':'wholesale', grocery:'grocery', convenience:'convenience', 'premium-grocery':null,
  'fresh-food':null, 'fruit-vegetable':null, butcher:null, seafood:null, organic:null, other:null,
} satisfies Record<ProcurementCategory|'grocery', string|null>;
type Category = keyof typeof sourceCategories;
const canonical = new Map<string, Category>();
for (const key of Object.keys(sourceCategories) as Category[]) {
  canonical.set(key,key);
  const source = sourceCategories[key];
  if (source) canonical.set(source,key);
}
const brands = new Set(malaysiaBrands.filter(b => b.enabled).map(b => b.id));
class Invalid extends Error {}
function invalid(): never { throw new Invalid('Invalid search parameters.'); }
function params(url: string) {
  if (url.length > 4096) invalid();
  const p = new URL(url).searchParams;
  for (const [key, value] of p) {
    if (!allowed.has(key) || p.getAll(key).length !== 1 || !value.trim() || value.length > 160 || /\p{Cc}/u.test(value)) invalid();
  }
  if (p.get('country') !== 'MY') invalid();
  const state = p.has('state') ? officialMalaysiaState(p.get('state')!) ?? invalid() : null;
  const district = p.get('district')?.normalize('NFKC').trim().toLowerCase() ?? null;
  const q = p.get('q')?.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase() ?? null;
  const brand = p.get('brand'), rawCategory = p.get('category');
  const category = rawCategory ? canonical.get(rawCategory) ?? invalid() : null;
  if ((brand && !brands.has(brand)) ||
      (district && (district.length > 80 || !/^[\p{L}\p{N} .’'()/-]+$/u.test(district))) || (q && q.length > 100)) invalid();
  const rawLimit = p.get('limit') ?? '20', limit = Number(rawLimit);
  if (!/^[1-9]\d?$/.test(rawLimit) || limit > 50) invalid();
  const cursor = p.get('cursor');
  if (cursor && !/^[0-9a-f]{64}\.[0-3]\.(?:0|[1-9]\d{0,15})$/.test(cursor)) invalid();
  if (cursor && !Number.isSafeInteger(Number(cursor.split('.')[2]))) invalid();
  return { state, district, q, brand, category, limit, cursor };
}

type Store = {sourcePremiseCode:number; name:string; address:string|null; state:string|null; district:string|null; brandId:string|null; category:string};
async function query(db: D1Database, filters: ReturnType<typeof params>) {
  const { state, district, q, brand, category, limit, cursor } = filters;
  const active = await db.prepare(`SELECT version, imported_at FROM procurement_active a JOIN procurement_datasets d
    ON a.dataset_version=d.version WHERE a.source='pricecatcher'`).first<{version:string; imported_at:string}>();
  if (!active) {
    if (cursor) invalid();
    return {stores:[], nextCursor:null, updatedAt:null, status:'not-imported'};
  }
  // Versions are immutable; a concurrent import cannot mix records from different snapshots.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([active.version, state, district, q, brand, category, limit])));
  const scope = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (cursor && cursor.split('.')[0] !== scope) throw new Invalid('Page no longer matches this search. Restart from the first page.');
  if (category && !sourceCategories[category]) return {stores:[],nextCursor:null,updatedAt:active.imported_at,status:'ok'};
  const where = ["dataset_version=?", "source='pricecatcher'", "country_code='MY'", 'eligible=1'];
  const values: (string|number)[] = [];
  const rank = q ? 'CASE WHEN normalized_name=? THEN 0 WHEN instr(normalized_name,?)=1 THEN 1 WHEN instr(normalized_name,?)>0 THEN 2 ELSE 3 END' : '0';
  if (q) values.push(q,q,q);
  values.push(active.version);
  for (const [column, value] of [['state',state], ['district',district], ['brand_id',brand], ['normalized_category',category && sourceCategories[category]]] as const) {
    if (value) { where.push(`${column} = ?${column === 'district' ? ' COLLATE NOCASE' : ''}`); values.push(value); }
  }
  if (q) { where.push('(instr(normalized_name,?)>0 OR instr(lower(address),?)>0)'); values.push(q,q); }
  if (cursor) values.push(Number(cursor.split('.')[1]), Number(cursor.split('.')[2]));
  const {results} = await db.prepare(`WITH matches AS (SELECT source_premise_code AS sourcePremiseCode, name, address,
    state, district, brand_id AS brandId, normalized_category AS category, ${rank} AS relevance
    FROM procurement_premises WHERE ${where.join(' AND ')}) SELECT * FROM matches
    ${cursor ? 'WHERE (relevance,sourcePremiseCode) > (?,?)' : ''} ORDER BY relevance,sourcePremiseCode LIMIT ?`)
    .bind(...values, limit+1).all<Store & {relevance:number}>();
  const last = results[limit-1];
  return {stores:results.slice(0,limit).map(({name,address,state,district,brandId,category,sourcePremiseCode}) => ({
    id:`pricecatcher:MY:${sourcePremiseCode}`,name,address,state,district,brandId,category:canonical.get(category) ?? 'other',source:'pricecatcher',sourcePremiseCode})),
    nextCursor:results.length > limit ? `${scope}.${last.relevance}.${last.sourcePremiseCode}` : null, updatedAt:active.imported_at,status:'ok'};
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
    return Response.json(await query(await database(),filters),{headers});
  } catch (err) {
    return Response.json({error:err instanceof Invalid ? err.message : 'Store search is temporarily unavailable.'}, {status:err instanceof Invalid ? 400 : 503,headers});
  }
}
