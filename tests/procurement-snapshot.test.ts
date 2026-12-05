import assert from 'node:assert/strict';
import {test} from 'node:test';
import {basketSchema,purchase,fresh,type Basket,type Line} from '../lib/procurement-basket.ts';
import {buildPriceSnapshot,type ReadPublic} from '../lib/procurement-snapshot.ts';
import aliases from '../procurement/ingredient-aliases.json' with {type:'json'};

// Synthetic catalogue responses; live record provenance is documented separately.
const v='a'.repeat(64), now=Date.parse('2026-06-01T16:00:00Z');
const region:Basket['region']={country:'MY',state:'Selangor',district:'Sepang',maxAgeDays:2};
const line:Line={name:'番茄',quantity:250,unit:'g'};
const tomato={item_code:114,name:'TOMATO',unit:'1kg',item_group:'BARANGAN SEGAR'};
const egg={item_code:25,name:'TELUR AYAM A',unit:'10 biji',item_group:'A'};
const price={item_code:114,item_name:'TOMATO',unit:'1kg',price_sen:900,collected_on:'2026-06-02',premise_code:50,premise_name:'Fixture market',state:'Selangor',district:'Sepang',brand_id:null};
function fixture(read?:(res:string,q:URLSearchParams)=>unknown){
  const calls:string[]=[];const upstream:ReadPublic=async(res,query)=>{calls.push(res+'?'+query);const q=new URLSearchParams(query);
    return Response.json(read?.(res,q)??(res==='status'?{version:v}:res==='items'?{version:v,rows:q.get('q')==='tomato'?[{...tomato,item_code:333,unit:'350g'},tomato]:[egg,{...egg,item_code:26,name:'TELUR AYAM B'}]}:{version:v,rows:[price]}));};return {calls,upstream};
}
test('aliases resolve canonical specs, never submit free text or shopping quantities; cache and dedup',async()=>{
  const f=fixture(), basket={region,lines:['番茄','tomato','西红柿','private test text'].map(name=>({...line,name}))};
  const result=await buildPriceSnapshot(basket,f.upstream,now);assert.deepEqual(result.coverage,{priced:3,total:4,official:3});assert.equal(result.knownSubtotalMinor,675);
  assert.equal(result.rows[0].quote?.store?.premise_code,50);assert.equal(result.rows[0].ingredientId,'fdc-170457');assert.equal(result.rows[0].match.selected?.item_code,114);
  assert.equal(f.calls.length,3);assert(!f.calls.some(x=>/private|250|西红柿|recipes/i.test(x)));
  const again=await buildPriceSnapshot(basket,f.upstream,now);assert.equal(f.calls.length,3);assert.equal(again.snapshotId,result.snapshotId);
});
test('English/Malay/Chinese equivalent egg candidates require version-bound confirmation; a changed code/spec is not trusted',async()=>{
  for(const name of ['鸡蛋','eggs','telur ayam']){const f=fixture();const b={region,lines:[{...line,name}]};const s=await buildPriceSnapshot(b,f.upstream,now);assert.equal(s.rows[0].status,'confirm');assert.equal(f.calls.length,2);}
  const f=fixture((r)=>r==='prices'?{version:v,rows:[{...price,item_code:25,item_name:egg.name,unit:egg.unit}]}:undefined);
  const l={...line,name:'蛋',unit:'个',quantity:11,confirmation:{code:25,version:v,mode:'pack' as const}};
  const accepted=await buildPriceSnapshot({region,lines:[l]},f.upstream,now);assert.equal(accepted.rows[0].match.method,'confirmed');assert.equal(accepted.rows[0].calculation?.packs,2);
  for(const change of [{version:'b'.repeat(64)},{code:114}]){const s=await buildPriceSnapshot({region,lines:[{...l,confirmation:{...l.confirmation,...change}}]},f.upstream,now);assert.equal(s.rows[0].status,'confirm');}
  const drift=fixture(r=>r==='items'?{version:v,rows:[{...tomato,unit:'500g'}]}:undefined);
  assert.equal((await buildPriceSnapshot({region,lines:[line]},drift.upstream,now)).rows[0].status,'confirm');
});
test('current region, dataset, date and premise all constrain a quote; no cross-store cache bleed',async()=>{
  const f=fixture((r,q)=>r==='prices'?{version:v,rows:[{...price,premise_code:Number(q.get('premise_code')),price_sen:Number(q.get('premise_code'))}]}:undefined);
  for(const premise of [100,200]){const s=await buildPriceSnapshot({region:{...region,premise},lines:[line]},f.upstream,now);assert.equal(s.knownSubtotalMinor,premise/4);}
  for(const [rows,version,status] of [[[price],'b'.repeat(64),'unavailable'],[[],v,'no-quote'],[[{...price,district:'Other'}],v,'no-quote'],[[{...price,unit:'3kg'}],v,'no-quote'],[[{...price,collected_on:'2026-05-31'}],v,'stale']] as const){const f=fixture(r=>r==='prices'?{version,rows}:undefined);
    const s=await buildPriceSnapshot({region,lines:[line]},f.upstream,now);assert.equal(s.rows[0].status,status);assert.equal(s.knownSubtotalMinor,null);}
  assert(!fresh('2026-06-03',2,now));assert(fresh('2026-06-01',2,now));assert(!fresh('2026-02-30',62,now));
});
test('manual references isolate currency, retain unsupported dimensions, support pack rounding and edible yield',async()=>{
  const never:ReadPublic=async()=>assert.fail('manual basket made upstream call');
  for(const country of ['CN','MY'] as const){const currency=country==='CN'?'CNY':'MYR';const l:Line={...line,quantity:450,ediblePercent:80,reference:{currency,date:'2026-06-01',minor:650,spec:'500g',mode:'pack'}};
    const b={region:{country,maxAgeDays:2},lines:[l]};const s=await buildPriceSnapshot(b,never,now);assert.equal(s.knownSubtotalMinor,1300);assert.equal(s.rows[0].calculation?.gross,562.5);assert.equal(s.rows[0].quote?.source,'user');
    assert(!basketSchema.safeParse({...b,lines:[{...l,reference:{...l.reference,currency:currency==='CNY'?'MYR':'CNY'}}]}).success);
  }
  for(const [unit,spec,count] of [['L','250ml',4],['瓶','1瓶',1],['袋','1袋',1],['盒','1盒',1],['罐','1罐',1],['件','1件',1]] as const)assert.equal(purchase({...line,quantity:1,unit},spec,'pack',50)?.packs,count);
  for(const spec of ['10 biji','100ml','未知规格','1袋'])assert.equal(purchase(line,spec,'pack',10),null);
  assert.equal(purchase({...line,quantity:1,unit:'kg'},'250 g','bulk',5)?.costMinor,20);
});
test('outage, timeout, strict privacy boundary and bounded query volume',async()=>{
  for(const failure of [async()=>Response.json({}, {status:503}),async()=>{throw new DOMException('timeout','TimeoutError');}]){
    const s=await buildPriceSnapshot({region,lines:[line]},failure,now);assert.equal(s.rows[0].status,'unavailable');}
  const f=fixture();const many=aliases.filter(g=>g[3]).slice(0,45).map(g=>({...line,name:g[0].split('|')[0]}));const s=await buildPriceSnapshot({region,lines:many},f.upstream,now);
  assert(f.calls.length<=21);assert(s.rows.some(r=>r.status==='limit'));assert.equal(s.rows.length,many.length);
  assert(!basketSchema.safeParse({region:{...region,district:'private address'},lines:[line]}).success);
  assert(!basketSchema.safeParse({region,lines:[line],tier:'plus'}).success);
});
