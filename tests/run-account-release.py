"""Run after npm run build; requires Python Playwright and Chromium (or SHIKE_BROWSER_CHANNEL=msedge)."""
import hashlib, json, os, pathlib, secrets, signal, socket, subprocess, sys, tempfile, time, urllib.request, uuid

root = pathlib.Path(__file__).resolve().parents[1]
scratch = os.environ.get('PI_SCRATCH_DIR') or None
artifacts = pathlib.Path(tempfile.mkdtemp(prefix='shike-release-evidence-', dir=scratch))
print('Screenshots:', artifacts, flush=True)
# Weekly tests need accounts whose dietary profile and history were not changed by older suites.
users = [(str(uuid.uuid4()), secrets.token_hex(32)) for _ in range(6)]
now = int(time.time()*1000)
env = {k:v for k,v in os.environ.items() if not k.startswith(('SUPABASE_', 'CLOUDFLARE_', 'AI_', 'DEEPSEEK_', 'DASHSCOPE_', 'AMAP_', 'AUTH_RATE_'))}
env.update(WRANGLER_SEND_METRICS='false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false', PYTHONUTF8='1')
from contextlib import contextmanager
import shutil

@contextmanager
def disposable_state():
    path = tempfile.mkdtemp(prefix='shike-release-fixture-', dir=scratch)
    try:
        yield path
    finally:
        # Windows can release workerd's SQLite WAL handles shortly after the process tree exits.
        for attempt in range(30):
            try:
                shutil.rmtree(path)
                break
            except PermissionError:
                if attempt == 29: raise
                time.sleep(.25)

with disposable_state() as work:
    tmp = pathlib.Path(work)
    # In addition to --local, use an explicit empty env file; never read a developer's .dev.vars.
    empty = tmp/'fixture.env'; empty.write_text('',encoding='utf8')
    env['WRANGLER_LOG_PATH']=str(tmp/'wrangler.log')
    cli = ['node',str(root/'node_modules/wrangler/bin/wrangler.js')]
    args = ['--config',str(root/'dist/server/wrangler.json'),'--local','--persist-to',str(tmp/'db'),'--env-file',str(empty)]
    statements = [p.read_text(encoding='utf8') for p in sorted((root/'drizzle').glob('*.sql'))]
    for i,(account,token) in enumerate(users):
        digest=hashlib.sha256(token.encode()).hexdigest(); end=now+(3600000 if i%2==0 else -1000)
        statements += [f"INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('{account}','local-fixture','{account}','s{i}@example.invalid');",
                       f"INSERT INTO auth_sessions VALUES('{digest}','{account}',{now+3600000});",
                       f"INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES('{account}','plus','active',{now-86400000},{end},{now});"]
    if '--p0-only' in sys.argv:
        statements.append(f"INSERT INTO account_capability_grants(account_id,capability,starts_at) VALUES('{users[2][0]}','developer_access',{now-10000});")
    for _ in range(10):
        statements.append(f"INSERT INTO ai_usage(id,day,started_at,model,status,account_id,quota_period,billing_status) VALUES('{uuid.uuid4()}',date('now','+8 hours'),datetime('now'),'fixture','ok','{users[1][0]}',strftime('%Y-%m','now','+8 hours'),'charged');")
    setup=tmp/'seed.sql';setup.write_text('\n'.join(statements),encoding='utf8')
    subprocess.run(cli+['d1','execute','DB']+args+['--file',str(setup)],cwd=root,env=env,stdout=subprocess.DEVNULL,check=True,timeout=60)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    with (tmp/'worker.log').open('w',encoding='utf8') as log:
        worker=subprocess.Popen(cli+['dev']+args+['--var','DEEPSEEK_API_KEY:stage8-invalid-local-only','--var','AI_DAILY_BUDGET_CNY_E8:0','--var','AI_MAX_CNY_E8_PER_TOKEN:1','--ip','127.0.0.1','--port',str(port),'--inspector-port','0'],cwd=root,env=env,stdout=log,stderr=log,start_new_session=os.name!='nt')
        try:
            for _ in range(80):
                if worker.poll() is not None: raise RuntimeError('Worker exited before startup')
                try:
                    with urllib.request.urlopen(base+'/api/auth/session',timeout=2) as r:
                        if json.load(r)=={'user':None}: break
                except OSError: pass
                time.sleep(.25)
            else: raise RuntimeError('Local Worker did not become ready')
            if '--prices-only' in sys.argv:
                env.update(SHIKE_RELEASE_ARTIFACTS=str(artifacts),SHIKE_RELEASE_FIXTURE=json.dumps([base,users[:2]]))
                subprocess.run([sys.executable,str(root/'tests/procurement-snapshot-browser.py')],env=env,cwd=root,check=True,timeout=240)
                sys.exit(0)  # finally/disposable_state still stop the Worker and remove the fixture
            env['SHIKE_RELEASE_ARTIFACTS']=str(artifacts)
            scripts=(['insights-browser.py'] if '--insights-only' in sys.argv else ['weekly-worker-benchmark.py'] if '--weekly-bench' in sys.argv else ['weekly-browser.py'] if '--weekly-only' in sys.argv else
                     ['training-templates-browser.py','account-release-browser.py','diet-log-browser.py','weekly-browser.py','insights-browser.py'])
            if '--weekly-cost-only' in sys.argv: scripts=['weekly-cost-worker.py']
            if '--p0-only' in sys.argv: scripts=['p0-procurement-browser.py','p0-history-browser.py','p0-fit-browser.py']
            for script in scripts:
                pair=users[:3] if script=='p0-fit-browser.py' else users[4:] if script=='insights-browser.py' else users[2:4] if script.startswith('weekly-') else users[:2]
                env['SHIKE_RELEASE_FIXTURE']=json.dumps([base,pair])
                subprocess.run([sys.executable,str(root/'tests'/script)],env=env,cwd=root,check=True,timeout=240)
        finally:
            if worker.poll() is None:
                if os.name=='nt': subprocess.run(['taskkill','/pid',str(worker.pid),'/T','/F'],stdout=subprocess.DEVNULL,check=False)
                else: os.killpg(worker.pid,signal.SIGTERM)
                worker.wait(timeout=15)
    if '--weekly-bench' in sys.argv:
        # These two accounts were created only for this local benchmark. Verify zero AI writes, not an inferred token price.
        account=users[2][0]
        query=f"SELECT (SELECT count(*) FROM weekly_compute_usage WHERE account_id='{account}') AS admitted, (SELECT count(*) FROM ai_usage WHERE account_id='{account}') AS ai_calls"
        raw=subprocess.check_output(cli+['d1','execute','DB']+args+['--command',query,'--json'],env=env,cwd=root,encoding='utf8',timeout=60)
        row=json.loads(raw)[-1]['results'][0]; path=artifacts/'weekly-worker.json'; evidence=json.loads(path.read_text(encoding='utf8'))
        assert row=={'admitted':len(evidence['cases']),'ai_calls':0}, row
        evidence.update(usageLedger=row,aiTokens=0);path.write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
        print('Verified separate ledger:',row,flush=True)
