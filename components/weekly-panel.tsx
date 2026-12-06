"use client";
import {useEffect,useRef,useState} from 'react';
import type {FitnessProfile} from '@/lib/fitness';
import {NextCyclePanel} from './next-cycle-panel';
import type {Preferences} from '@/lib/meal-engine';
import {defaultWeeklyOptions as defaults,weeklyOptionsSchema,weeklyPresets,type WeeklyOptions} from '@/lib/weekly-options';
import {membershipSchema} from './membership-panel';
import {WeeklyResults,type WeeklyResult} from './weekly-results';
import {emptyCostDraft,parseCostDraft,WeeklyCostControls} from './weekly-cost-controls';
import type {WeeklyCostInput} from '@/lib/weekly-cost-input';
import {useI18n} from '@/components/i18n-provider';
import {weeklyPanelCopy} from '@/lib/weekly-panel-copy';
import s from './weekly.module.css';
export type WeeklyBridge={account:string|null|undefined;current:()=>boolean;revision:number;apply:(r:WeeklyResult,p:Preferences,f:FitnessProfile,id:string,signal:AbortSignal)=>Promise<void>;validate:(r:WeeklyResult,p:Preferences)=>boolean};
type Props=WeeklyBridge & {sourcePeriod?:{days:number;end:string};prefs:Preferences;fitness:FitnessProfile;ready:boolean;equipment:string;pantry:string;likes:string[];dislikes:string[]};
const terms=(v:string)=>[...new Set(v.split(/[,，、;；\n]/).map(x=>x.trim()).filter(Boolean))];
const lines=(v:string)=>v.trim()?v.trim().split(/\n/).filter(x=>x.trim()).map(x=>x.trim().split(/[,，]/).map(w=>w.trim())):[];
export function WeeklyPanel(props:Props){
 return <WeeklyAccountPanel key={props.account??''} {...props}/>;
}
function WeeklyAccountPanel(props:Props){
 const {account,current,fitness,prefs,ready,revision}=props;
 const {locale}=useI18n(),copy=weeklyPanelCopy(locale);
 const [attempt,retry]=useState(0),[access,setAccess]=useState({plus:false,status:'checking' as 'checking'|'developer'|'plus'|'noPlus'|'accessError'});
 const [memory,setMemory]=useState({likes:[] as string[],dislikes:[] as string[]}),[memoryError,setMemoryError]=useState(false);
 useEffect(()=>{if(!account)return;const c=new AbortController();const live=()=>!c.signal.aborted&&current();let timer:ReturnType<typeof setTimeout>;
 const init={credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),headers:{'X-Shike-Expected-Account':account}} as const;
 void (async()=>{try{const res=await fetch('/api/membership',init);if(!res.ok)throw Error();const d=membershipSchema.parse(await res.json());if(!live())return;
 const left=Date.parse(d.refreshAt)-Date.now(),plus=d.plusFeaturesEnabled&&left>0;setAccess({plus,status:plus?(d.isDeveloper?'developer':'plus'):'noPlus'});
 if(left>0)timer=setTimeout(()=>{if(live()){setAccess({plus:false,status:'checking'});retry(n=>n+1);}},left);}catch{if(live())setAccess({plus:false,status:'accessError'})}})();
 void (async()=>{try{const res=await fetch('/api/memory',init);if(!res.ok)throw Error();const d=await res.json() as {enabled?:boolean;items?:{confirmed?:string;ingredient:string}[]};if(!live())return;const list=d.enabled===true&&Array.isArray(d.items)?d.items:[];const filter=(v:string)=>list.filter((i:{confirmed?:string})=>i.confirmed===v).map((i:{ingredient:string})=>i.ingredient).slice(0,8);setMemory({likes:filter('like'),dislikes:filter('dislike')});setMemoryError(false);}catch{if(live())setMemoryError(true)}})();return()=>{c.abort();clearTimeout(timer)}},[account,current,attempt]);
 const [w,setW]=useState(defaults.weights),[preset,setPreset]=useState('默认'),[repeat,setRepeat]=useState('7'),[pantry,setPantry]=useState(''),[prices,setPrices]=useState('');
 const [costDraft,setCostDraft]=useState(emptyCostDraft),pricing=parseCostDraft(costDraft);
 const [likes,setLikes]=useState<string|null>(null),[dislikes,setDislikes]=useState<string|null>(null);
 const liked=likes??[...new Set([...props.likes,...memory.likes])].join('、'),disliked=dislikes??[...new Set([...props.dislikes,...memory.dislikes])].join('、');
 const quantities=lines(pantry), priceRows=lines(prices);
 const items=new Map(terms(props.pantry).map(name=>[name,{name} as WeeklyOptions['pantry'][number]]));for(const [name,q,unit] of quantities)items.set(name,{name,...(q?{quantity:Number(q)}:{}),...(unit?{unit}:{})});
 const parsed=weeklyOptionsSchema.safeParse({weights:w,preset,maxRepeats:Number(repeat),pantry:[...items.values()],prices:priceRows.map(([name,v])=>({name,per100g:v?Number(v):NaN})),equipment:terms(props.equipment),likes:terms(liked),dislikes:terms(disliked)});
 const [accepted,setAccepted]=useState('');
 const options=parsed.success&&quantities.every(x=>x.length<=3)&&priceRows.every(x=>x.length===2)?parsed.data:null;
 return <section className={s.panel} aria-label={copy.region}><div className={s.controls}><h3>{copy.heading}</h3><p role="status">{account?copy[access.status]:copy.signIn}</p>{account&&!access.plus&&<button className="secondary" onClick={()=>retry(x=>x+1)}>{copy.refresh}</button>}
 <div className={s.buttons}>{Object.entries(weeklyPresets).map(([n,v])=><button key={n} className="secondary" aria-pressed={preset===n} onClick={()=>{setPreset(n);setW(v)}}>{copy.presets[n]??n}</button>)}<button className="secondary" onClick={()=>{setW(defaults.weights);setPreset('默认');setRepeat(String(defaults.maxRepeats));setPantry('');setPrices('');setCostDraft(emptyCostDraft);setLikes(null);setDislikes(null)}}>{copy.reset}</button></div>
 <p>{copy.weightHelp}</p><div className={s.grid}>{(Object.keys(copy.weights) as (keyof typeof copy.weights)[]).map(k=><label key={k}>{copy.weights[k]} <output>{w[k]}</output><input type="range" aria-label={copy.weights[k]} min="0" max="100" value={w[k]} onChange={e=>{setPreset('自定义');setW({...w,[k]:+e.target.value})}}/></label>)}<label>{copy.repeat}<input type="number" inputMode="numeric" min="1" max="21" value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></div>
 {accepted===JSON.stringify([account,revision,options])&&<p role="status">{copy.accepted}</p>}
 {account&&access.plus&&options&&<NextCyclePanel key={JSON.stringify([account,revision,fitness,prefs,options,props.sourcePeriod])} sourcePeriod={props.sourcePeriod} account={account} current={current} options={options} avoid={[...prefs.avoid,...(fitness.allergies??[]),...(fitness.exclusions??[])]} accept={next=>{if(!current())return;setAccepted(JSON.stringify([account,revision,next]));if(next.likes.length!==options.likes.length)setLikes(next.likes.join('、'));if(next.weights.efficiency!==w.efficiency){setW(next.weights);setPreset(next.preset);}}}/>}
 <details><summary>{copy.details}</summary><p>{copy.detailsHelp}</p><div className={s.grid}><label>{copy.pantry}<textarea maxLength={1800} value={pantry} placeholder={copy.pantryExample} onChange={e=>setPantry(e.target.value)}/></label><label>{copy.prices}<textarea value={prices} maxLength={1800} placeholder={copy.priceExample} onChange={e=>setPrices(e.target.value)}/></label><label>{copy.likes}<input value={liked} maxLength={600} onChange={e=>setLikes(e.target.value)}/></label><label>{copy.dislikes}<input value={disliked} maxLength={600} onChange={e=>setDislikes(e.target.value)}/></label></div>{memoryError&&<p role="status">{copy.memoryError}</p>}</details>
 <WeeklyCostControls d={costDraft} set={setCostDraft}/>{pricing===null&&<p role="alert">{copy.pricingError}</p>}
 {!options&&<p role="alert">{copy.optionsError}</p>}{!ready&&<p>{copy.notReady}</p>}
 </div><WeeklyRequest key={JSON.stringify([account,revision,fitness,prefs,options,ready,access.plus,pricing!==null,pricing])} {...props} pricing={pricing??undefined} options={options} allowed={!!account&&access.plus&&ready&&pricing!==null}/></section>;
}
type RequestIssue='incomplete'|'network'|'timeout'|'generateError'|'cancelled'|{kind:'generateError'|'saveError';message?:string;locale:'zh-CN'|'en';seconds?:string};
function WeeklyRequest({account,current,fitness,prefs,options,pricing,allowed,apply,validate}:Props & {options:WeeklyOptions|null;pricing?:WeeklyCostInput;allowed:boolean}){
 const {locale}=useI18n(),copy=weeklyPanelCopy(locale);
 const flight=useRef<AbortController|null>(null),[pending,wait]=useState(false),[result,preview]=useState<WeeklyResult|null>(null),[issue,fail]=useState<RequestIssue|null>(null);
 const error=typeof issue==='string'?copy[issue]:issue?(issue.locale===locale&&issue.message?issue.message:copy[issue.kind])+(issue.seconds?copy.retryIn(issue.seconds):''):null;
 useEffect(()=>()=>{flight.current?.abort()},[]);
 const requestId=useRef<string|null>(null);
 async function generate(){
   if(!allowed||!options||!account||!current()||flight.current)return;
   const c=new AbortController();flight.current=c;wait(true);preview(null);fail(null);
   const live=()=>flight.current===c&&!c.signal.aborted&&current();
   try{
     const res=await fetch('/api/weekly-optimization',{method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-Shike-Expected-Account':account,'X-Shike-Locale':locale},signal:AbortSignal.any([c.signal,AbortSignal.timeout(60000)]),body:JSON.stringify({requestId:requestId.current??=crypto.randomUUID(),preferences:prefs,fitness,options,pricing})});
     const d=await res.json().catch(()=>null) as (WeeklyResult & {error?:string;code?:string})|null;if(!live())return;
     if(!res.ok){
       // Keep the operation ID when settlement is uncertain. A definitive duplicate
       // ends recovery; only another deliberate click starts a new computation.
       if(typeof d?.code==='string' && d.code!=='WEEKLY_UNAVAILABLE')requestId.current=null;
       const seconds=res.headers.get('Retry-After');
       fail({kind:'generateError',locale,message:typeof d?.error==='string'?d.error:undefined,seconds:seconds&&/^\d+$/.test(seconds)?seconds:undefined});return;
     }
     if(!d||!validate(d,prefs)){fail('incomplete');return;}
     requestId.current=null;preview(d);
   }catch(e){if(live())fail(e instanceof TypeError?'network':e instanceof Error&&e.name==='TimeoutError'?'timeout':'generateError')}
   finally{if(live())wait(false);if(flight.current===c)flight.current=null}
 }
 const applyId=useRef<string|null>(null);
 async function confirm(){if(!result||!allowed||flight.current||!current())return;const c=new AbortController();flight.current=c;wait(true);fail(null);
   try{await apply(result,prefs,fitness,applyId.current??=crypto.randomUUID(),c.signal);if(!c.signal.aborted&&current())preview(null);}
   catch(e){if(!c.signal.aborted&&current())fail({kind:'saveError',locale:'zh-CN',message:e instanceof Error?e.message:undefined});}
   finally{if(flight.current===c){flight.current=null;if(!c.signal.aborted&&current())wait(false);}}
 }
 function cancel(){flight.current?.abort();flight.current=null;requestId.current=null;wait(false);preview(null);fail('cancelled')}
 return <div>{!result&&<button className="primary" disabled={!allowed||!options||pending} onClick={()=>{applyId.current=null;void generate();}}>{copy.generate}</button>}{pending&&<p role="status">{result?copy.saving:copy.calculating}</p>}{error&&<p role="alert">{error}</p>}{result&&<><WeeklyResults result={result} title={copy.result}/><p>{copy.confirmHelp}</p><button className="primary" disabled={!allowed||pending} onClick={()=>void confirm()}>{copy.confirm}</button></>}{(pending||result)&&<button className="secondary" disabled={!!result&&pending} onClick={cancel}>{copy.cancel}</button>}</div>;
}
