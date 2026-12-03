import type { MapCandidate, MapPlace } from './map-provider';
import { ApiError } from './server-helpers';

type Point = {latitude:number; longitude:number};
const record = (v:unknown):Record<string,unknown> => v && typeof v==='object' && !Array.isArray(v) ? v as Record<string,unknown> : {};
const text = (v:unknown) => typeof v==='string' ? v.trim() : '';
const list = (v:unknown):unknown[] => Array.isArray(v)?v:[];
function point(latitude:unknown,longitude:unknown):Point|null {
  return typeof latitude==='number' && Math.abs(latitude)<=90 && typeof longitude==='number' && Math.abs(longitude)<=180 ? {latitude,longitude} : null;
}
export function haversineMeters(a:Point,b:Point) {
  const rad=Math.PI/180;
  const h=Math.sin((b.latitude-a.latitude)*rad/2)**2 + Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
  return 2*6371008.8*Math.asin(Math.sqrt(Math.min(1,h)));
}
const invalidResponse=()=>new ApiError('Google Maps 返回的数据格式无效，可在外部地图继续搜索。',502,'MAP_INVALID_RESPONSE');
export function googleFailure(http:number, payload:unknown):ApiError {
  const body=record(payload), error=record(body.error);
  const reasons=list(error.details).map(d=>record(d).reason);
  const status=error.status ?? body.status;
  if(reasons.includes('BILLING_DISABLED') || status==='OVER_DAILY_LIMIT') return new ApiError('Google Maps 计费或服务额度配置不可用，请使用外部地图。',503,'MAP_BILLING');
  if(reasons.includes('SERVICE_DISABLED')) return new ApiError('站内 Google Maps 查询服务尚未启用，请使用外部地图。',503,'MAP_DISABLED');
  if(reasons.includes('API_KEY_INVALID') || http===401) return new ApiError('站内 Google Maps 凭据不可用，请使用外部地图。',503,'MAP_CREDENTIAL');
  if(reasons.includes('API_KEY_HTTP_REFERRER_BLOCKED')) return new ApiError('Google Maps 不允许从当前网站查询，请使用外部地图。',403,'MAP_DOMAIN_DENIED');
  if(http===403 || status==='PERMISSION_DENIED' || status==='REQUEST_DENIED') return new ApiError('Google Maps 未授权此次站内查询，请使用外部地图。',403,'MAP_DENIED');
  if(http===429 || status==='OVER_QUERY_LIMIT' || status==='RESOURCE_EXHAUSTED') return new ApiError('Google Maps 服务当前已达到调用限制，可在外部地图继续搜索。',429,'MAP_PROVIDER_LIMIT');
  if(http===504 || http===408 || status==='DEADLINE_EXCEEDED') return new ApiError('Google Maps 响应超时，可在外部地图继续搜索。',504,'MAP_TIMEOUT');
  return new ApiError('暂时无法查询 Google Maps，可在外部地图继续搜索。',502,'MAP_UPSTREAM');
}
function attribution(raw:unknown) {
  const a=record(raw), name=text(a.provider), uri=text(a.providerUri);
  let url:string|undefined;
  try { const u=new URL(uri); if(['https:','http:'].includes(u.protocol) && !u.username && !u.password) url=u.href; } catch { /* Keep the attribution name without an invalid link. */ }
  return name || url ? [{name:name || new URL(url!).hostname,...(url?{url}:{})}] : [];
}
export function normalizePlaces(raw:unknown,center:Point,radius:number):{places:MapPlace[]} {
  const body=record(raw);
  // An empty Places response is {} (absent repeated fields are not serialized).
  if(!raw || typeof raw!=='object' || Array.isArray(raw) || (!Array.isArray(body.places) && Object.keys(body).length)) throw invalidResponse();
  const places:MapPlace[]=[];
  for(const value of list(body.places)) {
    const p=record(value), name=text(record(p.displayName).text), id=text(p.id), location=record(p.location);
    const coords=point(location.latitude,location.longitude);
    if(!coords || !name || !id) continue;
    const distanceMeters=haversineMeters(center,coords);
    if(distanceMeters>radius) continue; // Location bias in Text Search is not a radius guarantee.
    const attributions=list(p.attributions).flatMap(attribution);
    places.push({id,name,...coords,provider:'google',coordinateSystem:'WGS84',address:text(p.formattedAddress),
      category:text(list(p.types)[0]).replaceAll('_',' '),distanceMeters,distanceKind:'straight-line',...(attributions.length?{attributions}:{})});
  }
  places.sort((a,b)=>a.distanceMeters!-b.distanceMeters!);
  return {places:places.slice(0,20)};
}
export function normalizeLocations(raw:unknown):{locations:MapCandidate[]} {
  const body=record(raw);
  if(typeof body.status!=='string' || (body.status==='OK' && !Array.isArray(body.results))) throw invalidResponse();
  if(body.status==='ZERO_RESULTS') return {locations:[]};
  if(body.status!=='OK') throw googleFailure(200,body);
  const locations:MapCandidate[]=[];
  for(const value of list(body.results)) {
    const row=record(value), loc=record(record(row.geometry).location), name=text(row.formatted_address);
    const coords=point(loc.lat,loc.lng);
    if(!coords || !name) continue;
    const parts=list(row.address_components).map(record);
    const component=(type:string)=>parts.find(c=>list(c.types).includes(type));
    const country=text(component('country')?.short_name);
    locations.push({name,lng:coords.longitude,lat:coords.latitude,source:'Google Geocoding',coordinateSystem:'WGS84',
      level:text(list(row.types)[0]),city:text(component('locality')?.long_name ?? component('postal_town')?.long_name),...(/^[A-Z]{2}$/.test(country)?{country}:{})});
  }
  return {locations};
}
