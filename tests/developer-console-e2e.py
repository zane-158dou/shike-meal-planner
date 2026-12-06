"""Use tests/run-developer-release.py: all browser requests go to its local production build."""
import json
import os
from pathlib import Path
import re
import sqlite3
from contextlib import closing
import uuid
from playwright.sync_api import expect, sync_playwright

base, users, db_path = json.loads(os.environ['SHIKE_DEV_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base) and Path(db_path).parent.name=='miniflare-D1DatabaseObject'
art = Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
weekly = '/api/weekly-optimization'
spoof = {'role':'admin','isDeveloper':True,'membership':'plus','capabilities':['developer_access','plus_testing_access','ai_quota_exempt']}

def btn(p, text): return p.get_by_role('button',name=text,exact=True)

def open_planner(p):
    btn(p.get_by_role('navigation',name='手机导航',exact=True),'规划').click()

def select_user(c, name):
    c.clear_cookies()
    if name:
        c.add_cookies([{'name':'__Host-shike_session','value':users[name][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}])

def api(p, name, path, data=None, fake=False):
    headers = {'X-Shike-Expected-Account':users[name][0]} if name else {}
    if fake: headers.update({'X-Shike-Developer':'true','X-Shike-Role':'admin'})
    return p.evaluate('''async ([path,body,headers])=>{const r=await fetch(path,{method:body===null?'GET':'POST',
        credentials:'same-origin',redirect:'error',cache:'no-store',headers:{...headers,'Content-Type':'application/json'},
        body:body===null?undefined:JSON.stringify(body)});return [r.status,await r.json()] }''',[path,data,headers])

def ok(r):
    assert r[0]==200,r; return r[1]

def denied(r, status, code):
    assert (r[0],r[1].get('code'))==(status,code),r

def sql(statement):
    # Operator-only fixture mutation; the running Worker's own responses are never stubbed.
    with closing(sqlite3.connect(Path(db_path).as_uri()+'?mode=rw',uri=True,timeout=8)) as db:
        db.row_factory=sqlite3.Row
        with db: return db.execute(statement).fetchall()

def membership(p,name,dev,plus,tier):
    m=ok(api(p,name,'/api/membership?role=admin&developer_access=true',fake=True))
    assert (m['tier'],m['isDeveloper'],m['plusFeaturesEnabled'],m['ai']['unlimited'])==(tier,dev,plus,dev),m
    assert m['role']==('admin' if name in ('admin','both') else 'user'),m
    assert ('developer_access' in m['capabilities']) is dev and ('ai_quota_exempt' in m['capabilities']) is dev,m
    assert m['ai']['mode']==('developer' if dev else 'consumer') and m['ai']['poolState']=='enabled',m
    assert m['plusFeatureSource']==('developer_grant' if dev else 'commercial' if plus else 'none'),m
    return m

def weekly_wizard(p):
    p.evaluate("location.hash='fit'");btn(p,'高级营养优化 · PLUS').click()
    for k,v in [('age','28'),('height','172'),('weight','65')]:p.locator('#fit-'+k).fill(v)
    p.locator('#fit-sex').select_option('male');f=p.locator('#fitness');btn(f,'继续').click()
    f.get_by_label('非训练日常活动').select_option('sedentary');btn(f,'继续').click()
    btn(f,'周一').click();btn(f,'周三').click()
    monday=f.get_by_role('group',name='周一',exact=True);wed=f.get_by_role('group',name='周三',exact=True)
    expect(monday).to_contain_text('85 kcal')  # 65 kg, 30 minutes, 3.5 MET
    expect(monday.get_by_label('活动消耗（kcal）')).to_have_count(0)
    wed.get_by_label('计入计划的热量').select_option('manual');manual=wed.get_by_label('活动消耗（kcal）');manual.fill('350')
    wed.get_by_label('时长（分钟）').fill('45');expect(manual).to_have_value('350')
    wed.get_by_label('计入计划的热量').select_option('auto');expect(manual).to_have_count(0)
    expect(wed).to_contain_text('128 kcal');btn(f,'周五').click();btn(f,'批量配置').click()
    batch=f.get_by_role('group',name='批量配置训练');batch.get_by_label('时长（分钟）').fill('45');btn(batch,'应用到所选日期').click()
    for weekday in ['周一','周三','周五']:expect(btn(f,'编辑'+weekday)).to_contain_text('自动 · 128 kcal')
    btn(f,'继续').click()
    expect(p.locator('#fit-days')).to_have_value('7');f.get_by_label('每餐备餐时间').select_option('60');f.get_by_label('预算（元，0 不限）').fill('0')
    meals=f.get_by_role('group',name=re.compile('安排餐次'))
    for meal in ['早餐','午餐','晚餐']:
        b=btn(meals,meal)
        if (b.get_attribute('aria-pressed')=='true')!=(meal=='午餐'):b.click()
    f.get_by_label('我确认适用本功能',exact=False).check();btn(f,'查看营养目标').click();return f

with sync_playwright() as pw:
    br=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    def page(name):
        c=br.new_context(locale='zh-CN', viewport={'width':390,'height':844},service_workers='block');select_user(c,name)
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        p=c.new_page();p.set_default_timeout(15000);p.on('dialog',lambda d:d.accept());p.goto(base);return p
    # A guest and a real Free user send the same synthetic privileges through browser storage,
    # query, headers and JSON. The expected-account header is an owner binding, not authentication.
    g=page(None)
    g.evaluate("obj=>{localStorage.setItem('shike.membership',JSON.stringify(obj));localStorage.setItem('developer_access','true')}",spoof)
    g.reload();denied(api(g,'dev','/api/membership?isDeveloper=true',fake=True),401,'AUTH_REQUIRED')
    denied(api(g,'dev',weekly,spoof,True),401,'AUTH_REQUIRED')
    select_user(g.context,'ordinary');g.reload();membership(g,'ordinary',False,False,'free')
    denied(api(g,'ordinary',weekly,spoof,True),403,'PLUS_REQUIRED')
    denied(api(g,'dev','/api/membership'),401,'AUTH_REQUIRED')
    # Refresh after a real rejected AI generation. Exhaust a previously unused account only
    # AFTER its visible counter loads. A generic 429 or unchanged counter is not sufficient.
    g.evaluate("location.hash='planner'")
    quota=g.locator('[aria-label="托管 AI 额度"]:visible').first
    expect(quota).to_contain_text('今日剩余 AI 次数：3 / 3')
    for _ in range(3):
        sql(f"INSERT INTO ai_usage(id,day,started_at,model,status,account_id,quota_period,billing_status) VALUES('{uuid.uuid4()}',date('now','+8 hours'),datetime('now'),'fixture','ok','{users['ordinary'][0]}',strftime('%Y-%m','now','+8 hours'),'charged')")
    with g.expect_response(lambda r:r.url==base+'/api/plan' and r.request.method=='POST') as rr:btn(g,'AI 定制计划').click()
    denied([rr.value.status,rr.value.json()],429,'AI_DAILY_LIMIT');expect(quota).to_contain_text('今日剩余 AI 次数：0 / 3');expect(quota).to_contain_text('本月剩余 AI 次数：7 / 10')
    limit=g.get_by_text('今日 AI 次数已用完。',exact=False).first
    expect(limit).to_be_visible();limit.scroll_into_view_if_needed();g.screenshot(path=str(art/'quota-error-390.png'))
    print('PASS anonymous and ordinary cannot self-grant; server denial refreshes generation quota',flush=True)

    p=page('dev');membership(p,'dev',True,True,'free');p.evaluate("location.hash='planner'")
    def badge(pg):return pg.get_by_text('Developer · 开发者模式',exact=True).first
    expect(badge(p)).to_be_visible();expect(p.locator('[aria-label="托管 AI 额度"]:visible').first).to_contain_text('个人 AI 次数不限')
    badge(p).scroll_into_view_if_needed();assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');p.screenshot(path=str(art/'developer-generation-390.png'))
    btn(p,'账户').click()
    btn(p,'会员与额度').click()
    panel=p.get_by_role('region',name='会员与额度概览',exact=True)
    expect(panel.get_by_role('heading',name='Plus 内测会员')).to_be_visible()
    expect(panel).to_contain_text('开发者独立额度池')
    expect(panel).to_contain_text('免费测试授权')
    expect(panel).to_contain_text('授权有效期')
    expect(panel).to_contain_text('今日 AI 调用尝试')
    expect(p.get_by_text('Plus 购买暂未开放',exact=True)).to_have_count(0)
    panel.screenshot(path=str(art/'developer-pool-390.png'),animations='disabled')
    for width in (375,390,430,1440):
        p.set_viewport_size({'width':width,'height':844})
        assert panel.evaluate('el=>el.scrollWidth <= el.clientWidth')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    p.set_viewport_size({'width':390,'height':844})
    p.goto(base)
    assert ok(api(p,'dev','/api/history'))['items']==[]
    f=weekly_wizard(p)
    def wed_target():
        day=f.locator('.target-dates time').evaluate_all("els=>els.findIndex(el=>new Date(el.dateTime+'T12:00:00Z').getUTCDay()===3)")
        assert day>=0;f.locator('.target-dates button').nth(day).click()
        return int(re.sub(r'\D','',f.locator('.target-energy').inner_text()))
    original=wed_target();btn(f,'上一步').click();btn(f,'上一步').click();btn(f,'编辑周三').click()
    f.get_by_label('计入计划的热量').select_option('manual');f.get_by_label('活动消耗（kcal）',exact=True).fill('350')
    btn(f,'继续').click();btn(f,'查看营养目标').click();assert wed_target()-original==222
    btn(f,'基础营养规划').click()
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as base_saved:
        btn(f,'本地生成并替换当前计划').click()
    assert base_saved.value.ok,base_saved.value.text();initial_history=ok(api(p,'dev','/api/history'))['items'];assert initial_history
    expect(p.get_by_role('heading',name='健身菜单',exact=True)).to_be_visible()
    open_planner(p)
    btn(p.get_by_role('navigation',name='规划功能',exact=True),'健身饮食').click()
    btn(f,'高级营养优化 · PLUS').click()
    with p.expect_response(lambda r:r.url==base+weekly) as result:btn(f,'生成七天优化预览').click()
    preview=ok([result.value.status,result.value.json()]);body=result.value.request.post_data_json
    assert len(preview['slots'])==len(preview['fitnessPlan']['days'])==7
    # Same mixed-mode input hits both real HTTP routes. Explicit localOnly prevents
    # any fallback to a model; the fixture also blocks all Worker outbound traffic.
    mixed = {**body['fitness'], 'weightKg':70, 'startDate':'2026-12-07', 'trainingDays':[1,3], 'sessions':[
        {'weekday':1,'sport':'strength','minutes':30,'mode':'auto','intensity':'medium','estimatedKcal':1800,'activeKcal':1800},
        {'weekday':3,'sport':'strength','minutes':30,'mode':'manual','manualKcal':350}]}
    mixed.pop('trainingCalories', None)
    base_plan=ok(api(g,'ordinary','/api/plan',{'fitness':mixed,'preferences':body['preferences'],'localOnly':True}))['fitnessPlan']
    mixed_week=ok(api(p,'dev',weekly,{**body,'fitness':mixed,'requestId':str(uuid.uuid4())}))['fitnessPlan']
    assert base_plan['days']==mixed_week['days']
    targets=[d['target']['kcal'] for d in mixed_week['days']]
    assert targets[0]-targets[1]==92 and targets[2]-targets[1]==350, targets
    print('PASS Free local and Developer weekly routes independently agree on 92/350 active kcal; no AI',flush=True)
    expect(p.get_by_role('region',name='优化结果预览')).to_be_visible();assert ok(api(p,'dev','/api/history'))['items']==initial_history
    p.get_by_role('region',name='优化结果预览').get_by_role('heading').first.scroll_into_view_if_needed()
    p.screenshot(path=str(art/'weekly-preview-390.png'),animations='disabled')
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as saved:btn(f,'确认并应用餐单').click()
    assert saved.value.ok,saved.value.text();record=saved.value.json()['id']
    expect(p.get_by_role('region',name='已应用的七天优化报告')).to_be_visible();btn(p,'查看清单').click();expect(p.locator('.ingredient-row').first).to_be_visible()
    assert ok(api(p,'dev','/api/history?id='+record))['snapshot']['weeklyReport']==preview['weeklyReport']
    p.goto(base);btn(p,'计划历史与收藏').click();dlg=p.get_by_role('dialog',name='计划历史与收藏');btn(dlg.get_by_role('listitem').filter(has_text='七天优化菜单').first,'原始版本').click();expect(dlg.get_by_role('region',name='历史七天优化报告')).to_be_visible()
    print('PASS Free Developer preview → apply → shopping → persisted history report',flush=True)
    def compute(pg, name):return api(pg,name,weekly,{**body,'requestId':str(uuid.uuid4())})
    admin=page('admin');membership(admin,'admin',False,False,'free');denied(compute(admin,'admin'),403,'PLUS_REQUIRED')
    both=page('both');membership(both,'both',True,True,'free');assert len(ok(compute(both,'both'))['slots'])==7
    paid=page('paid');membership(paid,'paid',True,True,'plus')
    for name in ('dev','paid'):
        sql(f"UPDATE account_capability_grants SET revoked_at=unixepoch()*1000 WHERE account_id='{users[name][0]}' AND capability='developer_access'")
    membership(p,'dev',False,False,'free');denied(compute(p,'dev'),403,'PLUS_REQUIRED')
    m=membership(paid,'paid',False,True,'plus');assert m['status']=='active' and m['source']=='subscription';assert len(ok(compute(paid,'paid'))['slots'])==7
    # Same browser storage, different genuine session. Verify both DOM and owner-bound data.
    select_user(both.context,'ordinary')
    both.goto(base)
    open_planner(both)
    expect(both.locator('[aria-label="托管 AI 额度"]:visible').first).to_contain_text('今日剩余 AI 次数：0 / 3')
    expect(badge(both)).to_have_count(0)
    assert ok(api(both,'ordinary','/api/history'))['items']==[];assert api(both,'ordinary','/api/history?id='+record)[0]==404
    denied(api(both,'both','/api/membership'),401,'AUTH_REQUIRED')
    assert sql('SELECT count(*) n FROM ai_usage')[0]['n']==3, 'Unexpected admitted upstream attempt'
    print('PASS Admin-only Free, Admin+Developer, immediate revoke, paid subscription survives revoke, browser switch isolated',flush=True);br.close()
