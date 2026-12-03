// Exercise the manual acceptance script against loopback fixtures only; no Google network or keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
for (const scenario of ['success','quota','no-key'] as const) {
  test(`manual Live runner guard and bounded requests (MOCK ${scenario})`,async()=>{
    const attempts:string[]=[];
    const server=createServer(async(req,res)=>{
      res.setHeader('Content-Type','application/json');
      if(req.url==='/api/config') return void res.end(JSON.stringify({googleMaps:{serverConfigured:scenario!=='no-key'}}));
      if(req.url!=='/api/google-places' || req.method!=='POST') {res.writeHead(404);res.end('{}');return;}
      const buf=[];for await(const chunk of req) buf.push(chunk);
      const {method}=JSON.parse(Buffer.concat(buf).toString());attempts.push(method);
      if(scenario==='quota' && method==='nearby'){res.writeHead(429);res.end('{}');return;}
      if(method==='geocoding'){res.setHeader('Set-Cookie','__Host-shike_map_guest=fixture; Path=/; Secure; HttpOnly');res.end(JSON.stringify({locations:[{country:'MY',coordinateSystem:'WGS84',lat:3.157,lng:101.712}]}));return;}
      if(req.headers.cookie!=='__Host-shike_map_guest=fixture'){res.writeHead(401);res.end('{}');return;}
      res.end(JSON.stringify({places:[{id:'fixture',name:'Test shop',latitude:3.157,longitude:101.712,coordinateSystem:'WGS84',provider:'google',distanceMeters:0}]}));
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    try {
      const addr=server.address();assert.ok(addr && typeof addr!=='string');
      const cmd=exec(process.execPath,['--experimental-strip-types','tests/maps-live.mjs','--live'],{env:{...process.env,SHIKE_LOCAL_PORT:String(addr.port),SHIKE_MAP_LIVE_CONFIRM:'YES'},timeout:10000});
      if(scenario==='success') await cmd; else await assert.rejects(cmd,{code:scenario==='quota'?1:2});
      assert.deepEqual(attempts,scenario==='success'?['geocoding','nearby','text']:scenario==='quota'?['geocoding','nearby']:[]);
    }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
  });
}
