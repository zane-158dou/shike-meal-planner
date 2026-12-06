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
import s from './weekly.module.css';
export type WeeklyBridge={account:string|null|undefined;current:()=>boolean;revision:number;apply:(r:WeeklyResult,p:Preferences,f:FitnessProfile,id:string,signal:AbortSignal)=>Promise<void>;validate:(r:WeeklyResult,p:Preferences)=>boolean};
type Props=WeeklyBridge & {sourcePeriod?:{days:number;end:string};prefs:Preferences;fitness:FitnessProfile;ready:boolean;equipment:string;pantry:string;likes:string[];dislikes:string[]};
const weights={nutrition:'营养目标匹配',budget:'预算偏好',diversity:'菜谱多样性',reuse:'食材复用',efficiency:'烹饪效率'};
const terms=(v:string)=>[...new Set(v.split(/[,，、;；\n]/).map(x=>x.trim()).filter(Boolean))];
const lines=(v:string)=>v.trim()?v.trim().split(/\n/).filter(x=>x.trim()).map(x=>x.trim().split(/[,，]/).map(w=>w.trim())):[];
export function WeeklyPanel(props:Props){
 return <WeeklyAccountPanel key={props.account??''} {...props}/>;
}
function WeeklyAccountPanel(props:Props){
 const {account,current,fitness,prefs,ready,revision}=props;
 const [attempt,retry]=useState(0),[access,setAccess]=useState({plus:false,text:'正在核实会员权益…'});
 const [memory,setMemory]=useState({likes:[] as string[],dislikes:[] as string[]}),[memoryNotice,setMemoryNotice]=useState('');
 useEffect(()=>{if(!account)return;const c=new AbortController();const live=()=>!c.signal.aborted&&current();let timer:ReturnType<typeof setTimeout>;
 const init={credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)]),headers:{'X-Shike-Expected-Account':account}} as const;
 void (async()=>{try{const res=await fetch('/api/membership',init);if(!res.ok)throw Error();const d=membershipSchema.parse(await res.json());if(!live())return;
 const left=Date.parse(d.refreshAt)-Date.now(),plus=d.plusFeaturesEnabled&&left>0;setAccess({plus,text:plus?(d.isDeveloper?'Developer 测试权限已验证；不扣个人优化次数，仍受账号并发和计算池保护。':'Plus 权益已验证'):'当前无有效 Plus 权益，仅可预览参数。Plus 购买暂未开放'});
 if(left>0)timer=setTimeout(()=>{if(live()){setAccess({plus:false,text:'正在核实会员权益…'});retry(n=>n+1);}},left);}catch{if(live())setAccess({plus:false,text:'未能核实会员权益，请重新读取。'})}})();
 void (async()=>{try{const res=await fetch('/api/memory',init);if(!res.ok)throw Error();const d=await res.json() as {enabled?:boolean;items?:{confirmed?:string;ingredient:string}[]};if(!live())return;const list=d.enabled===true&&Array.isArray(d.items)?d.items:[];const filter=(v:string)=>list.filter((i:{confirmed?:string})=>i.confirmed===v).map((i:{ingredient:string})=>i.ingredient).slice(0,8);setMemory({likes:filter('like'),dislikes:filter('dislike')});setMemoryNotice('');}catch{if(live())setMemoryNotice('未能读取已确认的饮食记忆。')}})();return()=>{c.abort();clearTimeout(timer)}},[account,current,attempt]);
 const [w,setW]=useState(defaults.weights),[preset,setPreset]=useState('默认'),[repeat,setRepeat]=useState('7'),[pantry,setPantry]=useState(''),[prices,setPrices]=useState('');
 const [costDraft,setCostDraft]=useState(emptyCostDraft),pricing=parseCostDraft(costDraft);
 const [likes,setLikes]=useState<string|null>(null),[dislikes,setDislikes]=useState<string|null>(null);
 const liked=likes??[...new Set([...props.likes,...memory.likes])].join('、'),disliked=dislikes??[...new Set([...props.dislikes,...memory.dislikes])].join('、');
 const quantities=lines(pantry), priceRows=lines(prices);
 const items=new Map(terms(props.pantry).map(name=>[name,{name} as WeeklyOptions['pantry'][number]]));for(const [name,q,unit] of quantities)items.set(name,{name,...(q?{quantity:Number(q)}:{}),...(unit?{unit}:{})});
 const parsed=weeklyOptionsSchema.safeParse({weights:w,preset,maxRepeats:Number(repeat),pantry:[...items.values()],prices:priceRows.map(([name,v])=>({name,per100g:v?Number(v):NaN})),equipment:terms(props.equipment),likes:terms(liked),dislikes:terms(disliked)});
 const [accepted,setAccepted]=useState('');
 const options=parsed.success&&quantities.every(x=>x.length<=3)&&priceRows.every(x=>x.length===2)?parsed.data:null;
 return <section className={s.panel} aria-label="高级优化参数"><div className={s.controls}><h3>七天联合优化 · 单人</h3><p role="status">{account?access.text:'登录后核实权益。Plus 购买暂未开放'}</p>{account&&!access.plus&&<button className="secondary" onClick={()=>retry(x=>x+1)}>重新读取权益</button>}
 <div className={s.buttons}>{Object.entries(weeklyPresets).map(([n,v])=><button key={n} className="secondary" aria-pressed={preset===n} onClick={()=>{setPreset(n);setW(v)}}>{n}</button>)}<button className="secondary" onClick={()=>{setW(defaults.weights);setPreset('默认');setRepeat(String(defaults.maxRepeats));setPantry('');setPrices('');setCostDraft(emptyCostDraft);setLikes(null);setDislikes(null)}}>恢复默认设置</button></div>
 <p>权重表示相对重要性，不是完成率，不改变过敏、忌口及营养安全限制。</p><div className={s.grid}>{(Object.keys(weights) as (keyof typeof weights)[]).map(k=><label key={k}>{weights[k]} <output>{w[k]}</output><input type="range" aria-label={weights[k]} min="0" max="100" value={w[k]} onChange={e=>{setPreset('自定义');setW({...w,[k]:+e.target.value})}}/></label>)}<label>同一菜谱最多出现次数<input type="number" inputMode="numeric" min="1" max="21" value={repeat} onChange={e=>setRepeat(e.target.value)}/></label></div>
 {accepted===JSON.stringify([account,revision,options])&&<p role="status">已采用所选参数。请生成七天预览；当前餐单与采购清单尚未改变。</p>}
 {account&&access.plus&&options&&<NextCyclePanel key={JSON.stringify([account,revision,fitness,prefs,options,props.sourcePeriod])} sourcePeriod={props.sourcePeriod} account={account} current={current} options={options} avoid={[...prefs.avoid,...(fitness.allergies??[]),...(fitness.exclusions??[])]} accept={next=>{if(!current())return;setAccepted(JSON.stringify([account,revision,next]));if(next.likes.length!==options.likes.length)setLikes(next.likes.join('、'));if(next.weights.efficiency!==w.efficiency){setW(next.weights);setPreset(next.preset);}}}/>}
 <details><summary>食材数量、单价与口味</summary><p>沿用档案中的设备、已有食材和已确认偏好。仅有名称时只影响优先级，不代表实际库存扣减或精确损耗。</p><div className={s.grid}><label>补充库存（每行：名称,数量,单位）<textarea maxLength={1800} value={pantry} placeholder="鸡蛋,2,个" onChange={e=>setPantry(e.target.value)}/></label><label>用户单价（每行：名称,元/100g）<textarea value={prices} maxLength={1800} placeholder="鸡蛋,1.5" onChange={e=>setPrices(e.target.value)}/></label><label>喜欢的食材<input value={liked} maxLength={600} onChange={e=>setLikes(e.target.value)}/></label><label>不喜欢的食材<input value={disliked} maxLength={600} onChange={e=>setDislikes(e.target.value)}/></label></div>{memoryNotice&&<p role="status">{memoryNotice}</p>}</details>
 <WeeklyCostControls d={costDraft} set={setCostDraft}/>{pricing===null&&<p role="alert">请检查周预算、地区、规格、可食率及日期。</p>}
 {!options&&<p role="alert">请检查库存、单价及出现次数；至少一个权重须大于零。</p>}{!ready&&<p>请先在 Fit 档案中完成四步确认，再生成预览。</p>}
 </div><WeeklyRequest key={JSON.stringify([account,revision,fitness,prefs,options,ready,access.plus,pricing!==null,pricing])} {...props} pricing={pricing??undefined} options={options} allowed={!!account&&access.plus&&ready&&pricing!==null}/></section>;
}
function WeeklyRequest({account,current,fitness,prefs,options,pricing,allowed,apply,validate}:Props & {options:WeeklyOptions|null;pricing?:WeeklyCostInput;allowed:boolean}){
 const {locale}=useI18n();
 const flight=useRef<AbortController|null>(null),[pending,wait]=useState(false),[result,preview]=useState<WeeklyResult|null>(null),[error,fail]=useState('');
 useEffect(()=>()=>{flight.current?.abort()},[]);
 const requestId=useRef<string|null>(null);
 async function generate(){
   if(!allowed||!options||!account||!current()||flight.current)return;
   const c=new AbortController();flight.current=c;wait(true);preview(null);fail('');
   const live=()=>flight.current===c&&!c.signal.aborted&&current();
   try{
     const res=await fetch('/api/weekly-optimization',{method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-Shike-Expected-Account':account,'X-Shike-Locale':locale},signal:AbortSignal.any([c.signal,AbortSignal.timeout(60000)]),body:JSON.stringify({requestId:requestId.current??=crypto.randomUUID(),preferences:prefs,fitness,options,pricing})});
     const d=await res.json().catch(()=>null) as (WeeklyResult & {error?:string;code?:string})|null;if(!live())return;
     if(!res.ok){
       // Keep the operation ID when settlement is uncertain. A definitive duplicate
       // ends recovery; only another deliberate click starts a new computation.
       if(typeof d?.code==='string' && d.code!=='WEEKLY_UNAVAILABLE')requestId.current=null;
       const seconds=res.headers.get('Retry-After');
       const fallback=locale==='en'?'Could not generate a plan. Check your membership and settings.':'无法生成餐单，请检查权益及约束。';
       const retry=seconds&&/^\d+$/.test(seconds)?(locale==='en'?` Try again in ${seconds} seconds.`:` 请在 ${seconds} 秒后重试。`):'';
       throw Error((typeof d?.error==='string'?d.error:fallback)+retry);
     }
     if(!d||!validate(d,prefs))throw Error(locale==='en'?'The result was incomplete. Your original plan was not changed.':'优化结果不完整，未更改原计划。');
     requestId.current=null;preview(d);
   }catch(e){if(live())fail(e instanceof TypeError?(locale==='en'?'The network connection was interrupted. Try again.':'网络中断，请重试。'):(e as Error).message)}
   finally{if(live())wait(false);if(flight.current===c)flight.current=null}
 }
 const applyId=useRef<string|null>(null);
 async function confirm(){if(!result||!allowed||flight.current||!current())return;const c=new AbortController();flight.current=c;wait(true);fail('');
   try{await apply(result,prefs,fitness,applyId.current??=crypto.randomUUID(),c.signal);if(!c.signal.aborted&&current())preview(null);}
   catch(e){if(!c.signal.aborted&&current())fail(e instanceof Error?e.message:'保存失败，原餐单未更改。');}
   finally{if(flight.current===c){flight.current=null;if(!c.signal.aborted&&current())wait(false);}}
 }
 function cancel(){flight.current?.abort();flight.current=null;requestId.current=null;wait(false);preview(null);fail('已取消，原计划未更改。')}
 return <div>{!result&&<button className="primary" disabled={!allowed||!options||pending} onClick={()=>{applyId.current=null;void generate();}}>生成七天优化预览</button>}{pending&&<p role="status">{result?'正在确认权益并保存…':'服务器正在计算，原计划未更改…'}</p>}{error&&<p role="alert">{error}</p>}{result&&<><WeeklyResults result={result} title="优化结果预览"/><p>确认后替换当前餐单，同步采购清单并保存账户历史。</p><button className="primary" disabled={!allowed||pending} onClick={()=>void confirm()}>确认并应用餐单</button></>}{(pending||result)&&<button className="secondary" disabled={!!result&&pending} onClick={cancel}>取消优化</button>}</div>;
}
