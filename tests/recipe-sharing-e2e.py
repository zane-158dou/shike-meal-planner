"""Run against a built Worker; requires Python Playwright and Chromium."""
import json
import os
import runpy
import struct
import unittest
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv('SHIKE_E2E_URL', 'http://127.0.0.1:8787')


class SharingTests(unittest.TestCase):
    def test_export_and_offline(self):
        fixture = runpy.run_path(str(Path(__file__).with_name('shike-e2e.py')))['LEGACY_WORKSPACE']
        recipe = fixture['customRecipes'][0]  # 100 ingredients; no image or nutrition report
        fixture['preferences']['days'] = 7
        fixture['slots'] = [dict(id=f'm{d}', day=d, meal='晚餐', recipe=recipe) for d in range(7)]
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None)
            for width in (390, 1440):
                with self.subTest(width=width):
                    device = dict(pw.devices['Pixel 7']) if width == 390 else {}
                    device.update(viewport={'width': width, 'height': 844}, device_scale_factor=1)
                    ctx = browser.new_context(**device, permissions=['clipboard-read','clipboard-write'])
                    p = ctx.new_page()
                    p.add_init_script('if (!localStorage.getItem("shike.workspace.v1")) localStorage.setItem("shike.workspace.v1",' + json.dumps(json.dumps(fixture)) + ');')
                    p.goto(BASE)
                    expect(p.locator('.save-status')).to_have_text('计划保存在此设备')
                    p.get_by_role('button', name='管理菜单', exact=True).click()
                    p.get_by_role('button', name='保存与分享', exact=True).click()
                    d = p.get_by_role('dialog')
                    def click(name): d.get_by_role('button', name=name, exact=True).click()
                    for scope in ('单道食谱','单日计划','多日计划'):
                        click(scope); click('保存长图')
                        link = d.get_by_role('link',name='保存本页 PNG')
                        with p.expect_download() as download: link.click(timeout=60000)
                        png = download.value.path().read_bytes()
                        self.assertEqual(png[:8], b'\x89PNG\r\n\x1a\n')
                        self.assertEqual(struct.unpack('>II',png[16:24]),(1440,2048))
                    self.assertTrue(p.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                    click('复制文本'); self.assertIn(recipe['steps'][0], p.evaluate('navigator.clipboard.readText()'))
                    p.evaluate('navigator.share = async data => {window.shared = data}; navigator.canShare = () => true')
                    click('分享食谱'); self.assertGreater(p.evaluate('shared.files.length'),1)
                    p.evaluate('Object.defineProperty(navigator,"share",{value:undefined})'); click('分享食谱')
                    self.assertIn(recipe['title'],d.locator('textarea').input_value())
                    d.get_by_text('更多导出格式',exact=True).click()
                    with p.expect_download() as download: click('日历 ICS')
                    self.assertEqual(download.value.path().read_text(encoding='utf8').count('BEGIN:VEVENT'),7)
                    p.evaluate('() => {const openOriginal=window.open.bind(window); window.open=(...args)=>{const win=openOriginal(...args); win.print=()=>{win.didPrint=true}; return win}}')
                    with p.expect_popup() as popup: click('打印 / 存为 PDF')
                    w = popup.value; w.wait_for_function('window.didPrint === true',timeout=5000); self.assertIn(recipe['title'],w.locator('body').inner_text()); self.assertTrue(w.pdf(prefer_css_page_size=True).startswith(b'%PDF')); w.close()
                    click('采购单'); row=d.locator('.rs-item').filter(has_text='番茄'); expect(row).to_have_count(1); expect(row).to_contain_text('3.5 kg'); row.get_by_role('checkbox').check()
                    click('食谱');click('收藏到本机');click('收藏');click('打开采购');expect(row.get_by_role('checkbox')).to_be_checked()
                    p.wait_for_function('!!navigator.serviceWorker.controller');ctx.set_offline(True);p.reload()
                    p.locator('#list summary').first.click(); expect(p.locator('#list pre').first).to_contain_text(recipe['steps'][0]);ctx.close()
            browser.close()


if __name__ == '__main__':
    unittest.main()
