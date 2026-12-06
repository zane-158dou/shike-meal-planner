import { recipeExportText, recipeExportTitle, type RecipeExportModel, type RecipeExportStyle } from './recipe-export.ts';
import type { DisplayLocale } from '../locales/grocery/messages.ts';
import { exportMessages } from '../locales/recipes/export.ts';

const themes = {
  classic: {paper:'#f5faf6', ink:'#183d30', accent:'#1f674b', face:'sans-serif'},
  minimal: {paper:'#ffffff', ink:'#181818', accent:'#474747', face:'sans-serif'},
  warm: {paper:'#fff6e9', ink:'#4f3022', accent:'#9c4522', face:'serif'},
};
const isHeading = (row:string, locale:DisplayLocale) => row.startsWith(locale==='en'?'[':'【');
/** Open synchronously from a click so browsers allow the print window. No recipe text is parsed as HTML. */
export function printRecipeExport(model:RecipeExportModel, style:RecipeExportStyle='classic', locale:DisplayLocale='zh-CN') {
  const msg=exportMessages[locale];
  const win=window.open('','_blank');
  if (!win) throw new Error(msg.printBlocked);
  win.opener=null;
  const doc=win.document,t=themes[style];
  doc.documentElement.lang=locale;doc.title=recipeExportTitle(model,locale);
  const viewport=doc.createElement('meta'); viewport.name='viewport'; viewport.content='width=device-width,initial-scale=1'; doc.head.appendChild(viewport);
  const css=doc.createElement('style');
  css.textContent=`@page{size:A4;margin:16mm} body{margin:0;padding:12mm;color:${t.ink};background:${t.paper};font:11pt/1.55 ${t.face};overflow-wrap:anywhere}header{letter-spacing:.15em;color:${t.accent};border-bottom:2pt solid;padding-bottom:6pt}h1,h2{color:${t.accent};break-after:avoid;line-height:1.3}h1{font-size:24pt}h2{font-size:15pt;margin:14pt 0 5pt}p{margin:3pt 0;white-space:pre-wrap;orphans:2;widows:2}@media print{body{padding:0}}`;
  doc.head.appendChild(css);
  const add=(tag:string,text:string)=>{const el=doc.createElement(tag);el.textContent=text;doc.body.appendChild(el);};
  add('header',msg.mark[style]);
  recipeExportText(model,style,locale).split('\n').forEach((row,i)=>{if(row)add(!i?'h1':isHeading(row,locale)?'h2':'p',row);});
  win.focus();win.print();
}

const W=1440,H=2048,PAD=80,TOP=170,BOTTOM=H-120;
type Row={text:string;head:boolean};
/** Fixed pixel budget independent of plan length; never allocate a full-plan image or base64 URL. */
export async function* recipeExportPngPages(model:RecipeExportModel, style:RecipeExportStyle='classic', locale:DisplayLocale='zh-CN'):AsyncGenerator<Blob> {
  const msg=exportMessages[locale];
  const t=themes[style],canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
  try {
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error(msg.canvasUnavailable);
    let y=TOP,page=0;
    const begin=()=>{
      page++;ctx.fillStyle=t.paper;ctx.fillRect(0,0,W,H);ctx.fillStyle=t.accent;
      if(style!=='minimal')ctx.fillRect(0,0,W,18);
      ctx.font=`bold 34px ${t.face}`;ctx.fillText(msg.mark[style],PAD,90);
      ctx.font=`24px ${t.face}`;ctx.textAlign='right';ctx.fillText(msg.page(page),W-PAD,90);ctx.textAlign='left';
      ctx.fillRect(PAD,118,W-PAD*2,3);y=TOP;
    };
    const encode=()=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error(msg.pngFailed)),'image/png'));
    function* wrapped():Generator<Row> {
      let index=0;
      for (const row of recipeExportText(model,style,locale).split('\n')) {
        const head=index++===0||isHeading(row,locale);let line='',width=0;
        for(const c of row) {
          ctx!.font=head?`bold 40px ${t.face}`:`32px ${t.face}`;
          const cw=ctx!.measureText(c).width;
          if(line && width+cw>W-PAD*2-12){yield {text:line,head};line='';width=0;}
          line+=c;width+=cw;
        }
        yield {text:line,head};
      }
    }
    begin();
    for(const {text,head} of wrapped()) {
      const height=!text?24:head?64:51;
      if(y+height>BOTTOM){yield await encode();begin();}
      ctx.font=head?`bold 40px ${t.face}`:`32px ${t.face}`;ctx.fillStyle=head?t.accent:t.ink;
      ctx.fillText(text,PAD,y,W-PAD*2);y+=height;
    }
    yield await encode();
  } finally {canvas.width=canvas.height=0;}
}
