'use client';
import {createContext,useContext,useState,type ReactNode} from 'react';
import type {InsightsReport} from '@/lib/diet-insights';
import {exportLines,show,weeklyVersion} from '@/lib/insights-presentation';
import {useI18n} from '@/components/i18n-provider';
const macros=['kcal','protein','carbs','fat'] as const;
function Share({r}:{r:InsightsReport}){const [nutrition,setNutrition]=useState(false),[consent,confirm]=useState(false),[msg,setMsg]=useState('');const lines=exportLines(r,nutrition);
 function download(url:string,file:string){const a=document.createElement('a');a.href=url;a.download='SHIKE-Insights.'+file;a.click();}
 async function output(kind:string){if(!consent)return;try{const html='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SHIKE Insights</title><style>body{font:1rem/1.7 system-ui;max-width:40rem;margin:auto;padding:1rem}</style>'+lines.map(s=>'<p>'+s.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</p>').join('')+'</html>';
 if(kind==='打印'){const w=window.open('about:blank','_blank');if(!w)throw Error();w.opener=null;w.document.write(html);w.document.close();w.print();}
 else if(kind==='HTML'){const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));download(url,'html');setTimeout(()=>URL.revokeObjectURL(url),1000);}
 else if(kind==='PNG'){const c=document.createElement('canvas');c.width=1000;c.height=90+lines.length*60;const ctx=c.getContext('2d');if(!ctx)throw Error();ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#184938';ctx.font='24px sans-serif';lines.forEach((v,i)=>ctx.fillText(v,32,60+i*60,930));download(c.toDataURL(),'png');}
 else await navigator.share({text:lines.join('\n')});setMsg('已打开本机导出或分享。');}catch{setMsg('操作已取消或浏览器不支持，请使用 HTML 下载。');}}
 return <details><summary>分享与本机导出预览</summary><p>不会上传到公开链接。账号、体重、具体日期、备注和原始餐食均不导出。</p><label><input type="checkbox" checked={nutrition} onChange={e=>{setNutrition(e.target.checked);confirm(false);}}/>包含平均热量及蛋白质</label><blockquote>{lines.map(l=><p key={l}>{l}</p>)}</blockquote><label><input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>我同意导出或分享以上预览</label><div>{['HTML','PNG','打印',...(typeof navigator!=='undefined'&&typeof navigator.share==='function'?['系统分享']:[])].map(k=><button type="button" key={k} disabled={!consent} onClick={()=>void output(k)}>{k}</button>)}</div><small role="status">{msg}</small></details>;}
const Cache=createContext<{entries:Map<string,string>;save:(key:string,value:string)=>void}|null>(null);
export function WeeklyCacheScope({children}:{children:ReactNode}){
 const [entries,set]=useState(()=>new Map<string,string>());
 function save(key:string,value:string){set(old=>new Map([...old,[key,value] as const].slice(-8)));}
 return <Cache.Provider value={{entries,save}}>{children}</Cache.Provider>;
}
function Weekly(props:{account:string;r:InsightsReport}){
 const {locale}=useI18n();
 return <WeeklyExplanation key={JSON.stringify([props.account,locale])} {...props} locale={locale}/>;
}
function WeeklyExplanation({account,r,locale}:{account:string;r:InsightsReport;locale:'zh-CN'|'en'}){
 const [consent,set]=useState(false),[err,error]=useState(''),[busy,wait]=useState(false);
 const cache=useContext(Cache)!,version=weeklyVersion(r),cacheKey=JSON.stringify([account,version,locale]),text=cache.entries.get(cacheKey);
 const copy=locale==='en' ? {
   title:'Optional AI weekly summary',consent:'I agree to send this week’s recorded days, comparable days, and average protein to DeepSeek. This counts toward my account’s AI request and token usage.',
   generate:'Generate AI food insights',pending:'Generating the weekly summary…',unavailable:'AI is temporarily unavailable.',
 } : {
   title:'可选 AI 周报',consent:'我同意将本周记录天数、可比较天数及蛋白质均值发送给 DeepSeek；按账号 AI 次数及 Token 记账。',
   generate:'生成 AI 饮食洞察',pending:'正在读取周报…',unavailable:'AI 暂不可用。',
 };
 async function run(){
   if(!consent||busy||text)return;
   wait(true);error('');
   try {
     const res=await fetch('/api/diet-insights/explain',{method:'POST',headers:{'Content-Type':'application/json','X-Shike-Expected-Account':account,'X-Shike-Locale':locale},body:JSON.stringify({consent:true,version,requestId:crypto.randomUUID(),end:r.window.end,zone:r.window.zone}),signal:AbortSignal.timeout(70000)});
     const v=await res.json() as {explanation:string;error?:string};
     if(!res.ok){error(v.error||copy.unavailable);return;}
     cache.save(cacheKey,v.explanation);
   } catch {error(copy.unavailable);}
   finally {wait(false);}
 }
 return <details><summary>{copy.title}</summary><label><input type="checkbox" checked={consent} onChange={e=>set(e.target.checked)}/>{copy.consent}</label><button type="button" disabled={!consent||busy||!!text||!r.recordedDays} onClick={()=>void run()}>{copy.generate}</button><p role="status">{busy?copy.pending:text||err}</p></details>;
}
function WeightTrend({r}:{r:InsightsReport}){
 const days=r.days.slice(-30),values=days.flatMap(d=>[d.weight.kg,d.weight.sevenDayMean].filter((v):v is number=>v!==null));
 if(!values.length)return <p>最近 {days.length} 天没有可显示的体重测量；不使用身体档案补值。</p>;
 const lo=Math.floor(Math.min(...values))-1,hi=Math.ceil(Math.max(...values))+1;
 return <details><summary>最近 {days.length} 天体重趋势 · 实测 {days.filter(d=>d.weight.kg!==null).length} 天</summary><p>深绿：实测；灰色：近七天已测日均值。横轴按日历日期排列，缺测不连线。</p><svg role="img" aria-label={`体重趋势，纵轴 ${lo} 至 ${hi} kg，具体数值列于图后`} viewBox="0 0 300 100" style={{width:'100%',maxWidth:520}}>{days.map((d,i)=>[d.weight.kg,d.weight.sevenDayMean].map((v,j)=>v===null?null:<circle key={d.date+j} cx={6+i*288/Math.max(1,days.length-1)+j*1.5} cy={90-(v-lo)*80/(hi-lo)} r={j?1.8:3} fill={j?'#78857d':'#23614c'}/>))}</svg>{days.map(d=><p key={d.date}>{d.date} · 实测 {show(d.weight.kg)} kg · 七日均值 {show(d.weight.sevenDayMean)} kg（{d.weight.n}/7）· 已知摄入 {show(d.totals.kcal)} kcal</p>)}</details>;
}
export function Advanced({r,account}:{r:InsightsReport;account:string}){const x=r.execution,d=r.structure;
 return <><h4>计划与实际执行</h4><p>可识别历史餐次 {x.identifiable}，有可靠关联 {x.comparable}；按原计划确认 {x.identifiable?`${x.asPlanned}/${x.identifiable}`:'无分母'}。额外加餐 {x.snacks}；无可用计划的打卡 {x.unmatched}。</p>
 {x.rows.map(p=><details key={p.date+p.meal}><summary>{p.date} {p.meal} · {p.status}</summary><p>历史版本 #{p.version}（{p.created}）。原计划每人份：{p.planned.map(i=>`${i.name} ${i.quantity}${i.unit}`).join('、')}；实际确认：{p.actual?.map(i=>`${i.name} ${i.quantity}${i.unit}`).join('、')||'无已确认食材'}。</p><p>原计划 / 已记录小计：{macros.map(k=>`${k} ${show(p.plannedMacros[k])} / ${show(p.actualMacros?.[k])}`).join(' · ')}</p></details>)}
 <h4>饮食结构及来源</h4><p>{d.observations} 次食材观察，{d.diversity} 种食材，{d.unknownMeals} 餐未列食材。按出现次数：{d.categories.map(([c,n])=>`${c} ${n}`).join('，')||'无样本'}。已知蛋白质主要来源：{d.protein.map(([name,n])=>`${name} ${show(n)} g`).join('，')||'未知'}。</p><p>已记录营养小计（至少 80% 观察有值）：{d.nutrients.map(n=>`${n.key} ${show(n.knownSum)} ${n.key==='fiber'?'g':'mg'} (${n.n}/${n.total})`).join(' · ')}。</p>
 <h4>训练与体重</h4>{r.training.map(g=><p key={String(g.key)}>{g.key===true?'历史训练日':g.key===false?'历史休息日':'状态未知'}：打卡 {g.recorded}/{g.days} 天，已知日均热量 {show(g.kcalMean)} kcal（{g.known} 天）；平均蛋白质目标差 {show(g.proteinDifference)} g（{g.compared} 天）。</p>)}<p>每日体重与七日移动平均见打卡日历。短期变化不代表脂肪变化或疾病风险。</p>
 <WeightTrend r={r}/>
 <h4>下一周期建议</h4><p>{r.comparableDays<r.window.length?'可优先确认实际份量及历史目标，增加可比较的记录。':'可参考已确认的食材与份量安排下一周。'} 这些记录不是诊断，也不会自动调整热量目标。</p><Share r={r}/>{r.window.length===7&&<Weekly account={account} r={r}/>}</>;}
