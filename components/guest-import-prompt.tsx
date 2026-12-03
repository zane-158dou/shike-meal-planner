'use client';
import {useEffect,useRef,useState} from 'react';
import {previewGuest,type GuestItem} from '../lib/account-data-guest';
import {accountData} from '../lib/account-data-client';

export function GuestImportPrompt({accountId}:{accountId:string}){return <Prompt key={accountId} account={accountId}/>;}
function Prompt({account}:{account:string}){
  const key='shike.account.import.choice.'+account,ctrl=useRef<AbortController|null>(null);
  const [items,setItems]=useState<GuestItem[]>([]),[collapsed,collapse]=useState(false),[busy,setBusy]=useState(false),[notice,tell]=useState('');
  useEffect(()=>{const abort=new AbortController();ctrl.current=abort;
    queueMicrotask(()=>{if(abort.signal.aborted)return;try{setItems(previewGuest(localStorage));const choice=localStorage.getItem(key);collapse(!!choice);if(choice==='done')tell('已完成上次导入。');}catch{tell('无法预览：旧数据格式或大小不受支持，未上传或删除。');}});
    return ()=>abort.abort();},[key]);
  function remember(value:string){try{localStorage.setItem(key,value);}catch{/* Only a prompt preference. */}}
  async function start(){const signal=ctrl.current?.signal;if(!signal||busy)return;setBusy(true);let n=0,archived=0;
    try{for(const item of items){tell(`正在导入 ${n+1}/${items.length}`);const r=await accountData<{status:string}>(account,signal,'',{action:'import',consent:true,item});n++;if(r.status==='archive-only')archived++;}
      tell(`导入完成，共 ${n} 项，其中 ${archived} 项仅存历史归档；可从账号导出查看。`);remember('done');collapse(true);
    }catch(e){if(!signal.aborted)tell(`在第 ${n+1} 项暂停：${(e as Error).message} 已提交的记录不会重复。`);}finally{if(!signal.aborted)setBusy(false);}}
  if(!items.length)return notice?<p className="fine-print" role="status">{notice}</p>:null;
  return (
    <section className="guest-import" aria-label="导入本机游客数据">
      <h2>本机游客数据</h2>
      {notice&&<p className="fine-print" role="status">{notice}</p>}
      {collapsed ? (
        <button type="button" className="secondary" onClick={()=>collapse(false)}>查看导入预览</button>
      ) : (
        <>
          <p className="fine-print">可选择将下列记录复制到当前账号。若账号还没有饮食档案，将采用游客餐单的默认用餐参数。不会替换已有档案、推算身体数据或删除本机副本。</p>
          <details>
            <summary>导入预览（{items.length} 项）</summary>
            <ul>{items.map((v,i)=><li key={i}>{v.kind==='workspace'?`餐单 ${v.workspace.startDate}：${v.workspace.slots.length} 餐、${v.workspace.extras.length} 项自选采购、${v.workspace.checked.length} 项勾选`:v.kind==='favorite'?`收藏：${v.favorite.model.title}`:v.kind==='custom'?`自定义菜谱：${v.recipe.title}`:`采购进度：${v.checked.length} 项勾选`}</li>)}</ul>
          </details>
          <div className="button-row guest-import-actions">
            <button type="button" className="primary" disabled={busy} onClick={start}>同意并导入到当前账号</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>{collapse(true);tell('本次暂不导入。');}}>稍后再说</button>
            <button type="button" className="secondary" disabled={busy} onClick={()=>{remember('skip');collapse(true);tell('已跳过，游客记录仍在本机。');}}>跳过导入</button>
          </div>
        </>
      )}
    </section>
  );
}
