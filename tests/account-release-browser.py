from playwright.sync_api import sync_playwright,expect
import json,re,pathlib,traceback,time,sys,os
# Invoked only by the disposable local runner. Never load a production session or URL.
root=pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS']); base,users=json.loads(os.environ['SHIKE_RELEASE_FIXTURE']); passed=[]; failed=[];events=[]; ext=[]
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base), 'test fixture must be loopback'
def test(n,f):
 try: start=time.perf_counter(); f(); passed.append(n); print(round(time.perf_counter()-start,3),'PASS',n,flush=True)
 except Exception as e: failed.append(n); print('FAIL',n,repr(e),flush=True); traceback.print_exc()
def btn(p,n): return p.get_by_role('button',name=n,exact=True)
def api(p,i,url):
 r=p.request.get(base+'/api/'+url,headers={'X-Shike-Expected-Account':users[i][0]}); assert r.ok,(url,r.status,r.text());return r.json()
def layout(p):
 vals=p.evaluate('''() => [innerWidth,document.documentElement.scrollWidth,...[...document.querySelectorAll('[role=dialog],dialog')].filter(x=>x.clientWidth).map(x=>[x.clientWidth,x.scrollWidth])]''');print('widths',vals);assert vals[0]>=vals[1] and all(x+1>=y for x,y in vals[2:]),vals
def snap(p,name):p.screenshot(path=str(root/('stage8-'+name+'.png')))
with sync_playwright() as pl:
 br=pl.chromium.launch(channel=os.getenv('SHIKE_BROWSER_CHANNEL') or None,args=['--disable-background-networking','--no-proxy-server']);
 def page(i,width,seed=False):
  c=br.new_context(locale='zh-CN',viewport={'width':width,'height':860},service_workers='block'); c.add_cookies([{'name':'__Host-shike_session','value':users[i][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}]); c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else (ext.append(r.request.url),r.abort())[-1]); p=c.new_page();p.set_default_timeout(6500); p.on('response',lambda r:events.append([i,r.request.method,r.url.split('/api/')[-1],r.status]) if '/api/' in r.url else None);p.on('pageerror',lambda e:print('pageerror',e)); p.on('dialog',lambda d:d.accept());
  if seed:p.add_init_script("localStorage.setItem('shike.share.checks.v1.abc-def',JSON.stringify(['synthetic-check']))")
  p.goto(base); expect(btn(p,'计划历史与收藏')).to_be_enabled();return p
 p=page(0,1366,True); q=page(1,320); mobile=page(0,390)
 def featured_planning():
  for plan in (q,p):
   nav=plan.locator('.desktop-nav:visible, .mobile-nav:visible')
   btn(nav,'规划').click()
   ai=btn(plan,'AI 定制计划')
   expect(ai).to_be_enabled()
   assert ai.evaluate("(el) => getComputedStyle(el).backgroundColor")!='rgba(0, 0, 0, 0)'
   fit=plan.get_by_role('navigation',name='规划功能').get_by_role('button',name='健身饮食',exact=True)
   assert fit.bounding_box()['height']>=44
   fit.click()
   expect(plan.get_by_label('年龄（岁）')).to_be_visible()
   layout(plan)
  snap(p,'desktop-featured-planning')
  q.emulate_media(reduced_motion='reduce')
  assert q.locator('.fit-icon').evaluate("(el) => getComputedStyle(el,'::after').animationName")=='none'
  q.emulate_media(reduced_motion='no-preference')
 test('Planning modules are accessible on mobile and desktop with reduced-motion support',featured_planning)
 def appearance():
  html=q.locator('html')
  q.emulate_media(color_scheme='light')
  expect(html).to_have_attribute('data-theme','light',timeout=2500)
  btn(q.locator('.mobile-nav'),'我的').click()
  btn(q,'设置与备份').click()
  btn(q,'外观').click()
  daytime=q.get_by_role('radio',name='白天',exact=True)
  night=q.get_by_role('radio',name='夜晚',exact=True)
  system=q.get_by_role('radio',name='跟随系统',exact=True)
  expect(system).to_be_checked()
  q.get_by_text('夜晚',exact=True).click()
  expect(html).to_have_attribute('data-theme','dark')
  dark_bg=html.evaluate("(el) => getComputedStyle(el).backgroundColor")
  snap(q,'320-appearance')
  q.reload()
  expect(html).to_have_attribute('data-theme','dark')
  expect(btn(q,'计划历史与收藏')).to_be_enabled()
  btn(q.locator('.mobile-nav'),'我的').click()
  btn(q,'设置与备份').click()
  btn(q,'外观').click()
  expect(night).to_be_checked()
  q.get_by_text('白天',exact=True).click()
  expect(daytime).to_be_checked()
  expect(html).to_have_attribute('data-theme','light')
  assert html.evaluate("(el) => getComputedStyle(el).backgroundColor")!=dark_bg
  q.emulate_media(color_scheme='dark')
  expect(html).to_have_attribute('data-theme','light')
  q.get_by_text('跟随系统',exact=True).click()
  expect(html).to_have_attribute('data-theme','dark')
  btn(q,'关闭设置').click()
  layout(q)
  snap(q,'320-featured-night')
  nav=q.get_by_role('navigation',name='手机导航')
  for label in ('采购','记录','规划','今日','我的'):
   destination=btn(nav,label)
   destination.click()
   expect(destination).to_have_attribute('aria-current','page')
   expect(html).to_have_attribute('data-theme','dark')
   layout(q)
  btn(nav,'今日').click()
  q.emulate_media(color_scheme='light')
  expect(html).to_have_attribute('data-theme','light')
 test('appearance persists and system theme follows live OS changes',appearance)
 def generation():
  assert api(p,0,'history')['items']==[];p.evaluate("location.hash='planner'");btn(p,'本地菜谱规划').click();expect(p.get_by_text('已同步',exact=True)).to_be_visible(); rows=api(p,0,'history')['items'];assert len(rows)==1 and rows[0]['method']=='local',rows;item=api(p,0,'history?id='+rows[0]['id']);assert item['snapshot']['slots'] and item['snapshot']['mode']=='ordinary';snap(p,'desktop-plan');layout(p)
 test('ordinary local generation autosaves',generation)
 def check():
  btn(p,'查看清单').click();cb=p.locator('.ingredient-row input').first
  with p.expect_response(lambda r:'/api/history' in r.url and r.request.method=='POST') as pending: cb.click()
  assert pending.value.ok;rows=api(p,0,'history')['items'];assert len(rows)==1 and rows[0]['version']>=2;assert len(api(p,0,'history?id='+rows[0]['id'])['snapshot']['checked'])==1
 def fav():
  btn(p,'管理菜单').click()
  with p.expect_response(lambda r:'/api/history' in r.url and r.request.method=='POST') as rr:btn(p,'收藏菜谱组合').click()
  assert rr.value.ok;assert len(api(mobile,0,'history?favorites=1')['items'])==1 and not api(q,1,'history?favorites=1')['items']
 test('combo favorite synced and isolated',fav)
 test('checked item persists as version',check)
 def restore():
  btn(mobile,'计划历史与收藏').click();btn(mobile,'最新详情').click();expect(mobile.get_by_role('region',name='版本详情')).to_be_visible();layout(mobile);snap(mobile,'390-history');btn(mobile,'恢复此版本').click();expect(mobile.get_by_text('已同步',exact=True)).to_be_visible();r=api(mobile,0,'history')['items'];assert len(r)==2;assert api(mobile,0,'history?id='+r[0]['id'])['snapshot']['checked']==api(mobile,0,'history?id='+r[1]['id'])['snapshot']['checked'];btn(mobile,'查看清单').click();btn(mobile,'已买').click();expect(mobile.locator('.ingredient-row.done')).to_have_count(1)
 test('fresh device restore and checked UI',restore)
 def isolation():
  assert api(q,1,'history')['items']==[];a=api(p,0,'history')['items'][0]['id'];r=q.request.get(base+'/api/history?id='+a,headers={'X-Shike-Expected-Account':users[1][0]}); assert r.status==404,r.status;b=btn(q,'计划历史与收藏');b.focus();b.press('Enter');expect(q.get_by_text('没有符合条件的记录。')).to_be_visible();snap(q,'320-history');layout(q);q.keyboard.press('Escape');expect(b).to_be_focused()
 test('account B empty and cannot read A, 320 keyboard',isolation)
 def mem():
  mobile.keyboard.press('Escape');btn(mobile,'账户').click();btn(mobile,'记忆与隐私').click();btn(mobile,'同意并开启偏好学习').click();mobile.get_by_label('食材名称').fill('西兰花');btn(mobile,'记为喜欢').click();expect(mobile.get_by_text('你确认喜欢',exact=False)).to_be_visible();assert api(mobile,0,'memory')['items'][0]['confirmed']=='like'; assert api(q,1,'memory')['items']==[];snap(mobile,'390-memory');layout(mobile);mobile.set_viewport_size({'width':320,'height':860});snap(mobile,'320-memory');layout(mobile);btn(mobile,'忘记').click();expect(btn(mobile,'忘记')).to_have_count(0);btn(mobile,'关闭偏好学习').click();expect(btn(mobile,'同意并开启偏好学习')).to_be_visible();assert api(mobile,0,'memory')=={'enabled':False,'items':[]} or (not api(mobile,0,'memory')['enabled'] and api(mobile,0,'memory')['items']==[])
 test('memory enable confirm forget disable, isolation and layout',mem)
 def guest():
  c=br.new_context(locale='zh-CN',viewport={'width':390,'height':844},service_workers='block');c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort());g=c.new_page();g.goto(base+'/#planner');btn(g,'本地菜谱规划').click();g.wait_for_function("JSON.parse(localStorage.getItem('shike.workspace.v1'))?.slots?.length > 0");btn(g,'查看清单').click();expect(g.locator('.ingredient-row').first).to_be_visible();snap(g,'guest');assert g.request.get(base+'/api/membership').status==401
  # Explicit guest consent uses A after fresh-device restore checks are complete.
  before=len(api(p,0,'history')['items']);posts=[];g.on('request',lambda r:posts.append(r.method) if r.url.endswith('/api/account-data') and r.method=='POST' else None);c.add_cookies([{'name':'__Host-shike_session','value':users[0][1],'domain':'127.0.0.1','path':'/','secure':True,'httpOnly':True,'sameSite':'Strict'}]);g.reload();agree=btn(g,'同意并导入到当前账号');expect(agree).to_have_count(1);assert not posts and len(api(g,0,'history')['items'])==before
  g.set_viewport_size({'width':320,'height':760})
  btn(g.locator('.mobile-nav'),'今日').click()
  prompt=g.get_by_role('region',name='导入本机游客数据')
  later=btn(prompt,'稍后再说')
  skip=btn(prompt,'跳过导入')
  for action in (agree,later,skip):
   assert action.bounding_box()['height']>=44, 'Guest import actions need a 44px touch target'
   assert float(action.evaluate("(el) => parseFloat(getComputedStyle(el).borderTopWidth)"))>=1
  assert agree.evaluate("(el) => getComputedStyle(el).backgroundColor")!=later.evaluate("(el) => getComputedStyle(el).backgroundColor")
  body_size=g.locator('body').evaluate("(el) => parseFloat(getComputedStyle(el).fontSize)")
  for description in (prompt.locator('p').last,g.locator('.plan-intro-copy > p')):
   assert 12<=description.evaluate("(el) => parseFloat(getComputedStyle(el).fontSize)",timeout=6500)<body_size
  prompt.locator('summary').click()
  expect(prompt.locator('details li').first).to_be_visible()
  layout(g)
  snap(g,'320-guest-import')
  later.click()
  expect(prompt.get_by_role('status')).to_have_text('本次暂不导入。')
  btn(prompt,'查看导入预览').click()
  skip.click()
  expect(prompt.get_by_role('status')).to_have_text('已跳过，游客记录仍在本机。')
  g.reload()
  expect(btn(prompt,'查看导入预览')).to_be_visible()
  assert not posts
  btn(prompt,'查看导入预览').click()
  with g.expect_response(lambda r:r.url.endswith('/api/account-data') and r.request.method=='POST') as rr:agree.click()
  assert rr.value.ok and rr.value.json()['status']=='complete';g.reload();expect(btn(g,'查看导入预览')).to_be_visible();assert len(posts)==1 and len(api(g,0,'history')['items'])==before+1;c.close()
 test('guest plan and shopping without account',guest)
 def first_meal_from_library():
  first=page(0,390)
  nav=first.get_by_role('navigation',name='手机导航')
  btn(nav,'规划').click()
  btn(first.get_by_role('navigation',name='规划功能'),'菜谱库').click()
  btn(first,'番茄鸡蛋盖饭').click()
  dialog=first.get_by_role('dialog')
  btn(dialog,'加入计划').click()
  day=dialog.get_by_label('用餐日期').input_value()
  dialog.get_by_label('餐次',exact=True).select_option('午餐')
  with first.expect_response(lambda r:r.url==base+'/api/history' and r.request.method=='POST' and r.request.post_data_json['action']=='save') as saved:
   btn(dialog,'加入这餐').click()
   first.wait_for_function("() => !document.querySelector('dialog[open]') || document.querySelector('dialog[open] [role=alert]')")
   assert not dialog.get_by_role('alert').count(),dialog.get_by_role('alert').all_text_contents()
  assert saved.value.ok,saved.value.text()
  expect(first).to_have_url(re.compile('#plan$'))
  snapshot=api(first,0,'history?id='+saved.value.json()['id'])['snapshot']
  assert snapshot['startDate']==day and snapshot['preferences']['meals']==['午餐'] and len(snapshot['slots'])==1
  assert snapshot['slots'][0]['recipe']['title']=='番茄鸡蛋盖饭' and snapshot['shopping']
  first.context.close()
 test('first recipe creates and syncs a single meal for the chosen date',first_meal_from_library)
 fp=page(0,1366);btn(fp,'账户').click()
 def setnum(name,value):fp.locator('[name="'+name+'"]:visible').fill(str(value))
 def diet():
  btn(fp,'饮食档案').click()
  for k,v in [('people',2),('days',2),('maxMinutes',45),('budget',90),('allergies','花生')]:setnum(k,v)
  for k,v in [('diet','balanced'),('pattern','omnivore')]:fp.locator('[name='+k+']').select_option(v)
  fp.locator('input[name=meals]').first.check()
  with fp.expect_response(lambda r:r.url.endswith('/api/profile') and r.request.method=='PUT') as rr:btn(fp,'保存饮食档案').click()
  assert rr.value.ok and api(mobile,0,'profile')['dietary']['hard']['allergies']==['花生'];assert not api(q,1,'profile')['dietary']
 test('dietary hard limits saved on device A read on device B',diet)
 def first_meal_respects_allergies():
  fresh=page(0,390)
  history=api(fresh,0,'history')['items']
  btn(fresh.get_by_role('navigation',name='手机导航'),'规划').click()
  btn(fresh.get_by_role('navigation',name='规划功能'),'菜谱库').click()
  btn(fresh,'花生酱香蕉吐司').click()
  dialog=fresh.get_by_role('dialog')
  btn(dialog,'加入计划').click()
  btn(dialog,'加入这餐').click()
  expect(dialog.get_by_role('alert')).to_contain_text('不符合饮食限制')
  assert api(fresh,0,'history')['items']==history
  fresh.context.close()
 test('a conflicting meal shows an error and leaves account history intact',first_meal_respects_allergies)
 def fitness():
  import datetime
  btn(fp,'健身档案').click()
  for k,v in [('age',32),('height',175),('weight',70),('startDate',datetime.date.today().isoformat())]:setnum(k,v)
  for k,v in [('sex','male'),('activity','light'),('goal','maintain')]:fp.locator('[name='+k+']').select_option(v)
  fp.locator('[name=confirmed]').check()
  def save():
   with fp.expect_response(lambda r:r.url.endswith('/api/profile') and r.request.method=='PUT') as rr:btn(fp,'保存健身档案并计算').click()
   assert rr.value.ok,rr.value.text();return api(mobile,0,'profile')
  first=save()['current'];setnum('weight',72);fp.locator('[name=confirmed]').check();second=save();assert first['id']!=second['current']['id'] and first in second['history'] and not api(q,1,'profile')['current'];snap(fp,'fitness')
 test('fitness recalculation preserves immutable original snapshot',fitness)
 def member(pg,i,tier,status,width):
  pg=page(i,width);btn(pg,'账户').click();btn(pg,'会员与额度').click()
  summary=pg.get_by_role('region',name='会员与额度概览')
  expect(summary).to_be_visible();expect(pg.get_by_text('尚未开放付费购买')).to_be_visible()
  expect(summary.get_by_role('button',name='升级 Plus')).to_have_count(0)
  data=api(pg,i,'membership')
  assert (data['tier'],data['status'])==(tier,status),data
  assert data['purchaseAvailable']==False
  current=summary.get_by_role('article',name=tier.title(),exact=True)
  for interval,label in [('daily','每日 AI 额度'),('monthly','每月 AI 额度')]:
   bar=current.get_by_role('progressbar',name=label,exact=True)
   expect(bar).to_have_attribute('value',str(data['ai'][interval]['remaining']))
   expect(bar).to_have_attribute('max',str(data['ai'][interval]['limit']))
  summary.scroll_into_view_if_needed();layout(pg);snap(pg,str(width)+'-membership');pg.context.close()
 test('active Plus desktop',lambda:member(p,0,'plus','active',1366))
 test('expired Plus effective Free mobile',lambda:member(q,1,'free','expired',320))
 test('Plus device B mobile',lambda:member(mobile,0,'plus','active',390))
 def offline():
  pg=page(1,390);pg.route('**/api/membership',lambda r:r.abort());btn(pg,'账户').click();btn(pg,'会员与额度').click();expect(pg.get_by_text('无法连接会员服务，请检查网络后重试。')).to_be_visible();pg.unroute('**/api/membership');btn(pg,'重新读取会员信息').click();expect(pg.get_by_role('region',name='会员与额度概览')).to_be_visible()
 test('simulated network interruption then real recovery',offline)
 def quota():
  data=api(q,1,'membership');assert data['quota']['remaining']==0,data
  r=q.request.post(base+'/api/plan',data={'provider':'deepseek','preferences':{'people':1,'days':1,'maxMinutes':45,'budget':90,'diet':'balanced','meals':['晚餐'],'avoid':[]}},headers={'Origin':base,'X-Shike-Expected-Account':users[1][0]});print('quota response',r.status,r.text());assert r.status==429 and r.json()['code']=='AI_DAILY_LIMIT'
 test('real plan request denied before upstream',quota)
 def owner():
  r=q.request.get(base+'/api/membership',headers={'X-Shike-Expected-Account':users[0][0]});assert r.status==401 and not r.json().get('quota')
 test('stale account binding rejected',owner)
 print('RESULT',len(passed),len(failed),'external browser requests blocked',len(ext),'failures',failed);br.close();sys.exit(bool(failed))
