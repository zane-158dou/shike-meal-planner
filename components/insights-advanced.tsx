'use client';
import {createContext,useContext,useState,type ReactNode} from 'react';
import type {InsightsReport} from '@/lib/diet-insights';
import {weeklyVersion} from '@/lib/insights-presentation';
import {advancedInsightsCopy,insightLabel,insightNumber,localizedInsightExport} from '@/lib/insights-advanced-copy';
import {useI18n} from '@/components/i18n-provider';
const macros=['kcal','protein','carbs','fat'] as const;
type ShareAction='html'|'png'|'print'|'share';
function Share({r}:{r:InsightsReport}){const {locale}=useI18n(),copy=advancedInsightsCopy(locale);const [nutrition,setNutrition]=useState(false),[consent,confirm]=useState(false),[msg,setMsg]=useState<'exported'|'exportError'|null>(null);const lines=localizedInsightExport(locale,r,nutrition);
 const actions:ShareAction[]=['html','png','print'];if(typeof navigator!=='undefined'&&typeof navigator.share==='function')actions.push('share');
 function download(url:string,file:string){const a=document.createElement('a');a.href=url;a.download='SHIKE-Insights.'+file;a.click();}
 async function output(kind:ShareAction){if(!consent)return;try{const html=`<!doctype html><html lang="${locale==='en'?'en':'zh'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SHIKE Insights</title><style>body{font:1rem/1.7 system-ui;max-width:40rem;margin:auto;padding:1rem}</style>`+lines.map(s=>'<p>'+s.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</p>').join('')+'</html>';
 if(kind==='print'){const w=window.open('about:blank','_blank');if(!w)throw Error();w.opener=null;w.document.write(html);w.document.close();w.print();}
 else if(kind==='html'){const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));download(url,'html');setTimeout(()=>URL.revokeObjectURL(url),1000);}
 else if(kind==='png'){const c=document.createElement('canvas');c.width=1000;c.height=90+lines.length*60;const ctx=c.getContext('2d');if(!ctx)throw Error();ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#184938';ctx.font='24px sans-serif';lines.forEach((v,i)=>ctx.fillText(v,32,60+i*60,930));download(c.toDataURL(),'png');}
 else await navigator.share({text:lines.join('\n')});setMsg('exported');}catch{setMsg('exportError');}}
 return <details><summary>{copy.shareTitle}</summary><p>{copy.privacy}</p><label><input type="checkbox" checked={nutrition} onChange={e=>{setNutrition(e.target.checked);confirm(false);}}/>{copy.includeNutrition}</label><blockquote>{lines.map(l=><p key={l}>{l}</p>)}</blockquote><label><input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>{copy.shareConsent}</label><div>{actions.map(k=><button type="button" key={k} disabled={!consent} onClick={()=>void output(k)}>{copy.actions[k]}</button>)}</div><small role="status">{msg&&copy[msg]}</small></details>;}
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
 const copy=advancedInsightsCopy(locale);
 async function run(){
   if(!consent||busy||text)return;
   wait(true);error('');
   try {
     const res=await fetch('/api/diet-insights/explain',{method:'POST',headers:{'Content-Type':'application/json','X-Shike-Expected-Account':account,'X-Shike-Locale':locale},body:JSON.stringify({consent:true,version,requestId:crypto.randomUUID(),end:r.window.end,zone:r.window.zone}),signal:AbortSignal.timeout(70000)});
     const v=await res.json() as {explanation:string;error?:string};
     if(!res.ok){error(v.error||copy.aiUnavailable);return;}
     cache.save(cacheKey,v.explanation);
   } catch {error(copy.aiUnavailable);}
   finally {wait(false);}
 }
 return <details><summary>{copy.aiTitle}</summary><label><input type="checkbox" checked={consent} onChange={e=>set(e.target.checked)}/>{copy.aiConsent}</label><button type="button" disabled={!consent||busy||!!text||!r.recordedDays} onClick={()=>void run()}>{copy.aiGenerate}</button><p role="status">{busy?copy.aiPending:text||err}</p></details>;
}
function WeightTrend({r}:{r:InsightsReport}){
 const {locale}=useI18n(),copy=advancedInsightsCopy(locale);
 const days=r.days.slice(-30),values=days.flatMap(d=>[d.weight.kg,d.weight.sevenDayMean].filter((v):v is number=>v!==null));
 if(!values.length)return <p>{copy.trendEmpty(days.length)}</p>;
 const lo=Math.floor(Math.min(...values))-1,hi=Math.ceil(Math.max(...values))+1;
 return <details><summary>{copy.trendTitle(days.length,days.filter(d=>d.weight.kg!==null).length)}</summary><p>{copy.trendLegend}</p><svg role="img" aria-label={copy.trendLabel(lo,hi)} viewBox="0 0 300 100" style={{width:'100%',maxWidth:520}}>{days.map((d,i)=>[d.weight.kg,d.weight.sevenDayMean].map((v,j)=>v===null?null:<circle key={d.date+j} cx={6+i*288/Math.max(1,days.length-1)+j*1.5} cy={90-(v-lo)*80/(hi-lo)} r={j?1.8:3} fill={j?'#78857d':'#23614c'}/>))}</svg>{days.map(d=><p key={d.date}>{copy.trendDay(d.date,insightNumber(locale,d.weight.kg),insightNumber(locale,d.weight.sevenDayMean),d.weight.n,insightNumber(locale,d.totals.kcal))}</p>)}</details>;
}
export function Advanced({r,account}:{r:InsightsReport;account:string}){const x=r.execution,d=r.structure;
 const {locale}=useI18n(),copy=advancedInsightsCopy(locale);
 const label=(value:string)=>insightLabel(locale,value),show=(value:number|null|undefined)=>insightNumber(locale,value),listSeparator=locale==='en'?', ':'，';
 const ingredients=(items:typeof x.rows[number]['planned'])=>items.map(i=>`${i.name} ${i.quantity}${i.unit}`).join(locale==='en'?', ':'、');
 return <><h4>{copy.plan}</h4><p>{copy.execution(x)}</p>
 {x.rows.map(p=><details key={p.date+p.meal}><summary>{p.date} {label(p.meal)} · {label(p.status)}</summary><p>{copy.row(p.version,p.created,ingredients(p.planned),p.actual?ingredients(p.actual):'')}</p><p>{copy.subtotal(macros.map(k=>`${label(k)} ${show(p.plannedMacros[k])} / ${show(p.actualMacros?.[k])}`).join(' · '))}</p></details>)}
 <h4>{copy.structure}</h4><p>{copy.categories(d,d.categories.map(([c,n])=>`${label(c)} ${n}`).join(listSeparator),d.protein.map(([name,n])=>`${name} ${show(n)} g`).join(listSeparator))}</p><p>{copy.nutrients(d.nutrients.map(n=>`${label(n.key)} ${show(n.knownSum)} ${n.key==='fiber'?'g':'mg'} (${n.n}/${n.total})`).join(' · '))}</p>
 <h4>{copy.training}</h4>{r.training.map(g=><p key={String(g.key)}>{copy.trainingDay(g,show(g.kcalMean),show(g.proteinDifference))}</p>)}<p>{copy.dailyWeight}</p>
 <WeightTrend r={r}/>
 <h4>{copy.next}</h4><p>{r.comparableDays<r.window.length?copy.nextShort:copy.nextComplete} {copy.nextNote}</p><Share r={r}/>{r.window.length===7&&<Weekly account={account} r={r}/>}</>;}
