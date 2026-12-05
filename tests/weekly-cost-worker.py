"""Loopback-only API integration via run-account-release.py --weekly-cost-only."""
import datetime, json, os, pathlib, re, time, urllib.request, urllib.error, uuid
base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base)
def req(path, body, status, user=0, expected=None):
    owner, token=users[user]
    headers={'Cookie':'__Host-shike_session='+token,'X-Shike-Expected-Account':expected or owner,'Origin':base,'Content-Type':'application/json'}
    r=urllib.request.Request(base+path,headers=headers,data=json.dumps(body).encode() if body is not None else None)
    for attempt in range(3):
        try: res=urllib.request.urlopen(r,timeout=35)
        except urllib.error.HTTPError as e: res=e
        with res: raw=res.read()
        if res.status!=503 or not raw.startswith(b'Your worker restarted mid-request') or attempt==2: break
        time.sleep(1)  # Wrangler's Windows watcher can restart immediately after boot.
    assert res.status==status,(path,res.status,raw[:180]);return json.loads(raw)
newid=lambda:str(uuid.uuid4())
today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date().isoformat()
preferences=dict(people=1,days=7,meals=['晚餐'],diet='balanced',avoid=[],maxMinutes=60,budget=100)
fitness=dict(age=25,heightCm=175,weightKg=70,sex='male',activity='sedentary',goal='maintain',trainingDays=[3],trainingCalories=400,startDate=today,periodSupport=False,confirmed=True)
options=dict(preset='默认',weights=dict(nutrition=100,budget=60,diversity=70,reuse=80,efficiency=60),maxRepeats=7,pantry=[],prices=[],equipment=[],likes=[],dislikes=[])
pricing=dict(region=dict(country='CN',maxAgeDays=3),mode='soft',budgetMinor=9000,adjustments=[dict(name='大米',ediblePercent=100,reference=dict(currency='CNY',spec='500g',mode='pack',minor=500,date=today))])
body=dict(preferences=preferences,fitness=fitness,options=options,pricing=pricing,requestId=newid()); api='/api/weekly-optimization'
req(api,body,403,user=1);req(api,body,401,expected=users[1][0]);req(api,dict(body,pricing=dict(pricing,snapshotId='a'*64)),400)
start=time.perf_counter();r=req(api,body,200);latency=round(1000*(time.perf_counter()-start),1);w=r['weeklyReport'];b=w['optimized']['basket'];assert 0<b['coverage']<1 and b['totalMinor'] is None and w['pricing']['upstreamReads']==0
snapshot=dict(method='fitness',mode='fitness',preferences=preferences,slots=r['slots'],fitnessPlan=r['fitnessPlan'],weeklyReport=w,startDate=today,reports=r['nutritionReports'],checked=[],extras=[])
save=dict(action='save',id=newid(),title='Local fixture',expectedVersion=0,snapshot=snapshot)
req('/api/history?id='+save['id'],None,404);req('/api/history',dict(save,snapshot=dict(snapshot,weeklyReport=dict(w,pricing=dict(w['pricing'],budgetMinor=1)))),422);req('/api/history',save,422,user=1)
assert req('/api/history',save,200)['version']==1
req(api,dict(body,requestId=newid(),pricing=dict(pricing,mode='hard')),422)
data=dict(environment='loopback workerd + disposable D1, synthetic CNY reference; not live market prices',slots=len(r['slots']),wallMs=latency,states=w['states'],iterations=w['iterations'],upstreamReads=w['pricing']['upstreamReads'],coverage=b['coverage'],knownSubtotalMinor=b['subtotalMinor'],totalMinor=b['totalMinor'],expiredPreview=403,ownerMismatch=401,forgedInput=400,unsavedBeforeConfirmation=404,tamperedApply=422,crossAccountApply=422,confirmedSave=200,hardIncomplete=422)
print(json.dumps(data),flush=True);(pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])/'weekly-cost-worker.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
