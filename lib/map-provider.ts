import {googleSearchIntent} from './google-search.ts';
import {getEmbedUrl, getNavigationUrl, getSearchUrl, validCoordinate, type TravelMode} from './amap.ts';
import {providerPoint, type MapProviderId, type PurchaseLocation} from './map-location.ts';

type PlaceFields = {id:string; name:string; address:string; latitude:number; longitude:number; category:string; distanceMeters:number|null; attributions?:{name:string;url?:string}[]};
export type MapPlace = PlaceFields & (
  {provider:'amap'; coordinateSystem:'GCJ02'; distanceKind:'nearby'} |
  {provider:'google'; coordinateSystem:'WGS84'; distanceKind:'straight-line'}
);
export type MapCandidate = PurchaseLocation & {level:string};
type Search = (center:PurchaseLocation, keyword:string, radius:number, signal?:AbortSignal)=>Promise<MapPlace[]>;
export type MapProvider = {
  id:MapProviderId;
  geocode:((address:string,city:string,signal?:AbortSignal)=>Promise<MapCandidate[]>)|null;
  nearby:Search|null; textSearch:Search|null;
  embed:((center:PurchaseLocation,keyword:string,radius:number,place?:MapPlace)=>string)|null;
  externalSearch:(center:PurchaseLocation,keyword:string)=>string;
  directions:(center:PurchaseLocation,place:MapPlace,mode:TravelMode)=>string;
};
export class MapProviderError extends Error {}
function point(id:MapProviderId, raw:PurchaseLocation) {
  const p=providerPoint(id,raw);
  if(!p) throw new MapProviderError('此位置无法用于所选地图，请重新定位或选择地址。');
  return {...p,source:'manual' as const};
}
function destination(id:MapProviderId,place:MapPlace) {
  if(place.provider!==id || !validCoordinate(place.longitude,place.latitude)) throw new MapProviderError('门店与地图不匹配。');
  return {name:place.name,lng:place.longitude,lat:place.latitude};
}
type Post = <T>(path:string, body:Record<string,unknown>,signal?:AbortSignal)=>Promise<T>;
export function amapProvider(post:Post,key:string,available:boolean):MapProvider {
  const search:Search=async(center,keywords,radius,signal)=>{
    const {lng,lat}=point('amap',center);
    const {places}=await post<{places:{id:string;name:string;address:string;lng:number;lat:number;type:string;distance:number|null}[]}>('/api/places',{action:'search',key,lng,lat,keywords,radius},signal);
    return places.filter(p=>validCoordinate(p.lng,p.lat)).map(p=>({id:p.id,name:p.name,address:p.address,latitude:p.lat,longitude:p.lng,provider:'amap',coordinateSystem:'GCJ02',category:p.type,distanceMeters:p.distance,distanceKind:'nearby'}));
  };
  return {id:'amap',nearby:available?search:null,textSearch:available?search:null,
    geocode:available?async(address,city,signal)=>{
      const {locations}=await post<{locations:{name:string;lng:number;lat:number;city?:string;level:string;country?:string}[]}>('/api/places',{action:'geocode',key,address,city},signal);
      return locations.filter(p=>validCoordinate(p.lng,p.lat)).map(p=>({...p,city:p.city||'',source:'Amap Geocoding',coordinateSystem:'GCJ02'}));
    }:null,
    embed:(p,k,r)=>getEmbedUrl(point('amap',p),k,r),externalSearch:(p,k)=>getSearchUrl(point('amap',p),k),
    directions:(p,d,m)=>getNavigationUrl(point('amap',p),destination('amap',d),m)};
}
export const googleProvider:MapProvider = {id:'google',geocode:null,nearby:null,textSearch:null,embed:null,
  externalSearch:(p,k)=>{
    const {lat,lng}=point('google',p);
    return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:`${k} near ${lat},${lng}`});
  },
  directions:(p,d,m)=>{
    const origin=point('google',p),to=destination('google',d);
    const params=new URLSearchParams({api:'1',destination:`${to.lat},${to.lng}`,destination_place_id:d.id,travelmode:{walk:'walking',car:'driving',bus:'transit',ride:'bicycling'}[m]});
    if(p.country && p.country!=='MY') params.set('origin',`${origin.lat},${origin.lng}`);
    return 'https://www.google.com/maps/dir/?'+params;
  },
};

export function configuredGoogleProvider(post:Post, serverConfigured:boolean, publicEmbedKey:string):MapProvider {
  const path='/api/google-places';
  const search:Search=async(center,keyword,radius,signal)=>{
    const {lat,lng}=point('google',center);
    return (await post<{places:MapPlace[]}>(path,{...googleSearchIntent(keyword),latitude:lat,longitude:lng,radius},signal)).places;
  };
  return {...googleProvider, nearby:serverConfigured?search:null, textSearch:serverConfigured?search:null,
    geocode:serverConfigured?async(address,city,signal)=>{
      const query=[address.trim(),city.trim()].filter(Boolean).join(', ');
      return (await post<{locations:MapCandidate[]}>(path,{method:'geocoding',address:query},signal)).locations;
    }:null,
    embed:publicEmbedKey?(center,keyword,radius,place)=>{
      const {lat,lng}=point('google',center);
      if(place) {
        destination('google',place);
        return 'https://www.google.com/maps/embed/v1/place?'+new URLSearchParams({key:publicEmbedKey,q:`place_id:${place.id}`});
      }
      const query=googleSearchIntent(keyword);
      const label=query.method==='text'?query.query:query.type.replaceAll('_',' ');
      return 'https://www.google.com/maps/embed/v1/search?'+new URLSearchParams({key:publicEmbedKey,q:`${label} near ${lat},${lng}`,center:`${lat},${lng}`,zoom:String(radius<=1000?15:radius<=3000?14:radius<=5000?13:12)});
    }:null,
  };
}
