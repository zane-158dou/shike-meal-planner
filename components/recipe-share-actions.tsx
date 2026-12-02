'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Copy, Download, FileText, ImageDown, Share2 } from 'lucide-react';
import { printRecipeExport, recipeExportIcs, recipeExportPngPages, type RecipeExportModel, type RecipeExportStyle } from '../lib/recipe-export';

function filename(title:string) { return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').trim().slice(0,64) || '食刻'; }
function saveText(name:string,content:string,mime:string) {
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000);
}

/** Mount keyed by model/style: any change cancels pending images and releases old URLs. */
export function RecipeShareActions({model,style,text,shopping=false}:{model:RecipeExportModel;style:RecipeExportStyle;text:string;shopping?:boolean}) {
  const title=shopping?`${model.title} · 采购清单`:model.title;
  const name=filename(`食刻-${model.meals[0].date}-${title}`);
  const [message,setMessage]=useState(''),[manual,setManual]=useState(false),[busy,setBusy]=useState(false);
  const [pages,setPages]=useState<{url:string;blob:Blob}[]>([]),[page,setPage]=useState(0);
  const live=useRef(true),urls=useRef<string[]>([]),preview=useRef<HTMLElement>(null),field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{live.current=true; return ()=>{live.current=false;urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current=[];};},[]);
  useEffect(()=>{if(manual){field.current?.focus();field.current?.select();}},[manual]);
  useEffect(()=>{if(pages.length)preview.current?.scrollIntoView({block:'nearest'});},[pages]);
  function fallback(msg:string){setMessage(msg);setManual(true);field.current?.focus();field.current?.select();}
  async function copy(){try {await navigator.clipboard.writeText(text);setMessage('文本已复制，可粘贴到微信或备忘录。');setManual(false);} catch {fallback('未能访问剪贴板。请长按下方文本，选择「复制」。');}}
  async function share(){
    if(!navigator.share){fallback('此浏览器没有系统分享菜单。可复制文本、保存图片或下载文件。');return;}
    try {
      const files=pages.map(({blob},i)=>new File([blob],`${name}-${i+1}.png`,{type:'image/png'}));
      await navigator.share(files.length&&navigator.canShare?.({files})?{title,files}:{title,text});setMessage('系统分享已完成。');
    } catch(e){if(e instanceof Error&&e.name==='AbortError')setMessage('已取消分享。');else fallback('系统分享未能打开。可复制文本或下载文件。');}
  }
  async function png(){
    if(pages.length){preview.current?.scrollIntoView({block:'start'});return;}
    setBusy(true);setMessage('正在本机生成高清图片…');
    try {const result:{url:string;blob:Blob}[]=[];for await(const blob of recipeExportPngPages(model,style)){
      if(!live.current)return;const url=URL.createObjectURL(blob);urls.current.push(url);result.push({url,blob});
    }if(live.current){setPages(result);setMessage(`高清图片已生成，共 ${result.length} 页。`);}}
    catch(e){if(live.current){urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current=[];setMessage(`${(e as Error).message}。可改为复制文本。`);}}
    finally{if(live.current)setBusy(false);}
  }
  function download(ics=false){try{saveText(`${name}.${ics?'ics':'txt'}`,ics?recipeExportIcs(model):text,ics?'text/calendar;charset=utf-8':'text/plain;charset=utf-8');setMessage('已请求下载；若浏览器拦截文件，请改用复制文本。');}catch{fallback('下载不可用，请复制下方文本。');}}
  return <>
    <div className="rs-actions" aria-label="导出操作">
      {shopping?<button className="rs-primary" onClick={()=>download()}><Download size={20}/>导出清单</button>:<button className="rs-primary" disabled={busy} onClick={png}><ImageDown size={20}/>{busy?'生成中…':pages.length?'查看长图':'保存长图'}</button>}
      <button onClick={copy}><Copy size={20}/>复制文本</button><button onClick={share}><Share2 size={20}/>{shopping?'分享清单':'分享食谱'}</button>
    </div>
    {message&&<p role="status" className="rs-status">{message}</p>}
    {manual&&<div className="rs-fields"><label>手动复制<textarea readOnly ref={field} rows={5} value={text} onFocus={e=>e.currentTarget.select()}/></label><button onClick={()=>download()}>下载文本文件</button></div>}
    {!!pages.length&&<section className="rs-images" ref={preview} aria-label="高清 PNG 预览"><div className="rs-row between"><h3>高清长图</h3><small>PNG · {page+1} / {pages.length}</small></div><Image unoptimized width={1440} height={2048} src={pages[page].url} alt={`${title}，第 ${page+1} 页`}/><div className="rs-row"><button disabled={!page} onClick={()=>setPage(page-1)}>上一页</button><a className="rs-download" href={pages[page].url} download={`${name}-${page+1}.png`}>保存本页 PNG</a><button disabled={page+1===pages.length} onClick={()=>setPage(page+1)}>下一页</button></div><p className="rs-meta">也可长按图片保存；多页请逐页保存。</p></section>}
    {!shopping&&<details className="rs-details"><summary>更多导出格式</summary><div className="rs-row"><button onClick={()=>{try{printRecipeExport(model,style);setMessage('请在打印菜单中选择「另存为 PDF」。');}catch(e){setMessage((e as Error).message);}}}><FileText size={16}/>打印 / 存为 PDF</button><button onClick={()=>download(true)}><CalendarDays size={16}/>日历 ICS</button><button onClick={()=>download()}><Download size={16}/>文本 TXT</button></div></details>}
  </>;
}
