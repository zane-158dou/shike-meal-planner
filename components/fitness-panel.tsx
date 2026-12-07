"use client";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { Activity, ArrowRight, LoaderCircle, Sparkles } from "lucide-react";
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
import { useI18n } from '@/components/i18n-provider';
import { fullSiteUrl, isWeaveFox } from '@/lib/site-runtime';
import { mealLabel } from '@/locales/recipes/messages';
import type { Locale } from '@/lib/i18n';

const english: Readonly<Record<string, string>> = {
 '身体数据':'Body measurements','健身目标':'Fitness goal','训练计划':'Training plan','饮食与采购':'Diet and shopping',
 '维持体重':'Maintain weight','以日常消耗为目标':'Match daily energy expenditure','增肌':'Build muscle','温和增加能量':'Increase energy intake gradually',
 '温和减脂':'Gradual fat loss','小幅调整，不快速减重':'Make a small adjustment, not rapid weight loss','健康饮食与恢复':'Healthy eating and recovery','保持能量，均衡搭配':'Maintain energy with balanced meals',
 '健身饮食规划':'Fitness Nutrition Planner','按训练日和休息日安排每日营养与三餐':'Plan daily nutrition and meals for training and rest days',
 '规划模式':'Planning mode','基础营养规划':'Basic nutrition planning','高级营养优化 · PLUS':'Advanced nutrition optimization · PLUS',
 '本机有游客档案。不会自动导入或显示；导入后请检查并重新授权保存至当前账户。':'This device has a guest profile. It won’t be imported or shown automatically. After importing it, review it and give permission to save it to this account.',
 '读取游客档案到当前草稿':'Load guest profile into this draft','不迁移':'Don’t import',
 '正在查看本机游客草稿，尚未写入账户。授权后替换当前账户健身档案并移除游客副本，不迁移经期设置。':'You’re viewing the guest draft on this device. It hasn’t been saved to your account. Granting permission replaces the account’s fitness profile and removes the guest copy. Menstrual-cycle settings are not imported.',
 '长期档案包括身体参数、目标、固定训练与已确认的饮食限制。日期、本次训练和口味不随档案保存。':'Your saved profile includes body measurements, goals, recurring training and confirmed dietary restrictions. Dates, one-time training changes and flavor preferences are not saved with it.',
 '同意自动保存到当前账户':'Allow autosave to this account','同意自动保存到此设备（游客）':'Allow autosave on this device (guest)',
 '单独同意在健身档案中保存经期设置':'Separately allow saving menstrual-cycle settings in the fitness profile',
 '另一设备已更新档案。为防止覆盖，请重新读取后再编辑。':'Another device updated this profile. Reload before editing to avoid overwriting it.',
 '健身档案保存失败。':'Couldn’t save the fitness profile.','数据尚未通过验证，未保存。':'The information is not yet valid and hasn’t been saved.',
 '更改待保存…':'Changes pending…','正在保存健身档案…':'Saving fitness profile…','健身档案已保存。':'Fitness profile saved.',
 '重试保存':'Retry saving','放弃草稿并重新读取':'Discard draft and reload','删除健身档案':'Delete fitness profile',
 '删除当前健身档案并停止自动保存？独立保存的营养快照、历史菜单与实际打卡保留。':'Delete this fitness profile and stop autosaving? Separately saved nutrition snapshots, past menus and check-ins will be kept.',
 '本次七天预览开始日期':'Start date for this seven-day preview','仅在确认应用餐单后替换当前计划。':'Your current plan changes only after you confirm and apply the menu.',
 '确认你的营养目标':'Confirm your nutrition targets','以下数据用于代谢估算。未授权自动保存时，更改仅用于本次规划。':'These measurements are used to estimate metabolism. Unless you allow autosave, changes apply only to this plan.',
 '年龄（岁）':'Age (years)','体重（kg）':'Weight (kg)','身高（cm）':'Height (cm)','生理性别（公式）':'Biological sex (for the formula)',
 '请选择':'Select an option','男性公式':'Male formula','女性公式':'Female formula','非训练日常活动':'Daily activity outside training',
 '久坐为主':'Mostly sedentary','轻度走动':'Light activity','较多走动':'More active','请勿计入专门训练，以免重复计算消耗。':'Exclude dedicated workouts to avoid counting their energy expenditure twice.',
 '仅调整本次训练（不修改固定安排）':'Adjust training for this plan only (keep the recurring schedule)',
 '必须满足的限制':'Required restrictions','饮食方式':'Dietary pattern','普通饮食':'Omnivore','蛋奶素':'Lacto-ovo vegetarian','纯素':'Vegan','清真需求':'Halal requirement',
 '过敏食物':'Food allergies','如：花生、虾':'E.g., peanuts, shrimp','明确不吃的食材':'Ingredients to exclude','用顿号分隔':'Separate with commas',
 '乳糖不耐受':'Lactose intolerance','无法确认加工配料、清真认证或交叉接触，请核对包装和厨房环境。':'We can’t verify processed ingredients, halal certification or cross-contact. Check packaging and your kitchen environment.',
 '口味与采购偏好':'Flavor and shopping preferences','不吃辣':'Not spicy','低油':'Less oil','高蛋白':'High protein',
 '烹饪设备':'Cooking equipment','已有食材':'Ingredients on hand','额外需求':'Other requests','预算（元，0 不限）':'Budget (CNY, 0 for no limit)',
 '每餐备餐时间':'Prep time per meal','规划天数':'Number of days','希望获得经期饮食照顾（可选，不改变热量）':'Include dietary support during menstruation (optional; does not change calories)',
 '我确认适用本功能':'I confirm this feature is appropriate for me','仅供 19–78 岁健康成年人。妊娠、哺乳、进食障碍或需要医疗营养管理时请咨询专业人员。':'For healthy adults aged 19–78 only. Consult a professional if you are pregnant, breastfeeding, have an eating disorder or need medical nutrition care.',
 '上一步':'Back','查看营养目标':'Review nutrition targets','继续':'Continue','已发送，等待服务器…':'Request sent; waiting for the server…',
 '本地生成并替换当前计划':'Generate locally and replace the current plan','生成并替换当前计划':'Generate and replace the current plan','取消请求':'Cancel request',
 '保存为默认偏好':'Save as default preferences','此按钮仅保存用餐安排、口味、设备和已有食材。健身档案使用上方的独立授权。':'This saves only meal selections, flavors, equipment and ingredients on hand. Use the separate permission above to save your fitness profile.',
 '请输入 0–10000 元的预算。':'Enter a budget of 0–10000 CNY.','每类限制最多 20 项，每项不超过 40 字。':'Use at most 20 items per restriction category and no more than 40 characters per item.',
 '请选择有效的计划开始日期。':'Choose a valid plan start date.','请填写健身档案。':'Fill in the fitness profile.',
 '请先确认适用人群和营养估算说明。':'Confirm that this feature applies to you and that you understand the nutrition estimates.',
 '请输入有效的成年年龄（19–78 岁）、身高（120–220 cm）及体重（30–250 kg）。':'Enter a valid adult age (19–78 years), height (120–220 cm) and weight (30–250 kg).',
 '请选择代谢公式所需的生理性别。':'Choose the biological sex used by the metabolism formula.','请选择非训练日常活动水平。':'Choose your daily activity level outside training.','请选择健身目标。':'Choose a fitness goal.',
 '训练日必须是互不重复的周一至周日。':'Choose distinct training days from Monday through Sunday.','每个训练日须有且仅有一次训练记录。':'Enter exactly one training session per training day.',
 '请核对训练日、运动类型和时长（1–480 分钟）。':'Check the training day, exercise type and duration (1–480 min).','训练额外活动热量须为 1–2000 kcal。':'Additional active energy must be 1–2000 kcal.',
 '请选择有效的消耗模式和强度。':'Choose a valid energy mode and intensity.','本次额外活动热量须为 1–2000 kcal。请核对时长与强度，或填写设备记录的活动热量。':'Additional active energy must be 1–2000 kcal. Check duration and intensity or enter active calories recorded by your device.',
 '有训练安排时，请输入每次训练额外消耗的有效热量（1–2000 kcal）。':'When training is scheduled, enter valid additional active calories for each session (1–2000 kcal).',
 '目前体重偏低，不提供减脂热量方案。建议选择维持或咨询营养专业人员。':'A fat-loss target isn’t available at your current low weight. Choose maintenance or consult a nutrition professional.',
 '请选择是否需要额外饮食照顾。':'Choose whether you want additional dietary support.','请选择 1–7 天且互不重复的早餐、午餐或晚餐。':'Choose 1–7 days and distinct meals from breakfast, lunch and dinner.',
 '当前身体数据超出本功能的实用估算范围，请咨询专业人员。':'These measurements are outside the range this feature can reliably estimate. Consult a professional.',
 '身体数据与营养目标不适合当前通用估算方法，请咨询营养专业人员。':'These measurements and goals aren’t suitable for this general estimate. Consult a nutrition professional.',
};
const messages = {
 'zh-CN': {
  header: (date: string, training: boolean, kcal: number) => `${date} · ${training?'训练日':'休息日'} · 目标 ${kcal} kcal`,
  stage: (n: string) => `SHIKE FIT　/　档案 ${n} / 04`, prep: (n: number) => `${n} 分钟以内`, days: (n: number) => `${n} 天`,
  meals: (date: string) => `安排餐次 · 从 ${date} 开始`, profile: (age: string, height: string, weight: string, goal: string) => `${age} 岁 · ${height} cm · ${weight} kg · ${goal}`,
 },
 en: {
  header: (date: string, training: boolean, kcal: number) => `${date} · ${training?'Training day':'Rest day'} · Target ${kcal} kcal`,
  stage: (n: string) => `SHIKE FIT / PROFILE ${n} / 04`, prep: (n: number) => `Up to ${n} min`, days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
  meals: (date: string) => `Meal schedule · Starting ${date}`, profile: (age: string, height: string, weight: string, goal: string) => `Age ${age} · ${height} cm · ${weight} kg · ${goal}`,
 },
};

const stages=["身体数据","健身目标","训练计划","饮食与采购"];
const mealNames=["早餐","午餐","晚餐"];
const goals={maintain:["维持体重","以日常消耗为目标"],gain:["增肌","温和增加能量"],lose:["温和减脂","小幅调整，不快速减重"],recovery:["健康饮食与恢复","保持能量，均衡搭配"]} as const;
const split=(text:string)=>[...new Set(text.split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean))];
export const macroText=(t:NutritionTarget, locale:Locale='zh-CN')=>{
 const [protein,carbs,fat]=locale==='en'?['Protein','Carbs','Fat']:['蛋白质','碳水','脂肪'];
 return `${Math.round(t.kcal)} kcal · ${protein} ${Math.round(t.protein)} g · ${carbs} ${Math.round(t.carbs)} g · ${fat} ${Math.round(t.fat)} g`;
};
type Props={dietary:DietaryProfile|null;initialFitness:FitnessProfile|null;saving:boolean;onSaveDefaults?:(p:Preferences,soft:Partial<DietaryProfile['soft']>)=>Promise<void>;startDate:string;busy:boolean;generating:boolean;ready:boolean;available:boolean;error:string;onSettings:()=>void;onGenerate:(p:Preferences,f:FitnessProfile,note:string,localOnly?:boolean)=>Promise<void>; onCancel:()=>void};
type PanelProps=Props & {sync:FitnessSync;weekly:WeeklyBridge;nextCycleRef?:Ref<(days:number,end:string)=>void>};
export function FitnessPanel(props:PanelProps){
 const owner=props.weekly.account;
 const [guest,setGuest]=useState(()=>owner!==undefined?readGuest():null),[migration,setMigration]=useState<FitnessDefaults|null>(null),[reset,setReset]=useState(0);
 const local=owner===null?guest:migration, seed=local?{...local.input,startDate:props.startDate,periodSupport:owner===null&&!!local.input.periodSupport}:props.initialFitness;
 return <FitnessDraft {...props} key={reset} initialFitness={seed} saved={migration?undefined:owner===null?guest??undefined:props.sync.initial} migration={migration}
  importGuest={owner&&guest&&!migration?()=>{setMigration(guest);setReset(n=>n+1);}:undefined} dismissGuest={()=>setGuest(null)}
  deleted={()=>{setGuest(null);setMigration(null);setReset(n=>n+1);}}/>;
}
function FitnessDraft({nextCycleRef,weekly,dietary,initialFitness:f,saving,onSaveDefaults,startDate:menuStart,busy,generating,ready,available,error,onGenerate,onCancel,sync,saved,migration,importGuest,dismissGuest,deleted}:PanelProps & {saved?:FitnessDefaults;migration:FitnessDefaults|null;importGuest?:()=>void;dismissGuest:()=>void;deleted:()=>void}){
 const { locale, t } = useI18n();
 const msg=messages[locale], label=(text:string)=>locale==='en'&&Object.hasOwn(english,text)?english[text]:text;
 const [advanced,setAdvanced]=useState(false);
 const d=dietary?.defaults,h=dietary?.hard,s=dietary?.soft;
 const [step,setStep]=useState(0),[issue,setIssue]=useState("");
 const [cycleStart,setCycleStart]=useState(''),startDate=advanced&&cycleStart?cycleStart:menuStart;
 const [sourcePeriod,setSourcePeriod]=useState<{days:number;end:string}>();
 useImperativeHandle(nextCycleRef,()=>(days:number,end:string)=>{setSourcePeriod({days,end});const day=new Date();day.setDate(day.getDate()+1);setCycleStart(day.toLocaleDateString('sv-SE'));setAdvanced(true);requestAnimationFrame(()=>{const b=document.getElementById('fit-entry');b?.focus();b?.scrollIntoView({block:'start'});});},[]);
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
 <header id="fit-entry" className="fit-header" data-tour="fitness-profile" tabIndex={-1}>
   <span className="fit-icon"><Activity aria-hidden="true"/></span>
   <span className="fit-heading"><h1 id="fit-title">{label('健身饮食规划')}</h1><span>{first?msg.header(first.date,first.training,first.target.kcal):label('按训练日和休息日安排每日营养与三餐')}</span></span>
 </header>
 <div id="fit-body" className="fit-body">
 <div className="fit-actions" role="group" aria-label={label('规划模式')}><button className="secondary" aria-pressed={!advanced} onClick={()=>setAdvanced(false)}>{label('基础营养规划')}</button><button className="secondary" aria-pressed={advanced} onClick={()=>setAdvanced(true)}>{label('高级营养优化 · PLUS')}</button></div>
 {importGuest&&<div><p>{label('本机有游客档案。不会自动导入或显示；导入后请检查并重新授权保存至当前账户。')}</p><button className="secondary" onClick={importGuest}>{label('读取游客档案到当前草稿')}</button> <button className="secondary" onClick={dismissGuest}>{label('不迁移')}</button></div>}
 {migration&&!persist&&<p>{label('正在查看本机游客草稿，尚未写入账户。授权后替换当前账户健身档案并移除游客副本，不迁移经期设置。')}</p>}
 {(candidate||persist||f)&&<div className="field"><p>{label('长期档案包括身体参数、目标、固定训练与已确认的饮食限制。日期、本次训练和口味不随档案保存。')}</p>
 {(!persist&&candidate)&&<button className="secondary" onClick={()=>setPersist(true)}>{label(weekly.account?'同意自动保存到当前账户':'同意自动保存到此设备（游客）')}</button>}
 {(candidate||persist)&&<label><input type="checkbox" checked={sensitive} onChange={e=>setSensitive(e.target.checked)}/>{label('单独同意在健身档案中保存经期设置')}</label>}
 <small role="status">{label(auto.status==='conflict'?'另一设备已更新档案。为防止覆盖，请重新读取后再编辑。':auto.status==='failed'?'健身档案保存失败。':persist&&!candidate?'数据尚未通过验证，未保存。':auto.status==='pending'?'更改待保存…':auto.status==='saving'?'正在保存健身档案…':auto.status==='saved'?'健身档案已保存。':'')}</small>
 {auto.status==='failed'&&<button className="secondary" onClick={auto.retry}>{label('重试保存')}</button>}{auto.status==='conflict'&&<button className="secondary" onClick={()=>location.reload()}>{label('放弃草稿并重新读取')}</button>}
 {(persist||(!migration&&f))&&<button className="secondary" disabled={auto.status==='saving'||auto.deleting||auto.status==='conflict'} onClick={()=>{if(window.confirm(label('删除当前健身档案并停止自动保存？独立保存的营养快照、历史菜单与实际打卡保留。')))auto.remove();}}>{label('删除健身档案')}</button>}</div>}
 {advanced&&<label className="field">{label('本次七天预览开始日期')}<input type="date" value={startDate} onChange={e=>setCycleStart(e.target.value)}/><small>{label('仅在确认应用餐单后替换当前计划。')}</small></label>}
 <div className="fit-stephead">{step<4&&<small>{msg.stage(String(step+1).padStart(2,'0'))}</small>}<h2 ref={heading} tabIndex={-1}>{label(stages[step]??'确认你的营养目标')}</h2>{step<4&&<div className="fit-track" aria-hidden="true">{stages.map((s,i)=><i key={s} data-active={i<=step}/>)}</div>}</div>
 {step===0&&<><p>{label('以下数据用于代谢估算。未授权自动保存时，更改仅用于本次规划。')}</p><div className="fit-fields">{([{id:'age',label:'年龄（岁）',value:age,set:setAge,min:19,max:78},{id:'weight',label:'体重（kg）',value:weight,set:setWeight,min:30,max:250},{id:'height',label:'身高（cm）',value:height,set:setHeight,min:120,max:220}]).map(f=><label className="field" key={f.id} htmlFor={'fit-'+f.id}>{label(f.label)}<input id={'fit-'+f.id} type="number" inputMode={f.id==='age'?'numeric':'decimal'} step={f.id==='age'?1:.1} min={f.min} max={f.max} placeholder={`${f.min}–${f.max}`} value={f.value} onChange={e=>f.set(e.target.value)}/></label>)}<label className="field">{label('生理性别（公式）')}<select id="fit-sex" value={sex} onChange={e=>setSex(e.target.value)}><option value="">{label('请选择')}</option><option value="male">{label('男性公式')}</option><option value="female">{label('女性公式')}</option></select></label></div></>}
 {step===1&&<><div className="fit-choices">{(Object.keys(goals) as (keyof typeof goals)[]).map(g=><button key={g} aria-pressed={goal===g} onClick={()=>setGoal(g)}><b>{label(goals[g][0])}</b><small>{label(goals[g][1])}</small></button>)}</div><label className="field">{label('非训练日常活动')}<select value={activity} onChange={e=>setActivity(e.target.value as typeof activity)}><option value="sedentary">{label('久坐为主')}</option><option value="light">{label('轻度走动')}</option><option value="active">{label('较多走动')}</option></select></label><p className="fine-print">{label('请勿计入专门训练，以免重复计算消耗。')}</p></>}
 {step===2&&<><label className="fit-check"><input type="checkbox" checked={temporary!==null} onChange={e=>{setTemporary(e.target.checked?[...sessions]:null);setEditorVersion(n=>n+1);}}/>{label('仅调整本次训练（不修改固定安排）')}</label><TrainingEditor key={editorVersion} sessions={temporary??sessions} onChange={temporary!==null?setTemporary:setSessions} weight={+weight} age={+age}/>
 {weekly.account!==undefined&&<TrainingTemplates key={weekly.account??'guest'} owner={weekly.account} sessions={temporary??sessions} onApply={restored=>{(temporary!==null?setTemporary:setSessions)(restored);setEditorVersion(n=>n+1);setIssue('');}}/>}</>}
 {step===3&&<><h3>{label('必须满足的限制')}</h3><div className="fit-fields"><label className="field">{label('饮食方式')}<select value={pattern} onChange={e=>setPattern(e.target.value as typeof pattern)}>{Object.entries({omnivore:'普通饮食',vegetarian:'蛋奶素',vegan:'纯素',halal:'清真需求'}).map(([v,t])=><option key={v} value={v}>{label(t)}</option>)}</select></label><label className="field">{label('过敏食物')}<input value={allergies} maxLength={300} placeholder={label('如：花生、虾')} onChange={e=>setAllergies(e.target.value)}/></label><label className="field">{label('明确不吃的食材')}<input value={avoid} maxLength={300} placeholder={label('用顿号分隔')} onChange={e=>setAvoid(e.target.value)}/></label></div><label className="fit-check"><input type="checkbox" checked={lactose} onChange={e=>setLactose(e.target.checked)}/>{label('乳糖不耐受')}</label><p className="fine-print">{label('无法确认加工配料、清真认证或交叉接触，请核对包装和厨房环境。')}</p><h3>{label('口味与采购偏好')}</h3><div className="meal-toggles">{['不吃辣','低油','高蛋白'].map(v=><button key={v} aria-pressed={soft.includes(v)} onClick={()=>setSoft(a=>a.includes(v)?a.filter(x=>x!==v):[...a,v])}>{label(v)}</button>)}</div><div className="fit-fields">{[{t:'烹饪设备',v:gear,set:setGear},{t:'已有食材',v:pantry,set:setPantry},{t:'额外需求',v:note,set:setNote}].map(f=><label className="field" key={f.t}>{label(f.t)}<input value={f.v} maxLength={120} onChange={e=>f.set(e.target.value)}/></label>)}<label className="field">{label('预算（元，0 不限）')}<input type="number" inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label><label className="field">{label('每餐备餐时间')}<select value={minutes} onChange={e=>setMinutes(+e.target.value)}>{[...new Set([15,30,45,60,minutes])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{msg.prep(n)}</option>)}</select></label><label className="field">{label('规划天数')}<select id="fit-days" disabled={advanced} value={days} onChange={e=>setDays(+e.target.value)}>{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{msg.days(n)}</option>)}</select></label></div><fieldset className="field"><legend>{msg.meals(startDate)}</legend><div className="meal-toggles">{mealNames.map(m=><button key={m} aria-pressed={meals.includes(m)} onClick={()=>setMeals(a=>a.includes(m)?a.length>1?a.filter(v=>v!==m):a:[...a,m])}>{mealLabel(m,locale)}</button>)}</div></fieldset><label className="fit-check"><input type="checkbox" checked={period} onChange={e=>setPeriod(e.target.checked)}/>{label('希望获得经期饮食照顾（可选，不改变热量）')}</label><label className="fit-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span><b>{label('我确认适用本功能')}</b><small>{label('仅供 19–78 岁健康成年人。妊娠、哺乳、进食障碍或需要医疗营养管理时请咨询专业人员。')}</small></span></label></>}
 {step===4&&plan&&<FitnessTargetReview plan={plan} hasTraining={profile.trainingDays.length>0} profileSummary={msg.profile(age,height,weight,label(goals[goal][0]))}/>}
 {issue&&<p role="alert" className="inline-error">{label(issue)}</p>}{error&&<p className="inline-error" role="alert">{label(error)}</p>}
 <div className="fit-actions">{step>0&&<button className="secondary" disabled={busy} onClick={()=>go(step-1)}>{label('上一步')}</button>}{step<4?<button className="primary" onClick={next}>{label(step===3?'查看营养目标':'继续')}<ArrowRight size={16}/></button>:!advanced&&(isWeaveFox?<a className="primary" href={fullSiteUrl('fit')} target="_blank" rel="noopener noreferrer">{t('weavefox.openFitness')}</a>:<button className="primary" disabled={!ready||busy||!plan} onClick={()=>void onGenerate(prefs,profile,[...extra,...soft,gear&&`设备：${gear}`,pantry&&`已有食材：${pantry}`,note].filter(Boolean).join('；').slice(0,2000))}>{generating?<LoaderCircle className="spin"/>:<Sparkles size={16}/>} {label(generating?'已发送，等待服务器…':!available?'本地生成并替换当前计划':'生成并替换当前计划')}</button>)}{generating&&<button className="secondary" onClick={onCancel}>{label('取消请求')}</button>}</div>
 {step===4&&!advanced&&available&&<button className="secondary" disabled={!ready||busy||!plan} onClick={()=>void onGenerate(prefs,profile,'',true)}>{label('本地生成并替换当前计划')}</button>}
 {onSaveDefaults&&step>=3&&<><button className="secondary" disabled={busy||saving} onClick={()=>void onSaveDefaults({...prefs,people:d?.people??1},{flavors:soft,equipment:split(gear),pantry:split(pantry)})}>{label('保存为默认偏好')}</button><p className="fine-print">{label('此按钮仅保存用餐安排、口味、设备和已有食材。健身档案使用上方的独立授权。')}</p></>}
 {advanced&&(isWeaveFox?<a className="secondary" href={fullSiteUrl('fit')} target="_blank" rel="noopener noreferrer">{t('weavefox.openFitness')}</a>:<WeeklyPanel {...weekly} sourcePeriod={sourcePeriod} prefs={prefs} fitness={profile} ready={step===4&&!!plan&&ready&&!busy} equipment={gear} pantry={pantry} likes={s?.liked??[]} dislikes={s?.disliked??[]}/>)}
 </div></section>
}
