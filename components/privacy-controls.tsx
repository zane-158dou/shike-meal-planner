'use client';
import {useEffect,useRef,useState} from 'react';
import {accountData} from '../lib/account-data-client';
import {clearTemplates} from '../lib/training-templates';
type Props={accountId:string;onDeleted:()=>void};
export function PrivacyControls(props:Props){return <Controls key={props.accountId} {...props}/>;}
function Controls({accountId,onDeleted}:Props){
  const ctrl=useRef<AbortController|null>(null);useEffect(()=>{const c=new AbortController();ctrl.current=c;return ()=>c.abort();},[]);
  const [busy,setBusy]=useState(false),[msg,tell]=useState(''),[code,setCode]=useState(''),[phrase,setPhrase]=useState(''),[cursor,setCursor]=useState<string|null>(null),[part,setPart]=useState(1);
  async function run(fn:(signal:AbortSignal)=>Promise<void>){const s=ctrl.current?.signal;if(!s||busy)return;setBusy(true);try{await fn(s);}catch(e){if(!s.aborted)tell((e as Error).message);}finally{if(!s.aborted)setBusy(false);}}
  async function download(s:AbortSignal){let next=cursor;const pages:unknown[]=[],enc=new TextEncoder();let bytes=0;
    do{const p:{table:string;rows:unknown[];next:string|null}=await accountData(accountId,s,'?view=export'+(next?'&cursor='+encodeURIComponent(next):''));pages.push({table:p.table,rows:p.rows});bytes+=enc.encode(JSON.stringify(p)).length;next=p.next;}while(next&&bytes<6*1024*1024&&pages.length<100);
    const url=URL.createObjectURL(new Blob([JSON.stringify({format:'shike-account-v1',accountId,part,pages,next},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`shike-account-${part}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    setPart(next?part+1:1);setCursor(next);tell(next?'本部分已导出，请继续下载下一部分。':'账号数据已全部导出。');}
  return <section aria-label="账户隐私"><h3>账号数据与隐私</h3><p>导出包含个人资料、饮食与营养历史、收藏、导入归档、记忆和用量。请妥善保存文件。</p>
    <button disabled={busy} onClick={()=>run(download)}>{cursor?'继续导出下一部分':'导出我的账号数据'}</button> <button disabled={busy} onClick={()=>run(async s=>{const {counts}=await accountData<{counts:{status:string;count:number}[]}>(accountId,s,'?view=status');const names:Record<string,string>={complete:'完成','archive-only':'仅归档',pending:'待重试'};tell(counts.map(r=>`${names[r.status]??'其他'} ${r.count} 项`).join('，')||'本账号尚无导入记录。');})}>查看导入状态</button>
    <details><summary>永久注销账号</summary><p>将删除云端账号、登录身份及所属数据，并清除此浏览器内本账号的训练模板。其他设备也将退出，但需在相应设备清除本地数据。本机游客副本不会被删除。</p><button disabled={busy} onClick={()=>run(async s=>{await accountData(accountId,s,'',{action:'delete-otp'});tell('请查收当前账号邮箱的一次性验证码。');})}>发送注销验证码</button>
    <label>邮箱验证码<input autoComplete="one-time-code" inputMode="numeric" maxLength={10} value={code} onChange={e=>setCode(e.target.value)}/></label><label>请输入「永久注销我的账号」<input value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
    <button disabled={busy||phrase!=='永久注销我的账号'||!/^\d{6,10}$/.test(code)} onClick={()=>run(async s=>{const r=await accountData<{providerPending:boolean}>(accountId,s,'',{action:'delete',confirmation:phrase,code});try{clearTemplates(accountId);}catch{window.alert('账号已注销，但无法清除本机模板，请清除此站点的浏览器数据。');}if(r.providerPending)window.alert('食刻账号与云端数据已删除，邮箱服务商身份仍待管理员清理。');onDeleted();})}>确认永久注销</button></details><p role="status">{msg}</p></section>;
}
