"use client";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { Activity, ArrowRight, ChevronDown, LoaderCircle, Sparkles } from "lucide-react";
import { buildFitnessPlan, type FitnessProfile, type TrainingSession, type NutritionTarget } from "@/lib/fitness";
import { TrainingEditor } from './training-editor';
import { TrainingTemplates } from './training-templates';
import type { Preferences } from "@/lib/meal-engine";
import type { DietaryProfile } from '@/lib/profile-types';
import type {FitnessDefaults} from '@/lib/profile-types';
import {normalizeFitnessDefaults} from '@/lib/fitness-defaults';
import {readGuest,useFitnessAutosave,type FitnessSync} from './fitness-autosave';
import { FitnessTargetReview } from './fitness-target-review';
import {WeeklyPanel,type WeeklyBridge} from './weekly-panel';

const stages=["身体数据","健身目标","训练计划","饮食与采购"];
const mealNames=["早餐","午餐","晚餐"];
const goals={maintain:["维持体重","以日常消耗为目标"],gain:["增肌","温和增加能量"],lose:["温和减脂","小幅调整，不快速减重"],recovery:["健康饮食与恢复","保持能量，均衡搭配"]} as const;
const split=(text:string)=>[...new Set(text.split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean))];
export const macroText=(t:NutritionTarget)=>`${Math.round(t.kcal)} kcal · 蛋白质 ${Math.round(t.protein)} g · 碳水 ${Math.round(t.carbs)} g · 脂肪 ${Math.round(t.fat)} g`;
type Props={dietary:DietaryProfile|null;initialFitness:FitnessProfile|null;saving:boolean;onSaveDefaults?:(p:Preferences,soft:Partial<DietaryProfile['soft']>)=>Promise<void>;startDate:string;busy:boolean;generating:boolean;ready:boolean;available:boolean;error:string;onSettings:()=>void;onGenerate:(p:Preferences,f:FitnessProfile,note:string,localOnly?:boolean)=>Promise<void>; onCancel:()=>void};
type PanelProps=Props & {sync:FitnessSync;weekly:WeeklyBridge;nextCycleRef?:Ref<(days:number,end:string)=>void>};
export function FitnessPanel(props:PanelProps){
 const owner=props.weekly.account;
 const [guest,setGuest]=useState(()=>owner!==undefined?readGuest():null),[migration,setMigration]=useState<FitnessDefaults|null>(null),[reset,setReset]=useState(0);
 const local=owner===null?guest:migration, seed=local?{...local.input,startDate:props.startDate,periodSupport:owner===null&&!!local.input.periodSupport}:props.initialFitness;
 return <FitnessDraft {...props} key={reset} initialFitness={seed} saved={migration?undefined:owner===null?guest??undefined:props.sync.initial} migration={migration} reopened={reset>0}
  importGuest={owner&&guest&&!migration?()=>{setMigration(guest);setReset(n=>n+1);}:undefined} dismissGuest={()=>setGuest(null)}
  deleted={()=>{setGuest(null);setMigration(null);setReset(n=>n+1);}}/>;
}
function FitnessDraft({nextCycleRef,weekly,dietary,initialFitness:f,saving,onSaveDefaults,startDate:menuStart,busy,generating,ready,available,error,onGenerate,onCancel,sync,saved,migration,importGuest,dismissGuest,deleted,reopened}:PanelProps & {saved?:FitnessDefaults;migration:FitnessDefaults|null;importGuest?:()=>void;dismissGuest:()=>void;deleted:()=>void;reopened:boolean}){
 const [advanced,setAdvanced]=useState(false);
 const d=dietary?.defaults,h=dietary?.hard,s=dietary?.soft;
 const [open,setOpen]=useState(reopened),[step,setStep]=useState(0),[issue,setIssue]=useState("");
 const [cycleStart,setCycleStart]=useState(''),startDate=advanced&&cycleStart?cycleStart:menuStart;
 const [sourcePeriod,setSourcePeriod]=useState<{days:number;end:string}>();
 useImperativeHandle(nextCycleRef,()=>(days:number,end:string)=>{setSourcePeriod({days,end});const day=new Date();day.setDate(day.getDate()+1);setCycleStart(day.toLocaleDateString('sv-SE'));setOpen(true);setAdvanced(true);requestAnimationFrame(()=>{const b=document.getElementById('fit-entry');b?.focus();b?.scrollIntoView({block:'start'});});},[]);
 const [age,setAge]=useState(String(f?.age??'')),[weight,setWeight]=useState(String(f?.weightKg??'')),[height,setHeight]=useState(String(f?.heightCm??'')),[sex,setSex]=useState<string>(f?.sex??'');
 const [activity,setActivity]=useState<FitnessProfile['activity']>(f?.activity??'sedentary'),[goal,setGoal]=useState<FitnessProfile['goal']>(f?.goal??'maintain');
 const [editorVersion,setEditorVersion]=useState(0);
 const [sessions,setSessions]=useState<TrainingSession[]>(()=> (f?.sessions??f?.trainingDays.map(weekday=>({weekday,sport:'mixed' as const,minutes:30,activeKcal:f.trainingCalories}))??[]).map((s:TrainingSession)=>s.mode||s.activeKcal===undefined?s:{...s,mode:'manual',manualKcal:s.activeKcal})),[pattern,setPattern]=useState<NonNullable<FitnessProfile['dietaryPattern']>>(h&&h.dietaryPattern!=='omnivore'?h.dietaryPattern:f?.dietaryPattern??'omnivore');
 const [allergies,setAllergies]=useState([...new Set([...(h?.allergies??[]),...(f?.allergies??[])])].join('、')),[avoid,setAvoid]=useState([...new Set([...(h?.exclusions??[]),...(f?.exclusions??[]),...(d?.avoid??[])])].join('、')),[lactose,setLactose]=useState(!!(h?.lactoseFree||f?.lactoseFree)),[period,setPeriod]=useState(f?.periodSupport??false),[confirmed,setConfirmed]=useState(!!(saved||migration));
 const [persist,setPersist]=useState(!!saved),[sensitive,setSensitive]=useState(!!saved?.sensitiveConsent);
 const [temporary,setTemporary]=useState<TrainingSession[]|null>(null);
 const [soft,setSoft]=useState<string[]>([...new Set([...(s?.flavors??[]),...(d?.diet==='protein'?['高蛋白']:[])])]),[gear,setGear]=useState(s?.equipment.join('、')??''),[pantry,setPantry]=useState(s?.pantry.join('、')??''),[note,setNote]=useState('');
 const [basicDays,setDays]=useState(d?.days??3),[meals,setMeals]=useState(d?.meals??mealNames),[budget,setBudget]=useState(String(d?.budget??0)),[minutes,setMinutes]=useState(d?.maxMinutes??30);
 const days=advanced?7:basicDays;
 const prefs:Preferences={people:1,days,meals,diet:soft.includes('高蛋白')?'protein':d?.diet==='protein'?'balanced':d?.diet??'balanced',avoid:d?.avoid??[],maxMinutes:minutes,budget:+budget};
 const extra=[s?.liked.length&&`喜欢：${s.liked.join('、')}`,s?.disliked.length&&`不喜欢：${s.disliked.join('、')}`,s?.cuisines.length&&`菜系：${s.cuisines.join('、')}`,s?.methods.length&&`做法：${s.methods.join('、')}`,s?.skill&&`厨艺：${s.skill}`].filter(Boolean);
 const heading=useRef<HTMLHeadingElement>(null);
 const profile:FitnessProfile={age:+age,heightCm:+height,weightKg:+weight,sex:sex as FitnessProfile['sex'],activity,goal,sessions:temporary??sessions,trainingDays:(temporary??sessions).map(s=>s.weekday),trainingCalories:0,periodSupport:period,confirmed,startDate,allergies:split(allergies),exclusions:split(avoid),lactoseFree:lactose,dietaryPattern:pattern};
 let validation=''; const plan=(()=>{try{return buildFitnessPlan(profile,days,meals)}catch(e){validation=(e as Error).message;return null}})();
 let candidate:string|null=null;
 try {const {startDate:date,periodSupport,...input}=profile;void date;
   candidate=JSON.stringify(normalizeFitnessDefaults({input:{...input,sessions,trainingDays:sessions.map(s=>s.weekday),...(sensitive?{periodSupport}:{})},sensitiveConsent:sensitive}));
 }catch{/* An incomplete or invalid draft must never replace validated defaults. */}
 const auto=useFitnessAutosave(weekly.account,sync,candidate,persist,!!saved,migration,deleted);
 function go(n:number){
   const trigger=document.activeElement;
   setStep(n);setIssue('');
   requestAnimationFrame(()=>{
     // Announce the new step, but do not steal focus if the user already picked a field.
     if(document.activeElement===trigger||document.activeElement===document.body)heading.current?.focus();
   });
 }
 function next(){try{if(step===0)buildFitnessPlan({...profile,goal:'maintain',sessions:[],trainingDays:[],confirmed:true},1,['晚餐']);else if(step===1)buildFitnessPlan({...profile,sessions:[],trainingDays:[],confirmed:true},1,['晚餐']);else if(step===2)buildFitnessPlan({...profile,confirmed:true},1,['晚餐']);else {if(!plan)throw Error(validation);if(!budget.trim()||!Number.isFinite(+budget)||+budget<0||+budget>10000)throw Error('请输入 0–10000 元的预算。');if([profile.allergies!,profile.exclusions!].some(a=>a.length>20||a.some(v=>v.length>40)))throw Error('每类限制最多 20 项，每项不超过 40 字。')}go(step+1)}catch(e){setIssue((e as Error).message)}}
 const first=plan?.days[0];
 return <section className="fit-panel" id="fitness" aria-labelledby="fit-title">
 <button id="fit-entry" type="button" disabled={!ready&&!open} className="fit-header" aria-expanded={open} aria-controls="fit-body" onClick={()=>setOpen(!open)}>
   <span className="fit-icon"><Activity aria-hidden="true"/></span>
   <span className="fit-heading"><strong id="fit-title">食刻 Fit · 健身饮食规划</strong><span>{first?`${first.date} · ${first.training?'训练日':'休息日'} · 目标 ${first.target.kcal} kcal`:'按训练日和休息日安排每日营养与三餐'}</span></span>
   <span className="fit-disclosure"><ChevronDown size={19} aria-hidden="true"/></span>
 </button>
 <div id="fit-body" className="fit-body" hidden={!open}>{open&&<>
 <div className="fit-actions" role="group" aria-label="规划模式"><button className="secondary" aria-pressed={!advanced} onClick={()=>setAdvanced(false)}>基础营养规划</button><button className="secondary" aria-pressed={advanced} onClick={()=>setAdvanced(true)}>高级营养优化 · PLUS</button></div>
 {importGuest&&<div><p>本机有游客档案。不会自动导入或显示；导入后请检查并重新授权保存至当前账户。</p><button className="secondary" onClick={importGuest}>读取游客档案到当前草稿</button> <button className="secondary" onClick={dismissGuest}>不迁移</button></div>}
 {migration&&!persist&&<p>正在查看本机游客草稿，尚未写入账户。授权后替换当前账户健身档案并移除游客副本，不迁移经期设置。</p>}
 {(candidate||persist||f)&&<div className="field"><p>长期档案包括身体参数、目标、固定训练与已确认的饮食限制。日期、本次训练和口味不随档案保存。</p>
 {(!persist&&candidate)&&<button className="secondary" onClick={()=>setPersist(true)}>{weekly.account?'同意自动保存到当前账户':'同意自动保存到此设备（游客）'}</button>}
 {(candidate||persist)&&<label><input type="checkbox" checked={sensitive} onChange={e=>setSensitive(e.target.checked)}/>单独同意在健身档案中保存经期设置</label>}
 <small role="status">{auto.status==='conflict'?'另一设备已更新档案。为防止覆盖，请重新读取后再编辑。':auto.status==='failed'?'健身档案保存失败。':persist&&!candidate?'数据尚未通过验证，未保存。':auto.status==='pending'?'更改待保存…':auto.status==='saving'?'正在保存健身档案…':auto.status==='saved'?'健身档案已保存。':''}</small>
 {auto.status==='failed'&&<button className="secondary" onClick={auto.retry}>重试保存</button>}{auto.status==='conflict'&&<button className="secondary" onClick={()=>location.reload()}>放弃草稿并重新读取</button>}
 {(persist||(!migration&&f))&&<button className="secondary" disabled={auto.status==='saving'||auto.deleting||auto.status==='conflict'} onClick={()=>{if(window.confirm('删除当前健身档案并停止自动保存？独立保存的营养快照、历史菜单与实际打卡保留。'))auto.remove();}}>删除健身档案</button>}</div>}
 {advanced&&<label className="field">本次七天预览开始日期<input type="date" value={startDate} onChange={e=>setCycleStart(e.target.value)}/><small>仅在确认应用餐单后替换当前计划。</small></label>}
 <div className="fit-stephead">{step<4&&<small>SHIKE FIT　/　档案 {String(step+1).padStart(2,'0')} / 04</small>}<h2 ref={heading} tabIndex={-1}>{stages[step]??'确认你的营养目标'}</h2>{step<4&&<div className="fit-track" aria-hidden="true">{stages.map((s,i)=><i key={s} data-active={i<=step}/>)}</div>}</div>
 {step===0&&<><p>以下数据用于代谢估算。未授权自动保存时，更改仅用于本次规划。</p><div className="fit-fields">{([{id:'age',label:'年龄（岁）',value:age,set:setAge,min:19,max:78},{id:'weight',label:'体重（kg）',value:weight,set:setWeight,min:30,max:250},{id:'height',label:'身高（cm）',value:height,set:setHeight,min:120,max:220}]).map(f=><label className="field" key={f.id} htmlFor={'fit-'+f.id}>{f.label}<input id={'fit-'+f.id} type="number" inputMode={f.id==='age'?'numeric':'decimal'} step={f.id==='age'?1:.1} min={f.min} max={f.max} placeholder={`${f.min}–${f.max}`} value={f.value} onChange={e=>f.set(e.target.value)}/></label>)}<label className="field">生理性别（公式）<select id="fit-sex" value={sex} onChange={e=>setSex(e.target.value)}><option value="">请选择</option><option value="male">男性公式</option><option value="female">女性公式</option></select></label></div></>}
 {step===1&&<><div className="fit-choices">{(Object.keys(goals) as (keyof typeof goals)[]).map(g=><button key={g} aria-pressed={goal===g} onClick={()=>setGoal(g)}><b>{goals[g][0]}</b><small>{goals[g][1]}</small></button>)}</div><label className="field">非训练日常活动<select value={activity} onChange={e=>setActivity(e.target.value as typeof activity)}><option value="sedentary">久坐为主</option><option value="light">轻度走动</option><option value="active">较多走动</option></select></label><p className="fine-print">请勿计入专门训练，以免重复计算消耗。</p></>}
 {step===2&&<><label className="fit-check"><input type="checkbox" checked={temporary!==null} onChange={e=>{setTemporary(e.target.checked?[...sessions]:null);setEditorVersion(n=>n+1);}}/>仅调整本次训练（不修改固定安排）</label><TrainingEditor key={editorVersion} sessions={temporary??sessions} onChange={temporary!==null?setTemporary:setSessions} weight={+weight} age={+age}/>
 {weekly.account!==undefined&&<TrainingTemplates key={weekly.account??'guest'} owner={weekly.account} sessions={temporary??sessions} onApply={restored=>{(temporary!==null?setTemporary:setSessions)(restored);setEditorVersion(n=>n+1);setIssue('');}}/>}</>}
 {step===3&&<><h3>必须满足的限制</h3><div className="fit-fields"><label className="field">饮食方式<select value={pattern} onChange={e=>setPattern(e.target.value as typeof pattern)}>{Object.entries({omnivore:'普通饮食',vegetarian:'蛋奶素',vegan:'纯素',halal:'清真需求'}).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label><label className="field">过敏食物<input value={allergies} maxLength={300} placeholder="如：花生、虾" onChange={e=>setAllergies(e.target.value)}/></label><label className="field">明确不吃的食材<input value={avoid} maxLength={300} placeholder="用顿号分隔" onChange={e=>setAvoid(e.target.value)}/></label></div><label className="fit-check"><input type="checkbox" checked={lactose} onChange={e=>setLactose(e.target.checked)}/>乳糖不耐受</label><p className="fine-print">无法确认加工配料、清真认证或交叉接触，请核对包装和厨房环境。</p><h3>口味与采购偏好</h3><div className="meal-toggles">{['不吃辣','低油','高蛋白'].map(v=><button key={v} aria-pressed={soft.includes(v)} onClick={()=>setSoft(a=>a.includes(v)?a.filter(x=>x!==v):[...a,v])}>{v}</button>)}</div><div className="fit-fields">{[{t:'烹饪设备',v:gear,set:setGear},{t:'已有食材',v:pantry,set:setPantry},{t:'额外需求',v:note,set:setNote}].map(f=><label className="field" key={f.t}>{f.t}<input value={f.v} maxLength={120} onChange={e=>f.set(e.target.value)}/></label>)}<label className="field">预算（元，0 不限）<input type="number" inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label><label className="field">每餐备餐时间<select value={minutes} onChange={e=>setMinutes(+e.target.value)}>{[...new Set([15,30,45,60,minutes])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} 分钟以内</option>)}</select></label><label className="field">规划天数<select id="fit-days" disabled={advanced} value={days} onChange={e=>setDays(+e.target.value)}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} 天</option>)}</select></label></div><fieldset className="field"><legend>安排餐次 · 从 {startDate} 开始</legend><div className="meal-toggles">{mealNames.map(m=><button key={m} aria-pressed={meals.includes(m)} onClick={()=>setMeals(a=>a.includes(m)?a.length>1?a.filter(v=>v!==m):a:[...a,m])}>{m}</button>)}</div></fieldset><label className="fit-check"><input type="checkbox" checked={period} onChange={e=>setPeriod(e.target.checked)}/>希望获得经期饮食照顾（可选，不改变热量）</label><label className="fit-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span><b>我确认适用本功能</b><small>仅供 19–78 岁健康成年人。妊娠、哺乳、进食障碍或需要医疗营养管理时请咨询专业人员。</small></span></label></>}
 {step===4&&plan&&<FitnessTargetReview plan={plan} hasTraining={profile.trainingDays.length>0} profileSummary={`${age} 岁 · ${height} cm · ${weight} kg · ${goals[goal][0]}`}/>}
 {issue&&<p role="alert" className="inline-error">{issue}</p>}{error&&<p className="inline-error" role="alert">{error}</p>}
 <div className="fit-actions">{step>0&&<button className="secondary" disabled={busy} onClick={()=>go(step-1)}>上一步</button>}{step<4?<button className="primary" onClick={next}>{step===3?'查看营养目标':'继续'}<ArrowRight size={16}/></button>:!advanced&&<button className="primary" disabled={!ready||busy||!plan} onClick={()=>void onGenerate(prefs,profile,[...extra,...soft,gear&&`设备：${gear}`,pantry&&`已有食材：${pantry}`,note].filter(Boolean).join('；').slice(0,2000))}>{generating?<LoaderCircle className="spin"/>:<Sparkles size={16}/>} {generating?'已发送，等待服务器…':!available?'本地生成并替换当前计划':'生成并替换当前计划'}</button>}{generating&&<button className="secondary" onClick={onCancel}>取消请求</button>}</div>
 {step===4&&!advanced&&available&&<button className="secondary" disabled={!ready||busy||!plan} onClick={()=>void onGenerate(prefs,profile,'',true)}>本地生成并替换当前计划</button>}
 {onSaveDefaults&&step>=3&&<><button className="secondary" disabled={busy||saving} onClick={()=>void onSaveDefaults({...prefs,people:d?.people??1},{flavors:soft,equipment:split(gear),pantry:split(pantry)})}>保存为默认偏好</button><p className="fine-print">此按钮仅保存用餐安排、口味、设备和已有食材。健身档案使用上方的独立授权。</p></>}
 {advanced&&<WeeklyPanel {...weekly} sourcePeriod={sourcePeriod} prefs={prefs} fitness={profile} ready={step===4&&!!plan&&ready&&!busy} equipment={gear} pantry={pantry} likes={s?.liked??[]} dislikes={s?.disliked??[]}/>}
 </>}</div></section>
}
