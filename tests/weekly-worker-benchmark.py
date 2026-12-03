"""Only called by run-account-release.py --weekly-bench; never contacts a production service."""
import json, os, pathlib, re, time, urllib.error, urllib.request, uuid

base, users = json.loads(os.environ['SHIKE_RELEASE_FIXTURE'])
assert re.fullmatch(r'http://127\.0\.0\.1:\d+',base)
account,session=users[0]
options={'preset':'默认','weights':dict(nutrition=100,budget=60,diversity=70,reuse=80,efficiency=60),'maxRepeats':7,'pantry':[],'prices':[],'equipment':[],'likes':[],'dislikes':[]}
fitness=dict(age=25,heightCm=175,weightKg=70,sex='male',activity='sedentary',goal='maintain',trainingDays=[3],trainingCalories=400,startDate='2026-12-02',periodSupport=False,confirmed=True)
prefs=dict(people=1,days=7,meals=['晚餐'],diet='balanced',avoid=[],maxMinutes=60,budget=100)
cases=[('seven dinners, training/rest',{}, {},{}),('all three meals',{}, {'meals':['早餐','午餐','晚餐']},{}),('different adult profile',{'age':36,'sex':'female','weightKg':58,'heightCm':162,'activity':'light','trainingDays':[]},{'meals':['午餐']},{}),('short time, tight repeats',{}, {'maxMinutes':10},{'maxRepeats':1})]
rows=[]
for name,body,preferences,opts in cases:
    payload={'requestId':str(uuid.uuid4()),'fitness':dict(fitness,**body),'preferences':dict(prefs,**preferences),'options':dict(options,**opts)}
    req=urllib.request.Request(base+'/api/weekly-optimization',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json','Origin':base,'X-Shike-Expected-Account':account,'Cookie':'__Host-shike_session='+session})
    start=time.perf_counter()
    try:r=urllib.request.urlopen(req,timeout=45)
    except urllib.error.HTTPError as e:r=e
    with r: status=r.status;raw=r.read()
    row={'case':name,'http':status,'latencyMs':round((time.perf_counter()-start)*1000,1),'responseBytes':len(raw),'workerCpuMs':None}
    data=json.loads(raw)
    if status==200:
        report=data['weeklyReport'];row.update({k:report[k] for k in ('algorithmVersion','databaseVersion','candidates','states','iterations','elapsedMs','baseline','optimized')});row['slots']=len(data['slots']);row['coverageMin']=min(v['coverage'] for v in data['nutritionReports'].values());assert row['slots']==7*len(payload['preferences']['meals']) and row['coverageMin']==1
    else:row.update(error=data.get('code'));assert status==422,(name,status,row)
    rows.append(row);print(name,status,row.get('slots'),row['latencyMs'],flush=True)
assert any(r.get('baseline') is not None for r in rows), 'no fair comparison was measured'
assert any(r['http']==422 for r in rows), 'infeasibility not exercised'
out=pathlib.Path(os.environ['SHIKE_RELEASE_ARTIFACTS'])/'weekly-worker.json'
out.write_text(json.dumps({'environment':'local Wrangler workerd + disposable D1, synthetic profiles; wall time, not Cloudflare CPU billing','cases':rows},ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(out,flush=True)
