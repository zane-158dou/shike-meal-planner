"""Local-only browser smoke. Supply a scratch directory for screenshots, not the repo."""
import argparse
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--evidence', type=Path, required=True)
parser.add_argument('--chromium', help='Installed Chromium/Chrome/Edge executable')
args = parser.parse_args()
args.evidence.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
with subprocess.Popen(['node', 'payment-sandbox/server.mjs'], cwd=root, stdout=subprocess.PIPE,
                      text=True, env={**os.environ, 'SHIKE_PAYMENT_MODE': 'sandbox'}) as process:
    try:
        origin = process.stdout.readline().strip().split('only: ')[1]
        token = process.stdout.readline().strip().split('login: ')[1]
        assert origin.startswith('http://127.0.0.1:')
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=args.chromium)
            page = browser.new_page(locale='zh-CN', viewport={'width': 390, 'height': 844}, service_workers='block')
            page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
            page.goto(origin)
            page.get_by_label('本地终端一次性登录码').fill(token)
            page.get_by_role('button', name='进入沙盒').click()
            page.get_by_role('button', name='创建模拟订单').first.click()
            page.get_by_role('button', name='模拟签名付款通知').click()
            page.get_by_text('当前模拟权益：sbx_plus').wait_for()
            page.screenshot(path=args.evidence / 'sandbox-paid.png', full_page=True)
            page.set_viewport_size({'width':1440,'height':900})
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            page.screenshot(path=args.evidence / 'sandbox-desktop.png')
            page.set_viewport_size({'width':390,'height':844})
            page.get_by_role('link', name='验证 sbx_plus 测试内容').click()
            page.get_by_role('heading', name='已解锁测试内容').wait_for()
            page.get_by_role('link', name='返回订单').click()
            page.get_by_role('button', name='主动查单并对账').click()
            page.get_by_role('button', name='模拟全额退款').click()
            page.get_by_text('当前模拟权益：Free').wait_for()
            page.screenshot(path=args.evidence / 'sandbox-refunded.png', full_page=True)
            assert page.goto(origin + '/preview/sbx_plus').status == 403
            browser.close()
            print('PASS: browser order, signed capture, gated delivery, reconciliation, refund and revocation')
    finally:
        process.terminate()
