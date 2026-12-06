"""Capture the real fitness form on a local Worker (no provider calls)."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

out = Path(__file__).resolve().parents[1] / 'docs' / 'fitness-viewports'
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.environ.get('SHIKE_BROWSER_CHANNEL') or None)
    for w, h in [(320,568),(375,812),(390,844),(430,932),(768,1024),(1280,800),(1440,900)]:
        page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1)
        page.goto(os.environ.get('SHIKE_E2E_URL', 'http://127.0.0.1:8787'))
        page.locator('.save-status', has_text='计划保存在此设备').wait_for()
        page.evaluate("location.hash='fit'")
        panel = page.locator('.fit-panel')
        panel.get_by_label('年龄（岁）').wait_for()
        panel.evaluate("el=>el.scrollIntoView({block:'start'})")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), w
        rects = panel.locator('input:visible,select:visible').evaluate_all('(els)=>els.map(el=>el.getBoundingClientRect().toJSON())')
        assert all(0 <= r['left'] < r['right'] <= w+1 for r in rects), w
        for i, a in enumerate(rects):
            for b in rects[:i]:
                assert min(a['right'],b['right']) <= max(a['left'],b['left']) or min(a['bottom'],b['bottom']) <= max(a['top'],b['top']), (w,a,b)
        page.screenshot(path=str(out / f'{w}x{h}.png'), animations='disabled')
        print(f'{w}x{h}: {len(rects)} controls, no overlap or horizontal overflow')
        page.close()
    browser.close()
