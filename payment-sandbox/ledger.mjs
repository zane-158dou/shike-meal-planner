// Local fixture only. Intentionally has no Sites DB, payment SDK or network dependencies.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
const day = 86400000;
const skus = [['plus7', 'Plus 7天体验卡', 290, 7, 'plus'], ['plus30', 'Plus 30天会员卡', 1290, 30, 'plus'], ['fit7', 'Fit 7天专项饮食计划', 690, 7, 'fit']].map(([id,name,amount,days,tier]) => Object.freeze({id:'sbx_'+id, name, version:1, type:'fixed-term', currency:'CNY', amount, days, entitlement:'sbx_'+tier, listed:true, from:Date.UTC(2025,0,1), until:Date.UTC(2030,0,1)}));
const merchant = 'sbx_local_merchant', app = 'sbx_fixture_app';
const check = (ok, reason) => { if (!ok) throw new Error(reason); };
// Each instance owns its own volatile SQLite database and signing key; neither is configurable.
export function sandbox({mode, clock = Date.now} = {}) {
  check(mode === 'sandbox', 'Payments disabled');
  const db = new DatabaseSync(':memory:'), key = randomBytes(32);
  db.exec(`CREATE TABLE sbx_orders(id TEXT PRIMARY KEY, owner TEXT, request TEXT, sku TEXT, version INTEGER, amount INTEGER,currency TEXT, entitlement TEXT, days INTEGER,expires INTEGER,status TEXT,starts INTEGER,ends INTEGER,txn TEXT UNIQUE, UNIQUE(owner,request));
    CREATE TABLE sbx_provider(id TEXT PRIMARY KEY REFERENCES sbx_orders, txn TEXT UNIQUE, merchant TEXT,app TEXT,amount INTEGER,currency TEXT,status TEXT,paid_at INTEGER,sku TEXT,version INTEGER);
    CREATE TABLE sbx_events(id TEXT PRIMARY KEY,order_id TEXT,txn TEXT,status TEXT,at INTEGER);
    CREATE INDEX sbx_renew ON sbx_orders(owner,entitlement,status,ends);`);
  const get=(q,...v)=>db.prepare(q).get(...v), run=(q,...v)=>db.prepare(q).run(...v);
  function atomic(fn) {db.exec('BEGIN IMMEDIATE'); try {const result=fn(); db.exec('COMMIT'); return result;} catch(e){db.exec('ROLLBACK'); throw e;}}
  function account(owner){check(typeof owner==='string' && /^sbx_user_[a-zA-Z0-9-]{1,64}$/.test(owner),'Authentication required');}
  function catalog(owner){account(owner);return skus.filter(s=>s.listed && s.from<=clock() && clock()<s.until);}
  function query(owner,id){account(owner);const o=get('SELECT * FROM sbx_orders WHERE id=? AND owner=?',id,owner); check(o,'Order not found');
    if(o.status==='pending' && o.expires<=clock()){run("UPDATE sbx_orders SET status='expired' WHERE id=?",id); o.status='expired';}
    return {...o,active:o.status==='paid' && o.starts<=clock() && clock()<o.ends};}
  function create(owner,sku,version,request){account(owner);check(typeof request==='string' && /^[a-zA-Z0-9-]{8,64}$/.test(request),'Invalid request ID');return atomic(()=>{
    const prev=get('SELECT * FROM sbx_orders WHERE owner=? AND request=?',owner,request);
    if(prev){check(prev.sku===sku && prev.version===version,'Idempotency conflict');return query(owner,prev.id);}
    const s=catalog(owner).find(s=>s.id===sku && s.version===version);check(s,'Unavailable SKU version');
    const id='sbx_ord_'+randomUUID(),txn='sbx_tx_'+randomUUID();run("INSERT INTO sbx_orders VALUES(?,?,?,?,?,?,?,?,?,?,'pending',NULL,NULL,?)",id,owner,request,s.id,s.version,s.amount,s.currency,s.entitlement,s.days,clock()+900000,txn);
    run("INSERT INTO sbx_provider VALUES(?,?,?,?,?,?,'pending',NULL,?,?)",id,txn,merchant,app,s.amount,s.currency,s.id,s.version); return query(owner,id);});}
  const lookup=id=>get('SELECT * FROM sbx_provider WHERE id=?',id);
  // The local provider emits a signed reference; the caller cannot supply prices, references or status fields.
  function fixture(owner,id,action){const o=query(owner,id), p=lookup(id); if(action==='capture'){
    check(o.status!=='expired' && p.status!=='refunded','Capture unavailable');run("UPDATE sbx_provider SET status='paid',paid_at=COALESCE(paid_at,?) WHERE id=?",clock(),id);
  } else {check(action==='refund' && ['paid','refunded'].includes(p.status),'Refund unavailable');run("UPDATE sbx_provider SET status='refunded' WHERE id=?",id);}
    return notification(lookup(id));}
  function notification(p){const bytes=JSON.stringify({v:1,event:p.txn+':'+p.status,id:p.id,txn:p.txn,at:clock()});return {bytes,mac:createHmac('sha256',key).update(bytes).digest('hex')};}
  function verify(owner,{bytes,mac}){account(owner);check(typeof bytes==='string' && bytes.length<1024 && typeof mac==='string' && /^[0-9a-f]{64}$/.test(mac) && timingSafeEqual(Buffer.from(mac,'hex'),createHmac('sha256',key).update(bytes).digest()),'Invalid fixture signature');
    const n=JSON.parse(bytes);check(n.v===1 && Math.abs(clock()-n.at)<=300000,'Stale fixture'); return atomic(()=>{
      const o=query(owner,n.id),p=lookup(o.id);check(p && p.txn===n.txn && p.txn===o.txn && p.merchant===merchant && p.app===app && p.amount===o.amount && p.currency===o.currency && p.sku===o.sku && p.version===o.version && ['pending','paid','refunded'].includes(p.status),'Provider mismatch');
      if(p.status==='paid')check(Number.isSafeInteger(p.paid_at) && p.paid_at>=o.expires-900000 && p.paid_at<o.expires && p.paid_at<=clock(),'Invalid capture time');
      // Disregard out-of-order notices; only current provider state may settle.
      if(n.event!==p.txn+':'+p.status || p.status==='pending' || get('SELECT 1 FROM sbx_events WHERE id=?',n.event))return o;
      if(p.status==='paid' && ['pending','expired'].includes(o.status)){const last=get("SELECT MAX(ends) AS end FROM sbx_orders WHERE owner=? AND entitlement=? AND status='paid'",owner,o.entitlement);
        const start=Math.max(clock(),last.end??0);run("UPDATE sbx_orders SET status='paid',starts=?,ends=? WHERE id=?",start,start+o.days*day,o.id);
      }else if(p.status==='refunded'){run("UPDATE sbx_orders SET status='refunded' WHERE id=?",o.id);}
      run('INSERT INTO sbx_events VALUES(?,?,?,?,?)',n.event,o.id,p.txn,p.status,clock());return query(owner,o.id);});}
  function reconcile(owner,id){query(owner,id);return verify(owner,notification(lookup(id)));}
  function status(owner){account(owner);return db.prepare('SELECT id FROM sbx_orders WHERE owner=? ORDER BY rowid DESC').all(owner).map(({id})=>query(owner,id));}
  return {catalog,create,query,fixture,verify,reconcile,status,close:()=>db.close()};
}
