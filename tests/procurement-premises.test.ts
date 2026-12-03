import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { premisesResponse } from '../lib/procurement-premises.ts';
import { prepareDataset } from '../scripts/procurement-dataset.mjs';
import { openLocal, stageAndActivate } from '../scripts/procurement-my.mjs';

const url = 'http://localhost/api/procurement/premises?';
const fixture = (suffix:string) => prepareDataset(Buffer.from([
  'premise_code,premise,address,premise_type,state,district',
  '1,Street Market,Jalan Lotus,Hypermarket,Selangor,Sepang',
  '2,Central Lotus,Main St,Hypermarket,Selangor,Sepang',
  '3,Lotus Branch,Main St,Hypermarket,Selangor,Sepang',
  '4,Lotus,,Hypermarket,Selangor,Sepang',
  '5,Lotus,Main St,Restoran Cina,Selangor,Sepang',
  '6,Lotus,Main St,Novel type,Selangor,Sepang',
  '7,Lotus,Main St,Hypermarket,Perak,Kinta',
  '8,Lotus,Main St,Pasar Mini,Selangor,Sepang',
  '9,Lotus,Main St,Hypermarket,Selangor,Klang',
  '10,Lotus,Main St,Hypermarket,Selangor,Sepang',
  '11,First Market,Main St,Pasar Basah,Selangor,Sepang',
  '12,Second Market,Main St,Pasar Basah,Selangor,Sepang',
  '13,Grocer,Main St,Kedai Runcit,Selangor,Sepang',
  '14,Wholesale,Main St,Borong,Selangor,Sepang',
  ...Array.from({length:1000}, (_,i)=>`${100+i},Fixture ${suffix},Road,Pasar Mini,State ${i%16},District`),
].join('\n')));

test('anonymous PriceCatcher query: CSV → active D1 snapshot → ranked and scoped pages', async () => {
  const dir = await mkdtemp(join(process.env.PI_SCRATCH_DIR || tmpdir(),'query-d1-'));
  const proxy = await openLocal(dir);
  try {
    const db = proxy.env.DB as D1Database;
    const read = (params:string) => premisesResponse(new Request(url+params), async()=>db);
    const page = async (params:string) => {
      const response = await read(params);
      assert.equal(response.status,200);
      return response.json<{stores:{sourcePremiseCode:number; category:string}[]; nextCursor:string|null; status:string; updatedAt:string|null}>();
    };
    const ddl = await readFile(new URL('../drizzle/0012_procurement_premises.sql',import.meta.url),'utf8');
    await db.batch(ddl.split('--> statement-breakpoint').map(sql=>db.prepare(sql.trim())));
    assert.deepEqual(await (await read('country=MY')).json(),{status:'not-imported',stores:[],nextCursor:null,updatedAt:null});
    const imported = await stageAndActivate(db,fixture('A'));
    const search = 'country=MY&state=selangor&district=sepang&category=hypermarket&q=LOTUS&limit=2';
    const first = await page(search);
    assert.equal(first.status,'ok'); assert.equal(first.updatedAt,imported.importedAt);
    assert.deepEqual(first.stores[0],{id:'pricecatcher:MY:4',name:'Lotus',address:null,state:'Selangor',district:'Sepang',
      brandId:'lotuss-my',category:'hypermarket',source:'pricecatcher',sourcePremiseCode:4});
    const ids = (page:{stores:{sourcePremiseCode:number}[]})=>page.stores.map(s=>s.sourcePremiseCode);
    assert.deepEqual(ids(first),[4,10]);
    const next = (cursor:string|null) => { assert.ok(cursor); return page(search+'&cursor='+cursor); };
    const second = await next(first.nextCursor); assert.deepEqual(ids(second),[3,2]);
    const third = await next(second.nextCursor); assert.deepEqual(ids(third),[1]); assert.equal(third.nextCursor,null);
    const branded = await page(search.replace('limit=2','brand=lotuss-my'));
    assert.deepEqual(ids(branded),[4,10,3]);
    assert.equal((await read(search.replace('LOTUS','other')+'&cursor='+first.nextCursor)).status,400);
    const byCategory = 'country=MY&state=Selangor&limit=1&category=';
    const wet = await page(byCategory+'wet-market');
    assert.deepEqual(ids(wet),[11]); assert.equal(wet.stores[0].category,'wet-market'); assert.ok(wet.nextCursor);
    const continuation = '&cursor='+wet.nextCursor;
    const wetNext = await page(byCategory+'wet_market'+continuation);
    assert.deepEqual(ids(wetNext),[12]); assert.equal(wetNext.stores[0].category,'wet-market'); assert.equal(wetNext.nextCursor,null);
    assert.equal((await read(byCategory+'seafood'+continuation)).status,400);
    for (const [token, canonical, id] of [['minimarket','mini-market',8],['mini-market','mini-market',8],['wholesale','wholesale-market',14],['wholesale-market','wholesale-market',14],['grocery','grocery',13]] as const) {
      const result = await page(byCategory+token);
      assert.deepEqual(ids(result),[id]); assert.equal(result.stores[0].category,canonical);
    }
    for (const token of ['seafood','organic','premium-grocery','fresh-food','fruit-vegetable','butcher','other']) {
      assert.deepEqual(await page(byCategory+token),{stores:[],nextCursor:null,updatedAt:imported.importedAt,status:'ok'});
    }
    for (const literal of ["' OR 1=1 --",'%', '_']) assert.deepEqual((await page('country=MY&q='+encodeURIComponent(literal))).stores,[]);
    await stageAndActivate(db,fixture('B'));
    assert.equal((await read(search+'&cursor='+first.nextCursor)).status,400);
  } finally { await proxy.dispose(); await rm(dir,{recursive:true,force:true}); }
});

test('invalid public requests fail before storage; DB errors do not leak details', async()=>{
  let attempts=0;
  const unavailable=async()=>{attempts++; throw new Error('private DB details');};
  for (const params of ['', 'country=CN','country=MY&country=MY', ...['limit=0','limit=51','limit=1.1','category=restaurant',
    'brand=typo','state=Atlantis','district=%00','q='+ 'x'.repeat(101),'cursor=invalid','lat=3'].map(s=>'country=MY&'+s)]) {
    const response = await premisesResponse(new Request(url+params), unavailable);
    assert.equal(response.status,400,params); assert.deepEqual(Object.keys(await response.json()),['error']);
  }
  assert.equal(attempts,0);
  const response = await premisesResponse(new Request(url+'country=MY'), unavailable);
  assert.equal(response.status,503); assert.deepEqual(await response.json(),{error:'Store search is temporarily unavailable.'});
});

test('local anonymous burst cap stops repeated requests before database access', async t=>{
  t.mock.method(Date,'now',()=>60000);
  const req=new Request(url+'country=MY',{headers:{'cf-connecting-ip':'192.0.2.100'}});
  let attempts=0;
  const fail=async()=>{attempts++; throw Error();};
  for(let i=0;i<60;i++) await premisesResponse(req,fail);
  const response=await premisesResponse(req,fail);
  assert.equal(response.status,429); assert.ok(response.headers.get('Retry-After')); assert.equal(attempts,60);
});
