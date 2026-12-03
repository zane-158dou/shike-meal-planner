import test from 'node:test';
import assert from 'node:assert/strict';
import {brandsForState,malaysiaBrands,malaysiaDistricts,malaysiaStates,matchMalaysiaBrand} from '../lib/malaysia-brands.ts';
import {procurementAdapter,resolveProcurementCountry} from '../lib/procurement-adapters.ts';
import {malaysiaIntents,malaysiaIngredientChannels,searchMalaysiaLocal} from '../lib/malaysia-search.ts';

test('structured country signals choose adapter independent of manual map override',()=>{
  assert.equal(procurementAdapter({selectedCountry:' cn ',addressCountry:'MY'}).id,'china');
  assert.equal(procurementAdapter({selectedCountry:'AU',addressCountry:'MY'},true).id,'generic');
  for(const key of ['addressCountry','reverseGeocodedCountry','selectedRegionCountry']) assert.equal(procurementAdapter({[key]:'MY'},true).id,'malaysia');
  assert.equal(resolveProcurementCountry({selectedCountry:'ms-MY',addressCountry:'ZZ'}),null);
  assert.equal(procurementAdapter({}).id,'generic');
  assert.ok(procurementAdapter({selectedCountry:'CN'}).suggestions([]).includes('菜市场'));
  assert.ok(procurementAdapter({selectedCountry:'US'}).suggestions([{name:'虾',category:''}]).includes('Seafood Market'));
});
test('all 35 candidates tracked, retail evidence required for every enabled state',()=>{
  assert.equal(new Set(malaysiaBrands.map(b=>b.id)).size,35);
  assert.deepEqual(malaysiaBrands.filter(b=>!b.enabled).map(b=>b.displayName).sort(),['KK Super Mart','Pasaraya Matahari','Qra']);
  for(const b of malaysiaBrands) for(const state of b.regionCoverage){
    assert.ok(malaysiaStates.includes(state)); assert.ok(b.evidence[state]>0); assert.ok(b.enabled);
  }
  assert.equal(malaysiaStates.length,16);
  assert.ok(malaysiaDistricts('Kuala Lumpur').includes('Cheras'));
  assert.ok(malaysiaDistricts('Penang').includes('Timur Laut'));
  assert.ok(brandsForState('Labuan').some(b=>b.id==='bataras-my'));
  assert.ok(!brandsForState('Johor').some(b=>b.id==='bataras-my'));
  assert.deepEqual(brandsForState('unknown'),[]);
});
test('importer attributes only exact, enabled operator labels',()=>{
  for(const [name,id] of [['AEON BIG (MID VALLEY)','aeon-big-my'],['AEON (MID VALLEY)','aeon-my'],['LOTUS`S SERI ALAM','lotuss-my'],['PASAR MINI 99 SPEED MART','99-speedmart-my'],['NSK TRADE CITY SDN BHD','nsk-trade-city-my'],["Ben’s Independent Grocer (B.I.G)",'bens-independent-grocer-my']]) assert.equal(matchMalaysiaBrand(name),id);
  for(const name of ['BIG MARKET','MINSK','NSK GROCER','TF','Qra','GAMAT','HOCK LOK COLD STORAGE','FOOD COURT AEON','TESCO EXTRA','LOTUSSB']) assert.equal(matchMalaysiaBrand(name),null,name);
});
test('local search supports all three labels, punctuation, bounded typos, prefixes and multi-term lookup',()=>{
  for(const i of malaysiaIntents) for(const label of Object.values(i.labels)) assert.equal(searchMalaysiaLocal(label)[0]?.id,i.id,label);
  for(const q of ['超市','ｓｕｐｅｒ　market','  pasar-RAYA ','pasaraya','supermrket']) assert.equal(searchMalaysiaLocal(q)[0]?.id,'supermarket',q);
  assert.equal(searchMalaysiaLocal('99 spee')[0].id,'99-speedmart-my');
  assert.equal(searchMalaysiaLocal('tesco')[0].id,'lotuss-my');
  assert.equal(searchMalaysiaLocal('bataras sabah')[0].id,'bataras-my');
  assert.deepEqual(searchMalaysiaLocal('bataras','Johor'),[]);
  for(const q of ['nzk','qra','???','']) assert.deepEqual(searchMalaysiaLocal(q),[]);
  assert.equal(searchMalaysiaLocal('halal').some(r=>r.kind==='brand'),false);
});
test('ingredient mappings use names before category and remain channel-only',()=>{
  for(const [name,channels] of Object.entries({ 'Chicken Breast':['supermarket','fresh-food'],Telur:['supermarket','mini-market'],'Fresh Fish':['wet-market','seafood'],Vegetables:['wet-market','supermarket'],beras:['hypermarket','grocery'],'Olive Oil':['supermarket','premium'],'Greek Yogurt':['supermarket','premium'],燕麦:['supermarket','premium'] })) assert.deepEqual(malaysiaIngredientChannels(name,'蔬菜'),channels);
  assert.deepEqual(malaysiaIngredientChannels('芥蓝','蔬菜'),['wet-market','supermarket']);
  assert.deepEqual(malaysiaIngredientChannels('unknown'),['supermarket']);
  const adapter=procurementAdapter({selectedCountry:'MY'});
  assert.deepEqual(adapter.suggestions([{name:'fresh fish',category:''}]),['Pasar Raya','Pasar Basah','Pasar Ikan']);
});
