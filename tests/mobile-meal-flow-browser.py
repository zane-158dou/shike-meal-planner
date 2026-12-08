"""Exercise the meal → recipe → shopping flow against a local Shike preview."""
import json
import os
import re
import unittest
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


BASE = os.environ.get("SHIKE_E2E_URL", "http://127.0.0.1:8787").rstrip("/")
KEY = "shike.workspace.v1"


class MobileMealFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if urlparse(BASE).hostname not in {"127.0.0.1", "localhost"}:
            raise ValueError("Use a local preview for this test")
        pw = cls.enterClassContext(sync_playwright())
        cls.browser = pw.chromium.launch(channel=os.environ.get("SHIKE_BROWSER_CHANNEL") or None)
        cls.addClassCleanup(cls.browser.close)

    def open(self, route, width=390, height=664):
        ctx = self.browser.new_context(viewport={"width": width, "height": height}, locale="zh-CN",
                                       timezone_id="Asia/Shanghai", service_workers="block")
        self.addCleanup(ctx.close)
        ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE + "/") else r.abort())
        page = ctx.new_page()
        page.goto(f"{BASE}/#{route}")
        page.wait_for_function("(key) => JSON.parse(localStorage.getItem(key))?.slots.length > 0", arg=KEY)
        return page

    def visible_above_dock(self, page, locator):
        box = locator.bounding_box()
        dock = page.get_by_role("navigation", name="手机导航").bounding_box()
        return box is not None and box["y"] >= 0 and box["y"] + box["height"] <= dock["y"] + 1

    def test_grouped_navigation_and_old_links(self):
        for width in (320, 768, 1440):
            with self.subTest(width=width):
                page = self.open("plan", width)
                label = "手机导航" if width < 768 else "主要导航"
                nav = page.get_by_role("navigation", name=label)
                expect(nav.get_by_role("button")).to_have_text(["今日", "规划", "采购", "记录", "我的"])
                nav.get_by_role("button", name="规划", exact=True).click()
                expect(page.get_by_role("heading", name="日常排餐")).to_be_visible()
                planning = page.get_by_role("navigation", name="规划功能")
                planning.get_by_role("button", name="健身饮食").click()
                expect(page.get_by_role("heading", name="健身饮食规划")).to_be_visible()
                page.get_by_label("年龄（岁）").fill("28")
                planning.get_by_role("button", name="菜谱库").click()
                expect(page).to_have_url(re.compile("#recipes$"))
                expect(nav.get_by_role("button", name="规划")).to_have_attribute("aria-current", "true")
                page.go_back()
                expect(page.get_by_label("年龄（岁）")).to_have_value("28")
                nav.get_by_role("button", name="采购", exact=True).click()
                expect(page.get_by_role("heading", name="采购清单")).to_be_visible()
                page.get_by_role("navigation", name="采购功能").get_by_role("button", name="附近门店").click()
                expect(page).to_have_url(re.compile("#map$"))
                nav.get_by_role("button", name="记录", exact=True).click()
                expect(page.get_by_role("heading", name="饮食打卡")).to_be_visible()
                page.get_by_role("navigation", name="记录功能").get_by_role("button", name="饮食洞察").click()
                expect(page.get_by_role("heading", name="饮食洞察")).to_be_visible()
                nav.get_by_role("button", name="我的", exact=True).click()
                page.get_by_role("button", name="设置与备份").click()
                expect(page.get_by_role("dialog", name="高级设置")).to_be_visible()
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    def test_today_and_planned_replacement(self):
        page = self.open("plan")
        # Two different dates contain the very same recipe. Today is the second day.
        model = page.evaluate("key => JSON.parse(localStorage.getItem(key))", KEY)
        seed = """model => {
            const d = new Date(); d.setDate(d.getDate() - 1);
            model.startDate = d.toLocaleDateString('sv-SE');
            model.slots[1].recipe = model.slots[0].recipe;
            localStorage.setItem('shike.workspace.v1', JSON.stringify(model));
        }"""
        page.add_init_script(f"({seed})({json.dumps(model, ensure_ascii=False)})")
        page.reload()
        expect(page.get_by_role("heading", name="今天的菜单")).to_be_visible()
        expect(page.get_by_role("group", name="菜单日期").get_by_role("button").nth(1)).to_have_attribute("aria-pressed", "true")
        title = page.locator(".menu-day .recipe-title").first
        menu_link = page.locator('button[aria-controls="menu-heading"]')
        self.assertTrue(self.visible_above_dock(page, menu_link))
        menu_link.click()
        expect(page.locator("#menu-heading")).to_be_focused()
        self.assertTrue(self.visible_above_dock(page, title))
        before = page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY)
        title.click()
        dialog = page.get_by_role("dialog")
        action = dialog.get_by_role("button", name="替换这餐", exact=True)
        expect(action).to_be_in_viewport(ratio=1)
        action.click()
        dialog.get_by_role("button", name="给我推荐").click()
        expect(dialog.get_by_role("button", name="确认替换")).to_be_visible()
        self.assertEqual(before, page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY))
        dialog.get_by_role("button", name="确认替换").click()
        expect(dialog).to_have_count(0)
        after = page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY)
        self.assertEqual([a["id"] for a, b in zip(after, before) if a != b], [before[1]["id"]])

    def test_shopping_in_short_viewport(self):
        for width, height in ((320, 568), (390, 664)):
            with self.subTest(width=width, height=height):
                page = self.open("shopping", width, height)
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                rows = page.locator(".ingredient-row")
                expect(rows.first).to_be_visible()
                self.assertGreaterEqual(sum(self.visible_above_dock(page, row) for row in rows.all()), 4)
                label = rows.first.get_by_role("checkbox").get_attribute("aria-label")
                page.get_by_role("checkbox", name=label, exact=True).click()
                page.get_by_role("button", name="已买", exact=True).click()
                expect(page.get_by_role("checkbox", name=label, exact=True)).to_be_checked()
                page.reload()
                page.get_by_role("button", name="已买", exact=True).click()
                expect(page.get_by_role("checkbox", name=label, exact=True)).to_be_checked()
                page.get_by_role("checkbox", name=label, exact=True).click()
                page.get_by_role("button", name="待买", exact=True).click()
                expect(page.get_by_role("checkbox", name=label, exact=True)).not_to_be_checked()

    def test_menu_portion_change_flags_already_bought_items(self):
        page = self.open("shopping")
        first = page.locator(".ingredient-row").first
        name = first.locator("b").inner_text()
        original_amount = first.locator("strong").inner_text()
        first.get_by_role("checkbox").click()
        page.get_by_role("navigation", name="手机导航").get_by_role("button", name="今日", exact=True).click()
        page.get_by_role("button", name="管理菜单").click()
        page.get_by_label("当前菜单人数").select_option("4")
        page.get_by_role("button", name="查看清单").click()
        pending = page.locator(".ingredient-group").filter(has=page.get_by_role("heading", name=re.compile("^需重新确认")))
        row = pending.locator(".ingredient-row").filter(has=page.get_by_text(name, exact=True))
        expect(row.get_by_role("checkbox")).not_to_be_checked()
        expect(row).to_contain_text("原计划用量 " + original_amount)
        expect(row.locator("strong")).not_to_have_text(original_amount)
        row.get_by_role("checkbox").click()
        expect(pending).to_have_count(0)

    def test_cancel_recipe_search_restores_menu_and_focus(self):
        page = self.open("plan")
        swap = page.get_by_role("button", name=re.compile("^替换")).first
        before = page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY)
        swap.click()
        dialog = page.get_by_role("dialog")
        dialog.get_by_role("button", name="从食谱库挑").click()
        search = dialog.get_by_role("searchbox", name="搜索替换食谱")
        search.fill("没有这种食材")
        expect(dialog.get_by_text("没有找到符合当前条件的食谱。")).to_be_visible()
        search.fill("番茄")
        dialog.locator(".swap-library button").first.click()
        expect(dialog.get_by_role("button", name="确认替换")).to_be_enabled()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(swap).to_be_focused()
        self.assertEqual(before, page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY))

    def test_library_selects_slot_without_changing_other_meals(self):
        page = self.open("recipes")
        title = page.get_by_role("button", name="番茄鸡蛋盖饭", exact=True).first
        title.click()
        dialog = page.get_by_role("dialog")
        action = dialog.get_by_role("button", name="加入计划", exact=True)
        expect(action).to_be_in_viewport(ratio=1)
        dialog.get_by_role("button", name="看做法").click()
        expect(dialog.get_by_role("heading", name="做法")).to_be_focused()
        expect(action).to_be_in_viewport(ratio=1)
        action.click()
        before = page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY)
        dialog.get_by_label("选择要替换的餐次").select_option(before[2]["id"])
        dialog.get_by_role("button", name="确认替换").click()
        expect(dialog).to_have_count(0)
        after = page.evaluate("key => JSON.parse(localStorage.getItem(key)).slots", KEY)
        expect(page).to_have_url(re.compile("#plan$"))
        expect(page.get_by_role("group", name="菜单日期").get_by_role("button").nth(2)).to_have_attribute("aria-pressed", "true")
        self.assertEqual(after[:2], before[:2])
        self.assertEqual(after[2]["recipe"]["title"], "番茄鸡蛋盖饭")


if __name__ == "__main__":
    unittest.main()
