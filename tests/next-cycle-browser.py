"""Offline real Worker/D1 + Chromium. Build first; no modification to shared release runners."""
from datetime import datetime, timezone, timedelta
from pathlib import Path
import hashlib, json, os, re, runpy, secrets, socket, sqlite3, subprocess, time, urllib.request, uuid
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
shared=runpy.run_path(str(root/'tests/run-developer-release.py'))

def check(base,owner,token):
    with sync_playwright() as pl:
        browser=pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
        ctx=browser.new_context(viewport={'width':390,'height':844},timezone_id='UTC',service_workers='block')
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        ctx.add_cookies([{'name':'__Host-shike_session','value':token,'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}]);p=ctx.new_page()
        p.set_default_timeout(20000);p.goto(base);btn=lambda s:p.get_by_role('button',name=s,exact=True)
        expect(btn('计划历史与收藏')).to_be_enabled();p.evaluate("location.hash='planner'");btn('本地菜谱规划').click();expect(p.get_by_text('已同步',exact=True)).to_be_visible()
        headers={'X-Shike-Expected-Account':owner,'Origin':base};get=lambda path:p.request.get(base+'/api/'+path,headers=headers).json()
        menu=p.locator('.menu-section');before=menu.text_content();history=get('history');profile=get('profile');today=datetime.now(timezone.utc).date()
        btn('记录').click();p.get_by_role('navigation',name='记录功能').get_by_role('button',name='饮食洞察').click();btn('30 天').click();btn('基于本周期记录生成下周规划').click();panel=p.get_by_role('region',name='下一周期建议');expect(panel.get_by_label('近期记录区间')).to_have_value('30')
        btn('读取本周期建议').click();expect(panel).to_contain_text('本周期没有饮食打卡');assert get('history')==history
        for day in range(5):
            for meal in ['早餐','午餐','晚餐']:
                skip=meal=='晚餐';payload={'source':'planned','title':'示例','status':'skipped' if skip else 'consumed','ingredients':[] if skip else [{'name':'鸡蛋','quantity':50,'unit':'g','category':'肉蛋水产','labelPer100g':{'kcal':150,'protein':12,'carbs':1,'fat':10}}]}
                r=p.request.post(base+'/api/diet-logs',headers=headers,data={'action':'save','date':(today-timedelta(days=day)).isoformat(),'meal':meal,'expectedVersion':0,'payload':payload});assert r.ok,(r.status,r.text())
        for key,value in [('age','28'),('weight','65'),('height','172')]:p.locator('#fit-'+key).fill(value)
        p.locator('#fit-sex').select_option('male');f=p.locator('#fitness');b=lambda s:f.get_by_role('button',name=s,exact=True)
        for _ in range(3):b('继续').click()
        f.get_by_label('每餐备餐时间').select_option('60');meals=f.get_by_role('group',name=re.compile('安排餐次'))
        assert p.request.get(base+'/api/next-cycle',headers={'X-Shike-Expected-Account':'different'}).status==401
        for m in ['早餐','午餐','晚餐']:
            button=meals.get_by_role('button',name=m,exact=True)
            if (button.get_attribute('aria-pressed')=='true')!=(m=='午餐'):button.click()
        f.get_by_label('我确认适用本功能',exact=False).check();b('查看营养目标').click()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        panel.get_by_label('近期记录区间').select_option('7');btn('读取本周期建议').click();checks=panel.get_by_role('checkbox');expect(checks).to_have_count(2)
        expect(checks.first).not_to_be_checked();expect(btn('采用所选参数')).to_be_disabled();panel.get_by_role('checkbox',name=re.compile('烹饪效率权重')).check();btn('采用所选参数').click();expect(f.get_by_role('slider',name='烹饪效率')).to_have_value('85')
        assert menu.text_content()==before and get('profile')==profile and get('history')==history
        with p.expect_response(lambda r:r.url==base+'/api/weekly-optimization') as result:b('生成七天优化预览').click()
        r=result.value;assert r.ok,(r.status,r.text());o=r.json()['weeklyReport']['options'];assert o['weights']['efficiency']==85 and '鸡蛋' not in o['likes'] and len(r.json()['slots'])==7
        assert r.json()['fitnessPlan']['days'][0]['date']==(today+timedelta(days=1)).isoformat();expect(b('确认并应用餐单')).to_be_visible();assert menu.text_content()==before and get('history')==history
        with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as saved:b('确认并应用餐单').click()
        assert saved.value.ok,saved.value.text();assert get('history?id='+saved.value.json()['id'])['snapshot']['weeklyReport']['options']==o
        btn('查看清单').click();expect(p.locator('.ingredient-row').first).to_be_visible();assert get('profile')==profile
        timings={}
        for n in (7,30):
            samples=[]
            for _ in range(12):
                start=time.perf_counter();data=get(f'next-cycle?days={n}');samples.append(round(1000*(time.perf_counter()-start),1));assert data['window']['length']==n
            timings[n]=sorted(samples)[10]
        print('PASS: Insights → no data → granular accept/reject → real preview; local warm HTTP ms (11th/12):',timings,flush=True);browser.close()

def main():
    cfg=root/'dist/server/wrangler.json';assert not json.loads(cfg.read_text())['vars']
    with shared['disposable_state'](os.environ.get('PI_SCRATCH_DIR')) as work:
        tmp=Path(work);sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close();base=f'http://127.0.0.1:{port}'
        keep='PATH SYSTEMROOT WINDIR TEMP TMP TMPDIR HOME USERPROFILE APPDATA LOCALAPPDATA COMSPEC PATHEXT PROGRAMFILES PROGRAMFILES(X86) PROGRAMW6432 SYSTEMDRIVE LANG LD_LIBRARY_PATH'.split()
        env={k:v for k,v in os.environ.items() if k.upper() in keep};env.update(TEST_ENV=str(tmp/'empty.env'),TEST_STATE=str(tmp/'d1'),TEST_PORT=str(port),TEST_DENIED=str(tmp/'denied'),WRANGLER_LOG_PATH=str(tmp/'wrangler.log'),WRANGLER_SEND_METRICS='false',CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false',CI='1',NO_PROXY='localhost,127.0.0.1',HTTPS_PROXY='http://127.0.0.1:1',HTTP_PROXY='http://127.0.0.1:1')
        Path(env['TEST_ENV']).write_text('');owner=str(uuid.uuid4());token=secrets.token_hex(32);digest=hashlib.sha256(token.encode()).hexdigest();now=int(time.time()*1000)
        sql=[p.read_text(encoding='utf8') for p in sorted((root/'drizzle').glob('*.sql'))];sql += [f"INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('{owner}','fixture','{owner}','cycle@example.invalid');",f"INSERT INTO account_capability_grants VALUES('{owner}','plus_testing_access',1,NULL,NULL);",f"INSERT INTO auth_sessions VALUES('{digest}','{owner}',{now+3600000});"]
        seed=tmp/'seed.sql';seed.write_text('\n'.join(sql),encoding='utf8');subprocess.run(['node','node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config',str(cfg),'--persist-to',env['TEST_STATE'],'--env-file',env['TEST_ENV'],'--file',str(seed)],cwd=root,env=env,stdout=subprocess.DEVNULL,check=True,timeout=90)
        with (tmp/'worker.log').open('w',encoding='utf8') as log:
            worker=subprocess.Popen(['node','-e',shared['START']],cwd=root,env=env,stdin=subprocess.PIPE,stdout=log,stderr=log)
            try:
                opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                for _ in range(100):
                    try:
                        with opener.open(base+'/api/auth/session',timeout=2) as r:
                            if json.load(r)=={'user':None}:break
                    except OSError:time.sleep(.3)
                else:raise RuntimeError('Worker startup failed')
                check(base,owner,token);assert not Path(env['TEST_DENIED']).exists()
            finally:
                worker.stdin.close();worker.wait(timeout=20)
        dbfile=next(p for p in (tmp/'d1').rglob('*.sqlite') if p.parent.name=='miniflare-D1DatabaseObject' and p.name!='metadata.sqlite');db=sqlite3.connect(dbfile)
        try:assert db.execute('SELECT (SELECT count(*) FROM weekly_compute_usage),(SELECT count(*) FROM ai_usage)').fetchone()==(1,0)
        finally:db.close()
if __name__=='__main__':main()
