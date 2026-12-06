"""Loopback-only Task 2 acceptance: real Worker, cookie auth and disposable D1. Needs a fresh Free user."""
import json, os, pathlib, re, uuid
from datetime import date, timedelta
from playwright.sync_api import sync_playwright, expect

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base)
account, token = users[-1]
out = pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
def btn(el, name): return el.get_by_role('button', name=name, exact=True)

with sync_playwright() as pl:
    browser = pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None, args=['--disable-background-networking','--no-proxy-server'])
    ctx=browser.new_context(locale='zh-CN', viewport={'width':1280,'height':900},service_workers='block')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    ctx.add_cookies([dict(name='__Host-shike_session',value=token,domain='127.0.0.1',path='/',secure=True,httpOnly=True,sameSite='Strict')])
    p=ctx.new_page();p.set_default_timeout(12000);p.goto(base)
    headers={'X-Shike-Expected-Account':account,'Origin':base}
    def api(path, body=None):
        r=(p.request.post(base+'/api/'+path,headers=headers,data=body) if body else p.request.get(base+'/api/'+path,headers=headers))
        assert r.ok,(r.status,r.text());return r.json()
    def history():
        if not btn(p,'计划历史与收藏').is_visible():
            p.evaluate("location.hash='mine'")
        btn(p,'计划历史与收藏').click();return p.get_by_role('dialog',name='计划历史与收藏')
    def save_click(scope,name):
        with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST' and r.request.post_data_json['action']=='save') as pending:btn(scope,name).click()
        assert pending.value.ok,pending.value.text();return pending.value.json()['id']
    expect(btn(p,'计划历史与收藏')).to_be_enabled()
    p.evaluate("location.hash='planner'");btn(p,'本地菜谱规划').click();expect(p.get_by_text('已同步',exact=True)).to_be_visible()
    row=api('history')['items'][0];source=row['id'];original=api('history?id='+source+'&version=1');s=original['snapshot']
    api('history',dict(action='favorite',id=str(uuid.uuid4()),title='回归收藏',kind='combo',payload={'slots':s['slots']}))
    # Seed a real second version with a checked item and two incompatible specifications.
    extras=[dict(id='custom-reg-'+str(i),name='回归米',quantity=q,unit=u,category='主食杂粮',recipes=['手动添加']) for i,(q,u) in enumerate([(1,'kg'),(100,'g'),(1,'袋')])]
    keep=[s['shopping'][0]['id'],'custom-reg-1'];api('history',dict(action='save',id=source,title='回归菜单',expectedVersion=1,snapshot={**s,'extras':extras,'checked':keep}))
    latest=api('history?id='+source);assert latest['version']==2
    # Create an actual past log, not an empty-table assertion.
    p.evaluate("location.hash='records'");day=p.get_by_label('记录日期');past=(date.fromisoformat(day.input_value())-timedelta(days=4)).isoformat();day.fill(past)
    m=p.get_by_role('article',name='早餐',exact=True);btn(m,'手动记录餐食').click();m.get_by_label('餐食名称').fill('回归实际早餐');m.get_by_label('我确认这是本人实际食用的份量',exact=True).check()
    with p.expect_response(lambda r:r.url==base+'/api/diet-logs' and r.request.method=='POST') as logged:btn(m,'保存实际记录').click()
    assert logged.value.ok;log=api('diet-logs?date='+past)['records'];assert log
    calls=[];p.on('request',lambda r:calls.append(r.url) if r.method=='POST' else None)
    dlg=history();card=dlg.get_by_role('listitem').filter(has=dlg.page.get_by_text('回归菜单',exact=True)).first
    for width in [320,375,390,430,1280]:
        p.set_viewport_size({'width':width,'height':844});buttons=[btn(card,n) for n in ['重新使用此菜单','导入采购清单']]
        buttons[0].scroll_into_view_if_needed()
        for b in buttons:
            expect(b).to_be_visible();box=b.bounding_box();assert box and box['x']>=0 and box['x']+box['width']<=width+1
        assert dlg.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1') and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        p.screenshot(path=str(out/f'p0-history-after-{width}.png'))
        btn(card,'导入采购清单').click();expect(dlg.get_by_text(re.compile(r'回归米.*1.1 kg'))).to_be_visible();expect(dlg.get_by_text(re.compile(r'回归米.*1袋'))).to_be_visible()
        assert dlg.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');btn(dlg,'确认导入').scroll_into_view_if_needed();p.screenshot(path=str(out/f'p0-import-after-{width}.png'));btn(dlg,'返回列表').click()
    # A pre-aggregation snapshot: only the 100 g source row was bought, not its compatible 1 kg sibling.
    btn(card,'重新使用此菜单').click();mixed=save_click(dlg,'确认复用');assert api('history?id='+mixed)['snapshot']['checked']==keep
    btn(p,'查看清单').click()
    rice=p.locator('.ingredient-row').filter(has_text='回归米')
    expect(rice).to_have_count(2)
    expect(rice.filter(has_text='1袋').get_by_role('checkbox')).not_to_be_checked()
    cb=rice.filter(has_text='1 kg').get_by_role('checkbox')
    expect(cb).not_to_be_checked()
    btn(p,'已买').click()
    expect(rice).to_have_count(1)
    expect(rice.filter(has_text='100 g').get_by_role('checkbox')).to_be_checked()
    btn(p,'待买').click()
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as merged:cb.click()
    assert merged.value.ok
    assert set(api('history?id='+mixed)['snapshot']['checked'])==set(keep+['custom-reg-0'])
    expect(rice).to_have_count(1)
    expect(rice).to_contain_text('1袋')
    btn(p,'已买').click()
    expect(rice).to_have_count(1)
    expect(rice.filter(has_text='1.1 kg').get_by_role('checkbox')).to_be_checked()
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST') as removed:btn(rice.filter(has_text='1.1 kg'),'删除自定义食材回归米').click()
    assert removed.value.ok;rest=api('history?id='+mixed)['snapshot'];assert rest['checked']==keep[:1] and [i['id'] for i in rest['extras']]==['custom-reg-2'];dlg=history()
    btn(card,'原始版本').click();d=dlg.get_by_label('复用起始日期');shifted=(date.fromisoformat(s['startDate'])+timedelta(days=2)).isoformat();d.fill(shifted)
    dlg.get_by_label('重置采购勾选状态').check();target=save_click(dlg,'恢复此版本');expect(dlg).to_have_count(0)
    before=api('history?id='+target)['snapshot'];assert before['startDate']==shifted and before['slots']==s['slots'] and not before['extras'] and not before['checked']
    dlg=history();btn(card,'导入采购清单').click();b=btn(dlg,'确认导入')
    with p.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST' and r.request.post_data_json['action']=='save') as changed:b.evaluate('e=>{e.click();e.click()}')
    assert changed.value.ok;expect(dlg).to_have_count(0);expect(p).to_have_url(re.compile('#shopping$'))
    after=api('history?id='+target)['snapshot'];assert {k:before.get(k) for k in ['slots','preferences','startDate','reports','fitnessPlan']}=={k:after.get(k) for k in ['slots','preferences','startDate','reports','fitnessPlan']}
    assert sorted((i['quantity'],i['unit']) for i in after['extras'] if i['name']=='回归米')==[(1,'袋'),(1100,'g')]
    dlg=history();btn(card,'导入采购清单').click();expect(btn(dlg,'确认导入')).to_be_disabled();btn(dlg,'返回列表').click()
    btn(card,'重新使用此菜单').click();dlg.get_by_label('保留历史额外食材').uncheck();dlg.get_by_label('重置采购勾选状态').check();new=save_click(dlg,'确认复用');restored=api('history?id='+new)['snapshot'];assert not restored['extras'] and not restored['checked']
    dlg=history();btn(dlg,'账户收藏').click();favorite_card=dlg.get_by_role('listitem').filter(has=p.get_by_text('回归收藏',exact=True));btn(favorite_card,'重新使用此菜单').click();fav=save_click(dlg,'确认复用');assert api('history?id='+fav)['snapshot']['slots']==s['slots']
    # Exercise a real compare-and-swap rejection: the other device renamed this active plan.
    version=api('history?id='+fav)['version'];api('history',dict(action='rename',id=fav,expectedVersion=version,title='另一设备的修改'))
    dlg=history();btn(dlg,'账户收藏').click();btn(favorite_card,'导入采购清单').click();btn(dlg,'确认导入').click();expect(dlg.get_by_role('alert')).to_contain_text('版本冲突');assert not api('history?id='+fav)['snapshot']['extras'];btn(dlg,'关闭').click()
    p.evaluate("location.hash='planner'")
    p.get_by_role('button',name=re.compile('^用餐偏好')).click();term=s['slots'][0]['recipe']['ingredients'][0]['name'];p.get_by_label('排除食材（选填）').fill(term);btn(p,'关闭用餐偏好').click()
    dlg=history();btn(card,'重新使用此菜单').click();expect(dlg.get_by_role('alert')).to_contain_text(term);expect(btn(dlg,'确认复用')).to_be_disabled();btn(dlg,'关闭').click()
    assert api('history?id='+source)==latest and api('history?id='+source+'&version=1')==original and api('diet-logs?date='+past)['records']==log
    assert not [u for u in calls if re.search(r'/api/(?:ai|plan|diet-logs|fitness)',u)],calls
    browser.close();print('PASS P0 history: versions, favorites, quantities, idempotence, original and actual logs, no AI, 5 viewports',flush=True)
