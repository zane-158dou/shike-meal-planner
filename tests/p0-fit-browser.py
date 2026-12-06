"""Real local Worker/D1 only. Fixture pair: [Plus, exhausted Free]; no planner/AI calls."""
import json, os, pathlib, re
from playwright.sync_api import sync_playwright, expect

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base)
artifacts = pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])
key = 'shike.fit.guest.v1'

def login(ctx, user):
    ctx.clear_cookies()
    if user: ctx.add_cookies([dict(name='__Host-shike_session',value=user[1],domain='127.0.0.1',path='/',secure=True,httpOnly=True,sameSite='Strict')])

def enter(p):
    p.goto(base); p.evaluate("location.hash='fit'")

def button(p, name): return p.locator('#fitness').get_by_role('button',name=name,exact=True)
def profile(p): return p.evaluate("async()=>{const r=await fetch('/api/profile');if(!r.ok)throw Error('profile');return r.json()}")
def fill(p):
    for field, value in [('age','35'),('weight','70'),('height','174')]: p.locator('#fit-'+field).fill(value)
    p.locator('#fit-sex').select_option('male')
    for _ in range(3): button(p,'继续').click()
    p.get_by_label('希望获得经期饮食照顾',exact=False).check()
    p.get_by_label('我确认适用本功能',exact=False).check()

def changed(p,action,expected=200):
    with p.expect_response(lambda r:r.url==base+'/api/profile' and r.request.method=='PUT') as result: action()
    assert result.value.status==expected

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--no-proxy-server'])
    prohibited=[]; writes=[]
    def device(width):
        c=browser.new_context(locale='zh-CN', viewport={'width':width,'height':844},service_workers='block')
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        p=c.new_page();p.set_default_timeout(20000)
        def watch(r):
            if r.method=='PUT' and r.url==base+'/api/profile': writes.append(1)
            if r.method=='POST' and re.search(r'/api/(plan|fitness|weekly)(/|$)',r.url): prohibited.append(1)
        p.on('request',watch);return c,p
    a,p=device(375);b,q=device(1280);login(a,users[1]);enter(p);fill(p)
    quota=p.evaluate("async id=> (await fetch('/api/membership',{headers:{'X-Shike-Expected-Account':id}})).json()",users[1][0])
    assert quota['tier']=='free' and quota['quota']['remaining']==0
    before=profile(p);assert not before.get('fitnessDefaults') and not writes
    p.locator('#fitness').screenshot(path=str(artifacts/'p0-fit-consent-375.png'))
    changed(p,lambda:button(p,'同意自动保存到当前账户').click());expect(p.get_by_role('heading',name='饮食与采购',exact=True)).to_be_visible()
    first=profile(p);assert first['history']==before['history'] and 'periodSupport' not in first['fitnessDefaults']['input'] and len(writes)==1
    changed(p,lambda:p.get_by_label('单独同意在健身档案中保存经期设置').check());assert profile(p)['fitnessDefaults']['input']['periodSupport'] is True
    login(b,users[1]);enter(q);expect(q.locator('#fit-weight')).to_have_value('70')
    changed(q,lambda:[q.locator('#fit-weight').fill(s) for s in ('71','72','73')]);assert len(writes)==3
    # Invalid bodies, temporary training, dates and meal-only preferences never cause profile PUTs.
    mark=len(writes);q.locator('#fit-weight').fill('1');q.wait_for_timeout(800);assert len(writes)==mark
    q.locator('#fit-weight').fill('73');button(q,'继续').click();button(q,'继续').click()
    q.get_by_label('仅调整本次训练',exact=False).check();button(q,'周一').click();button(q,'继续').click();q.get_by_label('额外需求',exact=True).fill('仅这次')
    button(q,'高级营养优化 · PLUS').click();q.locator('#fitness input[type=date]').first.fill('2027-02-03');q.wait_for_timeout(800);assert len(writes)==mark
    assert not profile(q)['fitnessDefaults']['input']['trainingDays']
    changed(p,lambda:p.get_by_label('明确不吃的食材').fill('芹菜'),409);expect(button(p,'放弃草稿并重新读取')).to_be_visible()
    assert profile(p)['fitnessDefaults']['input']['weightKg']==73;enter(p);expect(p.locator('#fit-weight')).to_have_value('73')
    p.locator('#fitness').screenshot(path=str(artifacts/'p0-fit-synced-375.png'))
    # A cookie swap from a different tab must not update the newly authenticated account.
    login(a,users[0]);changed(p,lambda:p.locator('#fit-weight').fill('74'),401);enter(p);expect(p.locator('#fit-age')).to_have_value('');assert not profile(p).get('fitnessDefaults')
    login(a,None);enter(p);expect(p.locator('#fit-age')).to_have_value('');fill(p);assert p.evaluate('(k)=>localStorage.getItem(k)',key) is None
    button(p,'同意自动保存到此设备（游客）').click();p.wait_for_function('(k)=>!!localStorage.getItem(k)',arg=key);enter(p);expect(p.locator('#fit-weight')).to_have_value('70')
    login(a,users[0]);enter(p);expect(p.locator('#fit-age')).to_have_value('');button(p,'读取游客档案到当前草稿').click();expect(p.locator('#fit-age')).to_have_value('35');assert not profile(p).get('fitnessDefaults')
    changed(p,lambda:button(p,'同意自动保存到当前账户').click());p.wait_for_function('(k)=>!localStorage.getItem(k)',arg=key)
    p.once('dialog',lambda d:d.accept());changed(p,lambda:button(p,'删除健身档案').click());enter(p);expect(p.locator('#fit-age')).to_have_value('');assert profile(p)['fitness'] is None
    login(a,users[1]);enter(p);expect(p.locator('#fit-weight')).to_have_value('73');assert not prohibited
    # A transient network failure can be retried without generating a meal or losing the draft.
    p.route('**/api/profile',lambda r:r.abort() if r.request.method=='PUT' else r.continue_());p.locator('#fit-weight').fill('75')
    expect(button(p,'重试保存')).to_be_visible();p.unroute('**/api/profile');changed(p,lambda:button(p,'重试保存').click());assert profile(p)['fitnessDefaults']['input']['weightKg']==75
    assert len(users)==3, 'Expected Plus, exhausted Free, and Developer fixture accounts'
    login(a,users[2]);enter(p)
    assert p.evaluate("async id=>(await (await fetch('/api/membership',{headers:{'X-Shike-Expected-Account':id}})).json()).isDeveloper",users[2][0])
    fill(p);changed(p,lambda:button(p,'同意自动保存到当前账户').click());assert profile(p)['fitnessDefaults']['input']['weightKg']==70
    assert not prohibited
    browser.close(); print('PASS: Fit consent, first save, step retention, debounce, conflict, stale owner, device sync, guest migration and scoped deletion')
