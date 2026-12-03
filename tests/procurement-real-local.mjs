// Manual acceptance on an already populated LOCAL Worker only; never calls a map vendor.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { searchMalaysiaLocal } from '../lib/malaysia-search.ts';
import { brandsForState } from '../lib/malaysia-brands.ts';
const port=Number(process.argv[2]);
assert(Number.isInteger(port)&&port>0&&port<=65535,'Pass a loopback Worker port');
const origin=`http://127.0.0.1:${port}`;
const samples=[['Kota Warisan','Selangor','Sepang','Kota Warisan'],['Bandar Sunsuria','Selangor','Sepang','Bandar Sunsuria'],['Cyberjaya','Selangor','','Cyberjaya'],['Petaling Jaya','Selangor','','Petaling Jaya'],['Kuala Lumpur','W.P. Kuala Lumpur','',''],['Nilai','Negeri Sembilan','','Nilai'],['Johor Bahru','Johor','Johor Bahru',''],['George Town','Pulau Pinang','','George Town'],['Kota Kinabalu','Sabah','Kota Kinabalu',''],['Kuching','Sarawak','Kuching','']];
const durations=[], counts=[];
const p95=a=>Number([...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1].toFixed(3));
for(let round=-1;round<5;round++) for(const [location,state,district,q] of samples){
  const params=new URLSearchParams({country:'MY',state,limit:'20'});if(district)params.set('district',district);if(q)params.set('q',q);
  const start=performance.now();const response=await fetch(`${origin}/api/procurement/premises?${params}`,{redirect:'error',signal:AbortSignal.timeout(5000)});assert.equal(response.status,200,location);const data=await response.json();
  assert.equal(data.status,'ok');assert(data.stores.length<=20);assert(data.stores.every(s=>s.source==='pricecatcher'&&s.state===state&&(!district||s.district===district)&&!('distanceKm' in s)));
  if(round>=0)durations.push(performance.now()-start);if(round===0)counts.push({location,firstPage:data.stores.length,more:!!data.nextCursor});
}
function benchmark(f){const ms=[];for(let i=0;i<105;i++){const t=performance.now();f(i);if(i>=5)ms.push(performance.now()-t);}return p95(ms);}
console.log(JSON.stringify({counts,warmLocalWorkerHttpP95Ms:p95(durations),httpSamples:durations.length,brandFilterP95Ms:benchmark(()=>brandsForState('Selangor')),localSuggestionP95Ms:benchmark(i=>searchMalaysiaLocal(['Pasar Basah','Lotus','超市'][i%3],'Selangor')),note:'20 rows max, regional/address matches, not distance. Each HTTP sample includes loopback + JSON; no public network or cold starts.'},null,2));
