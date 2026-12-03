import test from 'node:test';
import assert from 'node:assert/strict';
import {directoryBrands,directoryPath,exactDirectoryChoice,listIntent,malaysiaMap} from '../lib/malaysia-directory.ts';

test('directory requests omit empty fields and encode address and cursor independently',()=>{
 const url=new URL(directoryPath({state:'Selangor',district:'',q:'  Kota & Warisan  ',category:'',brand:''},'a+=/'), 'http://localhost');
 assert.deepEqual(Object.fromEntries(url.searchParams),{country:'MY',limit:'20',state:'Selangor',q:'Kota & Warisan',cursor:'a+=/'});
});
test('map links constrain host, never add an origin and encode arbitrary data as text',()=>{
 const raw="Kedai 李’s & origin=1 #? https://evil.example",parts=[raw,undefined,'Sepang','Selangor'];
 for(const mode of [undefined,'walking','driving'] as const){const url=new URL(malaysiaMap(parts,mode));assert.equal(url.origin,'https://www.google.com');assert.equal(url.pathname,mode?'/maps/dir/':'/maps/search/');assert.deepEqual([...url.searchParams.keys()],mode?['api','destination','travelmode']:['api','query']);assert.equal(url.searchParams.get(mode?'destination':'query'),`${raw}, Sepang, Selangor, Malaysia`);assert.equal(url.searchParams.get('travelmode'),mode??null);}
});
test('brand shortcuts prefer state evidence but retain alternative external searches',()=>{
 const all=directoryBrands(''),ranked=directoryBrands('Sabah');assert.equal(all[0].displayName,'Lotus’s');assert.equal(all.length,ranked.length);const last=ranked.findIndex(b=>!b.regionCoverage.includes('Sabah'));assert.ok(last>0);assert.ok(ranked.slice(last).every(b=>!b.regionCoverage.includes('Sabah')));
});
test('only a deterministic category is selected from remaining list items',()=>{
 assert.equal(listIntent([]),'');assert.equal(listIntent([{name:'虾',category:'水产'},{name:'salmon',category:''},{name:'鸡蛋',category:''}]),'wet-market');
});
test('submitted exact intent or brand selects a filter; a region or address remains literal',()=>{
 assert.deepEqual(exactDirectoryChoice('PASAR BASAH'),{kind:'intent',id:'wet-market'});
 assert.deepEqual(exactDirectoryChoice('Lotus’s'),{kind:'brand',id:'lotuss-my'});
 assert.equal(exactDirectoryChoice('Selangor'),null);assert.equal(exactDirectoryChoice('Kota Warisan'),null);
});
