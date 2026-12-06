"""Deterministic UI states on the local release Worker. Mock catalogue transport, not production verification."""
import json, os, re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect

base, _ = json.loads(os.environ['SHIKE_RELEASE_FIXTURE']); assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base)
out=Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
with sync_playwright() as pw:
    b=pw.chromium.launch(channel=os.environ.get('SHIKE_BROWSER_CHANNEL') or None)
    ctx=b.new_context(locale='zh-CN', viewport={'width':390,'height':844},service_workers='block');p=ctx.new_page()
    quoted=[]; failing=[False]
    def route(r):
        u=urlsplit(r.request.url)
        if not r.request.url.startswith(base+'/'): return r.abort()
        if '/api/procurement/catalogue/' not in u.path: return r.continue_()
        if failing[0]: return r.fulfill(status=503,json={'error':'DATA_TEMPORARILY_UNAVAILABLE'})
        data=dict(rows=[],page=1,nextPage=None,version='fixture',latestCollectedOn='2026-12-04')
        if u.path.endswith('/items') and parse_qs(u.query).get('q')!=['橄榄油']:
            data['rows']=[dict(item_code=1605,name='GARAM HALUS BIASA (PELBAGAI JENAMA)',unit='+-350g')]
        elif u.path.endswith(('/prices','/compare')):
            quoted.append(parse_qs(u.query)); data.update(emptyReason='stale',lastLocalCollectedOn='2026-10-01')
        r.fulfill(json=data)
    ctx.route('**/*',route);p.goto(base+'/#map');p.get_by_label('采购地区',exact=True).select_option('MY')
    d=p.get_by_role('region',name='马来西亚采购',exact=True);d.get_by_role('button',name='查食材',exact=True).click()
    search=d.get_by_role('searchbox',name='食材名称'); submit=d.get_by_role('button',name='搜索食材');std=d.get_by_role('region',name='标准食材')
    search.fill('食鹽');submit.click();expect(std).to_contain_text('标准食材：盐');expect(std).to_contain_text('garam');d.get_by_label('报价地区').select_option('Sepang');d.get_by_role('button',name=re.compile('#1605')).click();expect(d.get_by_text(re.compile('当地报价已过期'))).to_be_visible();assert len(quoted)==1 and quoted[0]['area']==['Sepang']
    std.scroll_into_view_if_needed();p.screenshot(path=str(out/'p0-search-after-390.png'));d.get_by_role('button',name='放宽至最近 62 天').click();p.wait_for_function("()=>document.querySelector('select option[value=\"62\"]:checked')!==null");expect(d.get_by_text(re.compile('当地报价已过期'))).to_be_visible();assert quoted[-1]['max_age_days']==['62'] and quoted[-1]['area']==['Sepang']
    search.fill('橄榄油');submit.click();expect(d.get_by_text(re.compile('未找到商品。'))).to_be_visible();expect(std.get_by_role('link',name='查附近商超')).to_have_attribute('href',re.compile('google.com/maps'))
    failing[0]=True;search.fill('salt');submit.click();expect(d.get_by_role('alert')).to_contain_text('暂时无法访问');std.get_by_role('button',name='加入采购清单').click();form=p.locator('.add-item-form');expect(form.get_by_label('食材',exact=True)).to_have_value('盐');form.get_by_label('数量').fill('2');form.get_by_label('单位').fill('包');form.get_by_role('button',name='添加',exact=True).click();expect(p.locator('.ingredient-row').filter(has_text='盐').filter(has_text=re.compile(r'2\s*包')).first).to_be_visible()
    b.close();print('PASS local procurement UI: traditional salt, dated expiry, explicit scope change, no spec, outage and shopping form')
