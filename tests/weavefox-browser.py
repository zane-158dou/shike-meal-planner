"""Smoke-test the real WeaveFox upload ZIP on a loopback-only static host."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


MOUNT = "/pages/shike-preview/"
FULL_SITE = "https://meal-shike.website/"


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextmanager
def serve_archive(archive):
    size = archive.stat().st_size
    print(f"WeaveFox archive: {size} bytes (limit: 5000000 bytes)", flush=True)
    assert size <= 5_000_000, "Archive is larger than the WeaveFox Pages limit"
    with TemporaryDirectory(prefix="shike-weavefox-") as root:
        mount = Path(root) / MOUNT.strip("/")
        with ZipFile(archive) as upload:
            assert "index.html" in upload.namelist(), "index.html must be at the archive root"
            upload.extractall(mount)
        handler = partial(StaticHandler, directory=root)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}"
            finally:
                server.shutdown()
                worker.join()


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def check_preview(browser, origin, width, height, mobile):
    ctx = browser.new_context(
        viewport={"width": width, "height": height}, is_mobile=mobile, has_touch=mobile,
        locale="zh-CN", timezone_id="Asia/Shanghai", service_workers="block",
    )
    base = origin + MOUNT
    forbidden, failed, errors = [], [], []
    loaded = set()

    def guard(route):
        url = route.request.url
        path = unquote(urlsplit(url).path)
        # Block and record attempts, rather than hiding them with a network mock.
        if not url.startswith(base) or "/api/" in path or path.endswith("/api"):
            forbidden.append(url)
            route.abort()
        else:
            route.continue_()

    def response_received(response):
        if response.ok:
            loaded.add(response.url)
        elif response.status != 304:
            failed.append(f"HTTP {response.status}: {response.url}")

    ctx.route("**/*", guard)
    ctx.on("response", response_received)
    ctx.on("requestfailed", lambda request: failed.append(f"{request.failure}: {request.url}"))
    page = ctx.new_page()
    page.set_default_timeout(10_000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        response = page.goto(base)
        assert response is not None and response.ok, "Nested archive entry failed to load"
        viewport = page.locator('meta[name="viewport"]').get_attribute("content") or ""
        assert "width=device-width" in viewport and "initial-scale=1" in viewport, viewport
        assert page.evaluate("innerWidth") == width, "Incorrect viewport width"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Landing page overflows"
        banner = page.locator("[data-weavefox-banner]")
        expect(banner).to_be_visible()
        full_site_link = banner.get_by_role("link")
        expect(full_site_link).to_be_in_viewport()
        expect(full_site_link).to_have_attribute("href", FULL_SITE)
        nav = page.get_by_role("navigation", name="手机导航" if mobile else "主要导航")
        expect(nav.get_by_role("button")).to_have_text(["今日", "规划", "采购", "记录", "我的"])

        # Check that shipped CSS, JS, and branding actually load below the mount.
        for selector, property_name in [('link[rel="stylesheet"]', "href"), ('script[type="module"][src]', "src")]:
            urls = page.locator(selector).evaluate_all(f"nodes => nodes.map(node => node.{property_name})")
            assert urls and set(urls) <= loaded, (selector, urls, loaded)
        page.wait_for_function("document.querySelector('.brand img')?.naturalWidth > 0")
        assert base + "favicon.svg" in loaded, loaded

        button(nav, "规划").click()
        expect(page.get_by_role("heading", name="日常排餐")).to_be_visible()
        page.get_by_role("button", name=re.compile(r"^用餐偏好")).click()
        preferences = page.get_by_role("dialog", name="用餐偏好")
        preferences.get_by_label("安排天数").select_option("1")
        button(preferences, "完成").click()
        button(page, "本地菜谱规划").click()
        expect(page.locator(".menu-day .recipe-title").first).to_be_visible()
        page.wait_for_function("""() => {
            const draft = JSON.parse(localStorage.getItem('shike.workspace.v1'));
            return draft?.preferences.days === 1 && draft.slots.length > 0 && draft.slots.every(slot => slot.day === 0);
        }""")
        title = page.locator(".menu-day .recipe-title").first
        expect(title).to_have_text(re.compile(r"[\u3400-\u9fff]"))
        page.locator(".topbar select").select_option("en")
        expect(title).not_to_have_text(re.compile(r"[\u3400-\u9fff]"))
        title.click()
        detail = page.get_by_role("dialog")
        expect(detail.get_by_role("heading", name="Ingredients", exact=True)).to_be_visible()
        expect(detail.get_by_role("heading", name="Directions", exact=True)).to_be_visible()
        expect(detail.locator(".cooking-steps li").first).not_to_have_text(re.compile(r"[\u3400-\u9fff]"))
        detail.get_by_role("button", name="Close Recipe Details", exact=True).click()
        page.locator(".topbar select").select_option("zh-CN")
        expect(title).to_have_text(re.compile(r"[\u3400-\u9fff]"))

        button(page, "查看清单").click()
        expect(page.get_by_role("heading", name="采购清单")).to_be_visible()
        checkbox = page.locator(".ingredient-row").first.get_by_role("checkbox")
        label = checkbox.get_attribute("aria-label")
        page.get_by_role("checkbox", name=label, exact=True).click()
        button(page, "已买").click()
        expect(page.get_by_role("checkbox", name=label, exact=True)).to_be_checked()
        page.reload()
        button(page, "已买").click()
        expect(page.get_by_role("checkbox", name=label, exact=True)).to_be_checked()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Shopping page overflows"

        raw_plan = page.evaluate("""() => {
            const {slots, checked} = JSON.parse(localStorage.getItem('shike.workspace.v1'));
            return {slots, checked};
        }""")
        assert raw_plan["checked"]
        page.locator(".topbar select").select_option("en")
        expect(page.locator("html")).to_have_attribute("lang", "en")
        expect(page.get_by_role("heading", name="Shopping List", exact=True)).to_be_visible()
        button(page, "Bought").click()
        expect(page.get_by_role("checkbox", name=re.compile(r"^Purchased: [A-Za-z]"))).to_be_checked()
        assert page.evaluate("""() => {
            const {slots, checked} = JSON.parse(localStorage.getItem('shike.workspace.v1'));
            return {slots, checked};
        }""") == raw_plan
        page.reload()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        expect(full_site_link).to_have_attribute("href", FULL_SITE)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "English page overflows"
    finally:
        ctx.close()
        assert not forbidden and not failed and not errors, (forbidden, failed, errors)
    print(f"PASS {width}x{height}: nested assets, shared UI, local plan, persisted shopping and language, no out-of-mount or API requests")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    with serve_archive(args.archive) as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(
            channel=os.getenv("SHIKE_BROWSER_CHANNEL") or "chrome",
            args=["--disable-background-networking", "--no-proxy-server"],
        )
        try:
            check_preview(browser, origin, 390, 844, mobile=True)
            check_preview(browser, origin, 1280, 800, mobile=False)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
