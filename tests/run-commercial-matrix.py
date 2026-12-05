"""Post-build local release smoke. No real account, key or remote Wrangler mode.
Usage: SHIKE_BROWSER_CHANNEL=chrome python tests/run-commercial-matrix.py --output <empty directory>
Only redacted measurements/screenshots are retained; disposable sessions/SQLite are removed.
"""
import argparse, hashlib, json, os, pathlib, secrets, signal, socket, statistics, subprocess, tempfile, time, urllib.request, uuid
from datetime import date, timedelta
from playwright.sync_api import expect, sync_playwright

ROOT=pathlib.Path(__file__).resolve().parents[1]
SIZES=[(320,568),(375,812),(390,844),(430,932),(768,1024),(1280,800),(1440,900),(1920,1080)]

def weekly_cost_probe(page,base,end,out):
    page.locator('#fit-entry').click();f=page.locator('#fitness');btn=lambda s:f.get_by_role('button',name=s,exact=True)
    btn('高级营养优化 · PLUS').click();expect(f.get_by_text('Plus 权益已验证',exact=True)).to_be_visible()
    for field,value in [('age','25'),('height','175'),('weight','70')]:page.locator('#fit-'+field).fill(value)
    page.locator('#fit-sex').select_option('male');btn('继续').click();f.get_by_label('非训练日常活动').select_option('sedentary');btn('继续').click();btn('继续').click()
    f.get_by_label('每餐备餐时间').select_option('60');meals=f.get_by_role('group',name=__import__('re').compile('安排餐次'))
    for meal in ('晚餐','早餐','午餐'):
        button=meals.get_by_role('button',name=meal,exact=True)
        if (button.get_attribute('aria-pressed')=='true')!=(meal=='晚餐'):button.click()
    f.get_by_label('我确认适用本功能',exact=False).check();btn('查看营养目标').click();f.get_by_label('确认采价地区').select_option('CN');f.get_by_label('周预算（CNY）').fill('90');f.get_by_label('可食率与用户参考价',exact=False).fill(f'大米,100,5.00,500g,pack,{end}')
    start=time.perf_counter()
    with page.expect_response(lambda r:r.url==base+'/api/weekly-optimization' and r.request.method=='POST') as event:btn('生成七天优化预览').click()
    r=event.value;assert r.ok,(r.status,r.text());raw=r.body();data=json.loads(raw);rep=data['weeklyReport'];basket=rep['optimized']['basket'];pricing=rep['pricing'];assert len(data['slots'])==7 and basket['totalMinor'] is None and pricing['upstreamReads']==0
    region=page.get_by_role('region',name='优化结果预览');expect(region).to_contain_text('整周采购篮子');expect(region).to_contain_text('非完整费用');elapsed=round((time.perf_counter()-start)*1000,2)
    cost=region.locator('section').filter(has=page.get_by_role('heading',name='整周采购篮子',exact=True)).last
    for w,h in SIZES:
        page.set_viewport_size({'width':w,'height':h});cost.scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),('weekly cost',w,h)
        if w in (390,1440):cost.screenshot(path=str(out/f'weekly-cost-{w}.png'),animations='disabled')
    return {'slots':len(data['slots']),'searchStates':rep['states'],'candidates':rep['candidates'],'iterations':rep['iterations'],'searchMs':rep['elapsedMs'],'visibleWallMs':elapsed,'responseBytes':len(raw),'prefetchReads':pricing['upstreamReads'],'region':pricing['region']['country'],'currency':pricing['currency'],'knownSubtotalMinor':basket['subtotalMinor'],'completeTotalMinor':basket['totalMinor'],'coverage':basket['coverage']}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=pathlib.Path,required=True);parser.add_argument('--with-weekly-cost',action='store_true',help='Require PR C controls in this build and exercise them');args=parser.parse_args()
    out=args.output.resolve();out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()): raise SystemExit('Use a new, empty evidence directory')
    config=ROOT/'dist/server/wrangler.json'; cfg=json.loads(config.read_text(encoding='utf8'))
    if cfg.get('vars'):raise SystemExit('Refusing built configuration with embedded runtime variables')
    keep={'PATH','HOME','USERPROFILE','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','LOCALAPPDATA','APPDATA','COMSPEC','PATHEXT','SYSTEMDRIVE','PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMW6432','LD_LIBRARY_PATH','LANG','PLAYWRIGHT_BROWSERS_PATH','XDG_RUNTIME_DIR','XDG_CACHE_HOME'}
    env={k:v for k,v in os.environ.items() if k.upper() in keep};env.update(CI='1',WRANGLER_SEND_METRICS='false',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false',NO_PROXY='127.0.0.1,localhost',HTTP_PROXY='http://127.0.0.1:1',HTTPS_PROXY='http://127.0.0.1:1')
    with tempfile.TemporaryDirectory(dir=os.getenv('PI_SCRATCH_DIR') or None,prefix='commercial-matrix-') as work:
        tmp=pathlib.Path(work);empty=tmp/'local.env';empty.write_text('AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT=0\n',encoding='utf8');env['WRANGLER_LOG_PATH']=str(tmp/'wrangler.log')
        cli=['node',str(ROOT/'node_modules/wrangler/bin/wrangler.js')];opts=['--local','--config',str(config),'--persist-to',str(tmp/'state'),'--env-file',str(empty)]
        def execute(*xs):return json.loads(subprocess.check_output(cli+['d1','execute','DB',*opts,*xs,'--json'],cwd=ROOT,env=env,encoding='utf8',timeout=120))
        def rows(q):return execute('--command',q)[-1]['results']
        def script(name,text):
            f=tmp/name;f.write_text(text,encoding='utf8');execute('--file',str(f))
        migrations=sorted((ROOT/'drizzle').glob('*.sql'));now=int(time.time()*1000)
        accounts=[(str(uuid.uuid4()),secrets.token_hex(32)) for _ in range(2)]
        seed=[]
        for i,(uid,token) in enumerate(accounts):
            h=hashlib.sha256(token.encode()).hexdigest();seed.extend([f"INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('{uid}','local','{uid}','fixture{i}@example.invalid');",f"INSERT INTO auth_sessions VALUES('{h}','{uid}',{now+3600000});"])
        uid=accounts[0][0];seed.append(f"INSERT INTO subscriptions(account_id,tier,status,starts_at,ends_at,updated_at) VALUES('{uid}','plus','active',{now-1000},{now+3600000},{now});")
        seed.extend([f"INSERT INTO meal_history VALUES('{uid}','historical-menu','fixture','local','basic',1,0,'before','before');", f"INSERT INTO ai_usage(id,account_id,day,started_at,model,status,total_tokens,billing_status) VALUES('historical-call','{uid}','2000-01-01','before','fixture','failed',NULL,'legacy');"])
        script('old.sql','\n'.join([p.read_text(encoding='utf8') for p in migrations if p.name<'0014']+seed))
        def legacy_rows():
            return [rows('SELECT * FROM '+table+' ORDER BY rowid') for table in ('auth_accounts','auth_sessions','subscriptions','meal_history','ai_usage')]
        legacy=legacy_rows()
        guard='SELECT (SELECT count(*) FROM auth_accounts) accounts,(SELECT count(*) FROM auth_sessions) sessions,(SELECT count(*) FROM subscriptions) subscriptions,(SELECT count(*) FROM payment_orders) orders'
        before=rows(guard);assert before==[{'accounts':2,'sessions':2,'subscriptions':1,'orders':0}]
        for path in migrations:
            if path.name>='0014':execute('--file',str(path))
        assert rows(guard)==before and legacy_rows()==legacy and rows('PRAGMA foreign_key_check')==[]
        with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
        base=f'http://127.0.0.1:{port}'
        report={'environment':'production build / loopback Wrangler local D1, synthetic accounts, no provider keys','migrations':[p.stem for p in migrations], 'oldDataPreserved':True,'foreignKeyViolations':0,'workerCpuMs':None,'cloudBill':None,'viewports':[], 'insights':{}}
        with (tmp/'worker.log').open('w',encoding='utf8') as log:
            proc=subprocess.Popen(cli+['dev',*opts,'--ip','127.0.0.1','--port',str(port),'--inspector-port','0'],env=env,cwd=ROOT,stdout=log,stderr=log,start_new_session=os.name!='nt')
            try:
                opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                for _ in range(100):
                    if proc.poll() is not None:raise RuntimeError('Local Worker exited')
                    try:
                        if opener.open(base+'/api/config',timeout=2).status==200:break
                    except OSError:time.sleep(.25)
                else:raise RuntimeError('Local Worker unavailable')
                with sync_playwright() as pw:
                    browser=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL','chrome'),args=['--disable-background-networking','--no-proxy-server']);ctx=browser.new_context(timezone_id='Asia/Kuala_Lumpur',service_workers='block')
                    blocked=[]
                    def local_only(r):
                        if r.request.url.startswith(base+'/'):r.continue_()
                        else:blocked.append(r.request.resource_type);r.abort()
                    ctx.route('**/*',local_only);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                    def login(i):
                        ctx.clear_cookies();ctx.add_cookies([dict(name='__Host-shike_session',value=accounts[i][1],domain='127.0.0.1',path='/',httpOnly=True,secure=True,sameSite='Strict')]);page.goto(base);expect(page.get_by_role('button',name='计划历史与收藏')).to_be_enabled()
                    login(0);panel=page.get_by_role('region',name='饮食洞察',exact=True);panel.get_by_role('button',name='饮食洞察 · SHIKE Insights').click();expect(panel).to_contain_text('尚未打卡');end=date.fromisoformat(panel.get_by_label('截至日期').input_value());headers={'Origin':base,'X-Shike-Expected-Account':uid}
                    for offset in [0,2,6]:
                        res=ctx.request.post(base+'/api/diet-logs',headers=headers,data={'action':'save','id':str(uuid.uuid4()),'expectedVersion':0,'date':str(end-timedelta(days=offset)),'meal':'午餐','timezoneOffsetMinutes':-480,'payload':{'title':'合成测试午餐','status':'consumed','source':'manual','ingredients':[{'name':'合成标签','quantity':100,'unit':'g','category':'主食杂粮','labelPer100g':{'kcal':220,'protein':10,'carbs':30,'fat':6}}]}});assert res.ok,(res.status,res.text())
                    panel.get_by_role('button',name='刷新洞察').click();expect(panel).to_contain_text('打卡 3/7 天')
                    for w,h in SIZES:
                        page.set_viewport_size({'width':w,'height':h});panel.scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,h)
                        report['viewports'].append(f'{w}x{h}')
                        if w in (390,1440):panel.screenshot(path=str(out/f'insights-{w}.png'),animations='disabled')
                    for days in (7,30):
                        url=f'{base}/api/diet-insights?start={end-timedelta(days=days-1)}&end={end}&zone=Asia%2FKuala_Lumpur';times=[];sizes=[]
                        for i in range(11):
                            start=time.perf_counter();r=ctx.request.get(url,headers=headers);assert r.ok,r.text();b=r.body();elapsed=(time.perf_counter()-start)*1000;assert len(json.loads(b)['days'])==days
                            if i:times.append(elapsed);sizes.append(len(b))
                        report['insights'][str(days)]={'samples':len(times),'medianHttpMs':round(statistics.median(times),2),'maxHttpMs':round(max(times),2),'maxResponseBytes':max(sizes)}
                    if args.with_weekly_cost:report['weeklyCost']=weekly_cost_probe(page,base,end,out)
                    login(1);assert ctx.request.get(url,headers={'X-Shike-Expected-Account':accounts[1][0]}).status==403
                    assert ctx.request.get(base+'/api/diet-logs?date='+str(end),headers={'X-Shike-Expected-Account':accounts[1][0]}).json()=={'records':[]}
                    assert not blocked and not errors,(blocked,errors);browser.close()
            finally:
                if proc.poll() is None:
                    if os.name=='nt':subprocess.run(['taskkill','/PID',str(proc.pid),'/T','/F'],stdout=subprocess.DEVNULL)
                    else:os.killpg(proc.pid,signal.SIGTERM)
                    proc.wait(timeout=20)
        ledgers=rows("SELECT (SELECT count(*) FROM ai_usage WHERE id<>'historical-call') aiCalls,(SELECT count(*) FROM map_api_usage) paidMapRecords,(SELECT count(*) FROM payment_orders) paymentOrders,(SELECT count(*) FROM dietary_logs) loggedMeals")[0]
        assert ledgers=={'aiCalls':0,'paidMapRecords':0,'paymentOrders':0,'loggedMeals':3};report.update(ledgers)
        (out/'local-matrix.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8');print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
