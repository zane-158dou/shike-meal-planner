"""Capture both languages from a local Shike preview without any external requests."""
import argparse
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ROUTES = ('plan', 'planner', 'fit', 'recipes', 'shopping', 'map', 'records', 'insights', 'mine')


def capture(context, base, locale, output):
    page = context.new_page()
    page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
    page.route('**/api/auth/session', lambda route: route.fulfill(json={'user': None}))
    page.route('**/api/config', lambda route: route.fulfill(json={'deepseek': False, 'qwen': False, 'amap': False}))
    width = page.viewport_size['width']

    def save(name):
        expect(page.locator('html')).to_have_attribute('lang', locale)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (locale, width, name)
        page.screenshot(path=str(output / f'{locale}-{width}-{name}.png'), animations='disabled')
        if locale == 'en':
            dialog = page.get_by_role('dialog')
            surface = dialog if dialog.count() else page.locator('main')
            untranslated = [text for text in surface.inner_text().splitlines() if re.search(r'[\u3400-\u9fff]', text)]
            # Fixtures contain only system content; endonym in the topbar is outside this surface.
            assert not untranslated, (name, untranslated[:10])

    for route in ROUTES:
        page.goto(base + '/#' + route)
        expect(page.locator('.app-shell.view-' + route)).to_be_visible()
        expect(page.locator('main h1').filter(visible=True).first).to_be_visible()
        save(route)
    page.goto(base + '/#planner')
    page.locator('.preference-link').click()
    expect(page.get_by_role('dialog')).to_be_visible()
    save('preferences')
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    page.goto(base + '/#recipes')
    page.locator('.library-grid .recipe-title').first.click()
    expect(page.get_by_role('dialog')).to_be_visible()
    save('recipe-dialog')
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    page.goto(base + '/#mine')
    page.get_by_role('button', name='设置与备份' if locale == 'zh-CN' else 'Settings and backups', exact=True).click()
    expect(page.get_by_role('dialog')).to_be_visible()
    save('settings-dialog')
    page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if urlsplit(args.base).hostname not in {'127.0.0.1','localhost'}:
        raise ValueError('Use a loopback preview')
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        for locale in ('zh-CN', 'en'):
            for width in (390, 1440):
                context = browser.new_context(locale=locale, viewport={'width':width,'height':900}, service_workers='block')
                try:
                    capture(context, args.base.rstrip('/'), locale, args.output)
                finally:
                    context.close()
        browser.close()


if __name__ == '__main__':
    main()
