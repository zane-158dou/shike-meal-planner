'use client';
import {weeklyCostInput,type WeeklyCostInput} from '@/lib/weekly-cost-input';
import {malaysiaStates,malaysiaDistricts} from '@/lib/malaysia-brands';
export const emptyCostDraft={country:'',amount:'',mode:'soft',age:'14',state:'',district:'',premise:'',rows:''};
type Draft=typeof emptyCostDraft;
const money=(s:string)=>/^\d+(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):NaN;
export function parseCostDraft(d:Draft):WeeklyCostInput|null|undefined{
  if(!d.country)return undefined;
  const adjustments=[];
  for(const line of d.rows.split('\n').filter(s=>s.trim())){
    const cells=line.trim().split(/[,，]/).map(s=>s.trim()),[name,yieldPct,price,spec,mode,date]=cells;
    if(cells.length!==2&&cells.length!==6)return null;
    adjustments.push({name,ediblePercent:Number(yieldPct),...(price?{reference:{minor:money(price),spec,mode,date,currency:d.country==='MY'?'MYR':'CNY'}}:{})});
    if(cells.length===6&&!price)return null;
  }
  const parsed=weeklyCostInput.safeParse({region:{country:d.country,maxAgeDays:Number(d.age),state:d.state||undefined,district:d.district||undefined,premise:d.premise?Number(d.premise):undefined},mode:d.mode,budgetMinor:money(d.amount),adjustments});
  return parsed.success?parsed.data:null;
}
export function WeeklyCostControls({d,set}:{d:Draft;set:(v:Draft)=>void}){
  const field=(k:keyof Draft,v:string)=>set({...d,[k]:v});
  return <fieldset><legend>整周采购预算（可选）</legend><label>确认采价地区<select value={d.country} onChange={e=>set({...emptyCostDraft,country:e.target.value})}><option value="">不启用，沿用原有预算偏好</option><option value="MY">马来西亚 · MYR</option><option value="CN">中国大陆 · CNY</option></select></label>
  {d.country&&<><label>周预算（{d.country==='MY'?'MYR':'CNY'}）<input inputMode="decimal" value={d.amount} onChange={e=>field('amount',e.target.value)}/></label><label>预算方式<select value={d.mode} onChange={e=>field('mode',e.target.value)}><option value="soft">参考预算</option><option value="hard">硬预算：必须完整核算且不超额</option></select></label>
  <label>报价有效天数<input type="number" min="1" max="62" value={d.age} onChange={e=>field('age',e.target.value)}/></label>
  {d.country==='MY'&&<><label>州属<select value={d.state} onChange={e=>set({...d,state:e.target.value,district:''})}><option value="">全马来西亚</option>{malaysiaStates.map(s=><option key={s}>{s}</option>)}</select></label>{d.state&&<label>行政区<select value={d.district} onChange={e=>field('district',e.target.value)}><option value="">所选州全部行政区</option>{malaysiaDistricts(d.state).map(s=><option key={s}>{s}</option>)}</select></label>}<label>仅限官方门店编号（可选）<input inputMode="numeric" value={d.premise} onChange={e=>field('premise',e.target.value)}/></label></>}
  <label>可食率与用户参考价（每行一种食材）<textarea maxLength={5000} value={d.rows} placeholder={'番茄,95\n大米,100,6.50,500g,pack,2026-08-10'} onChange={e=>field('rows',e.target.value)}/></label><small>仅使用已确认的可食比例：名称,可食率%。填写参考价时追加：每规格金额,规格,pack（整包）或 bulk（称重）,采价日期。库存按可食重量填写，不实际扣减。启用后不使用旧的元/100g 单价。中国大陆无官方报价。</small></>}</fieldset>;
}
