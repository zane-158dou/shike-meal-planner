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


class ShikeBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = cls.enterClassContext(sync_playwright())
        launch_options = {}
        if channel := os.environ.get("SHIKE_BROWSER_CHANNEL"):
            launch_options["channel"] = channel
        cls.browser = playwright.chromium.launch(**launch_options)
        cls.addClassCleanup(cls.browser.close)

    def open_app(self, *, width=390, legacy=False):
        context = self.browser.new_context(viewport={"width": width, "height": 844})
        self.addCleanup(context.close)
        page = context.new_page()
        page.route("https://www.amap.com/ssr/embed/search?**", lambda route: route.fulfill(body="Amap test iframe"))
        if legacy:
            script = """({key, workspace}) => {
                if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
            }"""
            fixture = json.dumps({"key": STORAGE_KEY, "workspace": LEGACY_WORKSPACE})
            page.add_init_script(f"({script})({fixture})")
        return page

    def assert_no_horizontal_overflow(self, page):
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    def navigate(self, page, fragment=""):
        page.goto(f"{BASE_URL}/{fragment}")
        expect(page.locator(".save-status")).to_have_text("计划保存在此设备")

    def test_mobile_and_desktop_library_have_no_import_entry(self):
        for width in (320, 1440):
            with self.subTest(width=width):
                page = self.open_app(width=width)
                self.navigate(page, "#recipes")
                expect(page.locator(".library-grid .recipe-card")).to_have_count(114)
                self.assert_no_horizontal_overflow(page)
                expect(page.get_by_role("button", name="个人菜谱")).to_have_count(0)
                search = page.get_by_role("textbox", name="搜索菜谱或食材")
                search.fill("找不到的食材名称")
                expect(page.get_by_role("heading", name="没有找到食谱")).to_be_visible()
                expect(page.locator(".library-grid")).to_have_count(0)
                self.assert_no_horizontal_overflow(page)
                expect(page.locator("body")).not_to_contain_text("导入")
                expect(page.locator('input[type="file"]')).to_have_count(1)
                settings = page.get_by_role("button", name="设置", exact=True) if width == 320 else page.locator(".sidebar").get_by_role("button", name="连接与设置")
                settings.click()
                dialog = page.get_by_role("dialog", name="连接与设置")
                expect(dialog.get_by_role("button", name="恢复计划备份")).to_be_visible()
                expect(dialog).not_to_contain_text("Mealie")
                self.assert_no_horizontal_overflow(page)

    def test_existing_workspace_preserves_representation_and_can_plan(self):
        page = self.open_app(legacy=True)
        self.navigate(page)
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_be_visible()
        expect(page.locator("body")).not_to_contain_text("Mealie")
        page.get_by_role("button", name=f"替换{LEGACY_RECIPE['title']}").click()
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_have_count(0)
        nav = page.get_by_role("navigation", name="手机导航")
        nav.get_by_role("button", name="我的食谱").click()
        page.get_by_role("button", name="个人菜谱", exact=True).click()
        expect(page.locator(".library-grid .recipe-card")).to_have_count(1)
        page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True).click()
        dialog = page.get_by_role("dialog", name=LEGACY_RECIPE["title"])
        expect(dialog.get_by_text(LEGACY_RECIPE["steps"][0])).to_be_visible()
        expect(dialog).not_to_contain_text("Mealie")
        expect(dialog).not_to_contain_text("已导入")
        page.get_by_role("button", name="用这道菜").click()
        nav.get_by_role("button", name="用餐计划").click()
        expect(page.get_by_role("button", name=LEGACY_RECIPE["title"], exact=True)).to_be_visible()
        nav.get_by_role("button", name="采购清单").click()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_visible()
        page.reload()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_visible()
        self.assertEqual(page.evaluate(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}')).customRecipes"), [LEGACY_RECIPE])

    def test_legacy_backup_restores_and_exports_original_recipe_and_progress(self):
        page = self.open_app()
        self.navigate(page)
        page.get_by_role("button", name="设置", exact=True).click()
        expect(page.get_by_role("button", name="恢复计划备份")).to_be_visible()
        backup_input = page.get_by_label("恢复食刻计划备份")
        backup_input.set_input_files({
            "name": "raw-recipe.json", "mimeType": "application/json",
            "buffer": json.dumps({"name": "番茄晚餐", "recipeIngredient": ["番茄"]}).encode(),
        })
        expect(page.get_by_role("alert")).to_have_text("不是有效的食刻计划备份。")
        backup_input.set_input_files({
            "name": "old-shike-plan.json", "mimeType": "application/json",
            "buffer": json.dumps(LEGACY_WORKSPACE).encode(),
        })
        expect(page.get_by_text("计划和采购进度已恢复。")).to_be_visible()
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="采购清单").click()
        expect(page.get_by_role("checkbox", name="已买到番茄")).to_be_checked()
        page.get_by_role("button", name="设置", exact=True).click()
        with page.expect_download() as exported:
            page.get_by_role("button", name="导出完整计划备份").click()
        actual = json.loads(exported.value.path().read_text(encoding="utf-8"))
        self.assertEqual(actual, LEGACY_WORKSPACE)

    def test_mobile_plan_shopping_and_keyless_amap(self):
        page = self.open_app()
        self.navigate(page)
        page.get_by_role("button", name="生成用餐计划").click()
        expect(page.get_by_text("用餐计划已更新，食材清单已同步。")).to_be_visible()
        first_recipe = page.locator(".recipe-card .recipe-title").first
        original_title = first_recipe.inner_text()
        page.get_by_role("button", name=re.compile("^替换")).first.click()
        expect(first_recipe).not_to_have_text(original_title)
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="采购清单").click()
        item = page.locator(".ingredient-row input[type=checkbox]").first
        item.check()
        page.reload()
        expect(item).to_be_checked()
        page.locator(".shopping-mobile-action").get_by_role("button", name="找附近超市").click()
        page.get_by_role("searchbox", name="门店关键词").fill("菜市场")
        page.get_by_role("button", name="搜索", exact=True).click()
        expect(page.get_by_role("link", name="在高德搜索「菜市场」")).to_be_visible()
        iframe = page.get_by_title("高德地图附近门店")
        self.assertEqual(parse_qs(urlparse(iframe.get_attribute("src")).query)["keyword"], ["菜市场"])
        self.assert_no_horizontal_overflow(page)

    def test_managed_ai_and_amap_have_a_tabless_backup_panel(self):
        page = self.open_app()
        page.route("**/api/config", lambda route: route.fulfill(json={"deepseek": True, "qwen": False, "amap": True}))
        recipe = dict(LEGACY_RECIPE, id="ai-test", title="AI 番茄晚餐", description="番茄晚餐。", tags=["家常"], source="AI 定制", ingredients=LEGACY_RECIPE["ingredients"][:1])
        slots = [dict(id=f"day-{day}-晚餐", day=day, meal="晚餐", recipe=recipe) for day in range(3)]
        page.route("**/api/plan", lambda route: route.fulfill(json={"slots": slots, "model": "deepseek-test", "explanation": "家常晚餐", "usage": None}))
        page.route("**/api/places", lambda route: route.fulfill(json={"places": [{
            "id": "store-1", "name": "测试社区超市", "address": "测试路 1 号", "lng": 114.06,
            "lat": 22.54, "distance": 250, "type": "超市", "phone": "",
        }]}))
        self.navigate(page)
        page.get_by_role("button", name="设置", exact=True).click()
        dialog = page.get_by_role("dialog", name="连接与设置")
        expect(dialog.get_by_role("button", name="恢复计划备份")).to_be_visible()
        expect(dialog.locator(".settings-tabs")).to_have_count(0)
        page.get_by_role("button", name="关闭设置").click()
        page.get_by_role("button", name="AI 定制计划").click()
        expect(page.get_by_text("AI 计划已生成，采购清单已同步。")).to_be_visible()
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="附近超市").click()
        expect(page.get_by_role("heading", name="测试社区超市")).to_be_visible()
        page.get_by_role("button", name="驾车").click()
        navigation_url = page.get_by_role("link", name="导航到测试社区超市").get_attribute("href")
        self.assertEqual(parse_qs(urlparse(navigation_url).query)["mode"], ["car"])
        self.assert_no_horizontal_overflow(page)

    def test_worker_no_longer_exposes_import_route_or_configuration(self):
        page = self.open_app()
        self.assertEqual(set(page.request.get(f"{BASE_URL}/api/config").json()), {"deepseek", "qwen", "amap"})
        self.assertEqual(page.request.post(f"{BASE_URL}/api/mealie", data={}).status, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
