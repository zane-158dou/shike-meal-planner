"""Browser acceptance against run-account-release.py's disposable loopback Worker only."""
import json, os, pathlib, re, uuid
from datetime import date, timedelta
from playwright.sync_api import expect, sync_playwright

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+', base) and len(users) == 2
artifacts = pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])

def button(scope, text): return scope.get_by_role('button', name=text, exact=True)
def article(page, text): return page.get_by_role('article', name=text, exact=True)
def read(p, user, path):
    response = p.request.get(base+'/api/'+path, headers={'X-Shike-Expected-Account':users[user][0]})
    assert response.ok, (response.status, response.text())
    return response.json()
def write(p, scope, label='保存实际记录', status=200):
    with p.expect_response(lambda r:r.url == base+'/api/diet-logs' and r.request.method == 'POST') as pending:
        button(scope,label).click()
    r = pending.value
    assert r.status == status,(r.status,r.text())
    body = r.request.post_data_json
    assert str(uuid.UUID(body['id'])) == body['id'] and body['timezoneOffsetMinutes'] == -540
    return r.json()
def confirm(scope): scope.get_by_label('我确认这是本人实际食用的份量',exact=True).check()
def open_panel(p):
    p.evaluate("location.hash='records'")
    expect(p.get_by_role('region',name='当日摄入概览')).to_be_visible()

with sync_playwright() as pl:
    browser = pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server'])
    def page(i=None,width=390):
        c=browser.new_context(locale='zh-CN',viewport={'width':width,'height':844},timezone_id='Asia/Tokyo',service_workers='block')
        c.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        if i is not None:
            c.add_cookies([{'name':'__Host-shike_session','value':users[i][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}])
        p=c.new_page();p.set_default_timeout(10000);p.on('dialog',lambda d:d.accept());p.goto(base)
        if i is not None: expect(button(p,'计划历史与收藏')).to_be_enabled()
        return p
    g=page();button(g,'记录').click();button(g,'登录以记录饮食').click()
    expect(g.get_by_role('dialog',name='登录食刻')).to_be_visible();g.context.close()

    # Expired Plus account exercises the free feature. Generate only a local plan.
    p=page(1,1366);p.evaluate("location.hash='planner'");button(p,'本地菜谱规划').click();expect(p.get_by_text('已同步',exact=True)).to_be_visible()
    history=read(p,1,'history')['items'][0]; snapshot=read(p,1,'history?id='+history['id'])['snapshot']
    slot=next(s for s in snapshot['slots'] if s['day']==0);recipe=slot['recipe'];meal=slot['meal']
    button(p,'账户').click();button(p,'查看我的饮食打卡').click();expect(p.get_by_role('region',name='当日摄入概览')).to_be_visible()
    day=p.get_by_label('记录日期').input_value(); past=(date.fromisoformat(day)-timedelta(days=3)).isoformat()
    assert day==p.evaluate("new Date().toLocaleDateString('sv-SE')")
    p.evaluate("location.hash='plan'")
    button(p,'管理菜单').click()
    p.get_by_label('计划开始日期').fill(day)
    p.evaluate("location.hash='records'")
    records=lambda pg,i,d:read(pg,i,'diet-logs?date='+d)['records']
    assert not records(p,1,day)
    m=article(p,meal);button(m,'按计划食用').click();q=m.get_by_label('实际数量',exact=True).first
    personal=recipe['ingredients'][0]['quantity']/recipe['servings'];assert abs(float(q.input_value())-personal)<.00011
    for scale in (50,75,100,125):
        button(m,str(scale)+'%').click();assert abs(float(q.input_value())-personal*scale/100)<.00021
    m.get_by_label('自定义百分比').fill('60');button(m,'应用比例').click();expect(button(m,'保存实际记录')).to_be_disabled()
    confirm(m);q.fill('42');expect(button(m,'保存实际记录')).to_be_disabled();assert not records(p,1,day)
    confirm(m);failed_ids=[]
    def interrupted(route):
        failed_ids.append(route.request.post_data_json['id']);route.abort()
    p.route(base+'/api/diet-logs',interrupted,times=1);button(m,'保存实际记录').click();expect(m.get_by_role('alert')).to_be_visible()
    planned=write(p,m)['record'];assert planned['payload']['recipeId']==recipe['id'] and planned['payload']['ingredients'][0]['quantity']==42
    assert failed_ids==[planned['id']] and planned['payload']['source']=='planned'
    expect(m.get_by_text('按计划记录',exact=True)).to_be_visible()
    assert read(p,1,'history?id='+history['id'])['snapshot']['slots']==snapshot['slots']
    p.get_by_label('记录日期').fill(past);overview=p.get_by_role('region',name='当日摄入概览');expect(overview).to_contain_text('正餐未记录 3')
    b=article(p,'早餐');button(b,'手动记录餐食').click();b.get_by_label('餐食名称').fill('餐厅早餐');confirm(b)
    row=write(p,b)['record'];assert row['result']['perServing']['kcal'] is None and not row['payload']['ingredients']
    lunch=article(p,'午餐');button(lunch,'手动记录餐食').click();lunch.get_by_label('记录类型').select_option('skipped');lunch.get_by_label('我确认本人跳过此餐').check();assert write(p,lunch)['record']['result'] is None
    button(p,'添加加餐').click();s=article(p,'加餐 · 新增');s.get_by_label('餐食名称').fill('包装点心');button(s,'添加食材').click();s.get_by_label('搜索食品库').fill('鸡')
    choice=s.get_by_role('button',name=re.compile(r' · ')).first;choice.click();expect(s.get_by_text(re.compile('已选食品编号'))).to_be_visible()
    s.get_by_label('实际数量').fill('80');s.get_by_label('称重方式').select_option('gross');s.get_by_label('实测可食重量',exact=False).fill('50');s.get_by_label('使用包装营养标签',exact=False).check()
    for key,value in [('热量（kcal）','200'),('蛋白质（g）','8'),('碳水化合物（g）','24'),('脂肪（g）','8')]:s.get_by_label(key,exact=True).fill(value)
    button(s,'添加食材').click();extra=s.get_by_role('group',name='食材 2',exact=True);extra.get_by_label('名称',exact=True).fill('配菜');extra.get_by_label('实际数量').fill('25');extra.get_by_label('实际吃了此食材').uncheck();extra.get_by_label('烹饪状态').select_option('cooked')
    confirm(s);snack=write(p,s)['record'];first,second=snack['payload']['ingredients'];assert first['foodId'] and second['state']=='cooked' and not second['eaten']
    assert snack['result']['perServing']['kcal']==100
    button(p,'添加加餐').click();s.get_by_label('餐食名称').fill('水果摊');confirm(s);snack2=write(p,s)['record'];assert snack['id']!=snack2['id']
    expect(overview).to_contain_text('已记录 4 · 实际食用 3 · 跳过 1 · 正餐未记录 1');expect(overview).to_contain_text('100 kcal');expect(overview).to_contain_text('覆盖 33%')
    overview.scroll_into_view_if_needed();p.screenshot(path=str(artifacts/'diet-log-desktop.png'))
    p.reload();open_panel(p);p.get_by_label('记录日期').fill(past)
    stale=page(1,320);open_panel(stale);stale.get_by_label('记录日期').fill(past)
    name='加餐 · 包装点心';sm=article(stale,name);button(sm,'修改记录').click();sm.get_by_label('餐食名称').fill('陈旧副本');confirm(sm)
    assert stale.evaluate('document.documentElement.scrollWidth<=innerWidth');sm.scroll_into_view_if_needed();stale.screenshot(path=str(artifacts/'diet-log-editor-320.png'))
    current=article(p,name);button(current,'修改记录').click();expect(current.get_by_text(re.compile('已选食品编号'))).to_be_visible();expect(current.get_by_label('热量（kcal）')).to_have_value('200')
    button(current.get_by_role('group',name='食材 2',exact=True),'移除食材').click();current.get_by_label('实测可食重量',exact=False).fill('25');confirm(current)
    changed=write(p,current)['record'];assert changed['id']==snack['id'] and changed['version']==snack['version']+1 and changed['result']['perServing']['kcal']==50
    write(stale,sm,status=409);expect(sm.get_by_role('alert')).to_be_visible();assert records(stale,1,past)==records(p,1,past)
    write(p,current,'删除记录');expect(current).to_have_count(0);assert {r['id'] for r in records(p,1,past)}=={row['id'],snack2['id'],next(r['id'] for r in records(p,1,past) if r['meal']=='午餐')}
    other=page(0);open_panel(other);other.get_by_label('记录日期').fill(past);expect(other.get_by_role('region',name='当日摄入概览')).to_contain_text('已记录 0');assert not records(other,0,past)
    future=(date.fromisoformat(day)+timedelta(days=1)).isoformat();p.get_by_label('记录日期').fill(future);expect(p.get_by_text('请选择今天或过去的日期。')).to_be_visible();expect(button(p,'添加加餐')).to_have_count(0)
    browser.close();print('PASS diet log: guest + free account, plan and confirmation, date/offset, independent snacks, labels, coverage, CRUD, stale-write protection and account isolation',flush=True)
