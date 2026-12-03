import { ApiError, boundedText, runtimeSecret } from './server-helpers';
import { mapIdentity } from './map-usage-identity';
import { reserve, release, markDispatch, settle, unavailable, type MapMethod } from './map-usage-store';

const invalid = () => new ApiError('地图查询参数无效。',400,'MAP_INPUT');
const mask = 'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.attributions';
async function input(request: Request) {
  if (request.method !== 'POST') throw new ApiError('需要 POST 请求。',405,'METHOD_NOT_ALLOWED');
  const site = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== new URL(request.url).origin || (site !== null && site !== 'same-origin')) throw new ApiError('请从本站页面发起请求。',403,'ORIGIN_MISMATCH');
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new ApiError('需要 JSON 请求。',415,'JSON_REQUIRED');
  const raw = await boundedText(request,4096);
  let body: Record<string,unknown>;
  try { body = JSON.parse(raw); } catch { throw invalid(); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const method = body.method;
  if (method !== 'geocoding' && method !== 'text' && method !== 'nearby') throw invalid();
  const fields = method === 'geocoding' ? ['method','address'] : ['method','latitude','longitude','radius',method === 'nearby' ? 'type' : 'query'];
  if (Object.keys(body).some(k => !fields.includes(k))) throw invalid();
  function text(key: string) {
    const v = body[key];
    if (typeof v !== 'string' || v.length > 256 || !v.trim() || /[\u0000-\u001f]/u.test(v)) throw invalid();
    return v.trim();
  }
  if (method === 'geocoding') return {method, address:text('address')} as const;
  const {latitude,longitude,radius=3000} = body;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude)>90 || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude)>180 || typeof radius !== 'number' || ![1000,3000,5000,10000].includes(radius)) throw invalid();
  const circle = {center:{latitude,longitude},radius};
  if (method === 'text') return {method, payload:{textQuery:text('query'),pageSize:20,locationBias:{circle}}} as const;
  const type = text('type');
  if (!['supermarket','grocery_store','bakery','butcher_shop','seafood_market'].includes(type)) throw invalid();
  return {method,payload:{includedTypes:[type],maxResultCount:20,rankPreference:'DISTANCE',locationRestriction:{circle}}} as const;
}

// Server-only building block, not an HTTP route. Consume payload inside a provider adapter;
// never echo it wholesale or log the request. One invocation = at most one fetch, no retries.
export async function protectedGoogleCall(request: Request) {
  const q = await input(request);
  const [key,embed] = await Promise.all([runtimeSecret('GOOGLE_MAPS_SERVER_KEY'), runtimeSecret('GOOGLE_MAPS_EMBED_KEY')]);
  if (!key || key === embed) throw unavailable();
  const identity = await mapIdentity(request);
  const method: MapMethod = q.method;
  let outbound: Request;
  const signal = AbortSignal.timeout(20000);
  if (q.method === 'geocoding') {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.search = new URLSearchParams({address:q.address,key}).toString();
    outbound = new Request(url,{redirect:'manual',signal});
  } else {
    outbound = new Request('https://places.googleapis.com/v1/places:'+ (method==='nearby'?'searchNearby':'searchText'),{
      method:'POST',redirect:'manual',signal,headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':mask},body:JSON.stringify(q.payload)});
  }
  const entry = await reserve(method,identity.principal,identity.network);
  if (request.signal.aborted || signal.aborted) { await release(entry); throw unavailable(); }
  await markDispatch(entry);
  let result: Record<string,unknown> | undefined;
  let status: 'ok'|'failed'|'unknown' = 'unknown';
  try {
    const response = await fetch(outbound);
    if (response.ok) {
      const body = JSON.parse(await boundedText(response,1024*1024));
      if (body && typeof body === 'object' && !Array.isArray(body) && !body.error &&
        (method === 'geocoding' ? ['OK','ZERO_RESULTS'].includes(body.status) && Array.isArray(body.results) : body.places === undefined || Array.isArray(body.places))) {
        result = body; status = 'ok';
      } else status = 'failed';
    } else { status = 'failed'; await response.body?.cancel(); }
  } catch { /* No provider text, key, URL or address is forwarded. Never refund an ambiguous send. */ }
  await settle(entry,status,status === 'ok' ? null : status === 'unknown' ? 'MAP_TRANSPORT' : 'MAP_RESPONSE');
  if (!result) throw new ApiError('地图服务未返回可用结果，请使用外部地图链接。',502,'MAP_UPSTREAM');
  return { result, setCookie:identity.setCookie };
}
