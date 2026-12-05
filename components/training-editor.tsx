'use client';
import { useRef, useState } from 'react';
import type { TrainingSession } from '@/lib/fitness';
import { exerciseBenchmark, intensities, sports } from '@/lib/exercise-energy';
import { applyTraining, dayName, defaultTraining, energySummary, frequencies, frequencyDays, previousTraining, weekdays } from '@/lib/training-editor';
import css from './training-editor.module.css';

type Props = { sessions: TrainingSession[]; onChange: (sessions: TrainingSession[]) => void; weight: number; age: number };
type FieldsProps = { s: TrainingSession; weight: number; patch: (delta: Partial<TrainingSession>) => void };
function Fields({ s, weight, patch }: FieldsProps) {
  const ref = exerciseBenchmark(s.sport, s.intensity);
  const { estimate, manual, final, valid } = energySummary(s, weight);
  const [review, setReview] = useState(false);
  function update(delta: Partial<TrainingSession>) {
    setReview(manual && !('mode' in delta) && !('manualKcal' in delta));
    patch(delta);
  }
  return <>
    <div className={css.fields}>
      <label className="field">运动类型<select value={s.sport} onChange={e => update({sport:e.target.value as TrainingSession['sport']})}>{Object.entries(sports).map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <label className="field">时长（分钟）<input type="number" inputMode="numeric" min="1" max="480" step="1" value={s.minutes || ''} onChange={e => update({minutes:+e.target.value})}/></label>
      <label className="field">参考强度<select value={s.intensity ?? 'medium'} onChange={e => update({intensity:e.target.value as TrainingSession['intensity']})}>{Object.entries(intensities).map(([v,t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      <label className="field">计入计划的热量<select value={manual ? 'manual' : 'auto'} onChange={e => update({mode:e.target.value as TrainingSession['mode'],manualKcal:undefined,activeKcal:undefined})}><option value="auto">自动估算</option><option value="manual">使用手动记录</option></select></label>
      {manual && <label className="field">活动消耗（kcal）<input type="number" inputMode="decimal" min="1" max="2000" value={s.manualKcal ?? s.activeKcal ?? ''} onChange={e => update({manualKcal:e.target.value === '' ? undefined : +e.target.value,activeKcal:undefined})}/></label>}
    </div>
    <div className={css.energy} aria-live="polite"><strong>最终计入：{valid ? `${final} kcal` : '待完善'}</strong><span>来源：{manual ? '手动记录（替代估算，不相加）' : '自动估算（已扣除静息消耗）'}</span></div>
    {(!valid || (manual && review)) && <small role="status">{!valid ? (estimate === undefined ? '请输入 1–480 分钟的整数时长。' : '本次额外活动热量须为 1–2000 kcal。') : '训练参数已更改，请重新确认本次手动活动热量。'}</small>}
    <small>估算净活动消耗{estimate === undefined ? '待计算' : `约 ${estimate} kcal`} · 参照{ref.description}（{ref.met} MET）。<a href={ref.url} target="_blank" rel="noreferrer">2024 Adult Compendium · {ref.code}</a>{manual && ' 请确认设备记录的是活动热量，不是总热量。'}</small>
  </>;
}

export function TrainingEditor({ sessions, onChange, weight, age }: Props) {
  const [active, setActive] = useState(sessions[0]?.weekday ?? 1);
  const current = sessions.find(s => s.weekday === active) ?? sessions[0];
  const [tool, setTool] = useState<'batch'|'copy'|null>(null);
  const [targets, setTargets] = useState<number[]>([]);
  const [draft, setDraft] = useState(defaultTraining(1));
  const [undo, setUndo] = useState<TrainingSession[] | null>(null);
  const [status, setStatus] = useState('');
  const copyButton = useRef<HTMLButtonElement|null>(null);
  const firstDay = useRef<HTMLButtonElement|null>(null);
  const launcher = useRef<HTMLButtonElement|null>(null);
  const toolHeading = useRef<HTMLLegendElement|null>(null);
  function commit(next: TrainingSession[], message: string, select?:number) {
    setUndo(sessions); onChange(next); setTool(null); setStatus(message);
    if (select !== undefined) setActive(select);
  }
  function launch(next:'batch'|'copy', button:HTMLButtonElement) {
    launcher.current = button; setDraft(current ?? defaultTraining(1)); setTargets(next === 'copy' ? [] : sessions.map(s => s.weekday)); setTool(next);
    requestAnimationFrame(() => toolHeading.current?.focus());
  }
  function closeTool() { setTool(null); requestAnimationFrame(() => (tool === 'copy' ? copyButton.current : launcher.current)?.focus()); }
  const previous = current && previousTraining(sessions,current.weekday);
  return <section className={css.editor} aria-label="每周训练编辑器">
    <fieldset className={css.card}><legend>每周训练日 · {sessions.length} 次</legend>
      <label className="field">频率快捷设置<select value="" onChange={e => { const days=frequencies[+e.target.value-1] ?? []; commit(frequencyDays(sessions,days),`已设为每周 ${days.length} 次训练`,days[0]); }}><option value="" disabled>选择每周次数</option><option value="0">不安排训练</option>{frequencies.map((days,i) => <option key={i} value={i+1}>{i+1} 次 · {days.map(d => dayName(d)[1]).join('、')}</option>)}</select></label>
      <p>点选星期添加或移除训练日。已安排的训练可在下方单独编辑。</p>
      <div className={css.days}>{weekdays.map(d => { const enabled=sessions.some(s=>s.weekday===d); return <button type="button" key={d} ref={d===weekdays[0]?firstDay:undefined} aria-pressed={enabled} onClick={() => commit(enabled ? sessions.filter(s=>s.weekday!==d) : applyTraining(sessions,defaultTraining(d),[d]),`${dayName(d)}已${enabled?'移除':'添加'}`,enabled ? undefined : d)}>{dayName(d)}</button>; })}</div>
    </fieldset>
    <div className={css.actions}><button type="button" className="secondary" onClick={e => launch('batch',e.currentTarget)}>批量配置</button>{undo && <button type="button" className="secondary" onClick={() => { onChange(undo);setUndo(null);setTool(null);setStatus('已恢复上次修改前的训练安排'); }}>撤销上次操作</button>}</div>
    {tool && <fieldset className={css.card}><legend ref={toolHeading} tabIndex={-1}>{tool === 'copy' ? `复制${dayName(draft.weekday)}到其他日期` : '批量配置训练'}</legend>
      <p>仅更新勾选日期；未安排的日期将添加为训练日。</p>
      <div className={css.days}>{weekdays.filter(d => tool !== 'copy' || d !== draft.weekday).map(d => <label className={css.check} key={d}><input type="checkbox" checked={targets.includes(d)} onChange={e => setTargets(e.target.checked ? [...targets,d] : targets.filter(t=>t!==d))}/>{dayName(d)}</label>)}</div>
      {tool === 'batch' && <Fields key="batch" s={draft} weight={weight} patch={d=>setDraft({...draft,...d})}/>}
      <div className={css.actions}><button className="primary" type="button" disabled={!targets.length || !energySummary(draft,weight).valid} onClick={() => { commit(applyTraining(sessions,draft,targets),`已更新${targets.map(dayName).join('、')}`);closeTool(); }}>应用到所选日期</button><button className="secondary" type="button" onClick={closeTool}>取消</button></div>
    </fieldset>}
    {!sessions.length && <p>暂未安排训练，所有日期将按休息日规划。</p>}
    {!!sessions.length && <><div className={css.overview} role="group" aria-label="每周训练概览">{sessions.map(s=>{const e=energySummary(s,weight);return <div key={s.weekday} role="group" aria-label={s===current ? `${dayName(s.weekday)}摘要` : dayName(s.weekday)}><button type="button" aria-label={`编辑${dayName(s.weekday)}`} aria-pressed={s===current} onClick={()=>{setActive(s.weekday);setTool(null);}}><b>{dayName(s.weekday)} · {sports[s.sport]}</b><small>{s.minutes} 分钟 · {e.manual?'手动':'自动'} · {e.valid?`${e.final} kcal`:'待完善'}</small></button></div>;})}</div>
    {current && !tool && <fieldset className={css.card}><legend>{dayName(current.weekday)}</legend><Fields key={current.weekday} s={current} weight={weight} patch={delta=>{onChange(sessions.map(s=>s===current?{...s,...delta}:s));setUndo(null);setStatus('');}}/>
      <div className={css.actions}>
        <button ref={copyButton} className="secondary" type="button" disabled={!energySummary(current,weight).valid} onClick={e=>launch('copy',e.currentTarget)}>复制到其他日期</button>
        <button className="secondary" type="button" disabled={!previous} onClick={()=>{if(previous)commit(applyTraining(sessions,previous,[current.weekday]),`已沿用${dayName(previous.weekday)}的配置`);}}>沿用上一训练日</button>
        <button className="secondary" type="button" onClick={()=>{commit(sessions.filter(s=>s!==current),`已移除${dayName(current.weekday)}`);firstDay.current?.focus();}}>删除本训练日</button>
      </div>
    </fieldset>}
    <small>估算已扣除静息消耗；运动条目是参考示例，不等于个人实测。2024 成人活动汇编适用于 19–59 岁。{age>=60?'你的年龄超出该范围，结果仅作粗略参考，建议使用设备记录的活动热量。':'60–78 岁可改用设备活动热量。'}</small></>}
    <span className={css.status} role="status">{status}</span>
  </section>;
}
