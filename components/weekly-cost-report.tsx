'use client';
import {useI18n} from '@/components/i18n-provider';
import type {StoredWeeklyReport} from './history-client';
const messages={
  'zh-CN': {
    title:'整周采购篮子', unknown:'无法核算', hard:'硬预算', soft:'参考预算',
    header:(mode:string,budget:string,region:string,district:string|undefined,age:number)=>`${mode}：${budget} · ${region} ${district??''} · ${age} 天内报价`,
    basic:'基础方案', advanced:'高级方案', known:(coverage:number,subtotal:string)=>`可核算食材 ${coverage}%（含库存满足项）；已知小计 ${subtotal}。`,
    incomplete:'非完整费用，不能判断是否符合预算。', total:(cost:string,within:boolean|null)=>`完整估算 ${cost}，${within?'预算内':'超预算'}。`,
    rows:'查看需求、库存、包装及价格来源', need:(name:string,edible:number,stock:number,net:number)=>`${name}：需 ${edible} g 可食量，库存抵扣 ${stock} g，净需 ${net} g；`,
    gross:(weight:number,packs:number|null,leftover:number)=>`毛重 ${weight} g，${packs===null?'称重':`${packs} 包`}，预计剩余 ${leftover} g`,
    missing:'待补报价、可食率或规格', noPurchase:'无需采购', userPrice:'用户参考价', quoteOpen:'（', quoteClose:'）',
    method:'两方案使用同一价格快照与库存。缺价时不比较节省金额。PriceCatcher 为官方采价记录，并非实时库存或结账价。',
    versions:'报价版本与查询次数', noOfficial:'无官方数据',
    provenance:(snapshot:string,data:string,mapping:string,ingredients:number,reads:number,ms:number)=>`快照 ${snapshot} · 数据版本 ${data} · 映射 ${mapping} · 预取 ${ingredients} 种食材，${reads} 次上游读取，${ms} ms`,
  },
  en: {
    title:'Weekly shopping basket', unknown:'Unable to calculate', hard:'Strict budget', soft:'Budget guideline',
    header:(mode:string,budget:string,region:string,district:string|undefined,age:number)=>`${mode}: ${budget} · ${district?`${region} ${district}`:region} · Quotes up to ${age} ${age===1?'day':'days'} old`,
    basic:'Basic plan', advanced:'Advanced plan', known:(coverage:number,subtotal:string)=>`${coverage}% of ingredients costed (including items covered by stock). Known subtotal: ${subtotal}. `,
    incomplete:'The estimate is incomplete; budget compliance is unknown.', total:(cost:string,within:boolean|null)=>`Full estimate: ${cost} (${within?'within budget':'over budget'}).`,
    rows:'View quantities needed, stock, packaging and price sources', need:(name:string,edible:number,stock:number,net:number)=>`${name}: ${edible} g edible quantity needed, ${stock} g from stock, ${net} g still needed; `,
    gross:(weight:number,packs:number|null,leftover:number)=>`${weight} g gross weight, ${packs===null?'sold by weight':`${packs} ${packs===1?'pack':'packs'}`}, estimated leftover ${leftover} g`,
    missing:'Missing quote, edible yield or package size', noPurchase:'No purchase needed', userPrice:'User reference price', quoteOpen:'(', quoteClose:')',
    method:'Both plans use the same price snapshot and stock. Savings are not compared if prices are missing. PriceCatcher records official price observations, not live inventory or checkout prices.',
    versions:'Quote versions and query counts', noOfficial:'No official data',
    provenance:(snapshot:string,data:string,mapping:string,ingredients:number,reads:number,ms:number)=>`Snapshot ${snapshot} · Data version ${data} · Mapping ${mapping} · Prefetched ${ingredients} ingredients, ${reads} upstream reads, ${ms} ms`,
  },
};
export function WeeklyCostReport({report}:{report:StoredWeeklyReport}){
  const {locale}=useI18n(); const msg=messages[locale];
  const m=report.pricing;if(!m)return null;
  const money=(n:number|null)=>n===null?msg.unknown:`${m.currency} ${(n/100).toFixed(2)}`;
  return <section><h4>{msg.title}</h4><p>{msg.header(m.mode==='hard'?msg.hard:msg.soft,money(m.budgetMinor),m.region.state||m.region.country,m.region.district,m.region.maxAgeDays)}</p>
  {([['basic',report.baseline?.basket],['advanced',report.optimized.basket]] as const).map(([label,b])=>b&&<div key={label}><h5>{msg[label]}</h5><p>{msg.known(Math.round(b.coverage*100),money(b.subtotalMinor))}{b.totalMinor===null?msg.incomplete:msg.total(money(b.totalMinor),b.withinBudget)}</p><details><summary>{msg.rows}</summary><ul>{b.rows.map(r=><li key={r.name}>{msg.need(r.name,Math.round(r.edibleGrams),Math.round(r.usedStock),Math.round(r.net))}{r.calculation?msg.gross(Math.round(r.calculation.gross),r.calculation.packs,Math.round(r.leftoverGross??0)):(r.net?msg.missing:msg.noPurchase)} · {money(r.costMinor)} {r.quote&&<>{msg.quoteOpen}{r.quote.url?<a href={r.quote.url}>PriceCatcher</a>:msg.userPrice} {r.quote.date} · {money(r.quote.minor)}/{r.quote.spec} {r.quote.store?.premise_name}{msg.quoteClose}</>}</li>)}</ul></details></div>)}
  <p>{msg.method}</p><details><summary>{msg.versions}</summary><p>{msg.provenance(m.snapshotId,m.dataVersion??msg.noOfficial,m.mappingVersion,m.prefetchedIngredients,m.upstreamReads,m.prefetchMs)}</p></details></section>;
}
