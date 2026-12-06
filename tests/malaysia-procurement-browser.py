"""Local-only guest procurement acceptance. Run python tests/malaysia-procurement-browser.py -v."""
import os
import re
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('SHIKE_E2E_URL', 'http://127.0.0.1:18764').rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', BASE):
    raise ValueError('Use the loopback development server with the imported local D1.')
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'malaysia-release'
PREMISES = '/api/procurement/premises'
SIZES = [(320,568), (360,800), (375,667), (375,812), (390,844), (414,896), (430,932), (768,1024), (1024,768), (1280,800), (1440,900)]


def button(scope, name):
    return scope.get_by_role('button', name=name, exact=True)


class ProcurementBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pw = cls.enterClassContext(sync_playwright())
        cls.browser = pw.chromium.launch(channel='chrome', args=['--disable-background-networking', '--no-proxy-server'])
        cls.addClassCleanup(cls.browser.close)

    def open(self, fragment='map', failure=None, denied=False):
        ctx = self.browser.new_context(locale='zh-CN', viewport={'width':390,'height':844}, device_scale_factor=1,
            service_workers='block', geolocation={'latitude':3.139,'longitude':101.687},
            permissions=[] if denied else ['geolocation'])
        self.addCleanup(ctx.close)
        self.problems, self.calls, self.permitted = [], [], False
        p = ctx.new_page()
        if denied:
            ctx.new_cdp_session(p).send('Browser.setPermission', {'permission':{'name':'geolocation'}, 'setting':'denied', 'origin':BASE})
        def guard(route):
            req = route.request
            path = urlsplit(req.url).path
            if req.url.startswith(BASE+'/'):
                if path == '/api/config' and failure:
                    return route.fulfill(json={'amap':False,'googleMaps':{'serverConfigured':True,'embedConfigured':False},'deepseek':False,'qwen':False})
                if path == '/api/google-places' and failure and self.permitted:
                    self.calls.append(req.post_data_json)
                    self.permitted = False
                    return route.fulfill(status=failure, json={'error':f'地图服务错误 {failure}。请使用外部地图。'})
                if not path.startswith('/api/') or (req.method=='GET' and path in [PREMISES,'/api/config','/api/auth/session']):
                    return route.continue_()
            self.problems.append(f'blocked {req.method} {req.url}')
            route.abort()
        ctx.route('**/*', guard)
        def websocket(ws):
            if ws.url.startswith(BASE.replace('http:', 'ws:')+'/'):
                ws.connect_to_server()
            else:
                self.problems.append('blocked websocket '+ws.url)
                ws.close()
        ctx.route_web_socket('**/*',websocket)
        p.on('pageerror',lambda err:self.problems.append(str(err)))
        def console(msg):
            if msg.type in ('error','warning'):
                if msg.type=='warning' and msg.text=='Service Worker registration blocked by Playwright': return
                if failure and msg.location['url']==BASE+'/api/google-places' and str(failure) in msg.text: return
                self.problems.append(f'{msg.type}: {msg.text} at {msg.location["url"]}')
        p.on('console',console)
        def response(r):
            if r.status>=400 and not (r.url==BASE+'/api/google-places' and r.status==failure):
                self.problems.append(f'HTTP {r.status} {r.url}')
        p.on('response',response)
        self.addCleanup(lambda problems=self.problems:self.assertFalse(problems,problems))
        p.goto(BASE+'/#'+fragment)
        expect(p.locator('.save-status')).to_have_text('计划保存在此设备',timeout=20000)
        return p

    def test_google_errors(self):
        for status in (403,429):
            with self.subTest(status=status):
                p = self.open(failure=status)
                p.get_by_label('采购地区',exact=True).select_option('MY')
                button(p,'用当前位置').click()
                search = button(p,'搜索')
                expect(search).to_be_enabled()
                self.permitted=True
                search.click()
                expect(p.get_by_role('alert')).to_contain_text(str(status))
                self.assertEqual(len(self.calls),1)
                expect(p.locator('#map-preview a').first).to_have_attribute('href', re.compile(r'^https://www\.google\.com/maps/'))
                expect(p.locator('.my-store').first).to_be_visible()
                self.assertFalse(self.problems,self.problems)
                p.context.close()

    def test_denied_gps(self):
        p=self.open(denied=True)
        p.get_by_label('采购地区',exact=True).select_option('MY')
        button(p,'用当前位置').click()
        dialog=p.get_by_role('dialog')
        expect(dialog.get_by_role('alert')).to_contain_text('定位未授权')
        button(dialog,'关闭位置设置').click()
        expect(p.get_by_label('采购地区',exact=True)).to_have_value('MY')
        expect(p.locator('.my-store').first).to_be_visible()

    def test_countries_and_no_key(self):
        p=self.open()
        country=p.get_by_label('采购地区',exact=True)
        for code,provider in [('CN','高德'),('SG','Google'),('MY','Google')]:
            country.select_option(code)
            expect(p.locator('#map-location-note')).to_contain_text(provider)
            if code!='CN':
                link=p.get_by_role('link',name='在Google Maps搜索',exact=True)
                expect(link).to_be_visible()
                query=parse_qs(urlsplit(link.get_attribute('href')).query)['query'][0]
                self.assertIn({'SG':'新加坡','MY':'马来西亚'}[code],query)
            expect(p.locator('iframe')).to_have_count(0)
            expect(p.locator('.my-directory')).to_have_count(int(code=='MY'))

    def test_brand_shortcuts_without_directory_or_location(self):
        for entry in ('country', 'shortcut'):
            with self.subTest(entry=entry):
                p=self.open(denied=True)
                p.route('**/api/procurement/premises?**',lambda route:route.fulfill(json={
                    'stores': [], 'nextCursor': None, 'updatedAt': None, 'status': 'not-imported',
                }))
                if entry=='country':
                    p.get_by_label('采购地区',exact=True).select_option('MY')
                else:
                    button(p,'在马来西亚采购').click()
                expect(p.get_by_role('heading',name='马来西亚采购',exact=True)).to_be_focused()
                root=p.get_by_role('region',name='马来西亚采购',exact=True)
                brands=root.get_by_role('group',name='品牌筛选')
                for name in (r"^Lotus.s$",r"^Econsave$",r"^99 Speedmart$",r"^MYDIN$",r"^AEON$"):
                    expect(brands.get_by_role('button',name=re.compile(name,re.I))).to_be_visible()
                assert root.get_by_role('group',name='采购分类').get_by_role('button').count()>0
                expect(root.get_by_text('PriceCatcher 门店数据尚未导入。',exact=False)).to_be_visible()
                expect(root.get_by_role('link',name='在 Google Maps 搜索该地区')).to_be_visible()
                self.assertEqual(self.calls,[])
                self.assertFalse(self.problems,self.problems)

    def malaysia(self,p):
        p.get_by_label('采购地区',exact=True).select_option('MY')
        root=p.get_by_role('region',name='马来西亚采购',exact=True)
        expect(root.locator('.my-store').first).to_be_visible()
        return root

    def change(self,p,action,**params):
        def matches(r):
            if not r.url.startswith(BASE+PREMISES+'?'): return False
            actual={k:v[0] for k,v in parse_qs(urlsplit(r.url).query).items() if k not in ('limit','country')}
            return actual==params
        with p.expect_response(matches,timeout=8000) as pending: action()
        r=pending.value
        self.assertEqual(r.status,200,r.text())
        data=r.json()
        self.assertEqual(data['status'],'ok')
        self.assertTrue(data['updatedAt'])
        return data['stores']

    def check_card(self,root,store):
        card=root.get_by_role('article').filter(has=root.page.get_by_role('heading',name=store['name'],exact=True)).first
        expect(card).to_contain_text(str(store['sourcePremiseCode']))
        expect(card).to_contain_text(store['address'])
        for label,mode in [('查看地图',None),('步行导航','walking'),('驾车导航','driving')]:
            link=card.get_by_role('link',name=label,exact=True)
            url=urlsplit(link.get_attribute('href'))
            self.assertEqual((url.scheme,url.hostname,url.path),('https','www.google.com','/maps/dir/' if mode else '/maps/search/'))
            q=parse_qs(url.query)
            destination=q['destination' if mode else 'query'][0]
            for part in [store['name'],store['address'],store['district'],store['state'],'Malaysia']:
                self.assertIn(part,destination)
            if mode: self.assertEqual(q['travelmode'],[mode])
            expect(link).to_have_attribute('rel','noopener noreferrer')
        return card

    def test_real_directory(self):
        p=self.open()
        root=self.malaysia(p)
        settings=root.locator('summary')
        settings.click()
        state=root.get_by_label('州属',exact=True); district=root.get_by_label('行政区',exact=True)
        self.change(p,lambda:state.select_option(label='Selangor'),state='Selangor')
        rows=self.change(p,lambda:district.select_option(label='Sepang'),state='Selangor',district='Sepang')
        self.assertTrue(rows)
        self.check_card(root,rows[0]);settings.click()
        lotus=root.get_by_role('group',name='品牌筛选').get_by_role('button',name=re.compile('Lotus',re.I))
        rows=self.change(p,lotus.click,state='Selangor',district='Sepang',brand='lotuss-my')
        # Zero is a genuine result in this snapshot. Never synthesize a Sepang Lotus branch.
        if rows: self.check_card(root,rows[0])
        else: expect(root.get_by_role('status')).to_contain_text('没有找到匹配的门店')
        settings.click()
        rows=self.change(p,lambda:district.select_option(''),state='Selangor',brand='lotuss-my')
        self.assertTrue(rows);self.assertEqual(rows[0]['brandId'],'lotuss-my')
        settings.click();card=self.check_card(root,rows[0])
        OUT.mkdir(exist_ok=True)
        for width,height in SIZES:
            p.set_viewport_size({'width':width,'height':height})
            self.assertTrue(p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width)
            bounds=root.locator('input:visible,button:visible,a:visible').evaluate_all('(els)=>els.map(e=>[e.getBoundingClientRect().left,e.getBoundingClientRect().right])')
            self.assertTrue(all(-1<=l<r<=width+1 for l,r in bounds),(width,bounds))
            if width in (390,1440):
                root.evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
                expect(root.locator('summary')).to_be_in_viewport()
                p.screenshot(path=str(OUT/f'directory-{width}.png'),animations='disabled')
                if width==390:
                    card.evaluate("e=>e.parentElement.parentElement.scrollIntoView({block:'start',behavior:'instant'})")
                    expect(card.get_by_role('heading')).to_be_in_viewport()
                    p.screenshot(path=str(OUT/'store-card-390.png'),animations='disabled')

    def test_pasar_basah(self):
        p=self.open();root=self.malaysia(p)
        root.get_by_role('searchbox').fill('Pasar Basah')
        wet=root.get_by_role('group',name='本地搜索建议').get_by_role('button',name=re.compile('Pasar Basah',re.I))
        with p.expect_response(lambda r:r.url.startswith(BASE+PREMISES+'?') and 'category=' in r.url) as pending: wet.click()
        r=pending.value;self.assertEqual(r.status,200,r.text());stores=r.json()['stores']
        self.assertTrue(stores);self.assertTrue(all(s['category'] in ('wet_market','wet-market') for s in stores))
        self.check_card(root,stores[0]);expect(button(root,'生鲜市场')).to_have_attribute('aria-pressed','true')

    def test_list_preselection(self):
        p=self.open();self.malaysia(p)
        p.get_by_role('button',name=re.compile(r'^\d+ 项待买$')).click()
        pending=p.locator('.ingredient-row input:not(:checked)')
        for _ in range(pending.count()): pending.first.click()
        expect(pending).to_have_count(0)
        button(p,'添加食材').click();p.get_by_label('食材',exact=True).fill('菠菜');button(p,'添加').click()
        button(p,'查找适合的采购门店').click()
        expect(button(p,'生鲜市场')).to_have_attribute('aria-pressed','true')
        expect(p.locator('.my-store').first).to_be_visible()


if __name__=='__main__':
    unittest.main()
