'use client';
import {useState,useEffect,useCallback,useRef} from 'react';
import type {MemoryView} from '@/lib/food-memory';

export function MemoryControls({accountId}:{accountId:string}) {
  const [view,setView]=useState<MemoryView|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[name,setName]=useState('');
  const ctrl=useRef<AbortController|null>(null);
  const update=useCallback(async(body?:Record<string,unknown>)=>{
    ctrl.current?.abort();const c=new AbortController();ctrl.current=c;
    const options={credentials:'same-origin',mode:'same-origin',cache:'no-store',headers:{'X-Shike-Expected-Account':accountId,'Content-Type':'application/json'},signal:AbortSignal.any([c.signal,AbortSignal.timeout(12000)])} as const;
    try {setBusy(true);setError('');if(body){const r=await fetch('/api/memory',{...options,method:'POST',body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json() as {error:string}).error);}
      const r=await fetch('/api/memory',options);if(!r.ok)throw Error('未能读取饮食记忆。');const v=await r.json() as MemoryView;if(!c.signal.aborted){setView(v);if(body)setName('');}
    }catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'请求失败。');}finally{if(!c.signal.aborted)setBusy(false);}
  },[accountId]);
  useEffect(()=>{const t=setTimeout(()=>void update(),0);return()=>{clearTimeout(t);ctrl.current?.abort();};},[update]);
  return <section className="memory-notes" aria-label="饮食记忆"><h3>饮食记忆</h3><p>开启后，食刻记录你主动换掉的食材。重复换菜仅用于提出建议；只有经你确认的偏好才会用于模型规划。不会将推荐或采购清单当作喜好。</p>
    {view?<><button className="secondary" disabled={busy} aria-pressed={view.enabled} onClick={()=>void update({action:'enable',enabled:!view.enabled})}>{view.enabled?'关闭偏好学习':'同意并开启偏好学习'}</button>
    {view.enabled&&<div className="field"><label>食材名称<input maxLength={24} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：西兰花"/></label>{(['like','dislike'] as const).map(v=><button key={v} className="secondary" disabled={busy||!name.trim()} onClick={()=>void update({action:'confirm',ingredient:name,value:v})}>{v==='like'?'记为喜欢':'记为不喜欢'}</button>)}</div>}
    {!view.items.length?<p>还没有记忆。过敏原和禁忌仍以饮食档案为准。</p>:<ul>{view.items.map(x=><li key={x.ingredient}><strong>{x.ingredient}</strong> · {x.confirmed?`你确认${x.confirmed==='like'?'喜欢':'不喜欢'}`:`换菜时移出 ${x.swaps} 次，尚未确定偏好`}{view.enabled&&x.swaps>=3&&!x.confirmed&&<button className="text-link" disabled={busy} onClick={()=>void update({action:'confirm',ingredient:x.ingredient,value:'dislike'})}>确认不喜欢</button>} <button className="text-link" disabled={busy} onClick={()=>void update({action:'forget',ingredient:x.ingredient})}>忘记</button></li>)}</ul>}
    {view.items.length>0&&<button className="text-link" disabled={busy} onClick={()=>{if(window.confirm('清除所有食材记忆？不会更改过敏原或饮食档案。'))void update({action:'clear'});}}>清空记忆</button>}</>:<button className="text-link" disabled={busy} onClick={()=>void update()}>读取记忆设置</button>}{error&&<p role="alert">{error}</p>}</section>;
}
