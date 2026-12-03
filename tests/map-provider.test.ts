import test from 'node:test';
import assert from 'node:assert/strict';
import {mapMode, resolveMap, providerPoint, type PurchaseLocation} from '../lib/map-location.ts';
import {amapProvider, googleProvider} from '../lib/map-provider.ts';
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
