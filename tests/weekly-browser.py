"""Real Plus and expired-Free accounts on the disposable release Worker, never a live service."""
import json, os, pathlib, re, time, uuid
from datetime import date, timedelta
from playwright.sync_api import expect, sync_playwright

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base) and len(users) == 2
art = pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
url = base+'/api/weekly-optimization'
def btn(p, text): return p.get_by_role('button', name=text, exact=True)
def region(p, name): return p.get_by_role('region', name=name, exact=True)
def read(p, i, path):
    res = p.request.get(base+'/api/'+path, headers={'X-Shike-Expected-Account':users[i][0]})
    assert res.ok, (res.status, res.text()); return res.json()
def snapshot(p, i, id): return read(p,i,'history?id='+id)['snapshot']
def wizard(p,i):
    p.evaluate("location.hash='fit'");btn(p,'高级营养优化 · PLUS').click()
    if i==0: expect(p.get_by_text('Plus 权益已验证',exact=True)).to_be_visible()
    else: expect(p.get_by_text(re.compile('当前无有效 Plus 权益'))).to_be_visible()
    for name,val in [('age','28'),('height','172'),('weight','65')]: p.locator('#fit-'+name).fill(val)
    p.locator('#fit-sex').select_option('male');f=p.locator('#fitness');btn(f,'继续').click();f.get_by_label('非训练日常活动').select_option('sedentary');btn(f,'继续').click();btn(f,'继续').click()
    expect(p.locator('#fit-days')).to_be_disabled();expect(p.locator('#fit-days')).to_have_value('7')
    f.get_by_label('每餐备餐时间').select_option('60');f.get_by_label('预算（元，0 不限）').fill('0')
    meals=f.get_by_role('group',name=re.compile('安排餐次'));lunch=btn(meals,'午餐')
    if lunch.get_attribute('aria-pressed')!='true': lunch.click()
    for name in ['早餐','晚餐']:
        b=btn(meals,name)
        if b.get_attribute('aria-pressed')=='true': b.click()
    f.get_by_label('我确认适用本功能',exact=False).check();btn(f,'查看营养目标').click()
    return f

def screenshot(p,name,width,height,anchor):
    p.set_viewport_size({'width':width,'height':height});anchor.scroll_into_view_if_needed()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width,name)
    p.screenshot(path=str(art/name))

with sync_playwright() as pl:
    browser=pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    def page(i,width):
        c=browser.new_context(locale='zh-CN', viewport={'width':width,'height':844},service_workers='block');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        c.add_cookies([{'name':'__Host-shike_session','value':users[i][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}])
        p=c.new_page();p.on('dialog',lambda d:d.accept());p.set_default_timeout(15000);p.goto(base);expect(btn(p,'计划历史与收藏')).to_be_enabled();return p
    free=page(1,320);f=wizard(free,1);btn(f,'经济实惠').click();expect(btn(f,'生成七天优化预览')).to_be_disabled()
    screenshot(free,'weekly-expired-free-mobile.png',320,568,btn(f,'经济实惠'))
    btn(f,'基础营养规划').click()
    with free.expect_response(lambda r:r.url==base+'/api/plan') as resp: btn(f,'本地生成并替换当前计划').click()
    assert resp.value.ok and resp.value.request.post_data_json['localOnly'],resp.value.text();btn(free,'查看清单').click();expect(free.locator('.ingredient-row').first).to_be_visible()
    p=page(0,1280);p.evaluate("location.hash='planner'");btn(p,'本地菜谱规划').click();expect(p.get_by_text('已同步',exact=True)).to_be_visible();before=read(p,0,'history')['items'];menu=p.locator('.menu-section');old=menu.text_content()
    f=wizard(p,0);target=btn(f,'生成七天优化预览')
    # An unsupported device is a hard constraint, not a reason to relax safety or replace the draft.
    btn(f,'上一步').click();gear=f.get_by_label('烹饪设备',exact=True);original_gear=gear.input_value();gear.fill('不存在的设备');btn(f,'查看营养目标').click()
    with p.expect_response(lambda r:r.url==url) as infeasible:target.click()
    assert infeasible.value.status==422,infeasible.value.text();expect(f.get_by_role('alert')).to_be_visible();assert menu.text_content()==old
    btn(f,'上一步').click();expect(gear).to_have_value('不存在的设备')
    # Exercise the actual controlled input's delete event before submitting the feasible case.
    gear.focus();gear.press('ControlOrMeta+a');gear.press('Backspace')
    if original_gear: gear.fill(original_gear)
    expect(gear).to_have_value(original_gear);gear.press('Tab');btn(f,'查看营养目标').click()
    btn(f,'均衡多样').click();slider=f.get_by_role('slider',name='菜谱多样性');slider.focus();slider.press('ArrowLeft');expect(slider).to_have_value('99')
    target=btn(f,'生成七天优化预览');expect(target).to_be_enabled()
    # Controlled transport failures exercise error handling only; the successful preview below is from the Worker.
    for intercept in [lambda r:r.abort(),lambda r:r.fulfill(status=200,content_type='application/json',body='{')]:
        p.route(url,intercept,times=1);target.click();expect(f.get_by_role('alert')).to_be_visible();assert menu.text_content()==old
    def preview():
        with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as received:target.click()
        r=received.value
        body=r.request.post_data_json
        assert r.ok,(r.status,r.text(),{key:body[key] for key in ('preferences','fitness','options')})
        assert str(uuid.UUID(body['requestId']))==body['requestId'] and body['preferences']['people']==1 and body['options']['weights']['diversity']==99
        expect(region(p,'优化结果预览')).to_be_visible();return r.json(),body
    result,body=preview();assert menu.text_content()==old and read(p,0,'history')['items']==before
    btn(f,'取消优化').click();expect(region(p,'优化结果预览')).to_have_count(0);assert menu.text_content()==old
    result,body=preview();assert len(result['slots'])==7 and len(result['fitnessPlan']['days'])==7
    preview_region=region(p,'优化结果预览');preview_region.get_by_label('查看规划日期').select_option('6');expect(preview_region).to_contain_text(result['slots'][-1]['recipe']['title'])
    for width,height in [(320,568),(375,812),(390,844),(430,932),(768,1024),(1280,800),(1440,900),(1920,1080)]:
        screenshot(p,'weekly-preview-'+str(width)+'.png',width,height,preview_region.get_by_text('基础规划 VS 高级优化',exact=True))
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as saved: btn(f,'确认并应用餐单').click()
    assert saved.value.ok,saved.value.text();id=saved.value.json()['id'];applied=region(p,'已应用的七天优化报告');expect(applied).to_be_visible();btn(p,'管理菜单').click();expect(p.get_by_label('当前菜单人数')).to_be_disabled();assert snapshot(p,0,id)['weeklyReport']==result['weeklyReport']
    denied=free.request.post(url,headers={'Origin':base,'X-Shike-Expected-Account':users[1][0]},data={**body,'requestId':str(uuid.uuid4())});assert denied.status==403,denied.text()
    btn(p,'查看清单').click();expect(p.locator('.ingredient-row').first).to_be_visible()
    p.get_by_text('Plus · 采购价格快照',exact=True).click();pp=p.locator('details').filter(has=p.get_by_text('Plus · 采购价格快照',exact=True)).first;pp.get_by_role('combobox').first.select_option('CN')
    with p.expect_response(base+'/api/procurement/snapshot') as priced:btn(pp,'确认地区，按清单重新核价').click()
    assert priced.value.ok,priced.value.text();weekly_rows=priced.value.json()['rows'];assert {r['line']['name'] for r in weekly_rows}==set(p.locator('.ingredient-row:not(.done) .ingredient-copy b').all_text_contents())
    p.get_by_text('高级采购 · 库存与方案比较',exact=True).click()
    with p.expect_response(base+'/api/procurement/advanced') as compared:btn(pp,'按当前快照比较方案').click()
    report=compared.value.json();assert compared.value.ok and report['strategies'][0]['plan']['total']==len(weekly_rows) and report['baseline'] is None,report
    p.evaluate("location.hash='plan'");expect(btn(p,'计划历史与收藏')).to_be_enabled()
    assert free.request.get(base+'/api/history?id='+id,headers={'X-Shike-Expected-Account':users[1][0]}).status==404
    # Navigate by hash (no reload) so the active draft is still in memory for an edit.
    if not p.get_by_label('计划开始日期').is_visible(): btn(p,'管理菜单').click()
    day=p.get_by_label('计划开始日期');newday=(date.fromisoformat(body['fitness']['startDate'])+timedelta(days=1)).isoformat()
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as edited:day.fill(newday)
    assert edited.value.ok,edited.value.text();expect(applied).to_have_count(0);assert 'weeklyReport' not in snapshot(p,0,id)
    p.reload();expect(btn(p,'计划历史与收藏')).to_be_enabled();btn(p,'计划历史与收藏').click();dlg=p.get_by_role('dialog',name='计划历史与收藏');row=dlg.get_by_role('listitem').filter(has_text='七天优化菜单').first
    btn(row,'原始版本').click();expect(region(dlg,'历史七天优化报告')).to_be_visible()
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as restored:btn(dlg,'恢复此版本').click()
    assert restored.value.ok,restored.value.text();assert snapshot(p,0,restored.value.json()['id'])['weeklyReport']==result['weeklyReport'];expect(applied).to_be_visible()
    p.evaluate("location.hash='records'");m=p.get_by_role('article',name='午餐',exact=True);btn(m,'按计划食用').click();m.get_by_label('我确认这是本人实际食用的份量',exact=True).check()
    with p.expect_response(lambda r:r.url==base+'/api/diet-logs' and r.request.method=='POST') as logged:btn(m,'保存实际记录').click()
    assert logged.value.ok,logged.value.text()
    # Hold a real response in transit while the user signs out. The old workspace must never apply it.
    q=page(0,390);qf=wizard(q,0);held=[]
    def delay(route):
        res=route.fetch();assert res.ok,res.text();held.append((route,res))
    q.route(url,delay,times=1);btn(qf,'生成七天优化预览').click();expect(q.get_by_text('服务器正在计算，原计划未更改…')).to_be_visible()
    deadline=time.monotonic()+15
    while not held and time.monotonic()<deadline:
        q.wait_for_timeout(50)
    assert held, 'The optimizer must have returned a response before the delayed delivery test'
    btn(q,'账户').click();btn(q,'退出登录').click();expect(btn(q,'计划历史与收藏')).to_have_count(0)
    # Chromium may already have cancelled this request on unmount.
    try: held[0][0].fulfill(response=held[0][1])
    except Exception as exc:
        if not re.search('cancel|abort|invalid interception',str(exc),re.I): raise
    expect(region(q,'优化结果预览')).to_have_count(0);expect(btn(q,'确认并应用餐单')).to_have_count(0)
    browser.close();print('PASS weekly Fit: free basic, Plus preview, no solution, transport failure, cancel, apply, shopping, history versions, scoring invalidation, actual intake and logout')
