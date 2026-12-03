// Manual only. Never part of npm test. Uses a local, operator-configured Worker, not direct Google requests.
const port = Number(process.env.SHIKE_LOCAL_PORT || 8787);
if (!process.argv.includes('--live') || process.env.SHIKE_MAP_LIVE_CONFIRM !== 'YES' || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('BLOCKED: configure an authorized local Worker, set SHIKE_MAP_LIVE_CONFIRM=YES and pass --live. No requests sent.');
  process.exit(2);
}
const origin = `http://127.0.0.1:${port}`;
const local = (path, init={}) => fetch(origin + path, {...init, redirect:'error', signal:AbortSignal.timeout(25000)});
let config;
try { const r=await local('/api/config'); if(r.ok) config=(await r.json()).googleMaps; } catch { /* No raw diagnostics containing URLs. */ }
if (config?.serverConfigured !== true) { console.error('BLOCKED: local Worker missing or server credential unavailable. No paid queries sent.'); process.exit(2); }
let cookie='';
const used = new Set();
let stage='setup';
async function post(path,body) {
  if(path!=='/api/google-places' || !['geocoding','nearby','text'].includes(body.method) || used.has(body.method)) throw Error();
  used.add(body.method); // A timeout still consumes this run's allowance. No retry.
  const r=await local(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
  if(!r.ok){console.error('Local API status:',r.status);throw Error();}
  const set=r.headers.getSetCookie().find(s=>s.startsWith('__Host-shike_map_guest='));
  if(set) cookie=set.split(';',1)[0];
  return r.json();
}
try {
  const {configuredGoogleProvider}=await import('../lib/map-provider.ts');
  const service=configuredGoogleProvider(post,true,config.publicEmbedKey||'');
  stage='geocoding';
  const hits=await service.geocode('Suria KLCC, Kuala Lumpur, Malaysia','');
  if(!hits.some(p=>p.country==='MY' && p.coordinateSystem==='WGS84' && Math.abs(p.lat-3.157)<0.12 && Math.abs(p.lng-101.712)<0.12)) throw Error();
  // Fixed public reference point: no residential address or automatic first-candidate selection.
  const center={name:'Suria KLCC',city:'Kuala Lumpur',lng:101.712,lat:3.157,source:'Manual',country:'MY',coordinateSystem:'WGS84'};
  for(const [method,keyword] of [['nearby','Supermarket'],['text','Jaya Grocer']]) {
    stage=method;
    const rows=await service.nearby(center,keyword,3000);
    if(!used.has(method) || !rows.length || rows.length>20 || rows.some(p=>p.provider!=='google'||!p.id||!p.name||p.coordinateSystem!=='WGS84'||!Number.isFinite(p.distanceMeters)||p.distanceMeters<0||p.distanceMeters>3000)) throw Error();
    const url=new URL(service.directions(center,rows[0],'walk'));
    if(url.origin!=='https://www.google.com'||url.searchParams.get('destination_place_id')!==rows[0].id) throw Error();
    console.log(`${stage}: ${rows.length} in-radius Google records; Place ID directions URL verified.`);
  }
  if(used.size!==3) throw Error();
  console.log('Live API contract passed (1 geocode, 1 nearby, 1 text). Open Embed and navigation on the allowlisted test site separately; browser render not verified by this script.');
} catch { console.error(`NOT ACCEPTED: ${stage}; stopped without retry. Requests attempted by method: ${[...used].join(', ')||'none'}.`); process.exitCode=1; }
