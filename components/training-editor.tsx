'use client';
import { useRef, useState } from 'react';
import { useI18n } from '@/components/i18n-provider';
import type { TrainingSession } from '@/lib/fitness';
import { exerciseBenchmark, intensities, sports } from '@/lib/exercise-energy';
import { applyTraining, dayName, defaultTraining, energySummary, frequencies, frequencyDays, previousTraining, weekdays } from '@/lib/training-editor';
import css from './training-editor.module.css';

const benchmarks: Readonly<Record<string,string>> = {
  '02056':'General bodyweight training','02054':'Multiple resistance exercises, 8–15 reps per set','02050':'Vigorous weight lifting',
  '02005':'Low-impact aerobic dance','02000':'General aerobics','02006':'High-impact aerobic dance',
  '02034':'Light circuit training','02035':'Moderate circuit training','02032':'Bodyweight circuit training',
  '12010':'Walk/run combination (running segments under 10 min)','12020':'Jogging at a self-selected pace','12050':'Running at about 9.7–10.1 km/h',
  '01015':'Self-selected easy pace','01016':'Self-selected moderate pace','01017':'Self-selected fast pace',
  '01210':'Stationary cycling at 25–30 W','01220':'Stationary cycling at 90–100 W','01236':'Stationary cycling at 200–229 W',
  '02103':'Traditional mat Pilates','02105':'General Pilates (reference for medium and high intensity)',
  '02210':'Moderate interval training (reference for light and medium intensity)','02214':'Vigorous interval training, such as burpees, mountain climbers or Tabata',
  '17170':'About 4 km/h on level ground','17190':'About 4.5–5.5 km/h on level ground','17200':'Brisk walking at about 5.6–6.3 km/h on level ground',
  '18255':'Recreational backstroke','18240':'Slow freestyle','18230':'Fast freestyle',
  '02175':'General yoga','02185':'Flow yoga','02160':'Power yoga',
  '02140':'Light follow-along home workout','02143':'Moderate follow-along aerobic and resistance workout','02145':'Vigorous follow-along aerobic and resistance workout',
};
const messages = {
  'zh-CN': {
    sports, intensities, day:dayName, join:(days:string[])=>days.join('、'),
    sport:'运动类型', duration:'时长（分钟）', minutes:(n:number)=>`${n} 分钟`, intensity:'参考强度', energy:'计入计划的热量', auto:'自动估算', manual:'使用手动记录', active:'活动消耗（kcal）',
    final:(energy:string)=>`最终计入：${energy}`, pending:'待完善', source:(manual:boolean)=>`来源：${manual?'手动记录（替代估算，不相加）':'自动估算（已扣除静息消耗）'}`,
    durationError:'请输入 1–480 分钟的整数时长。', calorieError:'本次额外活动热量须为 1–2000 kcal。', review:'训练参数已更改，请重新确认本次手动活动热量。',
    estimate:(n:number|undefined,description:string,met:number)=>`估算净活动消耗${n===undefined?'待计算':`约 ${n} kcal`} · 参照${description}（${met} MET）。`,
    device:' 请确认设备记录的是活动热量，不是总热量。', editor:'每周训练编辑器', weekly:(n:number)=>`每周训练日 · ${n} 次`, frequency:'频率快捷设置',
    pickFrequency:'选择每周次数', noTraining:'不安排训练', frequencyOption:(n:number,days:string)=>`${n} 次 · ${days}`, dayHint:'点选星期添加或移除训练日。已安排的训练可在下方单独编辑。',
    batch:'批量配置', undo:'撤销上次操作', copyHeading:(day:string)=>`复制${day}到其他日期`, batchHeading:'批量配置训练', editHint:'仅更新勾选日期；未安排的日期将添加为训练日。',
    apply:'应用到所选日期', cancel:'取消', empty:'暂未安排训练，所有日期将按休息日规划。', overview:'每周训练概览', summary:(day:string)=>`${day}摘要`, edit:(day:string)=>`编辑${day}`,
    shortMode:(manual:boolean)=>manual?'手动':'自动', copy:'复制到其他日期', previous:'沿用上一训练日', remove:'删除本训练日',
    compendium:'估算已扣除静息消耗；运动条目是参考示例，不等于个人实测。2024 成人活动汇编适用于 19–59 岁。',
    older:'你的年龄超出该范围，结果仅作粗略参考，建议使用设备记录的活动热量。', olderOption:'60–78 岁可改用设备活动热量。',
    frequencySet:(n:number)=>`已设为每周 ${n} 次训练`, toggled:(day:string,removed:boolean)=>`${day}已${removed?'移除':'添加'}`, undone:'已恢复上次修改前的训练安排',
    updated:(days:string)=>`已更新${days}`, reused:(day:string)=>`已沿用${day}的配置`, removed:(day:string)=>`已移除${day}`,
  },
  en: {
    sports:{strength:'Strength training',aerobic:'Aerobics',mixed:'Mixed training',running:'Running',cycling:'Cycling',stationaryCycling:'Stationary cycling',walking:'Walking',swimming:'Swimming',yoga:'Yoga',pilates:'Pilates',hiit:'High-intensity interval training (HIIT)',other:'Other exercise'},
    intensities:{low:'Light',medium:'Moderate',high:'Vigorous'}, day:(day:number)=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day], join:(days:string[])=>days.join(', '),
    sport:'Exercise type', duration:'Duration (min)', minutes:(n:number)=>`${n} min`, intensity:'Reference intensity', energy:'Calories counted in the plan', auto:'Estimate automatically', manual:'Use a manual entry', active:'Active energy (kcal)',
    final:(energy:string)=>`Counted in plan: ${energy}`, pending:'Incomplete', source:(manual:boolean)=>`Source: ${manual?'Manual entry (replaces the estimate)':'Automatic estimate (excludes resting energy)'}`,
    durationError:'Enter a whole number from 1–480 min.', calorieError:'Additional active energy must be 1–2000 kcal.', review:'Training details changed. Check the manual active-calorie entry again.',
    estimate:(n:number|undefined,description:string,met:number)=>`Estimated net active energy: ${n===undefined?'pending':`about ${n} kcal`} · Reference: ${description} (${met} MET). `,
    device:' Check that your device reports active calories, not total calories.', editor:'Weekly training editor', weekly:(n:number)=>`Weekly training days · ${n} ${n===1?'session':'sessions'}`, frequency:'Quick frequency setup',
    pickFrequency:'Choose sessions per week', noTraining:'No training', frequencyOption:(n:number,days:string)=>`${n} ${n===1?'session':'sessions'} · ${days}`, dayHint:'Select weekdays to add or remove training days. Edit each scheduled session below.',
    batch:'Edit multiple days', undo:'Undo last change', copyHeading:(day:string)=>`Copy ${day} to other days`, batchHeading:'Edit multiple training days', editHint:'Only selected days are updated. Unscheduled days will be added as training days.',
    apply:'Apply to selected days', cancel:'Cancel', empty:'No training is scheduled. All dates are planned as rest days.', overview:'Weekly training overview', summary:(day:string)=>`${day} summary`, edit:(day:string)=>`Edit ${day}`,
    shortMode:(manual:boolean)=>manual?'Manual':'Auto', copy:'Copy to other days', previous:'Use previous training day', remove:'Remove this training day',
    compendium:'Estimates exclude resting energy. The exercises are benchmarks, not personal measurements. The 2024 Adult Compendium applies to ages 19–59. ',
    older:'Your age is outside that range. Treat estimates as rough and consider using device-recorded active calories.', olderOption:'Ages 60–78 can use device-recorded active calories instead.',
    frequencySet:(n:number)=>`Set ${n} training ${n===1?'session':'sessions'} per week`, toggled:(day:string,removed:boolean)=>`${day} ${removed?'removed':'added'}`, undone:'Previous training schedule restored',
    updated:(days:string)=>`Updated ${days}`, reused:(day:string)=>`Used the settings from ${day}`, removed:(day:string)=>`Removed ${day}`,
  },
};
type EditorMessages = (typeof messages)[keyof typeof messages];

type Props = { sessions: TrainingSession[]; onChange: (sessions: TrainingSession[]) => void; weight: number; age: number };
type FieldsProps = { s: TrainingSession; weight: number; patch: (delta: Partial<TrainingSession>) => void };
function Fields({ s, weight, patch }: FieldsProps) {
  const {locale}=useI18n(); const msg=messages[locale];
  const ref = exerciseBenchmark(s.sport, s.intensity);
  const { estimate, manual, final, valid } = energySummary(s, weight);
  const [review, setReview] = useState(false);
  function update(delta: Partial<TrainingSession>) {
    setReview(manual && !('mode' in delta) && !('manualKcal' in delta));
    patch(delta);
  }
  return <>
    <div className={css.fields}>
      <label className="field">{msg.sport}<select value={s.sport} onChange={e => update({sport:e.target.value as TrainingSession['sport']})}>{Object.entries(msg.sports).map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <label className="field">{msg.duration}<input type="number" inputMode="numeric" min="1" max="480" step="1" value={s.minutes || ''} onChange={e => update({minutes:+e.target.value})}/></label>
      <label className="field">{msg.intensity}<select value={s.intensity ?? 'medium'} onChange={e => update({intensity:e.target.value as TrainingSession['intensity']})}>{Object.entries(msg.intensities).map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <label className="field">{msg.energy}<select value={manual ? 'manual' : 'auto'} onChange={e => update({mode:e.target.value as TrainingSession['mode'],manualKcal:undefined,activeKcal:undefined})}><option value="auto">{msg.auto}</option><option value="manual">{msg.manual}</option></select></label>
      {manual && <label className="field">{msg.active}<input type="number" inputMode="decimal" min="1" max="2000" value={s.manualKcal ?? s.activeKcal ?? ''} onChange={e => update({manualKcal:e.target.value === '' ? undefined : +e.target.value,activeKcal:undefined})}/></label>}
    </div>
    <div className={css.energy} aria-live="polite"><strong>{msg.final(valid ? `${final} kcal` : msg.pending)}</strong><span>{msg.source(manual)}</span></div>
    {(!valid || (manual && review)) && <small role="status">{!valid ? (estimate === undefined ? msg.durationError : msg.calorieError) : msg.review}</small>}
    <small>{msg.estimate(estimate,locale==='en'?benchmarks[ref.code]??ref.description:ref.description,ref.met)}<a href={ref.url} target="_blank" rel="noreferrer">2024 Adult Compendium · {ref.code}</a>{manual && msg.device}</small>
  </>;
}

export function TrainingEditor({ sessions, onChange, weight, age }: Props) {
  const {locale}=useI18n(); const msg=messages[locale];
  const [active, setActive] = useState(sessions[0]?.weekday ?? 1);
  const current = sessions.find(s => s.weekday === active) ?? sessions[0];
  const [tool, setTool] = useState<'batch'|'copy'|null>(null);
  const [targets, setTargets] = useState<number[]>([]);
  const [draft, setDraft] = useState(defaultTraining(1));
  const [undo, setUndo] = useState<TrainingSession[] | null>(null);
  const [status, setStatus] = useState<((m:EditorMessages)=>string)|null>(null);
  const copyButton = useRef<HTMLButtonElement|null>(null);
  const firstDay = useRef<HTMLButtonElement|null>(null);
  const launcher = useRef<HTMLButtonElement|null>(null);
  const toolHeading = useRef<HTMLLegendElement|null>(null);
  function commit(next: TrainingSession[], message: (m:EditorMessages)=>string, select?:number) {
    setUndo(sessions); onChange(next); setTool(null); setStatus(()=>message);
    if (select !== undefined) setActive(select);
  }
  function launch(next:'batch'|'copy', button:HTMLButtonElement) {
    launcher.current = button; setDraft(current ?? defaultTraining(1)); setTargets(next === 'copy' ? [] : sessions.map(s => s.weekday)); setTool(next);
    requestAnimationFrame(() => toolHeading.current?.focus());
  }
  function closeTool() { setTool(null); requestAnimationFrame(() => (tool === 'copy' ? copyButton.current : launcher.current)?.focus()); }
  const previous = current && previousTraining(sessions,current.weekday);
  return <section className={css.editor} aria-label={msg.editor}>
    <fieldset className={css.card}><legend>{msg.weekly(sessions.length)}</legend>
      <label className="field">{msg.frequency}<select value="" onChange={e => { const days=frequencies[+e.target.value-1] ?? []; commit(frequencyDays(sessions,days),m=>m.frequencySet(days.length),days[0]); }}><option value="" disabled>{msg.pickFrequency}</option><option value="0">{msg.noTraining}</option>{frequencies.map((days,i) => <option key={i} value={i+1}>{msg.frequencyOption(i+1,msg.join(days.map(d => locale==='en'?msg.day(d):dayName(d)[1])))}</option>)}</select></label>
      <p>{msg.dayHint}</p>
      <div className={css.days}>{weekdays.map(d => { const enabled=sessions.some(s=>s.weekday===d); return <button type="button" key={d} ref={d===weekdays[0]?firstDay:undefined} aria-pressed={enabled} onClick={() => commit(enabled ? sessions.filter(s=>s.weekday!==d) : applyTraining(sessions,defaultTraining(d),[d]),m=>m.toggled(m.day(d),enabled),enabled ? undefined : d)}>{msg.day(d)}</button>; })}</div>
    </fieldset>
    <div className={css.actions}><button type="button" className="secondary" onClick={e => launch('batch',e.currentTarget)}>{msg.batch}</button>{undo && <button type="button" className="secondary" onClick={() => { onChange(undo);setUndo(null);setTool(null);setStatus(()=>(m:EditorMessages)=>m.undone); }}>{msg.undo}</button>}</div>
    {tool && <fieldset className={css.card}><legend ref={toolHeading} tabIndex={-1}>{tool === 'copy' ? msg.copyHeading(msg.day(draft.weekday)) : msg.batchHeading}</legend>
      <p>{msg.editHint}</p>
      <div className={css.days}>{weekdays.filter(d => tool !== 'copy' || d !== draft.weekday).map(d => <label className={css.check} key={d}><input type="checkbox" checked={targets.includes(d)} onChange={e => setTargets(e.target.checked ? [...targets,d] : targets.filter(t=>t!==d))}/>{msg.day(d)}</label>)}</div>
      {tool === 'batch' && <Fields key="batch" s={draft} weight={weight} patch={d=>setDraft({...draft,...d})}/>}
      <div className={css.actions}><button className="primary" type="button" disabled={!targets.length || !energySummary(draft,weight).valid} onClick={() => { commit(applyTraining(sessions,draft,targets),m=>m.updated(m.join(targets.map(m.day))));closeTool(); }}>{msg.apply}</button><button className="secondary" type="button" onClick={closeTool}>{msg.cancel}</button></div>
    </fieldset>}
    {!sessions.length && <p>{msg.empty}</p>}
    {!!sessions.length && <><div className={css.overview} role="group" aria-label={msg.overview}>{sessions.map(s=>{const e=energySummary(s,weight),day=msg.day(s.weekday);return <div key={s.weekday} role="group" aria-label={s===current ? msg.summary(day) : day}><button type="button" aria-label={msg.edit(day)} aria-pressed={s===current} onClick={()=>{setActive(s.weekday);setTool(null);}}><b>{day} · {msg.sports[s.sport]}</b><small>{msg.minutes(s.minutes)} · {msg.shortMode(e.manual)} · {e.valid?`${e.final} kcal`:msg.pending}</small></button></div>;})}</div>
    {current && !tool && <fieldset className={css.card}><legend>{msg.day(current.weekday)}</legend><Fields key={current.weekday} s={current} weight={weight} patch={delta=>{onChange(sessions.map(s=>s===current?{...s,...delta}:s));setUndo(null);setStatus(null);}}/>
      <div className={css.actions}>
        <button ref={copyButton} className="secondary" type="button" disabled={!energySummary(current,weight).valid} onClick={e=>launch('copy',e.currentTarget)}>{msg.copy}</button>
        <button className="secondary" type="button" disabled={!previous} onClick={()=>{if(previous)commit(applyTraining(sessions,previous,[current.weekday]),m=>m.reused(m.day(previous.weekday)));}}>{msg.previous}</button>
        <button className="secondary" type="button" onClick={()=>{commit(sessions.filter(s=>s!==current),m=>m.removed(m.day(current.weekday)));firstDay.current?.focus();}}>{msg.remove}</button>
      </div>
    </fieldset>}
    <small>{msg.compendium}{age>=60?msg.older:msg.olderOption}</small></>}
    <span className={css.status} role="status">{status?.(msg)}</span>
  </section>;
}
