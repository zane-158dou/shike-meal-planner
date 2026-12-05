"""Verify actual D1 quotes through the Site using mobile and desktop Chromium."""
import re
import sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1].rstrip("/")
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=["--disable-background-networking"])
    for width, height in [(390, 844), (1440, 900)]:
        context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=width < 600)
        page = context.new_page()
        page.goto(base + "/#map", wait_until="domcontentloaded")
        page.get_by_label("采购地区", exact=True).select_option("MY")
        directory = page.get_by_role("region", name="马来西亚采购", exact=True)
        expect(directory.get_by_role("button", name="找商超")).to_be_visible()
        premises = page.request.get(base + "/api/procurement/premises?country=MY&q=Kota+Warisan")
        assert premises.ok, premises.text()
        assert premises.json()["dataSource"] == "worker", premises.text()
        assert premises.json()["stores"][0]["sourcePremiseCode"] == 18471, premises.text()

        directory.get_by_role("button", name="查食材").click()
        directory.get_by_role("searchbox", name="食材名称").fill("鸡肉")
        directory.get_by_role("button", name="搜索食材").click()
        standard = directory.get_by_role("button", name=re.compile(r"AYAM BERSIH - STANDARD.*#1$"))
        expect(standard).to_be_visible()
        directory.get_by_label("报价地区").select_option("Kota Warisan")
        standard.click()
        card = directory.get_by_role("article").filter(has_text="ECONSAVE KIPMALL")
        expect(card).to_be_visible()
        expect(card).to_contain_text("1kg")
        expect(card.get_by_role("link", name="PriceCatcher")).to_have_attribute("href", re.compile("data.gov.my"))
        expect(card.locator("time")).to_have_attribute("datetime", re.compile(r"\d{4}-\d{2}-\d{2}"))
        link = card.get_by_role("link", name="驾车导航")
        nav = urlparse(link.get_attribute("href"))
        destination = parse_qs(nav.query)["destination"][0]
        assert nav.netloc == "www.google.com" and "ECONSAVE KIPMALL" in destination and "KOTA WARISAN" in destination
        assert parse_qs(nav.query)["travelmode"] == ["driving"]
        context.route("https://www.google.com/maps/dir/**", lambda route: route.abort())
        with page.expect_popup() as popup:
            link.click()
        popup.value.close()

        directory.get_by_role("button", name="跨店比价").click()
        directory.get_by_role("searchbox", name="食材名称").fill("whole chicken")
        directory.get_by_role("button", name="搜索食材").click()
        directory.get_by_label("报价地区").select_option("Sepang")
        directory.get_by_role("button", name=re.compile(r"AYAM BERSIH - STANDARD.*#1$")).click()
        expect(directory.get_by_text(re.compile(r"[2-9]\d* 家门店有同一规格"))).to_be_visible()
        expect(directory.get_by_role("article").filter(has_text="PASARAYA MEGAH DENGKIL")).to_be_visible()
        directory.get_by_label("报价地区").select_option("Kota Warisan")
        directory.get_by_role("button", name="应用报价筛选").click()
        expect(directory.get_by_text(re.compile("只有一家门店"))).to_be_visible()
        expect(directory.get_by_role("button", name="查看 Sepang 行政区报价")).to_be_visible()

        directory.get_by_role("searchbox", name="食材名称").fill("ayam bersih")
        directory.get_by_role("button", name="搜索食材").click()
        directory.get_by_role("button", name=re.compile(r"AYAM BERSIH - SUPER.*#2$")).click()
        expect(directory.get_by_text(re.compile("没有符合当前地区|当地报价已过期"))).to_be_visible()
        expect(directory.get_by_role("article")).to_have_count(0)
        for term in ("食鹽", "SALT", "garam"):
            directory.get_by_role("searchbox", name="食材名称").fill(term)
            directory.get_by_role("button", name="搜索食材").click()
            expect(directory.get_by_role("heading", name="标准食材：盐")).to_be_visible()
            expect(directory.get_by_role("button", name=re.compile(r"GARAM HALUS BIASA.*\+\-350g.*#1605$"))).to_be_visible()
        directory.get_by_role("searchbox", name="食材名称").fill("fresh shiitake")
        directory.get_by_role("button", name="搜索食材").click()
        expect(directory.get_by_role("heading", name="标准食材：鲜香菇")).to_be_visible()
        expect(directory.get_by_text(re.compile("未找到商品"))).to_be_visible()
        expect(directory.get_by_role("button", name="加入采购清单")).to_be_enabled()
        expect(directory.get_by_role("link", name="查附近商超")).to_have_attribute("href", re.compile(r"google\.com/maps/search/"))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"{width}x{height}: verified owned D1 source, trilingual search, real quote, exact-item comparison, empty state and map destination")
        context.close()
    browser.close()
