// Standalone loopback harness, NOT a route in the Sites application.
import http from 'node:http';
import { randomUUID, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { sandbox } from './ledger.mjs';
const esc = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const field=(key,value)=>`<input type="hidden" name="${key}" value="${esc(value)}">`;
const form=(action,fields,label)=>`<form method="post" action="/${action}">${Object.entries(fields).map(([k,v])=>field(k,v)).join('')}<button>${label}</button></form>`;
const page=body=>`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>食刻 · 本地支付演练</title><main><h1>本地支付演练</h1><p>模拟资金、模拟账户、模拟权益。不会扣费或改变食刻会员。</p>${body}</main></html>`;
export async function startSandbox(mode){
  const ledger=sandbox({mode}); const invitations=new Map(), sessions=new Map();
  const invite=()=>{const token=randomBytes(32).toString('hex'); invitations.set(token,'sbx_user_'+randomUUID());return token;};
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/html; charset=UTF-8');
    res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const fail=(status,msg)=>{res.statusCode=status;res.end(page(`<p>${esc(msg)}</p><a href="/">返回</a>`));};
    const host=`127.0.0.1:${server.address().port}`;if(req.headers.host!==host)return fail(403,'Host rejected');
    const session=sessions.get(req.headers.cookie?.match(/(?:^|; )sbx_session=([a-f0-9]{64})(?:;|$)/)?.[1]);const owner=session && session.until>Date.now() && session.owner;
    try{
      if(req.method==='GET' && ['/preview/sbx_plus','/preview/sbx_fit'].includes(req.url)){
        if(!owner)return fail(401,'Login required');
        if(!ledger.status(owner).some(o=>o.active && '/preview/'+o.entitlement===req.url))return fail(403,'无有效模拟权益');
        return res.end(page('<h2>已解锁测试内容</h2><p>这是本地权益交付凭证，不是食刻会员内容。</p><a href="/">返回订单</a>'));
      }
      if(req.method==='GET' && req.url==='/'){
        if(!owner)return res.end(page('<form method="post" action="/login"><label>本地终端一次性登录码 <input type="password" required name="token"></label><button>进入沙盒</button></form>'));
        const rows=ledger.status(owner),active=[...new Set(rows.filter(r=>r.active).map(r=>r.entitlement))];
        const shop=ledger.catalog(owner).map(s=>`<article><h3>${esc(s.name)}</h3><p>草案 CNY ${(s.amount/100).toFixed(2)} · v${s.version}</p>${form('order',{sku:s.id,version:s.version,request:randomUUID()},'创建模拟订单')}</article>`).join('');
        const date=n=>new Date(n).toISOString();
        const history=rows.map(o=>`<article><h3>${esc(o.sku)} · ${esc(o.status)}</h3><code>${esc(o.id)}</code><p>${o.starts?`${date(o.starts)} 至 ${date(o.ends)}`:`付款截止 ${date(o.expires)}`}</p>${(o.status==='pending'?form('capture',{id:o.id},'模拟签名付款通知'):'')+(o.status==='paid'?form('refund',{id:o.id},'模拟全额退款'):'')+form('reconcile',{id:o.id},'主动查单并对账')}</article>`).join('');
        const previews=active.map(t=>`<a href="/preview/${esc(t)}">验证 ${esc(t)} 测试内容</a>`).join(' ');
        return res.end(page(`<p>当前模拟权益：${active.join('、')||'Free'}</p>${previews}<h2>测试商品</h2>${shop}<h2>我的模拟订单</h2>${history||'暂无订单'}`));
      }
      if(req.method!=='POST')return fail(404,'Not found');
      if(req.headers.origin!=='http://'+host)return fail(403,'Origin rejected');
      if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return fail(415,'Unsupported media type');
      if(req.url!=='/login' && !owner)return fail(401,'Login required');
      const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>2048)return fail(413,'Form too large');chunks.push(chunk);}const f=new URLSearchParams(Buffer.concat(chunks).toString());
      const fields=(...keys)=>{if(f.size!==keys.length || !keys.every(k=>f.has(k)))throw new Error('Unexpected fields');};
      if(req.url==='/login'){fields('token');const token=f.get('token'),account=invitations.get(token);if(!account)return fail(401,'Invalid invitation');invitations.delete(token);const sid=randomBytes(32).toString('hex');sessions.set(sid,{owner:account,until:Date.now()+3600000});res.setHeader('Set-Cookie',`sbx_session=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600`);
      }else if(req.url==='/order'){fields('sku','version','request');ledger.create(owner,f.get('sku'),Number(f.get('version')),f.get('request'));
      }else if(req.url==='/capture' || req.url==='/refund'){fields('id');ledger.verify(owner,ledger.fixture(owner,f.get('id'),req.url.slice(1)));
      }else if(req.url==='/reconcile'){fields('id');ledger.reconcile(owner,f.get('id'));
      }else return fail(404,'Not found');
      res.writeHead(303,{Location:'/'});res.end();
    }catch(e){fail(400,e.message);}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {origin:`http://127.0.0.1:${server.address().port}`,invite,close:async()=>{await new Promise(r=>server.close(r));ledger.close();}};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){const harness=await startSandbox(process.env.SHIKE_PAYMENT_MODE);console.log(`Local simulation only: ${harness.origin}\nSingle-use sandbox login: ${harness.invite()}`);}
