"""Anonymous UI smoke on a loopback production build with an empty or fixture D1."""
import sys
from playwright.sync_api import expect, sync_playwright

port = int(sys.argv[1]); assert 0 < port < 65536
static = '--static' in sys.argv[2:]
base = f'http://127.0.0.1:{port}'
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--disable-background-networking'])
    ctx = browser.new_context(locale='zh-CN', viewport={'width':375,'height':667}, service_workers='block')
    forbidden = []
    def only_local(route):
        req = route.request
        if req.url.startswith(base + '/') and req.method == 'GET':
            route.continue_()
        else:
            forbidden.append((req.method,req.url)); route.abort()
    ctx.route('**/*', only_local)
    page=ctx.new_page(); page.goto(base+'/#map')
    page.get_by_label('采购地区',exact=True).select_option('MY')
    directory=page.get_by_role('region',name='马来西亚采购',exact=True)
    directory.locator('summary').click()
    directory.get_by_label('州属',exact=True).select_option('Selangor')
    directory.get_by_label('行政区',exact=True).select_option('Sepang')
    endpoint=base+'/api/procurement/premises?country=MY&state=Selangor&district=Sepang'
    if static:
        endpoint+='&q=Kota+Warisan'
        directory.get_by_role('searchbox',name='门店名称或地址').fill('Kota Warisan')
        directory.get_by_role('button',name='搜索本地门店').click()
    response=page.request.get(endpoint)
    assert response.ok,response.text()
    result=response.json()
    assert result['dataSource']==('static' if static else 'd1')
    if static:
        assert result['stores'] and all('CI ONLY' not in item['name'] for item in result['stores'])
        store=result['stores'][0]
        card=directory.get_by_role('article').filter(has=page.get_by_role('heading',name=store['name'],exact=True)).first
        expect(card).to_contain_text(store['address'])
    else:
        card=directory.get_by_role('article').filter(has_text='CI ONLY TEST MARKET')
    expect(card).to_be_visible()
    expect(card.get_by_role('link',name='步行导航')).to_have_attribute('href',__import__('re').compile(r'^https://www\.google\.com/maps/dir/\?.*travelmode=walking'))
    expect(directory.get_by_text('CI ONLY EXCLUDED RESTAURANT')).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not forbidden,forbidden
    browser.close()
