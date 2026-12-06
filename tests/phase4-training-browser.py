"""Training editor release checks. Call run(page, artifacts) on a fresh local fixture page.
Standalone: set SHIKE_E2E_URL to an already-running local Worker and SHIKE_RELEASE_ARTIFACTS.
No writes to an account: the wizard never generates or applies a menu.
"""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

WIDTHS = (320, 360, 375, 390, 414, 430, 768, 1280, 1440)

def run(p, artifacts=None):
    assert urlsplit(p.url).hostname in ('localhost', '127.0.0.1', '::1')
    out = Path(artifacts or os.environ['SHIKE_RELEASE_ARTIFACTS']); out.mkdir(parents=True, exist_ok=True)
    p.set_viewport_size({'width':390, 'height':844})
    f = p.locator('#fitness'); p.evaluate("location.hash='fit'")
    for key, value in [('age','28'), ('height','172'), ('weight','65')]: p.locator('#fit-'+key).fill(value)
    p.locator('#fit-sex').select_option('male')
    def button(where, name): return where.get_by_role('button', name=name, exact=True)
    for _ in range(2): button(f,'继续').click()
    ed = f.get_by_role('region',name='每周训练编辑器'); b=lambda name:button(ed,name)
    group=lambda name:ed.get_by_role('group',name=name,exact=True)
    summary=group('每周训练概览')
    def check_layout():
        for w in WIDTHS:
            p.set_viewport_size({'width':w,'height':844})
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), ('page overflow',w)
            assert ed.evaluate('el=>el.scrollWidth<=el.clientWidth+1'), ('editor overflow',w)
            rects=ed.locator('button:visible,select:visible,input:visible').evaluate_all('''els=>els.map(el=>{
              const target=el.type==='checkbox'?el.closest('label'):el;
              return target.getBoundingClientRect().toJSON()})''')
            for i,r in enumerate(rects):
                assert 0 <= r['left'] < r['right'] <= w+1 and min(r['width'],r['height'])>=43.9, (w,r)
                for other in rects[:i]:
                    assert min(r['right'],other['right'])<=max(r['left'],other['left'])+.1 or min(r['bottom'],other['bottom'])<=max(r['top'],other['top'])+.1, ('overlap',w)
        p.set_viewport_size({'width':390,'height':844})
    def shot(el, name):
        # Element crop, synthetic session values only. Hide all unrelated UI, including sticky chrome.
        el.screenshot(path=str(out/f'training-{name}-390.png'),animations='disabled',
                      style='body * {visibility:hidden!important} [aria-label="每周训练编辑器"], [aria-label="每周训练编辑器"] * {visibility:visible!important}')
    ed.get_by_label('频率快捷设置').select_option('0')
    b('周一').focus();p.keyboard.press('Space');expect(b('周一')).to_have_attribute('aria-pressed','true')
    mon=group('周一');expect(mon).to_contain_text('最终计入：85 kcal');check_layout();shot(mon,'auto')
    # Chromium touch input independently of the shared context's hasTouch setting.
    target=b('周三');target.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})");box=target.bounding_box();cdp=p.context.new_cdp_session(p)
    try:
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':box['x']+box['width']/2,'y':box['y']+box['height']/2}]});cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    finally: cdp.detach()
    wed=group('周三');wed.get_by_label('计入计划的热量').select_option('manual');wed.get_by_label('活动消耗（kcal）').fill('350');wed.get_by_label('时长（分钟）').fill('45')
    expect(wed).to_contain_text('最终计入：350 kcal');expect(wed).to_contain_text('128 kcal');expect(wed).to_contain_text('重新确认');check_layout();shot(wed,'manual');shot(summary,'mixed')
    b('复制到其他日期').click();copy=group('复制周三到其他日期');expect(button(copy,'应用到所选日期')).to_be_disabled()
    for day in ('周五','周日'): copy.get_by_role('checkbox',name=day).check()
    button(copy,'应用到所选日期').click();expect(b('编辑周日')).to_contain_text('手动 · 350 kcal');expect(b('编辑周一')).to_contain_text('自动 · 85 kcal')
    b('编辑周一').click();b('沿用上一训练日').click();expect(mon).to_contain_text('最终计入：350 kcal');b('撤销上次操作').click();expect(mon).to_contain_text('最终计入：85 kcal')
    b('批量配置').click();batch=group('批量配置训练')
    for day in ('周一','周日'): batch.get_by_role('checkbox',name=day).uncheck()
    batch.get_by_label('运动类型').select_option('walking');batch.get_by_label('时长（分钟）').fill('40');batch.get_by_label('参考强度').select_option('low')
    check_layout();shot(batch,'batch');button(batch,'应用到所选日期').click()
    for day in ('周三','周五'):
        expect(b('编辑'+day)).to_contain_text('步行');expect(b('编辑'+day)).to_contain_text('自动 · 91 kcal')
    expect(b('编辑周日')).to_contain_text('手动 · 350 kcal');expect(b('编辑周一')).to_contain_text('自动 · 85 kcal')
    b('撤销上次操作').click();expect(b('编辑周三')).to_contain_text('手动 · 350 kcal')
    b('编辑周三').click();b('删除本训练日').click();expect(b('编辑周三')).to_have_count(0);b('撤销上次操作').click();expect(b('编辑周三')).to_contain_text('350 kcal')
    ed.get_by_label('频率快捷设置').select_option('3');expect(summary.get_by_role('button')).to_have_count(3);expect(b('编辑周三')).to_contain_text('350 kcal')
    # Navigate away and restore the wizard; derived/manual states must not bleed into one another.
    button(f,'继续').click();button(f,'上一步').click();expect(b('编辑周三')).to_contain_text('手动 · 350 kcal');expect(b('编辑周一')).to_contain_text('自动 · 85 kcal')
    b('编辑周三').click();wed.get_by_label('计入计划的热量').select_option('auto');expect(wed).to_contain_text('最终计入：128 kcal');expect(wed.get_by_label('活动消耗（kcal）')).to_have_count(0)
    ed.get_by_label('频率快捷设置').select_option('0');expect(ed).to_contain_text('所有日期将按休息日规划');button(f,'继续').click();expect(f.get_by_label('饮食方式')).to_be_visible()
    print('PASS: training editor, 9 widths, keyboard/touch, batch/copy/restore, four scrubbed captures',flush=True)

if __name__ == '__main__':
    url=os.environ['SHIKE_E2E_URL'];assert urlsplit(url).hostname in ('localhost','127.0.0.1','::1')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
        ctx=browser.new_context(locale='zh-CN',service_workers='block',has_touch=True);ctx.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
        page=ctx.new_page();page.goto(url);run(page);browser.close()
