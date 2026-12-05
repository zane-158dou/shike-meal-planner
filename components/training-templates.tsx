'use client';
import {useState,useSyncExternalStore} from 'react';
import type {TrainingSession} from '../lib/fitness';
import {captureSessions,clearTemplates,decodeBook,templateBook,templateChange,templateKey,type TemplateBook} from '../lib/training-templates';

function subscribe(notify:()=>void){
  window.addEventListener('storage',notify);window.addEventListener(templateChange,notify);
  return ()=>{window.removeEventListener('storage',notify);window.removeEventListener(templateChange,notify);};
}
type Props={owner:string|null;sessions:TrainingSession[];onApply:(sessions:TrainingSession[])=>void};
export function TrainingTemplates({owner,sessions,onApply}:Props){
  const key=templateKey(owner);
  const raw=useSyncExternalStore(subscribe,()=>{try{return localStorage.getItem(key);}catch{return undefined;}},()=>undefined);
  const [selection,select]=useState<number|null>(null),[name,setName]=useState(''),[consent,allow]=useState(false),[manual,include]=useState(false),[msg,tell]=useState('');
  const book=(()=>{try{return raw===undefined?null:decodeBook(raw);}catch{return null;}})();
  const chosen=book?.items.find(t=>t.id===selection)??book?.items.find(t=>t.id===book.defaultId)??book?.items[0];
  function save(make:(b:TemplateBook)=>TemplateBook,done?:()=>void){
    if(!book)return;
    try{
      if(localStorage.getItem(key)!==raw){window.dispatchEvent(new Event(templateChange));tell('模板已在其他页面更改，请核对后重试。');return;}
      const next=templateBook.parse(make(book));
      if(next.items.length)localStorage.setItem(key,JSON.stringify(next));else localStorage.removeItem(key);
      window.dispatchEvent(new Event(templateChange));done?.();tell('已更新本机模板。');
    }catch{tell('未保存：请检查名称、训练参数和模板数量（最多 20 个），或检查浏览器存储空间。');}
  }
  function snapshot(replace:boolean){
    if(!consent)return;
    const id=replace?chosen?.id:Math.max(0,...(book?.items??[]).map(t=>t.id))+1;
    if(id===undefined)return;
    save(b=>{const item={id,name:replace?chosen!.name:name,sessions:captureSessions(sessions,manual)};
      return {...b,items:replace?b.items.map(t=>t.id===id?item:t):[...b.items,item]};
    },()=>{select(id);include(false);allow(false);setName('');});
  }
  function clear(){if(window.confirm('清空本机当前身份的全部训练模板？不会更改训练草稿。'))try{clearTemplates(owner);select(null);allow(false);include(false);setName('');tell('已清空本机模板。');}catch{tell('无法清空，请检查浏览器存储权限。');}}
  return <section aria-label="本机训练模板"><h3>本机训练模板</h3>
    <p>仅保存在此浏览器的{owner===null?'游客':'当前账号'}空间，不上传、不随账号同步。默认模板只预选，不会替换训练草稿。</p>
    {!book?<p role="status">{raw===undefined?'浏览器存储暂不可用。':'模板数据无法读取，可清空后重新创建。'}训练草稿仍可使用。</p>:<>
      {!!book.items.length&&<><label className="field">已存模板<select value={chosen?.id} onChange={e=>select(+e.target.value)}>{book.items.map(t=><option key={t.id} value={t.id}>{t.name}{book.defaultId===t.id?'（默认）':''}</option>)}</select></label>
        <div className="fit-actions"><button type="button" onClick={()=>{if(chosen){onApply(chosen.sessions.map(s=>({...s})));tell(chosen.sessions.some(s=>s.mode==='manual'&&s.manualKcal===undefined)?'已替换训练草稿，请重新填写未保存的手动热量。':'已替换训练草稿。');}}}>使用模板替换草稿</button>
        <button type="button" disabled={book.defaultId===chosen?.id} onClick={()=>save(b=>({...b,defaultId:chosen!.id}))}>设为默认模板</button>
        <button type="button" onClick={()=>save(b=>({...b,items:b.items.filter(t=>t.id!==chosen!.id),defaultId:b.defaultId===chosen!.id?null:b.defaultId}))}>删除所选模板</button></div></>}
      <label className="field">模板名称<input maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：每周跑步"/></label>
      {chosen&&<button type="button" disabled={!name.trim()} onClick={()=>save(b=>({...b,items:b.items.map(t=>t.id===chosen.id?{...t,name}:t)}),()=>setName(''))}>重命名所选模板</button>}
      <label className="fit-check"><input type="checkbox" checked={consent} onChange={e=>{allow(e.target.checked);include(false);}}/>本次允许保存训练安排到本机</label>
      <label className="fit-check"><input type="checkbox" checked={manual} disabled={!consent} onChange={e=>include(e.target.checked)}/>本次同时保存手动活动热量</label><p>默认不保存热量数值。手动模式仍为手动，使用后需重新填写；自动估算会按当前草稿计算。</p>
      <div className="fit-actions"><button type="button" disabled={!consent||!name.trim()||book.items.length>=20} onClick={()=>snapshot(false)}>新建本机模板</button>
      {chosen&&<button type="button" disabled={!consent} onClick={()=>snapshot(true)}>用草稿更新所选模板</button>}</div>
    </>}
    {typeof raw==='string'&&<button type="button" onClick={clear}>清空本机当前身份的模板</button>}
    <p role="status">{msg}</p>
  </section>;
}
