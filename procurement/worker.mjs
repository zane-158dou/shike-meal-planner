import { malaysiaBrands, officialMalaysiaState } from '../lib/malaysia-brands.ts';
import { exactDirectoryChoice } from '../lib/malaysia-directory.ts';
import { normalizeProcurementText as normalize } from '../lib/procurement-normalization.ts';
import {findIngredient} from '../lib/ingredient-catalogue.ts';

const source = {
  name: 'PriceCatcher',
  publisher: 'KPDN / DOSM',
  url: 'https://data.gov.my/data-catalogue/pricecatcher',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};
const routes = new Map([
  ['/api/v1/health', 'health'], ['/api/v1/premises', 'premises'],
  ['/api/v1/items', 'items'], ['/api/v1/prices', 'prices'],
  ['/api/v1/compare', 'compare'], ['/api/v1/dataset/status', 'status'],
]);
const directoryFilters = ['q', 'state', 'district', 'area', 'brand', 'category'];
const priceFilters = ['item_code', 'premise_code', 'state', 'district', 'area', 'brand', 'max_age_days', 'sort'];
const filtersFor = {
  health: [], status: [], premises: directoryFilters, items: ['q', 'available'],
  prices: priceFilters, compare: priceFilters,
};
const stateAliases = {
  雪兰莪: 'Selangor', 雪蘭莪: 'Selangor', 吉隆坡: 'W.P. Kuala Lumpur',
  布城: 'W.P. Putrajaya', 布特拉再也: 'W.P. Putrajaya', 森美兰: 'Negeri Sembilan', 森美蘭: 'Negeri Sembilan',
};
const localities = new Map([
  ['kota warisan', ['Selangor', 'Kota Warisan']], ['哥打华丽山', ['Selangor', 'Kota Warisan']],
  ['sepang', ['Selangor', 'Sepang']], ['雪邦', ['Selangor', 'Sepang']],
  ['cyberjaya', ['Selangor', 'Cyberjaya']], ['赛城', ['Selangor', 'Cyberjaya']],
  ['nilai', ['Negeri Sembilan', 'Nilai']], ['汝来', ['Negeri Sembilan', 'Nilai']],
]);
const categories = {
  supermarket: 'pasar raya / supermarket', hypermarket: 'hypermarket', 'mini-market': 'pasar mini',
  'wet-market': 'pasar basah', 'wholesale-market': 'borong', grocery: 'kedai runcit',
  convenience: 'kedai serbaneka',
};
const brandIds = new Set(malaysiaBrands.filter((brand) => brand.enabled).map((brand) => brand.id));
const sorts = {
  price_asc: 'l.price_sen ASC', price_desc: 'l.price_sen DESC', recent: 'l.collected_on DESC',
};
const latestRun = "SELECT version,synced_at,latest_collected_on,report_json FROM import_runs WHERE status='published' ORDER BY id DESC LIMIT 1";
class BadQuery extends Error {}

function integer(value, min, max) {
  const n = Number(value);
  if (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max) throw new BadQuery();
  return n;
}

export function parseQuery(url, route) {
  const p = url.searchParams;
  const isList = !['health', 'status'].includes(route);
  const allowed = new Set([...filtersFor[route], ...(isList ? ['page', 'limit', 'version'] : [])]);
  if (url.href.length > 2048) throw new BadQuery();
  for (const [key, value] of p) {
    if (!allowed.has(key) || p.getAll(key).length !== 1 || !value.trim() ||
        /[\p{Cc}\p{Cf}]/u.test(value) || value.length > 80) throw new BadQuery();
  }
  const rawState = p.get('state')?.trim();
  const state = rawState && (Object.hasOwn(stateAliases, rawState) ? stateAliases[rawState] : officialMalaysiaState(rawState));
  if (rawState && !state) throw new BadQuery();
  const rawQ = p.get('q');
  const normalizedQ = rawQ ? normalize(rawQ) : '';
  const queryArea = route === 'premises' && localities.has(normalizedQ) ? normalizedQ : null;
  const rawArea = p.get('area') ?? queryArea;
  const locality = rawArea && localities.get(normalize(rawArea));
  const cyberjaya = locality?.[1] === 'Cyberjaya';
  if (rawArea && (!locality || (state && locality[0] !== state &&
      !(cyberjaya && state === 'W.P. Putrajaya')))) throw new BadQuery();
  const rawDistrict = p.get('district');
  let district = rawDistrict?.trim().toLowerCase();
  if (district === '雪邦') district = 'sepang';
  if (rawDistrict && !/^[\p{L}\p{N} .,’'&()/-]{1,60}$/u.test(rawDistrict)) throw new BadQuery();
  const brand = p.get('brand');
  const category = p.get('category');
  const exact = rawQ && route === 'premises' ? exactDirectoryChoice(rawQ) : null;
  const detectedBrand = exact?.kind === 'brand' ? exact.id : null;
  const detectedCategory = exact?.kind === 'intent' && Object.hasOwn(categories, exact.id) ? exact.id : null;
  const placeAliases = new Map([
    ['吉隆坡', 'kuala lumpur'], ['联邦直辖区吉隆坡', 'kuala lumpur'], ['雪兰莪', 'selangor'],
    ['雪蘭莪', 'selangor'], ['柔佛新山', 'johor bahru'], ['槟城', 'pulau pinang'],
    ['布城', 'putrajaya'], ['森美兰', 'negeri sembilan'],
  ]);
  const q = rawQ && !detectedBrand && !detectedCategory && !queryArea
    ? (route === 'premises' ? placeAliases.get(normalizedQ) ?? normalizedQ : normalizedQ) : null;
  if (rawQ && !q && !detectedBrand && !detectedCategory && !queryArea) throw new BadQuery();
  const sort = p.get('sort') ?? (route === 'compare' ? 'price_asc' : 'recent');
  const available = p.get('available');
  const version = p.get('version');
  if ((brand && !brandIds.has(brand)) || (category && !Object.hasOwn(categories, category)) ||
      !Object.hasOwn(sorts, sort) || (available && available !== '1') ||
      (version && !/^[0-9a-f]{64}$/.test(version))) throw new BadQuery();
  return {
    q, state: state || (cyberjaya ? null : locality?.[0]) || null, district, area: locality?.[1],
    brand: brand ?? detectedBrand, category: category ?? detectedCategory, available, sort, version,
    itemCode: ['prices', 'compare'].includes(route) ? integer(p.get('item_code') ?? '', 1, 999999999) : null,
    premiseCode: p.has('premise_code') ? integer(p.get('premise_code'), 1, 999999999) : null,
    maxAge: integer(p.get('max_age_days') ?? '14', 1, 62),
    page: integer(p.get('page') ?? '1', 1, 200),
    limit: integer(p.get('limit') ?? '20', 1, 50),
  };
}

export function queryFor(route, f, lastDateOnly = false) {
  const args = [], where = [];
  function filter(clause, value) {
    where.push(clause);
    args.push(value);
  }
  let select, order;
  if (route === 'items') {
    select = 'SELECT i.item_code, i.name, i.unit, i.item_group, i.item_category FROM items i';
    const ingredient = f.q && findIngredient(f.q);
    if (ingredient) filter("EXISTS (SELECT 1 FROM ingredient_mapping m WHERE m.item_code=i.item_code AND m.language='zh' AND m.alias=?)", ingredient.zh[0]);
    else if (f.q) filter('instr(i.search_text, ?) > 0', f.q);
    if (f.available) where.push('EXISTS (SELECT 1 FROM latest_prices l WHERE l.item_code=i.item_code)');
    order = 'i.item_code';
  } else {
    if (route === 'premises') {
      select = 'SELECT p.premise_code, p.name, p.address, p.premise_type, p.state, p.district, p.brand_id FROM premises p';
      where.push('p.retail = 1');
      if (f.q) filter('instr(p.search_text, ?) > 0', f.q);
      if (f.category) filter('lower(trim(p.premise_type)) = ?', categories[f.category]);
      order = 'p.premise_code';
    } else {
      select = 'SELECT l.item_code, i.name AS item_name, i.unit, l.price_sen, l.collected_on, p.premise_code, p.name AS premise_name, p.address, p.state, p.district, p.brand_id, count(*) OVER () AS matching_count FROM latest_prices l JOIN items i USING(item_code) JOIN premises p USING(premise_code)';
      filter('l.item_code = ?', f.itemCode);
      if (f.premiseCode) filter('p.premise_code = ?', f.premiseCode);
      order = sorts[f.sort] + ', l.premise_code ASC';
    }
    if (f.state) filter('p.state = ?', f.state);
    if (f.district) filter('lower(p.district) = ?', f.district);
    if (f.area === 'Cyberjaya' && !f.state) where.push("p.state IN ('Selangor','W.P. Putrajaya')");
    if (f.area === 'Sepang') filter('lower(p.district) = lower(?)', f.area);
    else if (f.area) filter("instr(' ' || p.search_text || ' ', ?) > 0", ' ' + normalize(f.area) + ' ');
    if (route !== 'premises' && !lastDateOnly) filter("l.collected_on >= date('now', '+8 hours', '-' || ? || ' days')", f.maxAge - 1);
    if (f.brand) filter('p.brand_id = ?', f.brand);
  }
  if (lastDateOnly) return {sql: 'SELECT max(l.collected_on) AS last_date FROM latest_prices l JOIN premises p USING(premise_code) WHERE '+where.join(' AND '), args};
  return {
    sql: [select, where.length ? 'WHERE ' + where.join(' AND ') : '', 'ORDER BY ' + order, 'LIMIT ? OFFSET ?'].join(' '),
    args: [...args, f.limit + 1, (f.page - 1) * f.limit],
  };
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function bound(promise, ms = 4500) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Query deadline exceeded')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

async function handle(route, filters, db) {
  if (route === 'health') {
    await bound(db.prepare('SELECT 1 AS available').first());
    return json({ status: 'ok', service: 'shike-procurement-api' });
  }
  if (route === 'status') {
    const run = await bound(db.prepare(latestRun).first());
    if (!run) return json({ status: 'not-published', source }, 503);
    return json({ status: 'ok', version: run.version, syncedAt: run.synced_at,
      latestCollectedOn: run.latest_collected_on, dataset: JSON.parse(run.report_json), source });
  }
  const { sql, args } = queryFor(route, filters);
  const statements=[db.prepare(latestRun), db.prepare(sql).bind(...args)];
  if (['prices','compare'].includes(route)) {
    const last=queryFor(route,filters,true); statements.push(db.prepare(last.sql).bind(...last.args));
  }
  const [active,matches,local]=await bound(db.batch(statements));
  const run = active.results[0];
  if (!run) return json({ status: 'not-published', source }, 503);
  if (filters.version && filters.version !== run.version) return json({ error: 'DATASET_CHANGED' }, 409);
  const rows = matches.results;
  const response = { rows: rows.slice(0, filters.limit).map((row) => {
      const entry = { ...row };
      delete entry.matching_count;
      return entry;
    }),
    page: filters.page, nextPage: rows.length > filters.limit && filters.page < 200 ? filters.page + 1 : null,
    version: run.version, syncedAt: run.synced_at, latestCollectedOn: run.latest_collected_on, source };
  if (local && !rows.length && filters.page===1) {
    response.lastLocalCollectedOn=local.results[0]?.last_date??null;
    response.emptyReason=response.lastLocalCollectedOn?'stale':'no-local-quote';
  }
  if (route === 'compare') {
    response.matchingStores = rows[0]?.matching_count ?? 0;
    response.comparable = response.matchingStores > 1;
  }
  return json(response);
}

const worker = {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET') return json({ error: 'METHOD_NOT_ALLOWED' }, 405, { Allow: 'GET' });
    const url = new URL(request.url), route = routes.get(url.pathname);
    if (!route) return json({ error: 'NOT_FOUND' }, 404);
    try {
      const filters = parseQuery(url, route);
      const client = request.headers.get('CF-Connecting-IP') || 'local';
      if (!(await env.CLIENT_LIMIT.limit({ key: client })).success) {
        return json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
      }
      const cache = globalThis.caches?.default;
      url.search = new URLSearchParams(Object.entries(filters).filter(([, v]) => v != null && v !== false)).toString();
      const cacheKey = new Request(url);
      const cached = route === 'health' ? null : await cache?.match(cacheKey);
      if (cached) return cached;
      if (!(await env.READ_LIMIT.limit({ key: route === 'health' ? 'health' : 'catalogue' })).success) {
        return json({ error: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
      }
      const response = await handle(route, filters, env.PROCUREMENT_DB);
      if (response.ok && cache && route !== 'health') {
        response.headers.set('Cache-Control', 'public, max-age=30, s-maxage=120');
        ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      }
      return response;
    } catch (error) {
      if (error instanceof BadQuery) return json({ error: 'INVALID_QUERY' }, 400);
      console.error('Procurement query failed', route, error instanceof Error ? error.name : 'Unknown');
      return json({ error: 'DATA_TEMPORARILY_UNAVAILABLE' }, 503, { 'Retry-After': '15' });
    }
  },
};

export default worker;
