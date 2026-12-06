'use client';
import {useState,useSyncExternalStore} from 'react';
import {useI18n} from '@/components/i18n-provider';
import type {TrainingSession} from '../lib/fitness';
import {captureSessions,clearTemplates,decodeBook,templateBook,templateChange,templateKey,type TemplateBook} from '../lib/training-templates';

const messages={
  'zh-CN': {
    title:'本机训练模板', storage:(guest:boolean)=>`仅保存在此浏览器的${guest?'游客':'当前账号'}空间，不上传、不随账号同步。默认模板只预选，不会替换训练草稿。`,
    unavailable:'浏览器存储暂不可用。', unreadable:'模板数据无法读取，可清空后重新创建。', draftAvailable:'训练草稿仍可使用。',
    saved:'已存模板', defaultSuffix:'（默认）', use:'使用模板替换草稿', makeDefault:'设为默认模板', remove:'删除所选模板',
    name:'模板名称', example:'例如：每周跑步', rename:'重命名所选模板', consent:'本次允许保存训练安排到本机', manual:'本次同时保存手动活动热量',
    manualHint:'默认不保存热量数值。手动模式仍为手动，使用后需重新填写；自动估算会按当前草稿计算。',
    create:'新建本机模板', update:'用草稿更新所选模板', clear:'清空本机当前身份的模板',
    confirmClear:'清空本机当前身份的全部训练模板？不会更改训练草稿。', conflict:'模板已在其他页面更改，请核对后重试。',
    updated:'已更新本机模板。', saveFailed:'未保存：请检查名称、训练参数和模板数量（最多 20 个），或检查浏览器存储空间。',
    cleared:'已清空本机模板。', clearFailed:'无法清空，请检查浏览器存储权限。',
    appliedManual:'已替换训练草稿，请重新填写未保存的手动热量。', applied:'已替换训练草稿。',
  },
  en: {
    title:'Local training templates', storage:(guest:boolean)=>`Templates stay in this browser’s ${guest?'guest':'current account'} storage. They aren’t uploaded or synced. The default template is preselected but does not replace your draft.`,
    unavailable:'Browser storage is unavailable. ', unreadable:'Templates couldn’t be read. Clear them to start again. ', draftAvailable:'You can still use your training draft.',
    saved:'Saved templates', defaultSuffix:' (default)', use:'Replace draft with template', makeDefault:'Set as default template', remove:'Delete selected template',
    name:'Template name', example:'E.g., weekly runs', rename:'Rename selected template', consent:'Allow this schedule to be saved in this browser', manual:'Also save manually entered active calories this time',
    manualHint:'Calorie values aren’t saved by default. Manual mode stays selected, but you’ll need to re-enter the calories after applying the template. Automatic estimates use the current draft.',
    create:'Create local template', update:'Update selected template with draft', clear:'Clear local templates for this account or guest',
    confirmClear:'Clear all local training templates for this account or guest? Your training draft won’t change.', conflict:'Templates changed in another tab. Review them and try again.',
    updated:'Local templates updated.', saveFailed:'Not saved. Check the name, training details and number of templates (maximum 20), or check available browser storage.',
    cleared:'Local templates cleared.', clearFailed:'Couldn’t clear templates. Check browser storage permissions.',
    appliedManual:'Training draft replaced. Re-enter any manual calories that weren’t saved.', applied:'Training draft replaced.',
  },
};
type Notice='conflict'|'updated'|'saveFailed'|'cleared'|'clearFailed'|'appliedManual'|'applied';

function subscribe(notify:()=>void){
  window.addEventListener('storage',notify);window.addEventListener(templateChange,notify);
  return ()=>{window.removeEventListener('storage',notify);window.removeEventListener(templateChange,notify);};
}
type Props={owner:string|null;sessions:TrainingSession[];onApply:(sessions:TrainingSession[])=>void};
export function TrainingTemplates({owner,sessions,onApply}:Props){
  const {locale}=useI18n(); const msg=messages[locale];
  const key=templateKey(owner);
  const raw=useSyncExternalStore(subscribe,()=>{try{return localStorage.getItem(key);}catch{return undefined;}},()=>undefined);
  const [selection,select]=useState<number|null>(null),[name,setName]=useState(''),[consent,allow]=useState(false),[manual,include]=useState(false),[notice,tell]=useState<Notice|null>(null);
  const book=(()=>{try{return raw===undefined?null:decodeBook(raw);}catch{return null;}})();
  const chosen=book?.items.find(t=>t.id===selection)??book?.items.find(t=>t.id===book.defaultId)??book?.items[0];
  function save(make:(b:TemplateBook)=>TemplateBook,done?:()=>void){
    if(!book)return;
    try{
      if(localStorage.getItem(key)!==raw){window.dispatchEvent(new Event(templateChange));tell('conflict');return;}
      const next=templateBook.parse(make(book));
      if(next.items.length)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);
      window.dispatchEvent(new Event(templateChange));done?.();tell('updated');
    }catch{tell('saveFailed');}
  }
  function snapshot(replace:boolean){
    if(!consent)return;
    const id=replace?chosen?.id:Math.max(0,...(book?.items??[]).map(t=>t.id))+1;
    if(id===undefined)return;
    save(b=>{const item={id,name:replace?chosen!.name:name,sessions:captureSessions(sessions,manual)};
      return {...b,items:replace?b.items.map(t=>t.id===id?item:t):[...b.items,item]};
    },()=>{select(id);include(false);allow(false);setName('');});
  }
  function clear(){if(window.confirm(msg.confirmClear))try{clearTemplates(owner);select(null);allow(false);include(false);setName('');tell('cleared');}catch{tell('clearFailed');}}
  return <section aria-label={msg.title}><h3>{msg.title}</h3>
    <p>{msg.storage(owner===null)}</p>
    {!book?<p role="status">{raw===undefined?msg.unavailable:msg.unreadable}{msg.draftAvailable}</p>:<>
      {!!book.items.length&&<><label className="field">{msg.saved}<select value={chosen?.id} onChange={e=>select(+e.target.value)}>{book.items.map(t=><option key={t.id} value={t.id}>{t.name}{book.defaultId===t.id?msg.defaultSuffix:''}</option>)}</select></label>
        <div className="fit-actions"><button type="button" onClick={()=>{if(chosen){onApply(chosen.sessions.map(s=>({...s})));tell(chosen.sessions.some(s=>s.mode==='manual'&&s.manualKcal===undefined)?'appliedManual':'applied');}}}>{msg.use}</button>
        <button type="button" disabled={book.defaultId===chosen?.id} onClick={()=>save(b=>({...b,defaultId:chosen!.id}))}>{msg.makeDefault}</button>
        <button type="button" onClick={()=>save(b=>({...b,items:b.items.filter(t=>t.id!==chosen!.id),defaultId:b.defaultId===chosen!.id?null:b.defaultId}))}>{msg.remove}</button></div></>}
      <label className="field">{msg.name}<input maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder={msg.example}/></label>
      {chosen&&<button type="button" disabled={!name.trim()} onClick={()=>save(b=>({...b,items:b.items.map(t=>t.id===chosen.id?{...t,name}:t)}),()=>setName(''))}>{msg.rename}</button>}
      <label className="fit-check"><input type="checkbox" checked={consent} onChange={e=>{allow(e.target.checked);include(false);}}/>{msg.consent}</label>
      <label className="fit-check"><input type="checkbox" checked={manual} disabled={!consent} onChange={e=>include(e.target.checked)}/>{msg.manual}</label><p>{msg.manualHint}</p>
      <div className="fit-actions"><button type="button" disabled={!consent||!name.trim()||book.items.length>=20} onClick={()=>snapshot(false)}>{msg.create}</button>
      {chosen&&<button type="button" disabled={!consent} onClick={()=>snapshot(true)}>{msg.update}</button>}</div>
    </>}
    {typeof raw==='string'&&<button type="button" onClick={clear}>{msg.clear}</button>}
    <p role="status">{notice&&msg[notice]}</p>
  </section>;
}
