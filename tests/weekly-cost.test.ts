import test from 'node:test';
import recorded from '../docs/evidence/procurement-snapshot/public-record-check.json' with {type:'json'};
import assert from 'node:assert/strict';
import {costName,prepareWeeklyCost} from '../lib/weekly-cost.ts';
import {weeklyCostInput,type WeeklyCostInput} from '../lib/weekly-cost-input.ts';
import {optimizeWeek,weeklyPriceNames} from '../lib/weekly-optimizer.ts';
import {defaultWeeklyOptions as options} from '../lib/weekly-options.ts';
import {weeklyDigest} from '../lib/weekly-proof.ts';
import {type ReadPublic} from '../lib/procurement-snapshot.ts';
const now=Date.parse('2026-08-10T00:00:00Z'),date='2026-08-10',version='a'.repeat(64);
const prefs={people:1,days:7,meals:['早餐','午餐','晚餐'],diet:'balanced',avoid:[],maxMinutes:60,budget:0};
const fit={age:28,heightCm:172,weightKg:65,sex:'male',activity:'sedentary',goal:'maintain',trainingDays:[1,4],trainingCalories:200,startDate:date,periodSupport:false,confirmed:true};
const names=[...new Set(weeklyPriceNames(prefs,fit,null).map(costName))];
const cn:WeeklyCostInput={region:{country:'CN',maxAgeDays:2},mode:'soft',budgetMinor:10000,adjustments:[]};
const reference={currency:'CNY' as const,minor:650,spec:'500g',mode:'pack' as const,date};
const never=async()=>assert.fail('unexpected network call');
test('strict weekly boundary forbids client official quotes, report IDs, tier, and mixed currency',()=>{
  for(const forged of [{...cn,tier:'plus'},{...cn,snapshotId:version},{...cn,adjustments:[{name:'番茄',quote:{minor:1,source:'PriceCatcher'}}]},
    {...cn,adjustments:[{name:'番茄',reference:{...reference,source:'PriceCatcher'}}]},{...cn,adjustments:[{name:'番茄',reference:{...reference,currency:'MYR'}}]}])assert.equal(weeklyCostInput.safeParse(forged).success,false);
});
test('net weekly edible inventory before integer packs, no assumed yield, no unpriced zero',async()=>{
  const name=costName('鸡胸肉'),stock=[{name,quantity:200,unit:'g'}];
  const ctx=await prepareWeeklyCost([name,'番茄'],{...cn,adjustments:[{name,reference,ediblePercent:100},{name:'番茄',reference}]},stock,never,now);
  const priced=ctx.evaluate(new Map([[name,1150]]));assert.equal(priced.rows[0].net,950);assert.equal(priced.rows[0].calculation?.packs,2);assert.equal(priced.rows[0].leftoverGross,50);assert.equal(priced.totalMinor,1300);
  const partial=ctx.evaluate(new Map([[name,1150],[costName('番茄'),300]]));assert.equal(partial.coverage,.5);assert.equal(partial.totalMinor,null);assert.equal(partial.withinBudget,null);assert.equal(partial.subtotalMinor,1300);assert.equal(partial.rows[1].status,'unknown-yield');
  assert.equal(ctx.evaluate(new Map([[name,150]])).totalMinor,0);assert.equal(stock[0].quantity,200);
});
test('local catalogue → immutable weekly optimizer → digest, including same-source baseline and price sensitivity',async()=>{
  // Synthetic observations, verified by the real production adapter. No live service or paid call.
  const tomato=costName('番茄');let reads=0;
  async function run(price:number){
    const upstream:ReadPublic=async(resource,search)=>{reads++;const q=new URLSearchParams(search);
      if(resource==='status')return Response.json({version});
      if(resource==='items'){assert.equal(q.get('q'),'tomato');return Response.json({version,rows:[{item_code:114,name:'TOMATO',unit:'1kg',item_group:'BARANGAN SEGAR'}]});}
      assert.equal(resource,'prices');assert.equal(q.get('item_code'),'114');assert.equal(q.get('premise_code'),'50');return Response.json({version,rows:[{item_code:114,item_name:'TOMATO',unit:'1kg',price_sen:price,collected_on:date,premise_code:50,premise_name:'Fixture',state:'Selangor',district:'Sepang',brand_id:null}]});};
    const input:WeeklyCostInput={region:{country:'MY',premise:50,maxAgeDays:2},mode:'soft',budgetMinor:2000,adjustments:names.map(name=>({name,ediblePercent:100,...(name===tomato?{}:{reference:{currency:'MYR',date,minor:100,spec:'100g',mode:'bulk'}})}))};
    const ctx=await prepareWeeklyCost(names,input,[],upstream,now),atSearch=reads;
    const r=optimizeWeek(prefs,fit,{...options,weights:{nutrition:0,efficiency:0,diversity:0,reuse:0,budget:100}},null,undefined,ctx);
    assert.equal(reads,atSearch);const w=r.weeklyReport;assert.equal(w.pricing?.upstreamReads,3);assert.equal(w.pricing?.currency,'MYR');assert.equal(w.pricing?.dataVersion,version);
    const b=w.optimized.basket!,base=w.baseline!.basket!;assert.equal(b.coverage,1);assert.equal(base.coverage,1);assert.ok(b.totalMinor!<=base.totalMinor!);
    const used=b.rows.find(row=>row.name===tomato);if(used){assert.equal(used.quote?.source,'PriceCatcher');assert.equal(used.quote.store?.item_code,114);}
    const recount=new Map<string,number>();for(const s of r.slots)for(const i of r.nutritionReports[s.recipe.id].ingredients){const key=costName(i.normalizedName);recount.set(key,(recount.get(key)??0)+i.edibleGrams!);}assert.deepEqual(ctx.evaluate(recount),b);
    const digest=await weeklyDigest(prefs,r.slots,r.fitnessPlan,w);assert.notEqual(digest,await weeklyDigest(prefs,r.slots,r.fitnessPlan,{...w,pricing:{...w.pricing,budgetMinor:1}}));
    console.log(JSON.stringify({price,states:w.states,elapsedMs:w.elapsedMs,reads:w.pricing.upstreamReads,baselineMinor:base.totalMinor,optimizedMinor:b.totalMinor,tomatoGrams:used?.edibleGrams??0}));return used?.edibleGrams??0;
  }
  assert.ok(await run(10)>await run(100000));
});
test('hard budget fails closed on missing/outdated data or excess; accepts a fully costed week',async()=>{
  const input={...cn,mode:'hard' as const,adjustments:names.map(name=>({name,ediblePercent:100,reference}))};
  for(const config of [{...input,adjustments:[]},{...input,adjustments:input.adjustments.map(a=>({...a,reference:{...reference,date:'2025-01-01'}}))},{...input,budgetMinor:1}]){
    const ctx=await prepareWeeklyCost(names,config,[],never,now);assert.throws(()=>optimizeWeek(prefs,fit,options,null,undefined,ctx),/硬预算/);}
  const ctx=await prepareWeeklyCost(names,{...input,budgetMinor:1000000},[],never,now);const r=optimizeWeek(prefs,fit,options,null,undefined,ctx);assert.equal(r.weeklyReport.optimized.basket?.withinBudget,true);assert.equal(r.weeklyReport.pricing?.currency,'CNY');
});
test('historical Sepang observation replay: both week baskets share the dated official quote, not a full total',async()=>{
  const s=recorded.snapshot,row=s.rows[0],replay:ReadPublic=async(resource,params)=>{
    const q=new URLSearchParams(params);return Response.json({version:s.dataVersion,rows:resource==='items'&&q.get('q')==='tomato'?[row.quote.item]:resource==='prices'&&q.get('item_code')==='114'?[row.quote.store]:[]});};
  const ctx=await prepareWeeklyCost(names,{...cn,region:{...s.region,country:'MY'},adjustments:[{name:'番茄',ediblePercent:95}]},[],replay,Date.parse(s.generatedAt));
  const {weeklyReport:w}=optimizeWeek(prefs,fit,options,null,undefined,ctx);
  for(const b of [w.baseline?.basket,w.optimized.basket]){assert.ok(b);const t=b.rows.find(r=>r.quote?.source==='PriceCatcher');assert.equal(t?.quote?.store?.premise_code,8614);assert.equal(t.quote.date,'2026-12-04');assert.equal(t.costMinor,Math.round(t.net/.95*900/1000));assert.equal(b.totalMinor,null);assert.equal(b.withinBudget,null);}
  console.log(JSON.stringify({historicalVersion:s.dataVersion,reads:w.pricing?.upstreamReads,states:w.states,elapsedMs:w.elapsedMs,baseSubtotal:w.baseline?.basket?.subtotalMinor,optimizedSubtotal:w.optimized.basket?.subtotalMinor}));
});
