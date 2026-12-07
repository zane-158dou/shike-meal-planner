"""Built local Site + disposable D1. No live map, AI, or pricing services."""
import json, os, pathlib, re, time
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright, expect
base,users=json.loads(os.environ['SHIKE_RELEASE_FIXTURE']); assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base)
art=pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS']); url=base+'/api/procurement/snapshot'
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    for i in (1,0):
        ctx=browser.new_context(locale='zh-CN',viewport={'width':390,'height':844},service_workers='block');ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        ctx.add_cookies([dict(name='__Host-shike_session',value=users[i][1],domain='127.0.0.1',path='/',secure=True,httpOnly=True,sameSite='Strict')])
        p=ctx.new_page();p.goto(base);p.set_default_timeout(20000)
        if i==1:
            for endpoint in [url,base+'/api/procurement/advanced']:
                # The isolated Wrangler watcher can reload immediately after startup.
                # These requests only exercise the Free authorization guard.
                for attempt in range(3):
                    res=ctx.request.post(endpoint,headers={'Origin':base,'x-shike-expected-account':users[i][0]},data={'tier':'plus'})
                    if res.status!=503 or not res.text().startswith('Your worker restarted mid-request') or attempt==2:
                        break
                    time.sleep(.3)
                assert res.status==403,res.text()
            ctx.close();continue
        expect(p.get_by_role('button',name='计划历史与收藏',exact=True)).to_be_enabled()
        p.evaluate("location.hash='planner'")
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
        (art/'snapshot-manual-fixture.json').write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf8')
        p.get_by_text('高级采购 · 库存与方案比较',exact=True).click();p.get_by_label('库存食材').select_option(str(ix));p.get_by_label('盘点原量').fill('100');p.get_by_label('库存单位').fill('g');p.get_by_label('盘点后已用量').fill('10');p.get_by_label('预计损耗 %').fill('10');p.get_by_role('button',name='确认这批库存').click()
        advanced=base+'/api/procurement/advanced';p.get_by_label('周采购预算').fill('1000')
        with p.expect_response(advanced) as res:p.get_by_role('button',name='按当前快照比较方案').click()
        out=res.value.json();assert res.value.ok,out;args=res.value.request.post_data_json
        v=out['strategies'][0]['plan'];item=v['rows'][ix];assert item['loss']==9 and item['used']==min(81,item['gross']) and v['budget']=='缺价，无法判断' and not v['stores'],v
        headers={'Origin':base,'x-shike-expected-account':users[0][0]};assert ctx.request.post(advanced,headers=headers,data={**args,'id':'f'*64}).status==409
        assert ctx.request.post(advanced,headers={**headers,'x-shike-expected-account':users[1][0]},data=args).status==401
        section=p.get_by_role('region',name='高级采购结果');expect(section).to_be_visible();section.locator('details').nth(ix).locator('summary').click()
        for w,h in [(390,844),(1280,900)]:
            p.set_viewport_size({'width':w,'height':h});section.scroll_into_view_if_needed();assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');p.screenshot(path=str(art/f'advanced-basket-{w}.png'))
        # Only these two user-added rows remain to buy. Exercise a real two-step substitution, not client mocks.
        for _ in range(p.locator('.ingredient-row input:not(:checked)').count()):p.locator('.ingredient-row input:not(:checked)').first.click()
        for name,quantity in [('西兰花','500'),('胡萝卜','50')]:
            p.get_by_role('button',name='添加食材',exact=True).click();form=p.locator('.add-item-form');form.get_by_label('食材').fill(name);form.get_by_label('数量').fill(quantity);form.get_by_label('单位').fill('g');form.get_by_role('button',name='添加',exact=True).click()
        p.get_by_text('Plus · 采购价格快照',exact=True).click();panel.get_by_role('combobox').first.select_option('CN')
        with p.expect_response(url):p.get_by_role('button',name='确认地区，按清单重新核价').click()
        for j,price in enumerate(['12.00','1.00']):
            row=result.locator(':scope > details').nth(j+1);row.locator('summary').click();form=row.locator('form').last;form.get_by_label('金额（CNY）').fill(price);form.get_by_label('每份规格').fill('500g');form.get_by_label('采价日期').fill(datetime.now(timezone(timedelta(hours=8))).date().isoformat());form.get_by_label('可食率').fill('100')
            with p.expect_response(url) as res:form.get_by_role('button',name='使用参考价').click()
            assert res.value.ok,res.value.text();expect(row.get_by_text('用户参考价',exact=False).first).to_be_visible()
        p.get_by_text('高级采购 · 库存与方案比较',exact=True).click();p.get_by_label('确认所有用餐者无限制').select_option('0')
        with p.expect_response(advanced) as res:p.get_by_role('button',name='按当前快照比较方案').click()
        proposed=res.value.json();assert proposed['proposal']['after']==100 and not proposed['applied'],proposed
        with p.expect_response(advanced) as res:p.get_by_role('button',name='确认替换，仅应用本次采购').click()
        assert res.value.json()['applied'];expect(p.get_by_text('已应用至本次模拟',exact=True)).to_be_visible()
        assert p.locator('.ingredient-row input:not(:checked)').count()==2
        ctx.close()
    browser.close()
