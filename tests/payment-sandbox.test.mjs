import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { sandbox } from '../payment-sandbox/ledger.mjs';
import { startSandbox } from '../payment-sandbox/server.mjs';
const a='sbx_user_a', b='sbx_user_b', day=86400000;
function setup(t){let now=Date.UTC(2026,0,1);const s=sandbox({mode:'sandbox',clock:()=>now});t.after(s.close);return {s,advance:n=>now+=n,order:(key='request-a')=>s.create(a,'sbx_plus7',1,key)};}

test('disabled by default, production and invalid mode cannot open; immutable, effective-dated draft catalog',t=>{
  for(const mode of [undefined,'production','disabled','test','Sandbox'])assert.throws(()=>sandbox({mode}),/disabled/);
  const {s,advance,order}=setup(t);assert.throws(()=>s.catalog(''),/Authentication/);assert.equal(s.catalog(a).length,3);assert.throws(()=>{s.catalog(a)[0].amount=1;});
  assert.throws(()=>s.create(a,'sbx_plus7',2,'request-a'));const o=order();assert.equal(o.amount,290);assert.equal(order().id,o.id);assert.throws(()=>s.create(a,'sbx_fit7',1,'request-a'),/conflict/);
  advance(2000*day);assert.deepEqual(s.catalog(a),[]);assert.throws(()=>order('request-b'));assert.equal(order().status,'expired');
});
test('signed fixture, independent provider lookup, stale, unknown, replay, renewal, refund and expiry',t=>{
  const {s,advance,order}=setup(t),o=order(),n=s.fixture(a,o.id,'capture');
  assert.throws(()=>s.verify(a,{...n,bytes:n.bytes+' '}),/signature/);assert.throws(()=>s.verify(b,n),/not found/);assert.throws(()=>s.reconcile(a,'missing'),/not found/);
  assert.equal(s.query(a,o.id).active,false);advance(900001);assert.equal(s.query(a,o.id).status,'expired');assert.throws(()=>s.verify(a,n),/Stale/);
  const first=s.reconcile(a,o.id);assert.equal(first.active,true);assert.deepEqual(s.reconcile(a,o.id),first);assert.deepEqual(s.verify(a,s.fixture(a,o.id,'capture')),first);
  const next=order('request-b'),second=s.verify(a,s.fixture(a,next.id,'capture'));assert.equal(second.starts,first.ends);assert.equal(second.active,false);
  const paid=s.fixture(a,o.id,'capture');s.verify(a,s.fixture(a,o.id,'refund'));assert.equal(s.verify(a,paid).status,'refunded');assert.deepEqual(s.query(a,next.id),second);
  advance(7*day);assert.equal(s.query(a,next.id).active,true);advance(7*day);assert.equal(s.query(a,next.id).active,false);
  const late=order('request-c');advance(900000);assert.equal(s.query(a,late.id).status,'expired');assert.throws(()=>s.fixture(a,late.id,'capture'));
});
test('fixture provider mismatch and write failure roll back; signed retry grants once',t=>{
  // Capture only the private in-memory connection in this test. No debug SQL or key is exposed by the harness.
  const hook=t.mock.method(DatabaseSync.prototype,'prepare');
  const {s,order}=setup(t),o=order(),n=s.fixture(a,o.id,'capture');const db=hook.mock.calls[0].this;hook.mock.restore();
  for(const [k,v] of [['amount',1],['currency','USD'],['merchant','wrong'],['app','wrong'],['txn','wrong'],['sku','wrong'],['version',2]]){
    const before=db.prepare(`SELECT ${k} FROM sbx_provider`).get()[k];db.prepare(`UPDATE sbx_provider SET ${k}=?`).run(v);assert.throws(()=>s.verify(a,n),/mismatch/);db.prepare(`UPDATE sbx_provider SET ${k}=?`).run(before);
  }
  db.exec("CREATE TRIGGER inject BEFORE INSERT ON sbx_events BEGIN SELECT RAISE(ABORT,'fixture write failure'); END");assert.throws(()=>s.verify(a,n),/write failure/);assert.equal(s.query(a,o.id).status,'pending');
  db.exec('DROP TRIGGER inject');const recovered=s.reconcile(a,o.id);assert.equal(recovered.active,true);assert.deepEqual(s.verify(a,n),recovered);assert.equal(db.prepare('SELECT count(*) AS n FROM sbx_events').get().n,1);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(x=>x.name),['sbx_events','sbx_orders','sbx_provider']);
});
test('real loopback forms: auth, duplicate concurrent actions, account isolation, delivery and revocation',async t=>{
  const h=await startSandbox('sandbox');t.after(h.close);
  const post=(path,body,cookie='',origin=h.origin)=>fetch(h.origin+'/'+path,{method:'POST',redirect:'manual',headers:{cookie,origin},body:new URLSearchParams(body)});
  const view=(cookie='',path='/')=>fetch(h.origin+path,{headers:{cookie}});
  const login=async()=>{const token=h.invite(),r=await post('login',{token});assert.equal(r.status,303);assert.equal((await post('login',{token})).status,401);return r.headers.get('set-cookie').split(';')[0];};
  assert.doesNotMatch(await (await view()).text(),/CNY/);const data={sku:'sbx_plus7',version:'1',request:'request-1'};
  assert.equal((await post('order',data)).status,401);const ca=await login(),cb=await login();
  assert.equal((await post('order',data,ca,'https://example.invalid')).status,403);assert.equal((await post('order',{...data,status:'paid'},ca)).status,400);
  assert.deepEqual((await Promise.all([post('order',data,ca),post('order',data,ca)])).map(r=>r.status),[303,303]);
  const html=await (await view(ca)).text(),ids=[...html.matchAll(/<code>(sbx_ord_[^<]+)<\/code>/g)];assert.equal(ids.length,1);const id=ids[0][1];assert.match(html,/pending/);
  assert.equal((await view(ca,'/preview/sbx_plus')).status,403);assert.equal((await post('capture',{id},cb)).status,400);
  assert.deepEqual((await Promise.all([post('capture',{id},ca),post('capture',{id},ca)])).map(r=>r.status),[303,303]);assert.equal((await view(ca,'/preview/sbx_plus')).status,200);assert.equal((await view(cb,'/preview/sbx_plus')).status,403);
  assert.equal((await post('reconcile',{id},ca)).status,303);assert.equal((await post('refund',{id},ca)).status,303);assert.equal((await view(ca,'/preview/sbx_plus')).status,403);assert.match(await (await view(ca)).text(),/refunded/);
});
