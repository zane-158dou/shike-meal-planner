import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';

const files=readdirSync('drizzle').filter(f=>/^\d{4}_.+\.sql$/.test(f)).sort();
const ddl=(f:string)=>readFileSync('drizzle/'+f,'utf8');
test('0012 → 0013: populated commercial, session, history and consumer ledger data survive with no grants',()=>{
 const db=new DatabaseSync(':memory:');
 try {
  for(const f of files.filter(f=>f<'0013'))db.exec(ddl(f));
  db.exec(`PRAGMA foreign_keys=ON;
   INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('f','fixture','f','f@example.invalid'),('p','fixture','p','p@example.invalid');
   INSERT INTO auth_sessions VALUES('unit-test-hash','p',2000000000000);
   INSERT INTO payment_orders VALUES('o','p','fixture','plus',1,'CNY','paid',10,999,'test-ref',12);
   INSERT INTO subscriptions VALUES('p','plus','active',10,2000000000000,'o',12);
   INSERT INTO payment_events VALUES('fixture','evt','o','paid',12);
   INSERT INTO account_profiles(account_id,nickname,updated_at) VALUES('p','fixture','time');
   INSERT INTO meal_history VALUES('p','meal','fixture','local','basic',1,0,'time','time');
   INSERT INTO ai_usage(id,day,started_at,model,status,account_id,total_tokens,billing_status) VALUES
    ('old','2026-01-01','time','fixture','error','f',NULL,'legacy'),('charged','2026-01-02','time','fixture','ok','p',29,'charged');`);
  const tables=['auth_accounts','auth_sessions','account_profiles','meal_history','subscriptions','payment_orders','payment_events'];
  const dump=(t:string)=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all();
  const before=tables.map(dump),originalAI=dump('ai_usage');
  db.exec(ddl('0013_developer_capabilities_and_ai_pools.sql'));
  assert.deepEqual(tables.map(dump),before);
  for(const [i,row] of dump('ai_usage').entries()){
   const {usage_pool,entitlement_source,quota_exempt,...rest}=row;
   assert.deepEqual(rest,{...originalAI[i]});assert.deepEqual([usage_pool,entitlement_source,quota_exempt],['consumer','subscription',0]);
  }
  assert.deepEqual(dump('account_capability_grants'),[]);assert.deepEqual(dump('admin_audit_logs'),[]);
  db.prepare('INSERT INTO account_capability_grants VALUES(?,?,?,?,NULL)').run('f','developer_access',100,500);
  assert.throws(()=>db.prepare('INSERT INTO account_capability_grants VALUES(?,?,?,?,NULL)').run('f','developer_access',100,500));
  assert.throws(()=>db.prepare('INSERT INTO account_capability_grants VALUES(?,?,?,?,NULL)').run('p','plus_testing_access',500,100));
  db.exec("DELETE FROM auth_accounts WHERE id='f'");assert.deepEqual(dump('account_capability_grants'),[]);
  assert.equal(db.prepare("SELECT account_id FROM ai_usage WHERE id='old'").get()?.account_id,null);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
