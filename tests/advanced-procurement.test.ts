import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advancedSchema,optimizeProcurement,type AdvancedInput} from '../lib/advanced-procurement.ts';
import {buildPriceSnapshot,type ReadPublic} from '../lib/procurement-snapshot.ts';
import {aggregateDemand,type Basket,type Line} from '../lib/procurement-basket.ts';
const now=Date.parse('2026-05-20T02:00:00Z'),date='2026-05-20',v='a'.repeat(64);
const region:Basket['region']={country:'CN',maxAgeDays:3};
const manual=(name:string,quantity:number,minor:number):Line=>({name,quantity,unit:'g',ediblePercent:100,reference:{date,minor,spec:'500g',currency:'CNY',mode:'pack'}});
const never:ReadPublic=async()=>assert.fail('unexpected fetch');
function input(basket:Basket):AdvancedInput{return {basket,id:v,generatedAt:new Date(now).toISOString(),useBy:date,lots:[],extraStopMinor:0,planRestricted:false};}
test('deduct a confirmed lot once; round net purchase not theoretical consumption; reject incompatible, future, unconfirmed and expired lots',async()=>{
  const b={region,lines:[manual('胡萝卜',1150,800),{name:'缺价',unit:'ml',quantity:10}]};const s=await buildPriceSnapshot(b,never,now),i=input(b);
  const lot={row:0,unit:'kg',quantity:.3,used:.05,loss:20,confirmed:true};
  async function run(l=lot){return (await optimizeProcurement(s,{...i,lots:[l],budgetMinor:1600},false,now)).strategies[0].plan;}
  const p=await run(),r=p.rows[0];assert.deepEqual([r.used,r.loss,r.net,r.buy?.packs,r.buy?.leftover,p.subtotal],[200,50,950,2,50,1600]);assert.equal(p.budget,'缺价，无法判断');assert.equal(p.coverage,1);
  for(const override of [{unit:'ml'},{confirmed:false},{expiry:'2026-05-19'},{purchased:'2026-05-21'}])assert.equal((await run({...lot,...override})).rows[0].used,0);
  assert.equal((await run({...lot,quantity:2})).rows[0].buy,null);assert.equal((await run({...lot,quantity:2})).subtotal,0);
  assert(!advancedSchema.safeParse({...i,lots:[lot,lot]}).success);assert(!advancedSchema.safeParse({...i,lots:[{...lot,used:3}]}).success);
  assert(!advancedSchema.safeParse({...i,basket:{...b,region:{...region,country:'MY'}}}).success);
});
test('substitution evidence is portion-adjusted, same-date, costed after inventory/rounding; re-confirm or do not apply',async()=>{
  const b={region,lines:[manual('西兰花',500,1200),manual('胡萝卜',50,100)]},s=await buildPriceSnapshot(b,never,now),i={...input(b),sideDish:0};
  const a=await optimizeProcurement(s,i,false,now),p=a.proposal;assert(p);assert.equal(a.applied,false);assert.equal(p.before,1300);assert.equal(p.after,100);assert.equal(p.added,415);assert(p.delta.protein<0);assert.equal(p.quotes.length,2);
  const applied=await optimizeProcurement(s,{...i,confirm:p.token},false,now);assert(applied.applied);assert.equal(applied.strategies[0].plan.rows[1].net,465);
  for(const [opts,blocked] of [[{planRestricted:true},false],[{},true],[{sideDish:undefined},false]] as const)assert.equal((await optimizeProcurement(s,{...i,...opts},blocked,now)).proposal,null);
  assert.equal((await optimizeProcurement(s,{...i,confirm:v},false,now)).applied,false);
  const b2={region,lines:[{...b.lines[0],ediblePercent:undefined},b.lines[1]]};assert.equal((await optimizeProcurement(await buildPriceSnapshot(b2,never,now),i,false,now)).proposal,null);
});
function official(full:boolean){const item=(isTomato:boolean)=>({item_code:isTomato?114:113,name:isTomato?'TOMATO':'TIMUN',unit:'1kg',item_group:'BARANGAN SEGAR'});
  const read:ReadPublic=async(r,search)=>{const q=new URLSearchParams(search),it=item(r==='items'?q.get('q')==='tomato':q.get('item_code')==='114');
    const prices=Array.from({length:8},(_,i)=>({item_code:it.item_code,item_name:it.name,unit:it.unit,price_sen:(it.item_code===114?i===0:i===1)?100:600,collected_on:date,premise_code:i+1,premise_name:`S${i}`,state:'Selangor',district:'Sepang',brand_id:null}));
    return Response.json(r==='status'?{version:v}:{version:v,rows:r==='items'?[it]:full?prices:prices.filter(p=>p.price_sen===100)});};return read;}
const my={country:'MY' as const,state:'Selangor',maxAgeDays:2},lines=['番茄','黄瓜'].map(name=>({name,unit:'kg',quantity:1}));
test('bounded strategies price same set only; no fictional single store; balanced threshold is not a fare',async()=>{
  const b={region:my,lines:[...lines,{name:'无映射',quantity:1,unit:'袋'}]},i={...input(b),budgetMinor:199,extraStopMinor:501};
  const run=async(full:boolean)=>optimizeProcurement(await buildPriceSnapshot(b,official(full),now),i,false,now);
  const a=await run(true);assert.equal(a.examined,36);assert.equal(a.strategies.length,2);assert(a.singleAvailable);
  const single=a.strategies.find(x=>x.labels.includes('单店优先'))!,cheap=a.strategies.find(x=>x.labels.includes('成本优先'))!;assert(single.labels.includes('平衡'));assert.equal(single.plan.subtotal,700);assert.equal(cheap.plan.subtotal,200);assert.equal(cheap.plan.stores.length,2);assert.equal(cheap.plan.budget,'已覆盖小计超预算');
  const split=await run(false);assert(!split.singleAvailable);assert.equal(split.strategies.length,1);assert.equal(split.strategies[0].plan.coverage,2);
});
test('96 × 8 quote rows: capped 36 subsets, no private upstream values, owner hashes differ',async(t)=>{
  const b={region:my,lines:Array.from({length:96},(_,i)=>lines[i%2])};const read=official(true),stamp=new Date(now).toISOString();
  const s=await buildPriceSnapshot(b,read,now,{generatedAt:stamp,account:'ownerA'});assert.notEqual(s.snapshotId,(await buildPriceSnapshot(b,read,now,{generatedAt:stamp,account:'ownerB'})).snapshotId);
  const timings:number[]=[];for(let k=0;k<12;k++){const start=performance.now(),a=await optimizeProcurement(s,input(b),false,now);timings.push(performance.now()-start);assert.equal(a.examined,36);assert.equal(a.strategies[0].plan.coverage,96);}timings.sort((a,b)=>a-b);t.diagnostic(`Node CPU+allocation wall time: 96 rows × 8 quotes, 36 subsets, 12 runs: median ${timings[6].toFixed(2)} ms, max ${timings[11].toFixed(2)} ms (excludes snapshot I/O)`);
});
test('plan and extra demand merge before pack rounding, not across volume or manual pricing; area is checked on every offer',async()=>{
  const item={name:'西兰花',quantity:200,unit:'g'};
  const merged=aggregateDemand([item,{...item,unit:'kg',quantity:.3},{...item,unit:'ml'},manual('西兰花',50,800)]);
  assert.deepEqual(merged.map(l=>[l.quantity,l.unit]),[[500,'g'],[200,'ml'],[50,'g']]);assert.equal(item.quantity,200);
  const wrong=await buildPriceSnapshot({region:{...my,area:'Nilai'},lines},official(true),now);assert.equal(wrong.knownSubtotalMinor,null);
  const right=await buildPriceSnapshot({region:{...my,area:'Sepang'},lines},official(true),now);assert.equal(right.rows[0].offers?.length,8);
});
test('official version-bound confirmation may preserve, but cannot manufacture, reviewed raw identity',async()=>{
  const read:ReadPublic=async(r,search)=>{const q=new URLSearchParams(search),broccoli=r==='items'?q.get('q')==='brokoli':q.get('item_code')==='1479',name=broccoli?'BROKOLI':'LOBAK MERAH',code=broccoli?1479:109;
    return Response.json(r==='status'?{version:v}:{version:v,rows:r==='items'?[{name,item_code:code,unit:'1kg',item_group:'BARANGAN SEGAR'}]:[{item_code:code,item_name:name,unit:'1kg',price_sen:broccoli?1200:100,collected_on:date,premise_code:1,premise_name:'Fixture',state:'Selangor',district:'Sepang',brand_id:null}]});};
  const b={region:my,lines:['西兰花','胡萝卜'].map((name,i)=>({name,unit:'g',quantity:500,ediblePercent:100,confirmation:{version:v,code:i?109:1479,mode:'bulk' as const}}))};
  const s=await buildPriceSnapshot(b,read,now);assert(s.rows.every(r=>r.match.method==='confirmed'&&r.match.reviewedIdentity));assert((await optimizeProcurement(s,{...input(b),sideDish:0},false,now)).proposal);
  const unreviewed:ReadPublic=async(r,q)=>{const res=await read(r,q);if(r!=='items')return res;const page=await res.json() as {rows:{item_group:string}[]};page.rows[0].item_group='UNVERIFIED';return Response.json(page);};
  assert.equal((await optimizeProcurement(await buildPriceSnapshot(b,unreviewed,now),{...input(b),sideDish:0},false,now)).proposal,null);
});
