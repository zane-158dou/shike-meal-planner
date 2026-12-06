"""Browser regressions against a running local Shike Worker."""

import json
import os
import re
import unittest
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright


BASE_URL = os.environ.get("SHIKE_E2E_URL", "http://127.0.0.1:8787").rstrip("/")
STORAGE_KEY = "shike.workspace.v1"
LEGACY_RECIPE = {
    "id": "mealie-family-tomato",
    "title": "外婆的番茄晚餐",
    "description": "从 Mealie 导入的个人菜谱。",
    "servings": 2,
    "minutes": 20,
    "tags": ["家常", "已导入"],
    "ingredients": [
        {"name": "番茄", "quantity": 0.5, "unit": "kg", "category": "蔬菜水果"},
        *[
            {"name": f"配料{index}", "quantity": 1, "unit": "g", "category": "调味配料"}
            for index in range(1, 100)
        ],
    ],
    "steps": ["切好番茄，再与配料煮熟。"],
    "tone": "green",
    "emoji": "📖",
    "source": "Mealie 导入",
    "sourceUrl": "https://recipes.example.com/family-tomato",
}
LEGACY_WORKSPACE = {
    "version": 1,
    "preferences": {
        "people": 2, "days": 1, "meals": ["晚餐"], "diet": "balanced",
        "avoid": [], "maxMinutes": 30, "budget": 120,
    },
    "slots": [{"id": "day-0-晚餐", "day": 0, "meal": "晚餐", "recipe": LEGACY_RECIPE}],
    "checked": ["ingredient-%E7%95%AA%E8%8C%84-g"],
    "extras": [],
    "customRecipes": [LEGACY_RECIPE],
    "startDate": "2026-01-10",
    "planSource": "菜谱组合规划",
    "explanation": "",
}


KL_STORE = dict(id='ChIJMockBukitBintang', name="Lotus's Bukit Bintang", address='1 Jalan Bukit Bintang, Kuala Lumpur',
                provider='google', latitude=3.14, longitude=101.69, coordinateSystem='WGS84', category='Supermarket',
                distanceKind='straight-line', distanceMeters=361, attributions=[dict(name='Example Contributor', url='https://example.test/credit')])
KL_CENTER = dict(name='Bukit Bintang, Kuala Lumpur', city='Kuala Lumpur', country='MY', lng=101.6869, lat=3.139,
                 coordinateSystem='WGS84', source='Google Geocoding', level='ROOFTOP')

class ShikeBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = cls.enterClassContext(sync_playwright())
        cls.engine = os.environ.get("SHIKE_BROWSER_ENGINE", "chromium")
        cls.mobile = playwright.devices["iPhone 13" if cls.engine == "webkit" else "Pixel 7"]
        launch_options = {}
        if channel := os.environ.get("SHIKE_BROWSER_CHANNEL"):
            launch_options["channel"] = channel
        cls.browser = getattr(playwright, cls.engine).launch(**launch_options)
        cls.addClassCleanup(cls.browser.close)

    def open_app(self, *, width=390, legacy=False):
        settings = dict(self.mobile) if width < 768 else {}
        settings.update(locale='zh-CN', viewport={"width": width, "height": 844}, device_scale_factor=1)
        context = self.browser.new_context(**settings)
        self.addCleanup(context.close)
        page = context.new_page()
        # Later scenario handlers take precedence; never forward unmocked map queries to a configured Worker.
        page.route('**/api/places', lambda r: r.abort())
        page.route('**/api/google-places', lambda r: r.abort())
        page.route("https://www.amap.com/ssr/embed/search?**", lambda route: route.fulfill(body="Amap test iframe"))
        page.route('https://www.google.com/maps/embed/**', lambda route: route.fulfill(body='Google Maps test iframe'))
        if legacy:
            script = """({key, workspace}) => {
                if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
            }"""
            fixture = json.dumps({"key": STORAGE_KEY, "workspace": LEGACY_WORKSPACE})
            page.add_init_script(f"({script})({fixture})")
        return page

    def assert_no_horizontal_overflow(self, page):
        page.wait_for_function("document.documentElement.scrollWidth <= innerWidth", timeout=3000)

    def navigate(self, page, fragment=""):
        page.goto(f"{BASE_URL}/{fragment}")
        expect(page.locator(".save-status")).to_have_text("计划保存在此设备")

    def open_settings(self, page):
        page.locator(".mobile-nav:visible, .desktop-nav:visible").get_by_role("button", name="我的", exact=True).click()
        page.get_by_role("button", name="设置与备份", exact=True).click()

    def open_nearby(self, page):
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="采购", exact=True).click()
        page.get_by_role("navigation", name="采购功能").get_by_role("button", name="附近门店", exact=True).click()

    def open_library(self, page):
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="规划", exact=True).click()
        page.get_by_role("navigation", name="规划功能").get_by_role("button", name="菜谱库", exact=True).click()

    def test_mobile_and_desktop_library_have_no_import_entry(self):
        for width in (320, 1440):
            with self.subTest(width=width):
                page = self.open_app(width=width)
                self.navigate(page, "#recipes")
                cards = page.locator(".library-grid .recipe-card")
                expect(cards).to_have_count(114)
                expect(page.locator('.library-grid .recipe-cover')).to_have_count(114)
                card = cards.nth(1)
                title = card.locator('.recipe-title').inner_text()
                cover = card.get_by_role('button', name=f'打开{title}食谱', exact=True)
                if width == 320:
                    cover.tap()
                else:
                    cover.focus()
                    cover.press('Enter')
                dialog = page.get_by_role('dialog', name=title, exact=True)
                expect(dialog).to_be_visible()
                page.keyboard.press('Escape')
                expect(dialog).not_to_be_visible()
                self.assert_no_horizontal_overflow(page)
                expect(page.get_by_role("button", name="个人菜谱")).to_have_count(0)
                search = page.get_by_role("searchbox", name="搜索菜谱或食材")
                search.fill("找不到的食材名称")
                expect(page.get_by_role("heading", name="没有找到食谱")).to_be_visible()
                expect(page.locator(".library-grid")).to_have_count(0)
                self.assert_no_horizontal_overflow(page)
                expect(page.locator("body")).not_to_contain_text("导入")
                expect(page.locator('input[type="file"]')).to_have_count(0)
                search.blur()
                self.open_settings(page)
                dialog = page.get_by_role("dialog", name="高级设置")
                expect(dialog.get_by_role("button", name="恢复计划备份")).to_be_visible()
                expect(dialog).not_to_contain_text("Mealie")
                self.assert_no_horizontal_overflow(page)

    def test_existing_workspace_preserves_representation_and_can_plan(self):
        page = self.open_app(legacy=True)
        self.navigate(page)
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_be_visible()
        expect(page.locator("body")).not_to_contain_text("Mealie")
        page.get_by_role("button", name=f"替换{LEGACY_RECIPE['title']}").click()
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="给我推荐").click()
        dialog.get_by_role("button", name="确认替换").click()
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_have_count(0)
        nav = page.get_by_role("navigation", name="手机导航")
        self.open_library(page)
        page.get_by_role("button", name="个人菜谱", exact=True).click()
        expect(page.locator(".library-grid .recipe-card")).to_have_count(1)
        page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True).click()
        dialog = page.get_by_role("dialog", name=LEGACY_RECIPE["title"])
        expect(dialog.get_by_text(LEGACY_RECIPE["steps"][0])).to_be_visible()
        expect(dialog).not_to_contain_text("Mealie")
        expect(dialog).not_to_contain_text("已导入")
        dialog.get_by_role("button", name="加入计划", exact=True).click()
        dialog = page.get_by_role("dialog", name="加入计划")
        replace = dialog.get_by_role("button", name="确认替换")
        expect(replace).to_be_disabled()
        dialog.get_by_role("combobox", name="选择要替换的餐次").select_option("day-0-晚餐")
        replace.click()
        nav.get_by_role("button", name="今日", exact=True).click()
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_be_visible()
        nav.get_by_role("button", name="采购", exact=True).click()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_visible()
        page.reload()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_visible()
        self.assertEqual(page.evaluate(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}')).customRecipes"), [LEGACY_RECIPE])

    def test_legacy_backup_restores_and_exports_original_recipe_and_progress(self):
        page = self.open_app()
        self.navigate(page)
        self.open_settings(page)
        expect(page.get_by_role("button", name="恢复计划备份")).to_be_visible()
        backup_input = page.get_by_label("恢复食刻计划备份")
        with page.expect_file_chooser() as chooser:
            page.get_by_role("button", name="恢复计划备份").click()
        chooser.value.set_files({
            "name": "raw-recipe.json", "mimeType": "application/json",
            "buffer": json.dumps({"name": "番茄晚餐", "recipeIngredient": ["番茄"]}).encode(),
        })
        expect(page.get_by_role("alert")).to_have_text("不是有效的食刻计划备份。")
        backup_input.set_input_files({
            "name": "old-shike-plan.json", "mimeType": "application/json",
            "buffer": json.dumps(LEGACY_WORKSPACE).encode(),
        })
        expect(page.get_by_text("计划和采购进度已恢复。")).to_be_visible()
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="采购", exact=True).click()
        page.get_by_role("button", name="已买", exact=True).click()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_checked()
        self.open_settings(page)
        with page.expect_download() as exported:
            page.get_by_role("button", name="导出完整计划备份").click()
        actual = json.loads(exported.value.path().read_text(encoding="utf-8"))
        self.assertEqual(actual, LEGACY_WORKSPACE)

    def select_mainland_center(self, page):
        page.locator('.map-location').click()
        page.get_by_label('示例城区').select_option(label='深圳福田市民中心')

    def test_overseas_auto_and_manual_preference(self):
        page = self.open_app()
        calls = []
        page.route('**/api/config', lambda r: r.fulfill(json={'amap': True}))
        page.route('**/api/places', lambda r: (calls.append(r.request.post_data_json), r.fulfill(json={'places': []})))
        page.add_init_script("Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(cb){cb({coords:{longitude:101.6869,latitude:3.139}})}}});")
        self.navigate(page, '#map')
        page.get_by_role('button', name='用当前位置').click()
        expect(page.get_by_role('link', name='在Google Maps搜索')).to_have_attribute('href', re.compile(r'www.google.com/maps/search'))
        expect(page.locator('iframe[src*="amap.com"]')).to_have_count(0)
        self.assertEqual(calls, [])
        page.get_by_label('地图服务', exact=True).select_option('amap')
        self.assertEqual(calls, [])
        page.get_by_role('button', name='搜索', exact=True).click()
        expect(page.get_by_text('没有找到「超市」门店。', exact=False)).to_be_visible()
        self.assertEqual(len(calls), 1)
        page.reload()
        expect(page.get_by_label('地图服务', exact=True)).to_have_value('amap')
        expect(page.locator('.map-location')).to_contain_text('选择采购位置')
        self.assertEqual(len(calls), 1)

    def setup_google(self, page, *, server=True, embed=False, gps=True):
        config = {'serverConfigured': server, 'embedConfigured': embed}
        if embed:
            config['publicEmbedKey'] = 'mock-public-embed-key'
        page.route('**/api/config', lambda r: r.fulfill(json={'amap': True, 'googleMaps': config}))
        if gps:
            page.add_init_script("Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(cb){cb({coords:{longitude:101.6869,latitude:3.139,accuracy:15}})}}});")

    def test_google_nearby_brand_navigation_and_embed(self):
        page = self.open_app(width=320)
        self.setup_google(page, embed=True)
        calls = []

        def google(route):
            body = route.request.post_data_json
            calls.append(body)
            route.fulfill(json={'places': [dict(KL_STORE, name=KL_STORE['name'] if body['method']=='text' else 'Pasar Raya Bukit Bintang')]})

        page.route('**/api/google-places', google)
        self.navigate(page, '#map')
        page.get_by_label('用当前位置').click()
        expect(page.get_by_label('门店关键词')).to_have_value('Supermarket')
        expect(page.get_by_text('盒马鲜生', exact=True)).to_have_count(0)
        expect(page.locator('.map-frame iframe')).to_have_count(0)
        self.assertEqual(calls, [])
        page.get_by_role('button', name='Supermarket', exact=True).click()
        row = page.locator('.place-row')
        expect(row).to_contain_text('Pasar Raya Bukit Bintang')
        expect(row.get_by_role('img',name='Google Maps',exact=True)).to_be_visible()
        expect(row).to_contain_text('直线距离约361 米')
        expect(row.get_by_role('link', name='Example Contributor')).to_have_attribute('href','https://example.test/credit')
        self.assertEqual(calls, [dict(method='nearby',latitude=3.139,longitude=101.6869,radius=3000,type='supermarket')])
        page.get_by_label('门店关键词').fill("Lotus's")
        page.get_by_label('搜索半径').select_option('5000')
        self.assertEqual(len(calls), 1)
        page.get_by_role('button', name='搜索', exact=True).click()
        expect(row).to_contain_text(KL_STORE['name'])
        self.assertEqual(calls[1:], [dict(method='text',latitude=3.139,longitude=101.6869,radius=5000,query="Lotus's")])
        for label, travel in [('步行','walking'), ('驾车','driving'), ('公交','transit'), ('骑行','bicycling')]:
            page.get_by_role('button',name=label,exact=True).click()
            link = row.get_by_role('link',name='导航到'+KL_STORE['name'])
            dest = urlparse(link.get_attribute('href'))
            self.assertEqual((dest.scheme,dest.hostname,dest.path), ('https','www.google.com','/maps/dir/'))
            self.assertEqual(parse_qs(dest.query)['destination_place_id'],[KL_STORE['id']])
            self.assertEqual(parse_qs(dest.query)['travelmode'],[travel])
            expect(link).to_have_attribute('rel', 'noopener noreferrer')
        row.get_by_role('button',name='在地图查看').click()
        frame = page.get_by_title('Google Maps附近门店')
        expect(frame).to_have_attribute('loading','lazy')
        expect(frame).to_have_attribute('referrerpolicy','strict-origin-when-cross-origin')
        embed = urlparse(frame.get_attribute('src'))
        self.assertEqual(parse_qs(embed.query)['q'], ['place_id:'+KL_STORE['id']])
        self.assertEqual(parse_qs(embed.query)['key'], ['mock-public-embed-key'])
        for width in (320,375,390,430,768,1280,1440):
            page.set_viewport_size({'width':width,'height':844})
            self.assert_no_horizontal_overflow(page)
            box = frame.bounding_box()
            self.assertGreaterEqual(min(box['width'],box['height']),200)
        page.get_by_role('button',name='全屏查看地图').click()
        expect(page.get_by_role('dialog').locator('iframe')).to_have_count(1)
        page.get_by_role('button',name='退出全屏').click()
        page.get_by_role('button',name='收起地图').click()
        expect(frame).to_have_count(0)
        self.assertEqual(len(calls), 2)

    def test_google_denied_location_manual_candidates_and_switch(self):
        page = self.open_app(legacy=True)
        self.setup_google(page, gps=False)
        page.add_init_script("Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail){fail({code:1})}}});")
        calls = []
        def google(route):
            body = route.request.post_data_json
            calls.append(body)
            route.fulfill(json={'locations':[dict(KL_CENTER,name='Alternate district'),KL_CENTER]} if body['method']=='geocoding' else {'places':[KL_STORE]})
        page.route('**/api/google-places', google)
        self.navigate(page,'#map')
        workspace = page.evaluate('k=>JSON.parse(localStorage.getItem(k))', STORAGE_KEY)
        self.select_mainland_center(page)
        page.get_by_label('地图服务',exact=True).select_option('google')
        expect(page.locator('#map-location-note')).to_contain_text('兼容')
        expect(page.get_by_role('button',name='搜索',exact=True)).to_have_count(0)
        page.get_by_label('用当前位置').click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_role('alert')).to_contain_text('定位未授权')
        dialog.get_by_label('查找具体地址').fill('Bukit Bintang, Kuala Lumpur')
        self.assertEqual(calls, [])
        dialog.get_by_label('查找地址',exact=True).click()
        expect(dialog.locator('.geo-candidate')).to_have_count(2)
        dialog.get_by_role('button',name=re.compile('Bukit Bintang')).click()
        expect(page.locator('.map-location')).to_contain_text(KL_CENTER['name'])
        page.get_by_role('button',name='搜索',exact=True).click()
        expect(page.locator('.place-row')).to_contain_text(KL_STORE['name'])
        self.assertEqual(calls[0], {'method':'geocoding','address':'Bukit Bintang, Kuala Lumpur'})
        self.assertEqual([b['method'] for b in calls], ['geocoding','nearby'])
        self.assertEqual(page.evaluate('k=>JSON.parse(localStorage.getItem(k))', STORAGE_KEY),workspace)

    def test_google_keyless_region_and_errors_keep_external_search(self):
        for status in (None,403,429):
            with self.subTest(status=status):
                page = self.open_app()
                self.setup_google(page,server=status is not None,embed=status==403)
                calls = []
                message = '今日站内地图查询额度已用完。' if status==429 else '暂时无法查询门店，请使用外部地图。'
                page.route('**/api/google-places',lambda r: (calls.append(r.request.post_data_json),r.fulfill(status=status or 500,json={'error':message})))
                self.navigate(page,'#map')
                page.get_by_label('采购地区').select_option('MY')
                link = page.get_by_role('link',name='在Google Maps搜索',exact=True)
                self.assertIn('马来西亚',parse_qs(urlparse(link.get_attribute('href')).query)['query'][0])
                page.get_by_label('用当前位置').click()
                if status:
                    page.get_by_role('button',name='搜索',exact=True).click()
                    expect(page.locator('.places-error')).to_contain_text(message)
                    expect(page.locator('#map-preview a')).to_have_attribute('href', re.compile(r'^https://www.google.com/maps/search/'))
                    if status==403:
                        page.get_by_role('button',name='查看嵌入地图').click()
                        expect(page.get_by_title('Google Maps附近门店')).to_have_count(1)
                    self.assertEqual(len(calls),1)
                else:
                    expect(link).to_be_visible()
                    expect(page.get_by_role('button',name='查看嵌入地图')).to_have_count(0)
                    expect(page.locator('iframe')).to_have_count(0)
                    self.assertEqual(calls,[])
                page.context.close()

    def test_google_race_coalesces_and_ignores_late_results(self):
        page = self.open_app()
        self.setup_google(page)
        # Deliberately ignore abort in this mock: a transport can resolve after the UI cancels it.
        page.add_init_script('''const realFetch = window.fetch.bind(window); window.requests=[];
          window.fetch=(url,init)=>String(url).endsWith('/api/google-places') ? new Promise(resolve=>{
            window.requests.push({body:JSON.parse(init.body),signal:init.signal,reply:places=>resolve(Response.json({places}))});
          }) : realFetch(url,init);''')
        amap = []
        page.route('**/api/places', lambda r:(amap.append(1),r.fulfill(json={'places':[]})))
        self.navigate(page,'#map')
        page.get_by_label('用当前位置').click()
        page.get_by_role('button',name='Supermarket',exact=True).dblclick()
        page.wait_for_function('window.requests.length===1')
        page.get_by_label('门店关键词').fill('Fresh Test')
        page.get_by_label('搜索半径').select_option('2000')
        page.get_by_role('button',name='搜索',exact=True).click()
        page.wait_for_function('window.requests.length===2')
        self.assertTrue(page.evaluate('window.requests[0].signal.aborted'))
        page.evaluate('place=>window.requests[1].reply([place])',KL_STORE)
        expect(page.locator('.place-row')).to_contain_text(KL_STORE['name'])
        self.open_nearby(page)
        expect(page.locator('.place-row')).to_contain_text(KL_STORE['name'])
        page.get_by_role('button',name='搜索',exact=True).click()
        page.wait_for_function('window.requests.length===3')
        page.get_by_label('地图服务',exact=True).select_option('amap')
        page.evaluate('p=>{window.requests[0].reply([p]); window.requests[2].reply([p])}',dict(KL_STORE,name='Stale Store'))
        expect(page.get_by_text('Stale Store')).to_have_count(0)
        expect(page.locator('.place-row')).to_have_count(0)
        self.assertTrue(page.evaluate('window.requests[2].signal.aborted'))
        self.assertEqual(page.evaluate('window.requests.map(r=>r.body.method)'),['nearby','text','text'])
        self.assertEqual(amap,[])

    def test_map_preference_account_opt_in_switch_and_logout(self):
        page = self.open_app()
        account = ['alice']
        saved = {'alice': 'google', 'bob': None}
        writes = []
        page.add_init_script("localStorage.setItem('shike.map.mode.v1', 'amap')")

        def session(route):
            user = account[0]
            route.fulfill(json={'user': {'id': user, 'email': user+'@example.test', 'role': 'user', 'membership': 'free'} if user else None})

        def profile(route):
            user = route.request.headers['x-shike-expected-account']
            if route.request.method == 'PUT':
                body = route.request.post_data_json
                writes.append((user, route.request.headers['x-shike-profile-version'], body))
                saved[user] = body['mapMode']
            route.fulfill(json={'nickname': '', 'dietary': None, 'fitness': None, 'current': None, 'history': [], 'updatedAt': 'v2' if writes else 'v1', 'mapMode': saved[user]})

        page.route('**/api/auth/session', session)
        page.route('**/api/profile', profile)
        page.goto(BASE_URL+'/#map')
        mode = page.get_by_label('地图服务', exact=True)
        expect(mode).to_have_value('google')
        page.get_by_label('采购地区', exact=True).select_option('MY')
        page.get_by_label('地图与采购设置', exact=True).click()
        mode.select_option('auto')  # resolved Google, but only the requested mode may be saved
        self.assertEqual(writes, [])
        page.get_by_role('button', name='保存地图偏好到当前账户').click()
        expect(page.get_by_text('已保存地图服务偏好到当前账户。')).to_be_visible()
        self.assertEqual(writes, [('alice', 'v1', {'mapMode': 'auto'})])
        self.assertEqual(page.evaluate("localStorage.getItem('shike.map.mode.v1')"), 'amap')
        mode.select_option('google')  # unsaved draft must not cross accounts
        account[0] = 'bob'
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(mode).to_have_value('auto')
        expect(page.get_by_label('采购地区', exact=True)).to_have_value('')
        account[0] = None
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(mode).to_have_value('amap')
        expect(page.get_by_role('button', name='保存地图偏好到当前账户')).to_have_count(0)
        self.assertEqual(len(writes), 1)

    def test_mobile_plan_shopping_and_keyless_amap(self):
        page = self.open_app()
        self.navigate(page)
        page.evaluate("location.hash='planner'")
        page.get_by_role("button", name="本地菜谱规划").tap()
        expect(page.get_by_text("用餐计划已更新，食材清单已同步。")).to_be_visible()
        first_recipe = page.locator(".recipe-card .recipe-title").first
        original_title = first_recipe.inner_text()
        page.get_by_role("button", name=re.compile("^替换")).first.click()
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="给我推荐").click()
        dialog.get_by_role("button", name="确认替换").click()
        expect(first_recipe).not_to_have_text(original_title)
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="采购", exact=True).click()
        item_label = page.locator(".ingredient-row input[type=checkbox]").first.get_attribute("aria-label")
        item = page.get_by_role("checkbox", name=item_label, exact=True)
        item.click()
        page.reload()
        page.get_by_role("button", name="已买", exact=True).click()
        expect(item).to_be_checked()
        page.get_by_role("button", name="找附近超市", exact=True).tap()
        self.select_mainland_center(page)
        page.get_by_role("group", name="门店类型").get_by_role("button", name="菜市场", exact=True).click()
        link = page.get_by_role("link", name="在高德地图搜索", exact=True)
        expect(link).to_be_visible()
        url = urlparse(link.get_attribute("href"))
        self.assertTrue(url.hostname.endswith("amap.com"))
        self.assertIn("菜市场", sum(parse_qs(url.query).values(), []))
        expect(page.get_by_title("高德地图附近门店")).to_have_count(0)
        page.get_by_role("searchbox", name="门店关键词").fill("社区市场")
        page.get_by_text("查看嵌入地图").click()
        iframe = page.get_by_title("高德地图附近门店")
        self.assertEqual(parse_qs(urlparse(iframe.get_attribute("src")).query)["keyword"], ["社区市场"])
        self.assert_no_horizontal_overflow(page)

    def test_managed_ai_and_amap_keep_keys_private_and_show_token_details(self):
        page = self.open_app()
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": True, "qwen": False, "amap": True}))
        recipe = dict(LEGACY_RECIPE, id="ai-test", title="AI 番茄晚餐", description="番茄晚餐。", tags=["家常"], source="AI 定制", ingredients=LEGACY_RECIPE["ingredients"][:1])
        slots = [dict(id=f"day-{day}-晚餐", day=day, meal="晚餐", recipe=recipe) for day in range(3)]
        usage = {"inputTokens": 300, "outputTokens": 74, "totalTokens": 374,
                 "cacheHitTokens": 190, "cacheMissTokens": 110, "reasoningTokens": None}
        page.route("**/api/plan", lambda route: route.fulfill(json={"slots": slots, "model": "deepseek-test", "explanation": "家常晚餐", "usage": usage}))
        page.route("**/api/places", lambda route: route.fulfill(json={"places": [{
            "id": "store-1", "name": "测试社区超市", "address": "测试路 1 号", "lng": 114.06,
            "lat": 22.54, "distance": 250, "type": "超市", "phone": "",
        }]}))
        self.navigate(page)
        self.open_settings(page)
        dialog = page.get_by_role("dialog", name="高级设置")
        expect(dialog.get_by_role("button", name="恢复计划备份")).to_be_visible()
        dialog.get_by_role("button", name="AI 规划", exact=True).click()
        expect(dialog.get_by_label("模型服务")).to_have_value("deepseek")
        # The optional BYOK field is rendered, but must never contain the platform credential.
        expect(dialog.locator('#model-key')).to_have_value("")
        dialog.get_by_role("button", name="地图服务", exact=True).click()
        expect(dialog.locator('input[type="password"]')).to_have_count(0)
        page.get_by_role("button", name="关闭设置").click()
        page.evaluate("location.hash='planner'")
        with page.expect_request(lambda request: request.url.endswith("/api/plan")) as api:
            page.get_by_role("button", name="AI 定制计划").click()
        self.assertNotIn("apiKey", api.value.post_data_json)
        expect(page.get_by_text("AI 计划已生成，采购清单已同步。")).to_be_visible()
        tokens = page.locator(".token-usage")
        self.assertIsNone(tokens.get_attribute("open"))
        expect(tokens.get_by_text("374", exact=True)).to_be_hidden()
        tokens.locator("summary").click()
        expect(tokens.get_by_text("374", exact=True)).to_be_visible()
        expect(tokens.get_by_text("190", exact=True)).to_be_visible()
        self.open_nearby(page)
        self.select_mainland_center(page)
        page.get_by_role('button', name='搜索', exact=True).click()
        expect(page.get_by_role("heading", name="测试社区超市")).to_be_visible()
        page.get_by_role("button", name="驾车").click()
        navigation_url = page.get_by_role("link", name="导航到测试社区超市").get_attribute("href")
        self.assertEqual(parse_qs(urlparse(navigation_url).query)["mode"], ["car"])
        self.assert_no_horizontal_overflow(page)

    def test_all_requested_widths_fit_and_phone_primary_actions_are_reachable(self):
        for width in (320, 375, 390, 430, 768, 1024, 1280, 1440):
            with self.subTest(width=width):
                page = self.open_app(width=width)
                for view, heading in [("plan", "今天的菜单"), ("shopping", "采购清单"), ("map", "附近采购"), ("recipes", "我的食谱")]:
                    self.navigate(page, "#" + view)
                    expect(page.get_by_role("heading", level=1, name=heading)).to_be_visible()
                    self.assert_no_horizontal_overflow(page)
                    if view == "plan" and width < 768:
                        expect(page.get_by_role("navigation", name="手机导航").get_by_role("button")).to_have_count(5)
                        for label in ("管理菜单", "查看清单"):
                            button = page.get_by_role("button", name=label)
                            box = button.bounding_box()
                            self.assertGreaterEqual(box["width"], 44)
                            self.assertGreaterEqual(box["height"], 44)
                            self.assertLess(box["y"] + box["height"], 760)
                page.context.close()

    def test_keyboard_preferences_keep_focus_and_group_menu_by_date(self):
        page = self.open_app(width=1024)
        self.navigate(page)
        page.evaluate("location.hash='planner'")
        launcher = page.get_by_role("button", name=re.compile("^用餐偏好"))
        launcher.focus()
        page.keyboard.press("Enter")
        sheet = page.get_by_role("dialog", name="用餐偏好")
        expect(sheet).to_be_visible()
        expect(sheet.get_by_role("button", name="关闭用餐偏好")).to_be_focused()
        sheet.get_by_label("安排天数").select_option("2")
        sheet.get_by_role("button", name="午餐").press("Space")
        page.keyboard.press("Escape")
        expect(sheet).to_have_count(0)
        expect(launcher).to_be_focused()
        page.get_by_role("button", name="本地菜谱规划").press("Enter")
        page.get_by_role("button", name="全部日期").click()
        expect(page.locator(".menu-day")).to_have_count(2)
        expect(page.locator(".menu-recipe")).to_have_count(4)

    def test_manual_replacement_reconciles_purchases_and_reset_can_be_undone(self):
        page = self.open_app(legacy=True)
        self.navigate(page)
        nav = page.get_by_role("navigation", name="手机导航")
        nav.get_by_role("button", name="采购", exact=True).click()
        bought = page.get_by_role("button", name="已买", exact=True)
        bought.click()
        tomato = page.get_by_role("checkbox", name="已买到番茄")
        expect(tomato).to_be_checked()
        page.get_by_role("button", name="更多", exact=True).click()
        page.get_by_role("button", name="重置勾选").click()
        expect(tomato).not_to_be_checked()
        page.get_by_role("button", name="撤销重置").click()
        bought.click()
        expect(tomato).to_be_checked()
        self.open_library(page)
        page.get_by_role("button", name="番茄鸡蛋盖饭", exact=True).click()
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="加入计划", exact=True).click()
        dialog.get_by_role("combobox").select_option("day-0-晚餐")
        dialog.get_by_role("button", name="确认替换").click()
        nav.get_by_role("button", name="采购", exact=True).click()
        bought.click()
        expect(tomato).to_be_checked()

    def test_managed_errors_keep_previous_menu_and_offer_map_recovery(self):
        page = self.open_app()
        page.add_init_script("""Object.defineProperty(navigator, 'geolocation', {value: {
            getCurrentPosition(success, failure) { failure({code: 1}); }
        }});""")
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": True, "qwen": False, "amap": True}))
        page.route("**/api/plan", lambda route: route.fulfill(status=429, json={"error":"测试额度已用完。"}))
        page.route("**/api/places", lambda route: route.fulfill(status=502, json={"error":"测试门店查询失败。"}))
        self.navigate(page)
        original = page.locator(".menu-recipe .recipe-title").first.inner_text()
        page.evaluate("location.hash='planner'")
        page.get_by_role("textbox", name="AI 用餐需求").fill("少盐")
        page.get_by_role("button", name="AI 定制计划").click()
        expect(page.get_by_role("alert")).to_have_text("测试额度已用完。")
        expect(page.get_by_role("textbox", name="AI 用餐需求")).to_have_value("少盐")
        expect(page.locator(".menu-recipe .recipe-title").first).to_have_text(original)
        self.open_nearby(page)
        self.select_mainland_center(page)
        page.get_by_role('button', name='搜索', exact=True).click()
        expect(page.get_by_role("alert")).to_have_text("测试门店查询失败。")
        expect(page.get_by_role("link", name="在高德搜索「超市」")).to_be_visible()
        page.get_by_role("button", name="用当前位置").click()
        expect(page.get_by_role("dialog", name="设置采购位置")).to_be_visible()
        expect(page.get_by_role("dialog").get_by_role("alert")).to_contain_text("定位未授权")

    def test_location_does_not_unlock_pending_ai_plan(self):
        page = self.open_app()
        page.add_init_script("""Object.defineProperty(navigator, 'geolocation', {value: {
            getCurrentPosition(success) { success({coords: {longitude: 114.06, latitude: 22.54}}); }
        }});""")
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": True, "qwen": False, "amap": False}))
        pending = []
        page.route("**/api/plan", lambda route: pending.append(route))
        self.navigate(page)
        page.evaluate("location.hash='planner'")
        page.get_by_role("button", name="AI 定制计划").click()
        nav = page.get_by_role("navigation", name="手机导航")
        self.open_nearby(page)
        page.get_by_role("button", name="用当前位置").click()
        expect(page.get_by_text("我的当前位置", exact=True)).to_be_visible()
        nav.get_by_role("button", name="规划", exact=True).click()
        expect(page.get_by_role("button", name="正在规划…")).to_be_disabled()
        expect(page.get_by_role("button", name="本地菜谱规划")).to_be_disabled()
        self.assertEqual(len(pending), 1)
        pending[0].fulfill(status=429, json={"error": "测试额度已用完。"})
        expect(page.get_by_role("button", name="本地菜谱规划")).to_be_enabled()

    def test_amap_waits_for_an_explicit_local_key_submission(self):
        page = self.open_app()
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": False, "qwen": False, "amap": False}))
        sent = []

        def collect(route):
            sent.append(route.request.post_data_json["key"])
            route.fulfill(json={"places": []})

        page.route("**/api/places", collect)
        self.navigate(page, "#map")
        self.select_mainland_center(page)
        self.open_settings(page)
        page.get_by_role("dialog").get_by_role("button", name="地图服务", exact=True).click()
        key_field = page.get_by_label("高德 Web 服务 API Key")
        key_field.fill("test-draft")
        page.get_by_role("button", name="关闭设置").click()
        self.assertEqual(sent, [])
        self.open_settings(page)
        page.get_by_role("dialog").get_by_role("button", name="地图服务", exact=True).click()
        expect(key_field).to_have_value("")
        key_field.fill("test-key")
        page.get_by_role("button", name="应用并返回采购").click()
        self.assertEqual(sent, [])
        page.get_by_role('button', name='搜索', exact=True).click()
        expect(page.get_by_text("没有找到「超市」门店。", exact=False)).to_be_visible()
        self.assertEqual(sent, ["test-key"])

    def test_worker_no_longer_exposes_import_route_or_configuration(self):
        page = self.open_app()
        config = page.request.get(f"{BASE_URL}/api/config").json()
        self.assertEqual(set(config), {"deepseek", "qwen", "amap", "googleMaps"})
        google = config['googleMaps']
        self.assertEqual(set(google), {'serverConfigured', 'embedConfigured'} | ({'publicEmbedKey'} if google['embedConfigured'] else set()))
        self.assertTrue(all(isinstance(google[k], bool) for k in ('serverConfigured', 'embedConfigured')))
        if google['embedConfigured']:
            self.assertTrue(isinstance(google['publicEmbedKey'], str) and google['publicEmbedKey'].strip())
        self.assertEqual(page.request.post(f"{BASE_URL}/api/mealie", data={}).status, 404)

    def test_fitness_plan_preserves_session_privacy_and_shows_targets(self):
        page = self.open_app()
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": True, "qwen": False, "amap": False}))
        recipe = dict(LEGACY_RECIPE, id="fit-test", title="测试健身餐", description="用于验证界面。", servings=1,
                      source="AI 健身规划", ingredients=LEGACY_RECIPE["ingredients"][:1])
        target = {"kcal": 700, "protein": 45, "carbs": 70, "fat": 20}
        result = {"slots": [{"id": "ai-0-晚餐", "day": 0, "meal": "晚餐", "recipe": recipe}],
                  "model": "deepseek-test", "explanation": "按目标搭配。",
                  "usage": {"inputTokens": 200, "outputTokens": 50, "totalTokens": 250,
                            "cacheHitTokens": None, "cacheMissTokens": None, "reasoningTokens": None},
                  "source": "ai", "fitnessPlan": {"days": [{"day": 0, "date":"2026-12-02", "target":target, "training": False, "meals": [{"meal": "晚餐", "target": target}]}]},
                  "nutritionReports": {"fit-test":{"target":target,"before":target,"after":target,"perServing":target,"status":"部分核算","coverage":0.5,"warnings":[],"ingredients":[]}}}
        page.route("**/api/plan", lambda route: route.fulfill(json=result))
        self.navigate(page, "#fit")
        panel = page.locator(".fit-panel")
        panel.get_by_label("年龄（岁）").fill("32")
        panel.get_by_label("生理性别（公式）").select_option("male")
        panel.get_by_label("体重（kg）").fill("70")
        panel.get_by_label("身高（cm）").fill("175")
        for _ in range(3):
            panel.get_by_role('button', name='继续', exact=True).tap()
        panel.get_by_label('过敏食物').fill('花生')
        panel.get_by_label("规划天数").select_option("1")
        panel.get_by_role("button", name="早餐", exact=True).tap()
        panel.get_by_role("button", name="午餐", exact=True).tap()
        panel.get_by_role("checkbox", name=re.compile("我确认适用本功能")).check()
        panel.get_by_role('button', name='查看营养目标').tap()
        self.assert_no_horizontal_overflow(page)
        with page.expect_request(lambda request: request.url.endswith("/api/plan")) as api:
            panel.get_by_role('button', name='生成并替换当前计划', exact=True).tap()
        self.assertEqual(api.value.post_data_json["fitness"]["heightCm"], 175)
        expect(page.locator(".fit-meal-target")).to_contain_text("700 kcal")
        usage = page.locator(".token-usage")
        self.assertIsNone(usage.get_attribute("open"))
        usage.locator("summary").tap()
        expect(usage.get_by_text("250", exact=True)).to_be_visible()
        state = page.evaluate(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}'))")
        self.assertNotIn("heightCm", json.dumps(state))
        self.assertNotIn("weightKg", json.dumps(state))
        self.assertNotIn('花生', json.dumps(state, ensure_ascii=False))
        expect(page.locator('.fit-meal-target')).to_contain_text('已知营养小计')
        page.evaluate("location.hash='planner'")
        page.get_by_role("button", name="本地菜谱规划").tap()
        expect(page.locator(".fit-meal-target")).to_have_count(0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
