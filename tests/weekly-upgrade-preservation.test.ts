import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

test('weekly migrations preserve upstream weight records, accounts, paid access, usage, meals and receipts', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const dir = new URL('../drizzle/', import.meta.url);
    const migrate = (name: string) => db.exec(readFileSync(new URL(name, dir), 'utf8'));
    db.exec('PRAGMA foreign_keys=ON');
    readdirSync(dir).filter(n => /^\d{4}_.+\.sql$/.test(n) && n <= '0015_weight_records.sql').sort().forEach(migrate);
    db.exec(`INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('a','mock','a','a@example.invalid');
      INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES('a','plus','active',1,100,1);
      INSERT INTO ai_usage(id,account_id,day,started_at,model,status,total_tokens) VALUES('ai','a','2000-01-01','now','mock','ok',42);
      INSERT INTO dietary_logs(account_id,id,log_date,meal,version,payload,result,updated_at) VALUES('a','m','2000-01-01','午餐',1,'{}','{}','now');
      INSERT INTO weight_records(account_id,date,value,unit,note,revision,updated_at) VALUES('a','2000-01-01',74.5,'kg','initial','v1','now');
      INSERT INTO weekly_compute_usage VALUES('a','w',7,1,6,4,'ok','digest');`);
    const tables = ['auth_accounts', 'subscriptions', 'ai_usage', 'dietary_logs', 'weight_records', 'weekly_compute_usage'];
    const queries = tables.map(t => `SELECT ${db.prepare(`PRAGMA table_info(${t})`).all().map(c => `"${c.name}"`).join(',')} FROM ${t}`);
    const snapshot = () => queries.map(q => db.prepare(q).all());
    const before = snapshot();
    migrate('0016_weekly_pool_limits.sql');
    migrate('0017_weekly_timeout_reason.sql');
    assert.deepEqual(snapshot(), before);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});
