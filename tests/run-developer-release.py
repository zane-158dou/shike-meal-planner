"""After npm run build: SHIKE_BROWSER_CHANNEL=chrome python tests/run-developer-release.py."""
from contextlib import contextmanager
import shutil
import hashlib
import json
import os
from pathlib import Path
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]
# Use the bundled production entry/assets and a real local D1. Deny all outbound Worker fetches
# at the workerd boundary (not just Playwright interception). Wrangler is pinned by package-lock.
START = """
const fs = require('node:fs');
(async () => {
 const worker = await require('wrangler').unstable_startWorker({config: 'dist/server/wrangler.json',
   bindings:Object.fromEntries(Object.entries(require('node:util').parseEnv(fs.readFileSync(process.env.TEST_ENV,'utf8'))).map(([k,value])=>[k,{type:'plain_text',value}])),
   sendMetrics:false, envFiles:[process.env.TEST_ENV], dev:{remote:false,persist:process.env.TEST_STATE,
   watch:false,inspector:false,enableContainers:false,server:{hostname:'127.0.0.1',port:Number(process.env.TEST_PORT)},
   outboundService: () => { fs.appendFileSync(process.env.TEST_DENIED,'denied\\n'); return new Response(null,{status:502}) }}});
 await worker.ready;
 process.stdin.resume(); process.stdin.once('end',async()=>{await worker.dispose();process.exit(0)});
})().catch(e => { console.error(e); process.exit(1) });
"""


@contextmanager
def disposable_state(scratch):
    work=tempfile.mkdtemp(prefix='developer-state-',dir=scratch)
    try: yield work
    finally:
        for attempt in range(30):
            try: shutil.rmtree(work); break
            except PermissionError:
                if attempt==29: raise
                time.sleep(.25)

def run():
    cfg = ROOT/'dist/server/wrangler.json'
    if not cfg.is_file(): raise SystemExit('Build first: npm run build')
    assert not json.loads(cfg.read_text())['vars'], 'Refusing a non-fixture build with embedded bindings'
    scratch = os.getenv('PI_SCRATCH_DIR') or None
    artifacts = Path(os.environ.get('SHIKE_RELEASE_ARTIFACTS') or tempfile.mkdtemp(prefix='developer-evidence-', dir=scratch))
    artifacts.mkdir(exist_ok=True, parents=True)
    print('Screenshot artifacts:', artifacts.resolve(), flush=True)
    # Whitelist runtime/toolchain variables; never inherit production credentials or a real provider URL.
    keep = {'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','COMSPEC','PATHEXT','LANG','LD_LIBRARY_PATH','PLAYWRIGHT_BROWSERS_PATH','SHIKE_BROWSER_CHANNEL'}
    keep.update({'PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMW6432','SYSTEMDRIVE','XDG_RUNTIME_DIR','XDG_CACHE_HOME'})
    env = {k:v for k,v in os.environ.items() if k.upper() in keep}
    env.update(PYTHONUTF8='1', WRANGLER_SEND_METRICS='false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false', CI='1', NO_PROXY='localhost,127.0.0.1', HTTPS_PROXY='http://127.0.0.1:1', HTTP_PROXY='http://127.0.0.1:1')
    with disposable_state(scratch) as work:
        tmp = Path(work)
        with socket.socket() as s:
            s.bind(('127.0.0.1',0)); port = s.getsockname()[1]
        env.update(TEST_ENV=str(tmp/'worker.env'), TEST_STATE=str(tmp/'d1'), TEST_PORT=str(port), TEST_DENIED=str(tmp/'denied'), WRANGLER_LOG_PATH=str(tmp/'wrangler.log'))
        Path(env['TEST_ENV']).write_text('AI_DEVELOPER_POOL_ENABLED=true\nAI_DAILY_BUDGET_CNY_E8=0\nAI_MAX_CNY_E8_PER_TOKEN=1\nDEEPSEEK_API_KEY=invalid-loopback-fixture\n', encoding='utf8')
        users = {k:[str(uuid.uuid4()),secrets.token_hex(32)] for k in ['ordinary','dev','admin','both','paid']}
        now = int(time.time()*1000)
        sql = [p.read_text(encoding='utf8') for p in sorted((ROOT/'drizzle').glob('*.sql'))]
        for name,(uid,token) in users.items():
            role = 'admin' if name in ('admin','both') else 'user'
            digest = hashlib.sha256(token.encode()).hexdigest()
            sql += [f"INSERT INTO auth_accounts(id,issuer,subject,email,role) VALUES('{uid}','fixture','{uid}','{name}@example.invalid','{role}');", f"INSERT INTO auth_sessions VALUES('{digest}','{uid}',{now+3600000});"]
            if name in ('dev','both','paid'):
                sql += [f"INSERT INTO account_capability_grants(account_id,capability,starts_at) VALUES('{uid}','developer_access',{now-10000});"]
            if name == 'paid':
                sql += [f"INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES('{uid}','plus','active',{now-10000},{now+3600000},{now});"]
        seed = tmp/'seed.sql'; seed.write_text('\n'.join(sql),encoding='utf8')
        cli = ['node',str(ROOT/'node_modules/wrangler/bin/wrangler.js'),'d1','execute','DB','--local','--config',str(cfg),'--persist-to',env['TEST_STATE'],'--env-file',env['TEST_ENV']]
        subprocess.run(cli+['--file',str(seed)],cwd=ROOT,env=env,check=True,timeout=90,stdout=subprocess.DEVNULL)
        base = f'http://127.0.0.1:{port}'
        [fixture_db] = [p for p in (tmp/'d1').rglob('*.sqlite') if p.parent.name=='miniflare-D1DatabaseObject' and p.name!='metadata.sqlite']
        env.update(SHIKE_DEV_FIXTURE=json.dumps([base,users,str(fixture_db)]), SHIKE_RELEASE_ARTIFACTS=str(artifacts.resolve()))
        with (tmp/'worker.log').open('w', encoding='utf8') as log:
            worker = subprocess.Popen(['node','-e',START],cwd=ROOT,env=env,stdin=subprocess.PIPE,stdout=log,stderr=log,start_new_session=os.name!='nt')
            try:
                local = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                for _ in range(120):
                    if worker.poll() is not None: break
                    try:
                        with local.open(base+'/api/auth/session',timeout=2) as r:
                            if json.load(r)=={'user':None}: break
                    except OSError: pass
                    time.sleep(.25)
                else: raise RuntimeError('Worker startup timed out')
                if worker.poll() is not None: raise RuntimeError('Worker exited during startup')
                with local.open(base+'/api/config',timeout=5) as r:
                    config=json.load(r)
                    assert config=={'deepseek':True,'qwen':False,'amap':False,'googleMaps':{'serverConfigured':False,'embedConfigured':False}},config
                env['SHIKE_E2E_URL']=base
                for suite in ('phase4-training-browser.py','developer-console-e2e.py'):
                    subprocess.run([sys.executable,str(ROOT/'tests'/suite)],cwd=ROOT,env=env,check=True,timeout=240)
                assert not Path(env['TEST_DENIED']).exists(), 'Unexpected Worker egress attempt (blocked)'
            except BaseException:
                print((tmp/'worker.log').read_text(encoding='utf8',errors='replace')[-6000:],file=sys.stderr); raise
            finally:
                worker.stdin.close()
                try: worker.wait(timeout=12)
                except subprocess.TimeoutExpired: pass
                if worker.poll() is None:
                    if os.name=='nt': subprocess.run(['taskkill','/pid',str(worker.pid),'/T','/F'],stdout=subprocess.DEVNULL,check=False)
                    else: os.killpg(worker.pid,signal.SIGTERM)
                    worker.wait(timeout=15)

if __name__ == '__main__': run()
