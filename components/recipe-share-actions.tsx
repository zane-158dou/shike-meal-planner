'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Copy, Download, FileText, ImageDown, Share2 } from 'lucide-react';
import { useI18n } from '@/components/i18n-provider';
import type { DisplayLocale } from '@/locales/grocery/messages';
import { shareMessages } from '@/locales/recipes/share';
import { exportMessages } from '@/locales/recipes/export';
import { printRecipeExport, recipeExportIcs, recipeExportPngPages, recipeExportTitle, type RecipeExportModel, type RecipeExportStyle } from '../lib/recipe-export';

function filename(title:string, brand:string) { return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').trim().slice(0,64) || brand; }
function saveText(name:string,content:string,mime:string) {
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000);
}

type Status = 'copied' | 'clipboardBlocked' | 'noShare' | 'shared' | 'shareCancelled' | 'shareError' | 'pngWorking' |
  'pngDone' | 'canvasUnavailable' | 'pngFailed' | 'downloaded' | 'downloadError' | 'printHint' | 'printBlocked';

/** Mount keyed by model/style/export locale: changes cancel pending images and release old URLs. */
export function RecipeShareActions({model,style,text,exportLocale,shopping=false}:{model:RecipeExportModel;style:RecipeExportStyle;text:string;exportLocale:DisplayLocale;shopping?:boolean}) {
  const { locale } = useI18n();
  const msg=shareMessages[locale], output=shareMessages[exportLocale];
  const modelTitle=recipeExportTitle(model,exportLocale);
  const title=shopping?output.shoppingTitle(modelTitle):modelTitle;
  const name=filename(`${output.brand}-${model.meals[0].date}-${title}`,output.brand);
  const [status,setStatus]=useState<Status|null>(null),[manual,setManual]=useState(false),[busy,setBusy]=useState(false);
  const [pages,setPages]=useState<{url:string;blob:Blob}[]>([]),[page,setPage]=useState(0);
  const live=useRef(true),urls=useRef<string[]>([]),preview=useRef<HTMLElement>(null),field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{live.current=true; return ()=>{live.current=false;urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current=[];};},[]);
  useEffect(()=>{if(manual){field.current?.focus();field.current?.select();}},[manual]);
  useEffect(()=>{if(pages.length)preview.current?.scrollIntoView({block:'nearest'});},[pages]);
  function fallback(next:Status){setStatus(next);setManual(true);field.current?.focus();field.current?.select();}
  async function copy(){try {await navigator.clipboard.writeText(text);setStatus('copied');setManual(false);} catch {fallback('clipboardBlocked');}}
  async function share(){
    if(!navigator.share){fallback('noShare');return;}
    try {
      const files=pages.map(({blob},i)=>new File([blob],`${name}-${i+1}.png`,{type:'image/png'}));
      await navigator.share(files.length&&navigator.canShare?.({files})?{title,files}:{title,text});setStatus('shared');
    } catch(e){if(e instanceof Error&&e.name==='AbortError')setStatus('shareCancelled');else fallback('shareError');}
  }
  async function png(){
    if(pages.length){preview.current?.scrollIntoView({block:'start'});return;}
    setBusy(true);setStatus('pngWorking');
    try {const result:{url:string;blob:Blob}[]=[];for await(const blob of recipeExportPngPages(model,style,exportLocale)){
      if(!live.current)return;const url=URL.createObjectURL(blob);urls.current.push(url);result.push({url,blob});
    }if(live.current){setPages(result);setStatus('pngDone');}}
    catch(e){if(live.current){urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current=[];setStatus(e instanceof Error&&e.message===exportMessages[exportLocale].canvasUnavailable?'canvasUnavailable':'pngFailed');}}
    finally{if(live.current)setBusy(false);}
  }
  function download(ics=false){try{saveText(`${name}.${ics?'ics':'txt'}`,ics?recipeExportIcs(model,undefined,exportLocale):text,ics?'text/calendar;charset=utf-8':'text/plain;charset=utf-8');setStatus('downloaded');}catch{fallback('downloadError');}}
  const message=status==='pngDone'?msg.pngDone(pages.length):status==='canvasUnavailable'||status==='pngFailed'?msg.pngError(exportMessages[locale][status]):status==='printBlocked'?exportMessages[locale].printBlocked:status?msg[status]:'';
  return <>
    <div className="rs-actions" aria-label={msg.actions}>
      {shopping?<button className="rs-primary" onClick={()=>download()}><Download size={20}/>{msg.exportList}</button>:<button className="rs-primary" disabled={busy} onClick={png}><ImageDown size={20}/>{busy?msg.generating:pages.length?msg.viewImage:msg.saveImage}</button>}
      <button onClick={copy}><Copy size={20}/>{msg.copy}</button><button onClick={share}><Share2 size={20}/>{shopping?msg.shareList:msg.shareRecipe}</button>
    </div>
    {message&&<p role="status" className="rs-status">{message}</p>}
    {manual&&<div className="rs-fields"><label>{msg.manualCopy}<textarea readOnly ref={field} rows={5} value={text} onFocus={e=>e.currentTarget.select()}/></label><button onClick={()=>download()}>{msg.textFile}</button></div>}
    {!!pages.length&&<section className="rs-images" ref={preview} aria-label={msg.pngPreview}><div className="rs-row between"><h3>{msg.pngTitle}</h3><small>PNG · {page+1} / {pages.length}</small></div><Image unoptimized width={1440} height={2048} src={pages[page].url} alt={msg.pngAlt(title,page+1)}/><div className="rs-row"><button disabled={!page} onClick={()=>setPage(page-1)}>{msg.previous}</button><a className="rs-download" href={pages[page].url} download={`${name}-${page+1}.png`}>{msg.pngSave}</a><button disabled={page+1===pages.length} onClick={()=>setPage(page+1)}>{msg.next}</button></div><p className="rs-meta">{msg.pngHint}</p></section>}
    {!shopping&&<details className="rs-details"><summary>{msg.formats}</summary><div className="rs-row"><button onClick={()=>{try{printRecipeExport(model,style,exportLocale);setStatus('printHint');}catch{setStatus('printBlocked');}}}><FileText size={16}/>{msg.print}</button><button onClick={()=>download(true)}><CalendarDays size={16}/>{msg.ics}</button><button onClick={()=>download()}><Download size={16}/>{msg.txt}</button></div></details>}
  </>;
}
