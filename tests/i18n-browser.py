"""Smoke-test language switching against a local worker; never call external services."""
import os
import re
import unittest
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

BASE = os.getenv('SHIKE_E2E_URL', 'http://127.0.0.1:8787').rstrip('/')


class Locales(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if urlparse(BASE).hostname not in {'localhost', '127.0.0.1'}:
            raise ValueError('Use a local preview for this test')
        pw = cls.enterClassContext(sync_playwright())
        cls.browser = pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL', 'chrome'))
        cls.addClassCleanup(cls.browser.close)

    def open(self, width, locale):
        context = self.browser.new_context(locale=locale, viewport={'width': width, 'height': 900}, service_workers='block')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(BASE + '/') else route.abort())
        self.addCleanup(context.close)
        return context.new_page()

    def test_switch_keeps_route_and_draft_and_does_not_call_ai(self):
        for width in (320, 375, 390, 430, 768, 1440):
            with self.subTest(width=width):
                page = self.open(width, 'en-US')
                requests = []
                page.on('request', lambda request: requests.append(request.url)
                        if urlparse(request.url).path in {'/api/plan', '/api/fitness', '/api/diet-insights/explain', '/api/weekly-optimization'} else None)
                page.route('**/api/plan', lambda route: route.abort())
                page.goto(BASE + '/#planner')
                expect(page.locator('html')).to_have_attribute('lang', 'en')
                expect(page).to_have_title(re.compile('Meal Planning'))
                expect(page.get_by_role('heading', name='Meal Planning', exact=True)).to_be_visible()
                prompt = page.locator('#planner-input')
                prompt.fill('Keep this draft')
                for language in ('zh-CN', 'en'):
                    page.locator('.topbar select').select_option(language)
                    expect(page.locator('html')).to_have_attribute('lang', language)
                    expect(page).to_have_url(re.compile('#planner$'))
                    expect(prompt).to_have_value('Keep this draft')
                    self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                page.reload()
                expect(page.locator('html')).to_have_attribute('lang', 'en')
                self.assertEqual(requests, [])

    def test_fitness_heading_is_title_case_in_english(self):
        page = self.open(390, 'en-US')
        page.goto(BASE + '/#fit')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        expect(page.get_by_role('heading', name='Fitness Nutrition Planner', exact=True)).to_be_visible()

    def test_visitor_language_choice_survives_reload(self):
        page = self.open(390, 'zh-CN')
        page.goto(BASE)
        expect(page.locator('.topbar select')).to_have_value('zh-CN')
        page.locator('.topbar select').select_option('en')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        page.reload()
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        self.assertEqual(page.evaluate("localStorage.getItem('shike.locale.v1')"), 'en')

    def test_english_map_keyword_keeps_the_geographic_provider(self):
        page = self.open(390, 'en-US')
        page.goto(BASE + '/#map')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        page.locator('.map-panel select').first.select_option('US')
        query = page.get_by_label('Store keyword')
        expect(query).to_have_value('Supermarket')
        link = page.locator('.map-filters a')
        expect(link).to_have_attribute('href', re.compile(r'https://www\.google\.com/maps/.*Supermarket'))
        query.fill('My local store')
        page.locator('.topbar select').select_option('zh-CN')
        expect(page.locator('.map-filters input')).to_have_value('My local store')
        expect(link).to_have_attribute('href', re.compile(r'https://www\.google\.com/maps/.*My\+local\+store'))

    def test_english_generation_sends_locale_and_displays_response(self):
        page = self.open(390, 'en-US')
        page.route('**/api/config', lambda route: route.fulfill(json={'deepseek': True, 'qwen': False, 'amap': False}))
        page.route('**/api/auth/session', lambda route: route.fulfill(json={'user': None}))
        captured = []

        def model(route):
            captured.append(route.request.headers.get('x-shike-locale'))
            prefs = route.request.post_data_json['preferences']
            recipe = {'id': 'english-fixture', 'title': 'Tomato Rice Bowl', 'description': 'A simple dinner.',
                      'servings': 2, 'minutes': 15, 'tags': [], 'steps': ['Cook the rice.'],
                      'ingredients': [{'name': '大米', 'unit': '克', 'category': '主食', 'quantity': 150}]}
            slots = [{'id': f'{day}-{meal}', 'day': day, 'meal': meal, 'recipe': recipe}
                     for day in range(prefs['days']) for meal in prefs['meals']]
            route.fulfill(json={'slots': slots, 'model': 'fixture', 'explanation': 'Use leftover rice.', 'usage': None})

        page.route('**/api/plan', model)
        page.goto(BASE + '/#planner')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        page.get_by_role('button', name='Generate with AI').click()
        expect(page.get_by_text('Tomato Rice Bowl', exact=True).first).to_be_visible()
        expect(page.get_by_text('Use leftover rice.', exact=True)).to_be_visible()
        self.assertEqual(captured, ['en'])


    def test_account_preference_overrides_device_and_saves_selection(self):
        page = self.open(390, 'zh-CN')
        account = 'locale-test-account'
        server = {'locale': 'en'}
        writes = []
        page.add_init_script("localStorage.setItem('shike.locale.v1', 'zh-CN')")
        page.route('**/api/auth/session', lambda route: route.fulfill(json={
            'user': {'id': account, 'email': 'locale@example.test', 'role': 'user', 'membership': 'free'},
        }))
        page.route('**/api/profile', lambda route: route.fulfill(json={
            'nickname': '', 'dietary': None, 'fitness': None, 'history': [],
        }))
        page.route('**/api/account-data', lambda route: route.fulfill(status=503, json={}))
        page.route('**/api/history', lambda route: route.fulfill(status=503, json={}))

        def preference(route):
            request = route.request
            if request.headers.get('x-shike-expected-account') != account:
                route.fulfill(status=401, json={})
                return
            if request.method == 'PUT':
                writes.append(request.post_data_json)
                server.update(request.post_data_json)
            route.fulfill(json=server)

        page.route('**/api/locale', preference)
        page.goto(BASE + '/#planner')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        self.assertEqual(writes, [])
        with page.expect_response(lambda response: response.url.endswith('/api/locale') and response.request.method == 'PUT'):
            page.locator('.topbar select').select_option('zh-CN')
        expect(page.locator('html')).to_have_attribute('lang', 'zh-CN')
        self.assertEqual(writes, [{'locale': 'zh-CN'}])



    def test_builtin_recipe_and_purchases_toggle_without_changing_storage(self):
        page = self.open(390, 'en-US')
        page.goto(BASE + '/#recipes')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        search = page.locator('.library-toolbar input[type=search]')
        search.fill('shiitake')
        card = page.get_by_role('button', name='Steamed Shiitake Egg Custard with Greens and Rice', exact=True)
        expect(card).to_be_visible()
        card.click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_role('heading', name='Ingredients')).to_be_visible()
        expect(dialog.get_by_role('heading', name='Directions')).to_be_visible()
        self.assertNotRegex(dialog.inner_text(), r'[\u3400-\u9fff]')
        dialog.get_by_role('button', name='Add to Plan').click()
        meal = dialog.get_by_label('Choose the Meal to Replace')
        meal.select_option(index=1)
        dialog.get_by_role('button', name='Confirm Replacement').click()
        page.get_by_role('button', name='View Shopping List', exact=True).click()
        rows = page.locator('.ingredient-row')
        expect(rows.first).to_be_visible()
        english = rows.all_inner_texts()
        self.assertNotRegex(' '.join(english), r'[\u3400-\u9fff]')
        page.wait_for_function("JSON.parse(localStorage.getItem('shike.workspace.v1'))?.slots?.some(s => s.recipe.title === '香菇蒸蛋配青菜饭')")
        before = page.evaluate("localStorage.getItem('shike.workspace.v1')")
        page.locator('.topbar select').select_option('zh-CN')
        expect(page.locator('html')).to_have_attribute('lang', 'zh-CN')
        self.assertRegex(' '.join(rows.all_inner_texts()), r'[\u3400-\u9fff]')
        self.assertEqual(page.evaluate("localStorage.getItem('shike.workspace.v1')"), before)
        page.locator('.topbar select').select_option('en')
        expect(page.locator('html')).to_have_attribute('lang', 'en')
        self.assertEqual(rows.all_inner_texts(), english)


if __name__ == '__main__':
    unittest.main()
