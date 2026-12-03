"""Verify populated 0009 -> 0010 -> 0011 upgrades on disposable Wrangler LOCAL D1 after build."""
import json, os, pathlib, subprocess, tempfile, uuid

root = pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(dir=os.environ.get('PI_SCRATCH_DIR')) as tmp:
    temp = pathlib.Path(tmp)
    empty = temp/'empty.env'; empty.write_text('', encoding='utf8')
    env = {**os.environ, 'WRANGLER_SEND_METRICS':'false', 'CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV':'false'}
    cli = ['node', 'node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', 'DB', '--local', '--persist-to', str(temp/'state'), '--env-file', str(empty), '--config','dist/server/wrangler.json','--json']
    def run(*args):
        result = subprocess.run(cli+list(args),cwd=root,env=env,capture_output=True,check=True,timeout=60,encoding='utf8')
        entries=json.loads(result.stdout); assert all(e['success'] for e in entries); return entries[-1]['results']
    files=sorted((root/'drizzle').glob('*.sql'))
    upgrade=next(p for p in files if p.name.startswith('0010_'))
    seed=temp/'seed.sql'; seed.write_text('\n'.join(p.read_text(encoding='utf8') for p in files if p.name<upgrade.name)+'''\nINSERT INTO auth_accounts(id,issuer,subject,email) VALUES('migration-fixture','test','fixture','fixture@example.invalid');
INSERT INTO dietary_logs(account_id,log_date,meal,version,payload,result,updated_at) VALUES('migration-fixture','2025-01-01','早餐',5,'{"status":"skipped","title":"旧早餐","source":"manual","ingredients":[]}','null','2025-01-02T03:00:00.000Z');''',encoding='utf8')
    run('--file',str(seed))
    cols='rowid,account_id,log_date,meal,version,payload,result,updated_at'
    before=run('--command','SELECT '+cols+' FROM dietary_logs')
    run('--file',str(upgrade))
    after=run('--command','SELECT '+cols+',id FROM dietary_logs')
    assert len(before)==len(after)==1 and uuid.UUID(after[0].pop('id')).version==4 and before==after
    assert run('--command','PRAGMA foreign_key_check')==[]
    old=run('--command','SELECT '+cols+',id FROM dietary_logs')
    run('--file',str(next(p for p in files if p.name.startswith('0011_'))))
    assert old==run('--command','SELECT '+cols+',id FROM dietary_logs')
    run('--command',"INSERT INTO weekly_compute_usage(account_id,request_id,slot_count,started_at,lease_until,status) VALUES('migration-fixture','weekly-migration-fixture',7,1,2,'running')")
    assert run('--command','PRAGMA foreign_key_check')==[]
    run('--command',"DELETE FROM auth_accounts WHERE id='migration-fixture'")
    assert run('--command','SELECT count(*) AS n FROM dietary_logs')==[{'n':0}]
    assert run('--command','SELECT count(*) AS n FROM weekly_compute_usage')==[{'n':0}]
    print('PASS local D1 0009 -> 0010 -> 0011: original data, row identity and versions retained; both ledgers cascade and foreign keys are clean.')
