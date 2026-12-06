"""Loopback built Worker and disposable D1 only. No external network or model calls."""
import json, os, pathlib, re, uuid, time
from datetime import date, timedelta
from playwright.sync_api import expect, sync_playwright
base, users=json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base) and len(users)==2
out=pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
with sync_playwright() as pl:
    browser=pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    ctx=browser.new_context(viewport={'width':320,'height':844},timezone_id='Asia/Tokyo',service_workers='block')
    ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    def switch(i):
        ctx.add_cookies([{'name':'__Host-shike_session','value':users[i][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}])
    switch(0);p=ctx.new_page();p.goto(base);expect(p.get_by_role('button',name='计划历史与收藏')).to_be_enabled()
    region=p.get_by_role('region',name='饮食洞察',exact=True);entry=region.get_by_role('button',name='饮食洞察 · SHIKE Insights');entry.click()
    expect(region).to_contain_text('这段时间尚未打卡');today=region.get_by_label('截至日期').input_value();past=(date.fromisoformat(today)-timedelta(days=1)).isoformat()
    h={'Origin':base,'X-Shike-Expected-Account':users[0][0],'X-Shike-Time-Zone':'Asia/Tokyo'}
    fitness=dict(age=35,heightCm=165,weightKg=60,sex='female',activity='active',goal='maintain',trainingDays=[],trainingCalories=0,startDate=past,periodSupport=False,confirmed=True)
    api=base+'/api/diet-insights';assert ctx.request.get(api).status==401
    assert ctx.request.get(api,headers={**h,'X-Shike-Expected-Account':users[1][0]}).status==401
    assert ctx.request.get(api,headers={**h,'Origin':'https://foreign.invalid'}).status==403
    for query in ['?end=2023-02-29','?account='+users[1][0],'?start=2020-01-01&end=2020-04-01']:
        res=ctx.request.get(api+query,headers=h);assert res.status==400 and 'no-store' in res.headers['cache-control']
    assert 'no-store' in ctx.request.get(api,headers=h).headers['cache-control']
    resp=ctx.request.put(base+'/api/profile',data={'fitness':fitness},headers=h);assert resp.ok,resp.text()
    for d,meal in [(today,'早餐'),(today,'午餐'),(today,'晚餐'),(past,'早餐')]:
        skipped=meal=='晚餐';payload=dict(title='合成餐',status='skipped' if skipped else 'consumed',source='manual',ingredients=[] if skipped else [dict(name='合成标签',quantity=100,unit='g',category='主食杂粮',labelPer100g=dict(kcal=220,protein=10,carbs=30,fat=6))]);resp=ctx.request.post(base+'/api/diet-logs',headers=h,data=dict(action='save',id=str(uuid.uuid4()),date=d,meal=meal,timezoneOffsetMinutes=-540,expectedVersion=0,payload=payload));assert resp.ok,resp.text()
    region.get_by_role('button',name='刷新洞察').click();expect(region).to_contain_text('打卡 2/7 天 · 有历史目标 1 天 · 可比较 1 天');region.locator('summary').filter(has_text=date.fromisoformat(today).strftime('%m-%d')).first.click();expect(region.get_by_role('table')).to_be_visible()
    region.get_by_role('button',name='本人体重记录').click();region.get_by_label('体重',exact=True).fill('71');region.get_by_label('备注（可选）').fill('PRIVATE-WEIGHT');region.get_by_role('button',name='保存本人测量').click();expect(region).to_contain_text('71 kg')
    oldest=(date.fromisoformat(today)-timedelta(days=89)).isoformat();resp=ctx.request.post(base+'/api/diet-logs',headers=h,data=dict(action='save',id=str(uuid.uuid4()),date=oldest,meal='早餐',expectedVersion=0,payload={'title':'oldest fixture','status':'consumed','source':'manual','ingredients':[]}));assert resp.ok,resp.text()
    before=time.perf_counter();region.get_by_role('button',name='90 天',exact=True).click();expect(region).to_contain_text('打卡 3/90 天');print('90-day loopback button-to-visible ms:',round((time.perf_counter()-before)*1000));region.locator('summary').filter(has_text='分享与本机导出预览').click();expect(region.get_by_role('button',name='HTML',exact=True)).to_be_disabled();region.get_by_label('我同意导出或分享以上预览').check()
    expect(region.get_by_role('button',name='基于本周期记录生成下周规划')).to_have_count(0)
    assert ctx.request.get(base+'/api/next-cycle?days=90',headers=h).status==400
    region.get_by_text('分享与本机导出预览',exact=True).locator('..').screenshot(path=str(out/'advanced-90-day-redacted-preview.png'))
    with p.expect_download() as dl: region.get_by_role('button',name='HTML',exact=True).click()
    exported=pathlib.Path(dl.value.path()).read_text(encoding='utf8');assert 'PRIVATE-WEIGHT' not in exported and users[0][0] not in exported and today not in exported and '已知热量' not in exported
    region.get_by_role('button',name='7 天',exact=True).click();expect(region).to_contain_text('打卡 2/7 天');region.get_by_role('button',name='本人体重记录').click()
    for width in [320,375,390,430,1366]:
        p.set_viewport_size({'width':width,'height':844});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        region.screenshot(path=str(out/f'insights-plus-{width}.png'))
    region.get_by_role('button',name='30 天').click();expect(region).to_contain_text('打卡 2/30 天');region.get_by_label('趋势指标').select_option('protein');expect(region).to_contain_text('蛋白质 · 每日趋势')
    p.route('**/api/diet-insights?*',lambda r:r.abort(),times=1);region.get_by_role('button',name='刷新洞察').click();expect(region).to_contain_text('暂时无法读取');region.get_by_role('button',name='刷新洞察').click();expect(region).to_contain_text('打卡 2/30 天')
    switch(1);p.evaluate("new BroadcastChannel('shike:session-changed').postMessage('changed')");p.evaluate("window.dispatchEvent(new Event('focus'))");expect(entry).to_have_attribute('aria-expanded','false');entry.click();expect(region).to_contain_text('原始打卡与导出仍可使用');expect(region.get_by_role('table')).to_have_count(0)
    p.set_viewport_size({'width':390,'height':844});region.screenshot(path=str(out/'insights-free-switch.png'));assert ctx.request.get(base+'/api/diet-logs?date='+today,headers={'X-Shike-Expected-Account':users[1][0]}).json()=={'records':[]}
    assert ctx.request.get(base+'/api/weight-records?zone=Asia%2FTokyo&end='+today,headers={'X-Shike-Expected-Account':users[1][0]}).json()=={'records':[]}
    browser.close();print('PASS real Worker: 7/30/90, oldest boundary, weight entry, redacted download, mobile/desktop, retry, account switch and Free isolation')
