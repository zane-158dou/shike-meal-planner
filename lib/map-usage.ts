import { googleFailure, normalizeLocations, normalizePlaces } from './google-places';
import { nearbyTypes } from './google-search';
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
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude)>90 || typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude)>180 || typeof radius !== 'number' || ![1000,2000,3000,5000,10000,20000].includes(radius)) throw invalid();
  const circle = {center:{latitude,longitude},radius};
  if (method === 'text') return {method, payload:{textQuery:text('query'),pageSize:20,locationBias:{circle}}} as const;
  const type = text('type');
  if (!nearbyTypes.some(t => t === type)) throw invalid();
  return {method,payload:{includedTypes:[type],maxResultCount:20,rankPreference:'DISTANCE',locationRestriction:{circle}}} as const;
}

// One admission = at most one fetch. Never log the request, echo raw data or retry.
export async function protectedGoogleCall(request: Request, onCookie?:(cookie:string)=>void) {
  const q = await input(request);
  const [key,embed] = await Promise.all([runtimeSecret('GOOGLE_MAPS_SERVER_KEY'), runtimeSecret('GOOGLE_MAPS_EMBED_KEY')]);
  if (!key || key === embed) throw new ApiError('站内 Google Maps 查询尚未配置，请使用外部地图。',503,'MAP_KEY_REQUIRED');
  const identity = await mapIdentity(request);
  if(identity.setCookie) onCookie?.(identity.setCookie);
  const method: MapMethod = q.method;
  let outbound: Request;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)]);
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
  let result: ReturnType<typeof normalizePlaces | typeof normalizeLocations> | undefined;
  let failure = googleFailure(502,null);
  let status: 'ok'|'failed'|'unknown' = 'unknown';
  try {
    const response = await fetch(outbound);
    status = 'failed';
    failure = googleFailure(response.status,null);
    const raw = await boundedText(response,1024*1024);
    let body:unknown;
    try { body=JSON.parse(raw); } catch {
      if(response.ok) throw new ApiError('Google Maps 返回的数据格式无效，请使用外部地图。',502,'MAP_INVALID_RESPONSE');
    }
    if(!response.ok || (body && typeof body==='object' && 'error' in body)) throw googleFailure(response.status,body);
    if(q.method==='geocoding') result=normalizeLocations(body);
    else {
      const circle=q.method==='nearby'?q.payload.locationRestriction.circle:q.payload.locationBias.circle;
      result=normalizePlaces(body,circle.center,circle.radius);
    }
    status='ok';
  } catch(error) {
    if(signal.aborted || (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name))) {
      status='unknown'; failure=googleFailure(504,null);
    } else if(error instanceof ApiError && error.code.startsWith('MAP_')) failure=error;
  }
  await settle(entry,status,status === 'ok' ? null : status === 'unknown' ? 'MAP_TRANSPORT' : 'MAP_RESPONSE');
  if (!result) throw failure;
  return { result, setCookie:identity.setCookie, accountId:identity.accountId };
}
