"""Built local Site + disposable D1. No live map, AI, or pricing services."""
import json, os, pathlib, re
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright, expect
base,users=json.loads(os.environ['SHIKE_RELEASE_FIXTURE']); assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base)
art=pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS']); url=base+'/api/procurement/snapshot'
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    for i in (1,0):
        ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block');ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        ctx.add_cookies([dict(name='__Host-shike_session',value=users[i][1],domain='127.0.0.1',path='/',secure=True,httpOnly=True,sameSite='Strict')])
        p=ctx.new_page();p.goto(base);p.set_default_timeout(20000)
        if i==1:
            res=ctx.request.post(url,headers={'Origin':base,'x-shike-expected-account':users[i][0]},data={'tier':'plus'});assert res.status==403,res.text();ctx.close();continue
        expect(p.get_by_role('button',name='计划历史与收藏',exact=True)).to_be_enabled()
        p.get_by_role('button',name='本地菜谱规划',exact=True).click()
        expect(p.get_by_text('已同步',exact=True)).to_be_visible()
        p.get_by_role('button',name='查看清单',exact=True).click()
        expect(p.locator('.ingredient-row input:not(:checked)').first).to_be_visible()
        p.get_by_text('Plus · 采购价格快照',exact=True).click(); panel=p.locator('details').filter(has=p.get_by_text('Plus · 采购价格快照',exact=True)).first
        panel.get_by_role('combobox').first.select_option('CN')
        with p.expect_response(url) as res:p.get_by_role('button',name='确认地区，按清单重新核价').click()
        data=res.value.json();assert res.value.ok and data['coverage']['total']>0 and data['knownSubtotalMinor'] is None,data
        ix=next(i for i,r in enumerate(data['rows']) if r['line']['unit'] in ('g','克','kg','千克'))
        result=p.get_by_role('region',name='价格快照结果'); row=result.locator(':scope > details').nth(ix+1);row.locator('summary').click()
        row.get_by_label('金额（CNY）').fill('6.50');row.get_by_label('每份规格').fill('500g');row.get_by_label('采价日期').fill(datetime.now(timezone(timedelta(hours=8))).date().isoformat())
        with p.expect_response(url) as res:row.get_by_role('button',name='使用参考价',exact=True).click()
        data=res.value.json();assert data['coverage']['priced']==1 and data['knownSubtotalMinor']>=650,data
        expect(row.get_by_text('用户参考价',exact=False).first).to_be_visible()
        for w,h in [(390,844),(1280,900)]:
            p.set_viewport_size({'width':w,'height':h});row.locator('summary').scroll_into_view_if_needed();assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');p.screenshot(path=str(art/f'prices-manual-fixture-{w}.png'))
        (art/'snapshot-manual-fixture.json').write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf8');ctx.close()
    browser.close()
