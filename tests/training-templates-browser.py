"""Local account-release fixture; does not create cloud plans or accounts."""
import json, os, re
from playwright.sync_api import expect, sync_playwright

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None, args=['--no-proxy-server'])
    ctx = browser.new_context(locale='zh-CN',service_workers='block', viewport={'width':390,'height':844})
    ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
    p = ctx.new_page(); p.set_default_timeout(20000)
    writes = []; p.on('request', lambda r: writes.append(r.url) if r.method not in ('GET','HEAD','OPTIONS') else None)
    f = p.locator('#fitness'); t = f.get_by_role('region', name='本机训练模板'); btn = lambda s:t.get_by_role('button',name=s,exact=True)
    name = t.get_by_label('模板名称'); consent = t.get_by_label('本次允许保存训练安排到本机'); manual = t.get_by_label('本次同时保存手动活动热量')
    create = btn('新建本机模板'); stored = lambda k:p.evaluate('(k)=>JSON.parse(localStorage.getItem(k))', k)
    prefix='shike.training-templates.v1.'; guest=prefix+'guest'; member=prefix+'account.'+users[0][0]
    def enter():
        p.goto(base); p.evaluate("location.hash='fit'")
        for key,val in [('age','28'),('weight','65'),('height','172')]:p.locator('#fit-'+key).fill(val)
        p.locator('#fit-sex').select_option('male')
        for _ in range(2):f.get_by_role('button',name='继续',exact=True).click()
        expect(consent).to_be_visible()
    enter(); expect(t).to_contain_text('游客空间'); f.get_by_role('button',name='周一',exact=True).click()
    f.get_by_label('计入计划的热量').select_option('manual'); kcal=f.get_by_label('活动消耗（kcal）',exact=True); kcal.fill('287'); name.fill('Guest A')
    expect(create).to_be_disabled(); expect(manual).to_be_disabled(); assert stored(guest) is None
    writes.clear(); consent.check(); assert stored(guest) is None; create.click(); expect(consent).not_to_be_checked()
    saved=stored(guest); session=saved['items'][0]['sessions'][0]; assert session['mode']=='manual' and set(session)=={'mode','weekday','intensity','minutes','sport'}
    kcal.fill('345'); assert stored(guest)==saved; name.fill('Guest B'); consent.check(); manual.check(); create.click(); expect(manual).not_to_be_checked()
    assert stored(guest)['items'][1]['sessions'][0]['manualKcal']==345
    name.fill('Guest renamed'); btn('重命名所选模板').click(); btn('设为默认模板').click(); kcal.fill('301'); consent.check(); manual.check();btn('用草稿更新所选模板').click()
    assert stored(guest)['items'][1]['sessions'][0]['manualKcal']==301 and not writes, writes
    enter(); expect(t.get_by_label('已存模板').locator('option:checked')).to_have_text('Guest renamed（默认）');expect(kcal).to_have_count(0)
    btn('使用模板替换草稿').click(); expect(kcal).to_have_value('301'); t.get_by_label('已存模板').select_option(label='Guest A');btn('使用模板替换草稿').click();expect(kcal).to_have_value('')
    btn('删除所选模板').click(); assert len(stored(guest)['items'])==1
    ctx.add_cookies([dict(name='__Host-shike_session',value=users[0][1],domain='127.0.0.1',path='/',secure=True,httpOnly=True,sameSite='Strict')]);enter()
    expect(t).to_contain_text('当前账号空间');expect(t.get_by_label('已存模板')).to_have_count(0);name.fill('Member only');consent.check();create.click();assert stored(member)['items'][0]['name']=='Member only'
    p.once('dialog',lambda d:d.accept());btn('清空本机当前身份的模板').click();assert stored(member) is None and len(stored(guest)['items'])==1
    p.evaluate("key=>{localStorage.setItem(key,'{');window.dispatchEvent(new Event('storage'))}",member);expect(t).to_contain_text('模板数据无法读取');p.once('dialog',lambda d:d.accept());btn('清空本机当前身份的模板').click();expect(name).to_be_visible()
    ctx.close(); browser.close(); print('PASS: template opt-ins, draft/default, named CRUD, guest/account isolation, corrupt-data recovery')
