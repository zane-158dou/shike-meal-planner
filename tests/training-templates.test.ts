import test from 'node:test';
import assert from 'node:assert/strict';
import {captureSessions,decodeBook,emptyBook,templateKey} from '../lib/training-templates.ts';
const plan={weekday:1,sport:'running',minutes:40,intensity:'high',mode:'manual',manualKcal:201} as const;
const data={...emptyBook,items:[{id:1,name:'跑步',sessions:[plan]}],defaultId:1};
const read=(value:unknown)=>decodeBook(JSON.stringify(value));
test('template capture projects an allowlist, preserves manual mode without implying an estimate',()=>{
  const draft={...plan,weightKg:80,activeKcal:551,estimatedKcal:221,periodSupport:true,allergies:['x']};
  assert.deepEqual(captureSessions([draft],false),[{weekday:1,sport:'running',minutes:40,intensity:'high',mode:'manual'}]);
  assert.deepEqual(captureSessions([draft],true),[plan]);
  assert.deepEqual(captureSessions([{...draft,mode:'auto'}],true),[{weekday:1,sport:'running',minutes:40,intensity:'high',mode:'auto'}]);
  const legacy={weekday:1,sport:'walking',minutes:10,activeKcal:80} as const;
  assert.equal(captureSessions([legacy],false)[0].mode,'manual');assert.equal('manualKcal' in captureSessions([legacy],false)[0],false);
  assert.deepEqual(captureSessions([legacy],true)[0],{weekday:1,sport:'walking',minutes:10,mode:'manual',intensity:'medium',manualKcal:80});
});
test('bounded strict storage schema rejects malformed data, including extra metadata and inconsistent modes',()=>{
  assert.deepEqual(read(data),data);assert.deepEqual(decodeBook(null),emptyBook);
  for(const v of [{...data,version:2},{...data,owner:'other'},{...data,defaultId:3},{...data,items:[...data.items,...data.items]},
    ...[{name:' '},{weight:50},{sessions:[plan,plan]},...['weekday','sport','intensity','minutes','manualKcal'].map(k=>({sessions:[{...plan,[k]:-1}]})),
      {sessions:[{...plan,mode:'auto'}]},{sessions:[{...plan,activeKcal:3}]},{sessions:[{...plan,minutes:1.1}]}].map(change=>({...data,items:[{...data.items[0],...change}]}))])assert.throws(()=>read(v));
  assert.throws(()=>decodeBook('{'));assert.throws(()=>decodeBook(' '.repeat(65537)));assert.throws(()=>captureSessions([{...plan,minutes:0}],false));
});
test('guest and arbitrary account ids have separate namespaces',()=>{
  const owners=[null,'','guest','account.guest','a/b','a%2Fb'];assert.equal(new Set(owners.map(templateKey)).size,owners.length);
});
