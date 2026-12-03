"""CI-only anonymous UI smoke, for an ephemeral loopback Worker seeded with the test fixture."""
import sys
from playwright.sync_api import expect, sync_playwright

port = int(sys.argv[1]); assert 0 < port < 65536
base = f'http://127.0.0.1:{port}'
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--disable-background-networking'])
    ctx = browser.new_context(viewport={'width':375,'height':667}, service_workers='block')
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
    card=directory.get_by_role('article').filter(has_text='CI ONLY TEST MARKET')
    expect(card).to_be_visible()
    expect(card.get_by_role('link',name='步行导航')).to_have_attribute('href',__import__('re').compile(r'^https://www\.google\.com/maps/dir/\?.*travelmode=walking'))
    expect(directory.get_by_text('CI ONLY EXCLUDED RESTAURANT')).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not forbidden,forbidden
    browser.close()
