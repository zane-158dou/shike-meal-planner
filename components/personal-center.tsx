"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, BookOpen, Gauge, Leaf, Pencil, ShieldCheck, Utensils } from 'lucide-react';
import {MembershipPanel} from './membership-panel';
import { onboardingMilestone } from './onboarding-client';
import {MemoryControls} from './memory-controls';
import {PrivacyControls} from './privacy-controls';
import { sports, validateFitnessProfile, type FitnessProfile } from '../lib/fitness';
import { intensities } from '../lib/exercise-energy';
import type { DietaryProfile, ProfileData } from '../lib/profile-types';
import { useI18n } from '@/components/i18n-provider';
import { LanguageSwitcher } from '@/components/language-switcher';
import profileEnglish from '@/locales/profile/en.json';
import s from './personal-center.module.css';

type Patch = Partial<Pick<ProfileData,'nickname'|'dietary'|'fitness'>>;
type FormProps = { save:(patch:Patch)=>void; busy:boolean };
const softNames = {liked:'喜爱的食材',disliked:'不喜欢的食材',pantry:'常备食材',cuisines:'偏好菜系',equipment:'可用厨具',methods:'烹饪方式',flavors:'偏好口味'} as const;
const softKeys = Object.keys(softNames) as (keyof typeof softNames)[];
const weekdays = ['周日','周一','周二','周三','周四','周五','周六'];
const str = (f:FormData,k:string)=>String(f.get(k)??'').trim();
const terms = (f:FormData,k:string)=>Array.from(new Set(str(f,k).split(/[,，、;；\n]/u).map(x=>x.trim()).filter(Boolean)));
const english: Readonly<Record<string, string>> = profileEnglish;
// Chinese source strings double as the default dictionary; never use this for user-entered values.
function useProfileText() {
  const { locale } = useI18n();
  const tr = (text: string, fallback = text) => {
    if (locale !== 'en') return text;
    if (Object.hasOwn(english, text)) return english[text];
    return Object.hasOwn(english, fallback) ? english[fallback] : fallback;
  };
  const date = (v: string) => new Date(v).toLocaleString(locale,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  return { tr, date };
}
function Label({title,children}:{title:string;children:ReactNode}){return <label className={s.label}>{title}{children}</label>;}
function Num({name,title,min,max,value,decimal=false}:{name:string;title:string;min:number;max:number;value?:number;decimal?:boolean}) {return <Label title={title}><input name={name} type="number" required min={min} max={max} step={decimal?'any':1} defaultValue={value}/></Label>;}
function Select({name,title,options,value}:{name:string;title:string;options:Record<string,string>;value?:string}){const {tr}=useProfileText();return <Label title={title}><select required name={name} defaultValue={value??''}><option disabled value="">{tr('请选择')}</option>{Object.entries(options).map(([k,v])=><option key={k} value={k}>{tr(v)}</option>)}</select></Label>;}
function Block({title,hint,children}:{title:string;hint:string;children:ReactNode}){return <section className={s.block}><h3>{title}</h3><p className={s.hint}>{hint}</p>{children}</section>;}
function Save({busy,label}:{busy:boolean;label:string}){const {tr}=useProfileText();return <button className="primary" disabled={busy}>{busy?tr('正在处理…'):label}</button>;}

function DietForm({data,save,busy}:{data:DietaryProfile|null}&FormProps){
  const {tr}=useProfileText();const [error,setError]=useState('');const d=data?.defaults;
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const meals=f.getAll('meals').map(String);if(!meals.length){setError('请至少选择一餐。');return;}setError('');
    const soft={...Object.fromEntries(softKeys.map(k=>[k,terms(f,k)])),skill:str(f,'skill')} as DietaryProfile['soft'];
    save({dietary:{defaults:{people:Number(f.get('people')),days:Number(f.get('days')),maxMinutes:Number(f.get('maxMinutes')),budget:Number(f.get('budget')),meals,diet:str(f,'diet'),avoid:[]},hard:{allergies:terms(f,'allergies'),exclusions:terms(f,'exclusions'),dietaryPattern:str(f,'pattern') as DietaryProfile['hard']['dietaryPattern'],lactoseFree:f.has('lactoseFree')},soft}});}
  return <form onSubmit={submit}><fieldset className={s.stack} disabled={busy}>
    <Block title={tr('日常用餐')} hint={tr('保存后，这些设置将用于之后的餐食规划。')}><div className={s.grid}>
      <Num name="people" title={tr('用餐人数（1–8 人）')} min={1} max={8} value={d?.people}/><Num name="days" title={tr('计划天数（1–7 天）')} min={1} max={7} value={d?.days}/>
      <Num name="maxMinutes" title={tr('每餐时间（10–180 分钟）')} min={10} max={180} value={d?.maxMinutes}/><Num name="budget" title={tr('预算参考（元）')} min={0} max={100000} decimal value={d?.budget}/>
      <Select name="diet" title={tr('餐食方向')} value={d?.diet} options={{balanced:'均衡饮食',protein:'高蛋白',vegetarian:'偏素食',quick:'快手餐'}}/>
      <fieldset className={s.checks}><legend>{tr('规划餐次')}</legend>{['早餐','午餐','晚餐'].map(m=><label key={m}><input type="checkbox" name="meals" value={m} defaultChecked={d?.meals.includes(m)}/>{tr(m)}</label>)}</fieldset></div></Block>
    <Block title={tr('必须遵守的饮食限制')} hint={tr('过敏、忌口与饮食规则不是口味偏好。多个食材请用顿号隔开。')}><div className={s.grid}>
      <Label title={tr('过敏原')}><input name="allergies" defaultValue={data?.hard.allergies.join('、')}/></Label><Label title={tr('必须排除的食材')}><input name="exclusions" defaultValue={[...new Set([...(data?.hard.exclusions??[]),...(d?.avoid??[])])].join('、')}/></Label>
      <Select name="pattern" title={tr('饮食规则')} value={data?.hard.dietaryPattern} options={{omnivore:'无特定限制',vegetarian:'蛋奶素',vegan:'纯素',halal:'清真'}}/><label className={s.check}><input type="checkbox" name="lactoseFree" defaultChecked={data?.hard.lactoseFree}/>{tr('需要无乳糖饮食')}</label></div></Block>
    <Block title={tr('可灵活调整的偏好')} hint={tr('只填写在意的项目；偏好不会替代上面的硬性限制。多项用顿号隔开。')}><div className={s.grid}>{softKeys.map(k=><Label key={k} title={tr(softNames[k])}><input name={k} defaultValue={data?.soft[k].join('、')}/></Label>)}<Label title={tr('烹饪熟练度')}><input name="skill" defaultValue={data?.soft.skill}/></Label></div></Block>
    {error&&<p role="alert" className="inline-error">{tr(error)}</p>}<Save busy={busy} label={tr('保存饮食档案')}/></fieldset></form>;
}

function SessionFields({day,session}:{day:number;session?:NonNullable<FitnessProfile['sessions']>[number]}) {
  const {tr}=useProfileText();
  const [mode,setMode]=useState(session?.mode??(session?.activeKcal!==undefined?'manual':'auto'));
  const [changed,setChanged]=useState(false);
  return <fieldset className={s.session}><legend>{tr(weekdays[day])}</legend>
    <div onChange={()=>setChanged(true)}><Select name={'sport'+day} title={tr('运动类型')} value={session?.sport??'strength'} options={sports}/><Num name={'min'+day} title={tr('时长（1–480 分钟）')} min={1} max={480} value={session?.minutes??30}/><Select name={'intensity'+day} title={tr('参考强度')} value={session?.intensity??'medium'} options={intensities}/></div>
    <Label title={tr('计入计划的热量')}><select name={'mode'+day} value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setChanged(false)}}><option value="auto">{tr('自动估算')}</option><option value="manual">{tr('使用手动记录')}</option></select></Label>
    {mode==='manual'&&<><Num name={'kcal'+day} title={tr('额外消耗（1–2000 kcal）')} min={1} max={2000} decimal value={session?.manualKcal??(session?.mode!=='auto'?session?.activeKcal:undefined)}/><small aria-live="polite">{tr(changed?'训练参数已更改，请重新确认手动活动热量。':'请确认记录的是活动热量而非总热量；手动值替代估算。')}</small></>}
  </fieldset>;
}
function FitnessForm({data,save,busy}:{data:FitnessProfile|null}&FormProps){
  const {tr}=useProfileText();
  const [days,setDays]=useState<number[]>(data?.trainingDays??[]);const [detail,setDetail]=useState(!(data?.trainingDays.length&&!data.sessions));const [error,setError]=useState('');
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const sessions=detail?days.map(weekday=>({weekday,sport:str(f,'sport'+weekday),minutes:Number(f.get('min'+weekday)),intensity:str(f,'intensity'+weekday),mode:str(f,'mode'+weekday),...(f.has('kcal'+weekday)?{manualKcal:Number(f.get('kcal'+weekday))}:{})})):undefined;
    try {
      const parsed=validateFitnessProfile({age:Number(f.get('age')),heightCm:Number(f.get('height')),weightKg:Number(f.get('weight')),sex:str(f,'sex'),activity:str(f,'activity'),goal:str(f,'goal'),startDate:str(f,'startDate'),periodSupport:f.has('periodSupport'),confirmed:f.has('confirmed'),trainingDays:days,sessions,...(f.has('trainingCalories')?{trainingCalories:Number(f.get('trainingCalories'))}:{})});
      const pattern=str(f,'fitPattern') as FitnessProfile['dietaryPattern'];
      setError('');save({fitness:{...parsed,allergies:terms(f,'fitAllergies'),exclusions:terms(f,'fitExclusions'),...(pattern?{dietaryPattern:pattern}:{}),lactoseFree:f.has('fitLactoseFree')}});
    } catch(e){setError(e instanceof Error?e.message:'请检查输入。');}}
  return <form onSubmit={submit}><fieldset disabled={busy} className={s.stack}>
    <Block title={tr('身体与目标')} hint={tr('在此手动保存会生成独立的带日期营养快照，并以本次输入替换健身档案。之后如需在规划器自动保存，请重新授权。')}><div className={s.grid}>
      <Num name="age" title={tr('年龄（19–78 岁）')} min={19} max={78} value={data?.age}/><Select name="sex" title={tr('公式使用的生理性别')} value={data?.sex} options={{female:'女性',male:'男性'}}/>
      <Num name="height" title={tr('身高（120–220 cm）')} min={120} max={220} decimal value={data?.heightCm}/><Num name="weight" title={tr('体重（30–250 kg）')} min={30} max={250} decimal value={data?.weightKg}/>
      <Select name="activity" title={tr('日常活动（不含训练）')} value={data?.activity} options={{sedentary:'大多静坐',light:'轻度活动',active:'经常活动'}}/><Select name="goal" title={tr('当前目标')} value={data?.goal} options={{maintain:'维持体重',gain:'增重增肌',lose:'减脂',recovery:'恢复支持'}}/>
      <Label title={tr('计划开始日期')}><input type="date" name="startDate" required defaultValue={data?.startDate}/></Label><label className={s.check}><input type="checkbox" name="periodSupport" />{tr('单独同意在本次营养快照中记录需要经期饮食照顾')}</label></div></Block>
    <Block title={tr('每周训练')} hint={tr('选择固定训练日；未选择的日期按休息日估算。')}><div className={s.days}>{[1,2,3,4,5,6,0].map(n=><button type="button" key={n} aria-pressed={days.includes(n)} onClick={()=>setDays(d=>d.includes(n)?d.filter(v=>v!==n):[...d,n])}>{tr(weekdays[n])}</button>)}</div>
      {!!days.length&&<><label className={s.check}><input type="checkbox" checked={detail} onChange={e=>setDetail(e.target.checked)}/>{tr('分别填写每个训练日')}</label>{detail?<><small>{tr('自动估算参考 19–59 岁成人活动汇编。60–78 岁仅作粗略参考，可使用设备记录的活动热量。')}</small>{days.map(n=><SessionFields key={n} day={n} session={data?.sessions?.find(x=>x.weekday===n)}/>)}</>:<Num name="trainingCalories" title={tr('每次额外消耗（1–2000 kcal）')} min={1} max={2000} decimal value={data?.trainingCalories||undefined}/>}</>}</Block>
    <details className={s.block}><summary>{tr('健身档案的附加饮食限制')}</summary><p className={s.hint}>{tr('可选。与饮食档案的硬性限制共同生效。多个食材请用顿号隔开。')}</p><div className={s.grid}>
      <Label title={tr('训练计划过敏原')}><input name="fitAllergies" defaultValue={data?.allergies?.join('、')}/></Label><Label title={tr('训练计划排除食材')}><input name="fitExclusions" defaultValue={data?.exclusions?.join('、')}/></Label>
      <Label title={tr('训练计划饮食规则')}><select name="fitPattern" defaultValue={data?.dietaryPattern??''}><option value="">{tr('不额外指定')}</option><option value="omnivore">{tr('不限')}</option><option value="vegetarian">{tr('蛋奶素')}</option><option value="vegan">{tr('纯素')}</option><option value="halal">{tr('清真')}</option></select></Label><label className={s.check}><input type="checkbox" name="fitLactoseFree" defaultChecked={data?.lactoseFree}/>{tr('训练计划需无乳糖')}</label></div></details>
    <label className={s.consent}><input name="confirmed" type="checkbox" required/>{tr('我确认自己是健康成年人，不处于孕哺期，无需临床营养干预；了解此估算不能代替医疗建议。')}</label>{error&&<p role="alert" className="inline-error">{tr(error,'请检查输入。')}</p>}<Save busy={busy} label={tr('保存健身档案并计算')}/></fieldset></form>;
}

function Nutrition({profile}:{profile:ProfileData}){
  const {tr,date}=useProfileText();
  const [id,setId]=useState('');const current=profile.current;const snap=profile.history.find(x=>x.id===id)??current;
  if(!snap)return <Block title={tr('营养估算')} hint={tr('还没有计算记录。填写健身档案并保存后，这里会列出基础代谢、每日消耗和营养目标。')}><span/></Block>;
  const r=snap.result;return <section className={s.block}><div className={s.heading}><div><div className={s.kicker}>NUTRITION JOURNAL</div><h3>{tr(snap.id===current?.id?'当前营养估算':'历史营养估算')}</h3></div><label className={s.version}><span>{tr('查看记录')}</span><select value={snap.id===current?.id?'':snap.id} onChange={e=>setId(e.target.value)}><option value="">{tr('当前结果')}</option>{profile.history.filter(x=>x.id!==current?.id).map(x=><option key={x.id} value={x.id}>{date(x.createdAt)}</option>)}</select></label></div>
    <div className={s.metrics}>{([['基础代谢 · BMR',r.bmr],['日均消耗 · TDEE',r.averageTdee]] as const).map(([label,value])=><div key={label}><span>{tr(label)}</span><strong>{value}<small> {tr('kcal / 天')}</small></strong></div>)}</div>
    <div className={s.targets}>{(['training','rest'] as const).map((k,i)=><div key={k}><h4>{tr(i?'休息日':'训练日')} <small>{tr('消耗')} {i?r.restTdee:r.trainingTdee} kcal</small></h4><p>{tr('目标')} <b>{r[k].kcal} kcal</b></p><p>{tr('蛋白质')} {r[k].protein} g · {tr('碳水')} {r[k].carbs} g · {tr('脂肪')} {r[k].fat} g</p></div>)}</div>
    <p className={s.hint}>{tr('计算于')} {date(snap.createdAt)} · {tr('公式')} {snap.formulaVersion}</p></section>;
}

const tabs=[
  {id:'overview',name:'档案总览',icon:BookOpen},
  {id:'diet',name:'饮食档案',icon:Utensils},
  {id:'fitness',name:'健身档案',icon:Activity},
  {id:'privacy',name:'记忆与隐私',icon:ShieldCheck},
  {id:'membership',name:'会员与额度',icon:Gauge},
] as const;
export type ProfileTab = (typeof tabs)[number]['id'];
export function PersonalCenter({member,profile,isCurrent,onProfileChange,onExpired,initialTab='overview'}:{member:{id:string;email:string;membership:string;role:string};profile:ProfileData|null;isCurrent:()=>boolean;onProfileChange:(p:ProfileData)=>void;onExpired:()=>void;initialTab?:ProfileTab}){
  const {tr,date}=useProfileText();
  const [tab,setTab]=useState<ProfileTab>(initialTab);const [editing,setEditing]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  const refreshOnboarding = () => onboardingMilestone(member.id,'profile_completed');
  async function request(patch?:Patch){if(active.current)return;const ctrl=new AbortController();active.current=ctrl;setBusy(true);setMessage('');setError('');try{
    const res=await fetch('/api/profile',{method:patch?'PUT':'GET',credentials:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':member.id,...(patch?{'Content-Type':'application/json','X-Shike-Time-Zone':Intl.DateTimeFormat().resolvedOptions().timeZone,'X-Shike-Profile-Version':profile?.updatedAt??'empty'}:{})},...(patch?{body:JSON.stringify(patch)}:{}),signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(20000)])});if(!isCurrent()||ctrl.signal.aborted)return;if(res.status===401){onExpired();return;}const data=await res.json() as (ProfileData & {error?:unknown})|null;if(!isCurrent()||ctrl.signal.aborted)return;if(!res.ok)throw Error(typeof data?.error==='string'?data.error:'档案请求失败。');if(!data||!Array.isArray(data.history)||typeof data.nickname!=='string')throw Error('未收到有效档案。');onProfileChange(data);if(patch)refreshOnboarding();setMessage(patch?'档案已保存。':'档案已重新读取。');setEditing(false);
  }catch(e){if(!ctrl.signal.aborted&&isCurrent())setError(e instanceof Error&&!(e instanceof TypeError)&&e.name!=='TimeoutError'?e.message:'无法连接档案服务，请稍后重试。');}finally{if(!ctrl.signal.aborted){active.current=null;setBusy(false);}}}
  return <div className={s.stack}><header className={s.identity}><div className={s.emblem}><Leaf size={28} aria-hidden="true"/></div><div className={s.identityText}><span className={s.kicker}>{tr('SHIKE / 个人档案')}</span><h3>{profile?.nickname||tr('我的食刻档案')}</h3><p>{member.email}</p></div><span className={s.badge}><ShieldCheck size={15} aria-hidden="true"/>{tr('已登录')}{member.role==='admin'?` · ${tr('管理员')}`:''}</span></header>
    <div className={s.language}><LanguageSwitcher /></div>
    <nav className={s.nav} aria-label={tr('个人档案栏目')}>{tabs.map(({id,name,icon:Icon})=><button type="button" key={id} disabled={busy||(!profile&&id!=='overview'&&id!=='membership')} aria-pressed={tab===id} onClick={()=>{setTab(id);setMessage('');setError('');}}><Icon size={16} aria-hidden="true"/><span>{tr(name)}</span></button>)}</nav>
    {tab==='membership'&&<MembershipPanel key={member.id} accountId={member.id} isCurrent={isCurrent} onExpired={onExpired}/>}
    {profile?<>
      <div hidden={tab!=='overview'} className={s.stack}><Nutrition profile={profile}/><div className={s.meta}><div><strong>{tr('账户昵称')}</strong><p>{profile.nickname||tr('未设置昵称')}</p></div><button className="secondary" type="button" disabled={busy} onClick={()=>setEditing(!editing)}><Pencil size={14}/>{tr(editing?'取消':'编辑昵称')}</button></div>{editing&&<form className={s.stack} onSubmit={e=>{e.preventDefault();void request({nickname:str(new FormData(e.currentTarget),'nickname')});}}><Label title={tr('昵称')}><input name="nickname" maxLength={32} defaultValue={profile.nickname}/></Label><Save busy={busy} label={tr('保存昵称')}/></form>}<div className={s.sync}><p className={s.hint}>{tr('档案更新时间：')}{profile.updatedAt?date(profile.updatedAt):tr('尚未保存')}</p><button className="text-link" disabled={busy} onClick={()=>void request()}>{tr(busy?'正在处理…':'重新读取')}</button></div></div>
      <div hidden={tab!=='diet'}><DietForm key={JSON.stringify(profile.dietary)} data={profile.dietary} save={request} busy={busy}/></div><div hidden={tab!=='fitness'}><FitnessForm key={JSON.stringify(profile.fitness)} data={profile.fitness} save={request} busy={busy}/></div>
      {tab==='privacy'&&<div className={s.stack}><MemoryControls key={member.id} accountId={member.id}/><PrivacyControls accountId={member.id} onDeleted={onExpired}/></div>}
    </>:tab!=='membership'&&<section className={s.block}><h3>{tr('读取账户档案')}</h3><p className={s.hint}>{tr('若未显示，请重新读取。不会更改已保存的数据。')}</p><button className="secondary" disabled={busy} onClick={()=>void request()}>{tr(busy?'正在读取…':'重新读取档案')}</button></section>}
    {message&&<p role="status" className={s.success}>{tr(message)}</p>}{error&&<p role="alert" className="inline-error">{tr(error,'档案请求失败。')}</p>}</div>;
}
