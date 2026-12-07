'use client';
import {weeklyCostInput,type WeeklyCostInput} from '@/lib/weekly-cost-input';
import {malaysiaStates,malaysiaDistricts} from '@/lib/malaysia-brands';
import {useI18n} from '@/components/i18n-provider';
const messages={
  'zh-CN': {
    title:'整周采购预算（可选）', region:'确认采价地区', off:'不启用，沿用原有预算偏好', malaysia:'马来西亚 · MYR', china:'中国大陆 · CNY',
    budget:(currency:string)=>`周预算（${currency}）`, mode:'预算方式', soft:'参考预算', hard:'硬预算：必须完整核算且不超额', age:'报价有效天数',
    state:'州属', allStates:'全马来西亚', district:'行政区', allDistricts:'所选州全部行政区', premise:'仅限官方门店编号（可选）',
    adjustments:'可食率与用户参考价（每行一种食材）', example:'番茄,95\n大米,100,6.50,500g,pack,2026-08-10',
    instructions:'仅使用已确认的可食比例：名称,可食率%。填写参考价时追加：每规格金额,规格,pack（整包）或 bulk（称重）,采价日期。库存按可食重量填写，不实际扣减。启用后不使用旧的元/100g 单价。中国大陆无官方报价。',
  },
  en: {
    title:'Weekly shopping budget (optional)', region:'Confirm pricing region', off:'Off — use existing budget preferences', malaysia:'Malaysia · MYR', china:'Mainland China · CNY',
    budget:(currency:string)=>`Weekly budget (${currency})`, mode:'Budget mode', soft:'Budget guideline', hard:'Strict budget: all costs must be calculated and within budget', age:'Max. quote age (days)',
    state:'State', allStates:'All of Malaysia', district:'District', allDistricts:'All districts in the selected state', premise:'Limit to official store ID (optional)',
    adjustments:'Edible yield and user reference prices (one ingredient per line)', example:'Tomato,95\nRice,100,6.50,500g,pack,2026-08-10',
    instructions:'Use only confirmed edible yields: name,edible yield %. To add a reference price, append: price per size,size,pack (whole package) or bulk (sold by weight),quote date. Enter stock by edible weight. This does not deduct actual inventory. Otherwise-used CNY/100g prices are ignored when this is enabled. Official quotes are not available for mainland China.',
  },
};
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
  const {locale}=useI18n(); const msg=messages[locale];
  const field=(k:keyof Draft,v:string)=>set({...d,[k]:v});
  return <fieldset data-tour="weekly-budget"><legend>{msg.title}</legend><label>{msg.region}<select value={d.country} onChange={e=>set({...emptyCostDraft,country:e.target.value})}><option value="">{msg.off}</option><option value="MY">{msg.malaysia}</option><option value="CN">{msg.china}</option></select></label>
  {d.country&&<><label>{msg.budget(d.country==='MY'?'MYR':'CNY')}<input inputMode="decimal" value={d.amount} onChange={e=>field('amount',e.target.value)}/></label><label>{msg.mode}<select value={d.mode} onChange={e=>field('mode',e.target.value)}><option value="soft">{msg.soft}</option><option value="hard">{msg.hard}</option></select></label>
  <label>{msg.age}<input type="number" min="1" max="62" value={d.age} onChange={e=>field('age',e.target.value)}/></label>
  {d.country==='MY'&&<><label>{msg.state}<select value={d.state} onChange={e=>set({...d,state:e.target.value,district:''})}><option value="">{msg.allStates}</option>{malaysiaStates.map(s=><option key={s}>{s}</option>)}</select></label>{d.state&&<label>{msg.district}<select value={d.district} onChange={e=>field('district',e.target.value)}><option value="">{msg.allDistricts}</option>{malaysiaDistricts(d.state).map(s=><option key={s}>{s}</option>)}</select></label>}<label>{msg.premise}<input inputMode="numeric" value={d.premise} onChange={e=>field('premise',e.target.value)}/></label></>}
  <label>{msg.adjustments}<textarea maxLength={5000} value={d.rows} placeholder={msg.example} onChange={e=>field('rows',e.target.value)}/></label><small>{msg.instructions}</small></>}</fieldset>;
}
