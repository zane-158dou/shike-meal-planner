import test from 'node:test';
import assert from 'node:assert/strict';
import {mapMode, resolveMap, providerPoint, type PurchaseLocation} from '../lib/map-location.ts';
import {amapProvider, configuredGoogleProvider, googleProvider, type MapPlace} from '../lib/map-provider.ts';
import {googleSearchIntent} from '../lib/google-search.ts';
const gps=(lng:number,lat:number):PurchaseLocation=>({lng,lat,city:'',name:'GPS',source:'GPS',coordinateSystem:'WGS84'});
const sz=gps(114.0579,22.5431);

test('purchase region priority: override > selected region > structured country > coordinates; never default Shenzhen',()=>{
  assert.equal(mapMode('bogus'),'auto');
  assert.equal(resolveMap('auto','',null),null);
  assert.equal(resolveMap('google','CN',sz),'google');
  assert.equal(resolveMap('auto','CN',{...sz,country:'MY'}),'amap');
  for(const country of ['MY','SG','GB','US','JP','AU','HK','MO','TW']) assert.equal(resolveMap('auto','',{...sz,country}),'google');
  assert.equal(resolveMap('auto','',sz),'amap');
  assert.equal(resolveMap('auto','',gps(121.47,31.23)),'amap');
  for(const [lng,lat] of [[101.6869,3.139],[101.52,3.07],[103.82,1.35],[139.69,35.68],[-.12,51.5],[-74,40.71],[114.17,22.3],[113.55,22.19]]) assert.equal(resolveMap('auto','',gps(lng,lat)),'google');
  assert.equal(resolveMap('auto','',gps(114.11,22.52)),null);
  assert.equal(resolveMap('auto','',gps(108.05,21.55)),null);
});

test('raw GPS survives provider changes, no double conversion or GCJ to Google fallback',()=>{
  const gcj=providerPoint('amap',sz)!;
  assert.notEqual(gcj.lng,sz.lng);
  assert.equal(providerPoint('amap',gcj),gcj);
  assert.equal(providerPoint('google',gcj),null);
  assert.equal(providerPoint('google',sz),sz);
  assert.equal(sz.lng,114.0579);
  assert.equal(providerPoint('amap',gps(NaN,12)),null);
  assert.equal(providerPoint('google',gps(0,91)),null);
});

test('Amap maps provider IDs, coordinates and distances; Google only offers keyless links',async()=>{
  const raw={id:'amap-only',name:'shop',address:'addr',lng:114,lat:22,type:'market',distance:34};
  const service=amapProvider(async <T>()=>({places:[raw]} as T),'',true);
  const [place]=await service.nearby!(sz,'超市',3000);
  assert.deepEqual(place,{id:raw.id,name:'shop',address:'addr',longitude:114,latitude:22,category:'market',distanceMeters:34,provider:'amap',coordinateSystem:'GCJ02',distanceKind:'nearby'});
  assert.throws(()=>googleProvider.directions(sz,place,'walk'));
  assert.equal(googleProvider.nearby,null); assert.equal(googleProvider.geocode,null); assert.equal(googleProvider.textSearch,null); assert.equal(googleProvider.embed,null);
  const url=new URL(googleProvider.externalSearch(gps(101.68,3.14),'Store & Co'));
  assert.equal(url.searchParams.get('query'),'Store & Co near 3.14,101.68');
});

test('Google intent uses Table A types only and preserves brand/local text',()=>{
  for(const [label,type] of [[' Supermarket ','supermarket'],['PASAR RAYA','supermarket'],['grocery store','grocery_store'],['Food Store','food_store'],['Butcher Shop','butcher_shop'],['肉铺','butcher_shop'],['超市','supermarket']]) assert.deepEqual(googleSearchIntent(label),{method:'nearby',type});
  assert.deepEqual(googleSearchIntent('Asian grocery store'),{method:'nearby',type:'asian_grocery_store'});
  for(const label of ["Lotus's",'AEON','亚洲商店 ABC','Halal butcher','Chinese grocery store','Fresh market','Seafood Market','Bakery Supply Store']) assert.deepEqual(googleSearchIntent(label),{method:'text',query:label});
  assert.deepEqual(googleSearchIntent('水产市场'),{method:'text',query:'Seafood market'});
});

test('Google provider dispatches one request per action, preserves coordinates and forwards cancellation',async()=>{
  const calls:Record<string,unknown>[]=[], signal=new AbortController().signal;
  const service=configuredGoogleProvider(async<T>(path:string,body:Record<string,unknown>,passed?:AbortSignal)=>{
    assert.equal(path,'/api/google-places');assert.equal(passed,signal);calls.push(body);return {places:[],locations:[]} as T;
  },true,'');
  assert.equal(service.embed,null);
  await service.textSearch!(sz,'超市',1000,signal);await service.nearby!(sz,"Lotus's",5000,signal);await service.geocode!('駅前','東京',signal);
  await assert.rejects(service.nearby!({...sz,coordinateSystem:'GCJ02'},'超市',1000,signal));
  assert.deepEqual(calls,[{method:'nearby',type:'supermarket',radius:1000,latitude:sz.lat,longitude:sz.lng},{method:'text',query:"Lotus's",radius:5000,latitude:sz.lat,longitude:sz.lng},{method:'geocoding',address:'駅前, 東京'}]);
});

test('Embed-only works independently of Places, encodes selection and rejects foreign providers',()=>{
  const service=configuredGoogleProvider(async()=>{throw Error('no network');},false,'public-embed');assert.equal(service.nearby,null);assert.equal(service.geocode,null);
  const p:MapPlace={id:'fixtureID',name:'Store A&B',address:'',latitude:3,longitude:101,provider:'google',coordinateSystem:'WGS84',category:'',distanceKind:'straight-line',distanceMeters:0};
  const center=gps(101,3), search=new URL(service.embed!(center,'Store A&B',3000));
  assert.equal(search.pathname,'/maps/embed/v1/search');assert.equal(search.searchParams.get('q'),'Store A&B near 3,101');assert.equal(search.searchParams.get('key'),'public-embed');
  for(const country of [undefined,'MY','SG']) {
    const nav:URL=new URL(service.directions({...center,country},p,'walk'));
    assert.equal(nav.searchParams.get('origin'),country==='SG'?'3,101':null);
    assert.equal(nav.searchParams.get('destination_place_id'),p.id);
  }
  const place=new URL(service.embed!(center,'',3000,p));assert.equal(place.pathname,'/maps/embed/v1/place');assert.equal(place.searchParams.get('q'),'place_id:fixtureID');
  assert.throws(()=>service.embed!(center,'',3000,{...p,provider:'amap',coordinateSystem:'GCJ02',distanceKind:'nearby'}));assert.equal(new URL(service.directions(center,p,'walk')).searchParams.get('destination_place_id'),p.id);
});
