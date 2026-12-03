import { ApiError } from './server-helpers';

// USD micros per call, before free tiers/discounts. Only for the fixed Pro field mask.
export const MAP_METHODS = {
  nearby: { setting: 'GOOGLE_NEARBY_DAILY_LIMIT', daily: 50, sku: 'Nearby Search Pro', micros: 32000 },
  text: { setting: 'GOOGLE_TEXT_SEARCH_DAILY_LIMIT', daily: 50, sku: 'Text Search Pro', micros: 32000 },
  geocoding: { setting: 'GOOGLE_GEOCODING_DAILY_LIMIT', daily: 100, sku: 'Geocoding', micros: 5000 },
} as const;
export type MapMethod = keyof typeof MAP_METHODS;
export const PRICING_VERSION = 'global-list-2025-03-pro-v1';
export const unavailable = () => new ApiError('付费地图查询暂不可用，请使用外部地图链接。', 503, 'MAP_USAGE_UNAVAILABLE');
const limitReached = () => new ApiError('地图查询额度或并发已达限制，请使用外部地图链接。', 429, 'MAP_QUOTA_LIMIT');
const now = `(CAST(strftime('%s','now') AS INTEGER)*1000 + CAST(substr(strftime('%f','now'),4,3) AS INTEGER))`;
const day = `date('now','+8 hours')`;
const minute = `CAST(unixepoch('now')/60 AS INTEGER)`;
const occupied = `(billing_status='exposed' OR (billing_status='reserved' AND lease_until>${now}))`;
const active = `(status IN ('pending','unknown') AND completed_at IS NULL AND lease_until>${now})`;

// Single writer statement on the D1 primary: no separate SELECT/check race.
export const RESERVE_SQL = `INSERT INTO map_api_usage
  (id,request_id,provider,api_method,sku,day,month,minute,principal,guest_network,started_at,lease_until,
   status,billing_status,request_count,estimated_cost_micros,currency,pricing_version)
 SELECT ?1,?2,'google',?3,?4,${day},substr(${day},1,7),${minute},?5,?6,${now},${now}+10000,
   'pending','reserved',0,0,'USD',?7
 WHERE (SELECT count(*) FROM map_api_usage WHERE day=${day} AND api_method=?3 AND ${occupied}) < ?8
 AND (SELECT count(*) FROM map_api_usage WHERE minute=${minute} AND ${occupied}) < ?9
 AND (SELECT count(*) FROM map_api_usage WHERE day=${day} AND principal=?5 AND ${occupied}) < ?10
 AND (SELECT count(*) FROM map_api_usage WHERE principal=?5 AND ${active}) < 2
 AND (?6 IS NULL OR (SELECT count(*) FROM map_api_usage WHERE guest_network=?6 AND day=${day} AND ${occupied}) < 30)
 AND (?6 IS NULL OR (SELECT count(*) FROM map_api_usage WHERE guest_network=?6 AND ${active}) < 4)`;
function limit(env: object, setting: string, fallback: number) {
  const binding = (env as Record<string, unknown>)[setting];
  const raw = binding !== undefined ? binding : typeof process !== 'undefined' ? process.env[setting] : undefined;
  if (raw === undefined) return fallback;
  if (!['string','number'].includes(typeof raw) || !/^\d+$/.test(String(raw)) || !Number.isSafeInteger(Number(raw))) throw unavailable();
  return Number(raw); // Zero is an operator kill switch.
}
type Entry = { db: D1Database; id: string; method: MapMethod };
async function write(db: D1Database, query: string, ...args: (string|number|null)[]) {
  try {
    const result = await db.prepare(query).bind(...args).run();
    if (!result.success || ![0,1].includes(result.meta.changes)) throw unavailable();
    return result.meta.changes;
  } catch { throw unavailable(); }
}
export async function reserve(method: MapMethod, principal: string, network: string|null): Promise<Entry> {
  const { env } = await import('cloudflare:workers').catch(() => { throw unavailable(); });
  if (!env.DB) throw unavailable();
  const policy = MAP_METHODS[method], id = crypto.randomUUID();
  if (!await write(env.DB, RESERVE_SQL, id, crypto.randomUUID(), method, policy.sku, principal, network, PRICING_VERSION,
    limit(env, policy.setting, policy.daily), limit(env,'GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE',10), network === null ? 20 : 10)) throw limitReached();
  return { db: env.DB, id, method };
}
export async function release(entry: Entry) {
  if (!await write(entry.db, `UPDATE map_api_usage SET status='unsent',billing_status='released',completed_at=${now} WHERE id=? AND billing_status='reserved'`,entry.id)) throw unavailable();
}
// Commit exposure BEFORE fetch. A Worker crash / lost D1 acknowledgement cannot undercount spend.
export async function markDispatch(entry: Entry) {
  const changed = await write(entry.db, `UPDATE map_api_usage SET status='unknown',billing_status='exposed',request_count=1,
    estimated_cost_micros=?,started_at=${now},lease_until=${now}+60000 WHERE id=? AND billing_status='reserved'
    AND lease_until>${now} AND minute=${minute}`, MAP_METHODS[entry.method].micros, entry.id);
  if (!changed) { await release(entry); throw unavailable(); }
}
export async function settle(entry: Entry, status: 'ok'|'failed'|'unknown', code: null|'MAP_RESPONSE'|'MAP_TRANSPORT') {
  if (!await write(entry.db, `UPDATE map_api_usage SET status=?,error_code=?,completed_at=${now},latency_ms=max(0,${now}-started_at)
    WHERE id=? AND billing_status='exposed' AND completed_at IS NULL`,status,code,entry.id)) throw unavailable();
}
