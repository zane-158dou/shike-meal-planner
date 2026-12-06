import type {Locale} from './i18n.ts';
import type {Candidate,Proposal} from './next-cycle.ts';

const zh = {
  region:'高级优化参数', heading:'七天联合优化 · 单人', checking:'正在核实会员权益…',
  developer:'Developer 测试权限已验证；不扣个人优化次数，仍受账号并发和计算池保护。', plus:'Plus 权益已验证',
  noPlus:'当前无有效 Plus 权益，仅可预览参数。Plus 购买暂未开放', accessError:'未能核实会员权益，请重新读取。',
  signIn:'登录后核实权益。Plus 购买暂未开放', refresh:'重新读取权益', memoryError:'未能读取已确认的饮食记忆。',
  presets:{'营养优先':'营养优先','经济实惠':'经济实惠','高效备餐':'高效备餐','均衡多样':'均衡多样'} as Record<string,string>,
  reset:'恢复默认设置', weights:{nutrition:'营养目标匹配',budget:'预算偏好',diversity:'菜谱多样性',reuse:'食材复用',efficiency:'烹饪效率'},
  weightHelp:'权重表示相对重要性，不是完成率，不改变过敏、忌口及营养安全限制。', repeat:'同一菜谱最多出现次数',
  accepted:'已采用所选参数。请生成七天预览；当前餐单与采购清单尚未改变。', details:'食材数量、单价与口味',
  detailsHelp:'沿用档案中的设备、已有食材和已确认偏好。仅有名称时只影响优先级，不代表实际库存扣减或精确损耗。',
  pantry:'补充库存（每行：名称,数量,单位）', pantryExample:'鸡蛋,2,个', prices:'用户单价（每行：名称,元/100g）', priceExample:'鸡蛋,1.5',
  likes:'喜欢的食材', dislikes:'不喜欢的食材', pricingError:'请检查周预算、地区、规格、可食率及日期。',
  optionsError:'请检查库存、单价及出现次数；至少一个权重须大于零。', notReady:'请先在 Fit 档案中完成四步确认，再生成预览。',
  generateError:'无法生成餐单，请检查权益及约束。', retryIn:(seconds:string)=>` 请在 ${seconds} 秒后重试。`,
  incomplete:'优化结果不完整，未更改原计划。', network:'网络中断，请重试。', timeout:'优化请求超时，请重试。', saveError:'保存失败，原餐单未更改。',
  cancelled:'已取消，原计划未更改。', generate:'生成七天优化预览', saving:'正在确认权益并保存…', calculating:'服务器正在计算，原计划未更改…',
  result:'优化结果预览', confirmHelp:'确认后替换当前餐单，同步采购清单并保存账户历史。', confirm:'确认并应用餐单', cancel:'取消优化',
};
const en:typeof zh = {
  region:'Advanced Optimization Settings', heading:'Seven-Day Optimization for One', checking:'Checking membership benefits…',
  developer:'Developer test access is verified. These requests do not count toward your personal optimization quota. Account concurrency and compute pool limits still apply.', plus:'Plus access is verified.',
  noPlus:'You do not have active Plus access and can only preview settings. Plus is not yet available for purchase.', accessError:'Could not verify membership benefits. Try again.',
  signIn:'Sign in to verify membership benefits. Plus is not yet available for purchase.', refresh:'Recheck Membership', memoryError:'Could not load confirmed food preferences.',
  presets:{'营养优先':'Prioritize Nutrition','经济实惠':'Stay Within Budget','高效备餐':'Cook More Efficiently','均衡多样':'Balance and Variety'},
  reset:'Restore Defaults', weights:{nutrition:'Match nutrition goals',budget:'Budget preference',diversity:'Recipe variety',reuse:'Ingredient reuse',efficiency:'Cooking efficiency'},
  weightHelp:'Weights show relative importance, not progress. They do not change allergy, dietary, or nutrition safety restrictions.', repeat:'Maximum times a recipe can appear',
  accepted:'The selected settings are in use. Generate a seven-day preview when ready. Your current meal plan and shopping list have not changed.', details:'Ingredient Quantities, Unit Prices, and Preferences',
  detailsHelp:'Equipment, ingredients on hand, and confirmed preferences carry over from your profile. Names alone affect priority, not stock deductions or precise waste estimates.',
  pantry:'Additional stock (one name, quantity, unit per line)', pantryExample:'Eggs,100,g', prices:'Your unit prices (one name, yuan per 100 g per line)', priceExample:'Eggs,1.5',
  likes:'Ingredients you like', dislikes:'Ingredients you dislike', pricingError:'Check the weekly budget, region, package size, edible yield, and date.',
  optionsError:'Check the stock, unit prices, and repeat limit. At least one weight must be greater than zero.', notReady:'Complete the four confirmation steps in your Fit profile before generating a preview.',
  generateError:'Could not generate a plan. Check your membership and settings.', retryIn:(seconds)=>` Try again in ${seconds} ${seconds==='1'?'second':'seconds'}.`,
  incomplete:'The result was incomplete. Your original plan was not changed.', network:'The network connection was interrupted. Try again.', timeout:'The optimization request timed out. Try again.', saveError:'Could not save the plan. Your original plan was not changed.',
  cancelled:'Optimization was cancelled. Your original plan was not changed.', generate:'Generate Seven-Day Optimization Preview', saving:'Verifying access and saving…', calculating:'The server is calculating. Your original plan has not changed…',
  result:'Optimization Preview', confirmHelp:'Confirming replaces your current meal plan, syncs the shopping list, and saves the plan to your account history.', confirm:'Confirm and Apply Meal Plan', cancel:'Cancel Optimization',
};
export const weeklyPanelCopy = (locale:Locale)=>locale==='en'?en:zh;

const nextZh = {
  region:'下一周期建议', heading:'基于实际记录规划下周', help:'仅调整本次优化偏好，不改变身体档案、营养目标或安全限制。未记录不表示不喜欢，摄入少也不代表需求低。',
  interval:'近期记录区间', last7:'最近 7 天', last30:'最近 30 天', load:'读取本周期建议', checking:'正在核对记录与权益…',
  confirm:'采用所选参数', keep:'保留当前参数', kept:'已保留当前参数。', select:'只勾选愿意试用的调整；其余不采纳',
  noRecords:'本周期没有饮食打卡。', noChoices:'样本不足或没有适用的参数调整。', continue:'可保留当前参数继续预览。',
  unavailable:'建议暂不可用。', incomplete:'建议数据不完整。', changed:'记录已变化，请重新读取。', failure:'建议读取失败，请重试。',
  coverage:({window:w,coverage:c}:Proposal,days:string)=>`${w.start} 至 ${w.end} · 完整三餐 ${c.fullDays}/${days} 天（至少 ${c.requiredDays} 天） · 已知营养覆盖 ${c.nutrition===null?'无样本':Math.round(c.nutrition*100)+'%'}（至少 75%） · 有效历史目标 ${c.targetDays} 天。`,
  choice:(c:Candidate,efficiency:number)=>`${c.change.kind==='like'?`${c.change.name}：未优先 → 本周期优先`:`烹饪效率权重：${efficiency} → ${c.change.value}`}（信心：${c.confidence}）`,
};
const nextEn:typeof nextZh = {
  region:'Next Cycle Suggestions', heading:'Plan Next Week Using Your Food Log', help:'These suggestions only adjust preferences for this optimization. They do not change your profile, nutrition targets, or safety restrictions. No entry does not mean you dislike a food, and eating less does not mean you need less.',
  interval:'Recent log period', last7:'Last 7 days', last30:'Last 30 days', load:'Load Suggestions for This Period', checking:'Checking records and membership benefits…',
  confirm:'Use Selected Settings', keep:'Keep Current Settings', kept:'Your current settings were kept.', select:'Select only the adjustments you want to try.',
  noRecords:'No meals were logged in this period. ', noChoices:'There are not enough records or no applicable adjustments. ', continue:'You can keep your current settings and continue to the preview.',
  unavailable:'Suggestions are temporarily unavailable.', incomplete:'The suggestion data was incomplete.', changed:'Records changed. Reload the suggestions.', failure:'Could not load suggestions. Try again.',
  coverage:({window:w,coverage:c},days)=>`${w.start} to ${w.end} · All three meals logged on ${c.fullDays}/${days} days (at least ${c.requiredDays} required) · Known nutrition coverage: ${c.nutrition===null?'no sample':Math.round(c.nutrition*100)+'%'} (at least 75% required) · Valid historical targets on ${c.targetDays} days.`,
  choice:(c,efficiency)=>`${c.change.kind==='like'?`${c.change.name}: not prioritized → prioritized this cycle`:`Cooking efficiency weight: ${efficiency} → ${c.change.value}`} (confidence: ${c.confidence==='较高'?'higher':'moderate'})`,
};
export const nextCycleCopy = (locale:Locale)=>locale==='en'?nextEn:nextZh;

export function nextCycleError(locale:Locale,error:string|undefined,code?:string){
  if(locale!=='en')return error||nextZh.unavailable;
  if(code==='STALE_SUGGESTIONS')return 'Records or suggestions changed. Reload the suggestions and select again.';
  if(code==='AUTH_REQUIRED')return 'Your account changed. Reload the suggestions.';
  if(code==='PLUS_REQUIRED')return 'Suggestions require active Plus access. Food logs and exports remain available.';
  if(error==='区间参数无效。')return 'The selected date range is invalid.';
  if(error==='请选择最近 7 或 30 天。')return 'Choose the last 7 or 30 days.';
  if(error==='请选择有效时区。')return 'Choose a valid time zone.';
  if(error==='结束日期无效。')return 'The end date is invalid.';
  return nextEn.unavailable;
}

// The current API provides proof as display text, not structured counts. Translate only
// the known templates; keep the signed proposal and user-provided ingredient name intact.
export function nextCycleEvidence(locale:Locale,c:Candidate){
  if(locale!=='en')return c.evidence;
  if(c.change.kind==='like'){
    const m=/^(\d+) 个三餐已记录日中，有 (\d+) 天明确记录食用了([\s\S]+)（实际份量大于零）。是否希望优先安排？$/.exec(c.evidence);
    if(m&&m[3]===c.change.name)return `Of the ${m[1]} days with all three meals logged, ${m[2]} show that you ate ${c.change.name} (a portion greater than zero). Would you like to prioritize it?`;
  }else{
    const m=/^(\d+) 个有计划餐记录的完整日中，(\d+) 天明确跳过计划餐。原因未知；如果是时间紧，可试用更快的菜谱。$/.exec(c.evidence);
    if(m)return `Of the ${m[1]} fully logged days with planned meals, ${m[2]} show that you skipped a planned meal. The reason is unknown. If you were short on time, try faster recipes.`;
  }
  return c.evidence; // Keep evidence visible if a future server changes its wording.
}
