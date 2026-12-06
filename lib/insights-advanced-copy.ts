import type {Locale} from './i18n.ts';
import type {InsightsReport} from './diet-insights.ts';
import {exportLines,show} from './insights-presentation.ts';

const zh = {
  plan:'计划与实际执行', structure:'饮食结构及来源', training:'训练与体重', next:'下一周期建议',
  nextShort:'可优先确认实际份量及历史目标，增加可比较的记录。', nextComplete:'可参考已确认的食材与份量安排下一周。', nextNote:'这些记录不是诊断，也不会自动调整热量目标。',
  dailyWeight:'每日体重与七日移动平均见打卡日历。短期变化不代表脂肪变化或疾病风险。',
  trendEmpty:(days:number)=>`最近 ${days} 天没有可显示的体重测量；不使用身体档案补值。`,
  trendTitle:(days:number,measured:number)=>`最近 ${days} 天体重趋势 · 实测 ${measured} 天`,
  trendLegend:'深绿：实测；灰色：近七天已测日均值。横轴按日历日期排列，缺测不连线。',
  trendLabel:(lo:number,hi:number)=>`体重趋势，纵轴 ${lo} 至 ${hi} kg，具体数值列于图后`,
  trendDay:(date:string,kg:string,mean:string,n:number,kcal:string)=>`${date} · 实测 ${kg} kg · 七日均值 ${mean} kg（${n}/7）· 已知摄入 ${kcal} kcal`,
  execution:(x:InsightsReport['execution'])=>`可识别历史餐次 ${x.identifiable}，有可靠关联 ${x.comparable}；按原计划确认 ${x.identifiable?`${x.asPlanned}/${x.identifiable}`:'无分母'}。额外加餐 ${x.snacks}；无可用计划的打卡 ${x.unmatched}。`,
  row:(version:number,created:string,planned:string,actual:string)=>`历史版本 #${version}（${created}）。原计划每人份：${planned}；实际确认：${actual||'无已确认食材'}。`,
  subtotal:(macros:string)=>`原计划 / 已记录小计：${macros}`,
  categories:(d:InsightsReport['structure'],categories:string,protein:string)=>`${d.observations} 次食材观察，${d.diversity} 种食材，${d.unknownMeals} 餐未列食材。按出现次数：${categories||'无样本'}。已知蛋白质主要来源：${protein||'未知'}。`,
  nutrients:(list:string)=>`已记录营养小计（至少 80% 观察有值）：${list}。`,
  trainingDay:(g:InsightsReport['training'][number],kcal:string,protein:string)=>`${g.key===true?'历史训练日':g.key===false?'历史休息日':'状态未知'}：打卡 ${g.recorded}/${g.days} 天，已知日均热量 ${kcal} kcal（${g.known} 天）；平均蛋白质目标差 ${protein} g（${g.compared} 天）。`,
  shareTitle:'分享与本机导出预览', privacy:'不会上传到公开链接。账号、体重、具体日期、备注和原始餐食均不导出。',
  includeNutrition:'包含平均热量及蛋白质', shareConsent:'我同意导出或分享以上预览',
  actions:{html:'HTML',png:'PNG',print:'打印',share:'系统分享'}, exported:'已打开本机导出或分享。', exportError:'操作已取消或浏览器不支持，请使用 HTML 下载。',
  aiTitle:'可选 AI 周报', aiConsent:'我同意将本周记录天数、可比较天数及蛋白质均值发送给 DeepSeek；按账号 AI 次数及 Token 记账。',
  aiGenerate:'生成 AI 饮食洞察', aiPending:'正在读取周报…', aiUnavailable:'AI 暂不可用。',
};
const en:typeof zh = {
  plan:'Planned vs. Actual Meals', structure:'Diet Composition and Food Sources', training:'Training and Weight', next:'Next Cycle Suggestions',
  nextShort:'Confirm actual portions and historical targets to get more comparable records.', nextComplete:'Use confirmed ingredients and portions to plan next week.', nextNote:'These records are not a diagnosis and do not automatically adjust calorie targets.',
  dailyWeight:'See the log calendar for daily weight and the seven-day moving average. Short-term changes do not indicate changes in body fat or disease risk.',
  trendEmpty:days=>`No weight measurements are available for the last ${days} days. Missing values are not filled in from your profile.`,
  trendTitle:(days,measured)=>`Weight Trend for the Last ${days} Days · ${measured} Days Measured`,
  trendLegend:'Dark green shows measured weight. Gray shows the average of available measurements over seven days. The horizontal axis shows calendar dates; gaps are not connected.',
  trendLabel:(lo,hi)=>`Weight trend from ${lo} to ${hi} kg on the vertical axis. Exact values are listed below the chart.`,
  trendDay:(date,kg,mean,n,kcal)=>`${date} · Measured: ${kg} kg · Seven-day mean: ${mean} kg (${n}/7) · Known intake: ${kcal} kcal`,
  execution:x=>`${x.identifiable} past meals had identifiable plans and ${x.comparable} could be reliably linked to logs. Confirmed as planned: ${x.identifiable?`${x.asPlanned}/${x.identifiable}`:'no denominator'}. Extra snacks: ${x.snacks}; log entries without an available plan: ${x.unmatched}.`,
  row:(version,created,planned,actual)=>`Historical version #${version} (${created}). Planned per serving: ${planned}; confirmed actual ingredients: ${actual||'none'}.`,
  subtotal:macros=>`Planned / logged subtotals: ${macros}`,
  categories:(d,categories,protein)=>`${d.observations} ingredient observations across ${d.diversity} distinct ingredients; ${d.unknownMeals} meals had no ingredients listed. By frequency: ${categories||'no sample'}. Top known sources of protein: ${protein||'unknown'}.`,
  nutrients:list=>`Logged nutrient subtotals (values known for at least 80% of observations): ${list}.`,
  trainingDay:(g,kcal,protein)=>`${g.key===true?'Historical training days':g.key===false?'Historical rest days':'Unknown training status'}: ${g.recorded}/${g.days} days logged. Known daily average: ${kcal} kcal (${g.known} days); average difference from protein target: ${protein} g (${g.compared} days).`,
  shareTitle:'Sharing and Local Export Preview', privacy:'Nothing is uploaded to a public link. The export excludes your account, weight, exact dates, notes, and raw meal entries.',
  includeNutrition:'Include average calories and protein', shareConsent:'I agree to export or share the preview above',
  actions:{html:'Download HTML',png:'Download PNG',print:'Print',share:'Share via Device'}, exported:'Your device opened the export or share action.', exportError:'The action was cancelled or is not supported by your browser. Try downloading HTML.',
  aiTitle:'Optional AI Weekly Summary', aiConsent:'I agree to send this week’s recorded days, comparable days, and average protein to DeepSeek. This counts toward my account’s AI request and token usage.',
  aiGenerate:'Generate AI Food Insights', aiPending:'Generating the weekly summary…', aiUnavailable:'AI is temporarily unavailable.',
};
export const advancedInsightsCopy=(locale:Locale)=>locale==='en'?en:zh;
export const insightNumber=(locale:Locale,n:number|null|undefined)=>locale==='en'&&n==null?'unknown':show(n);

const labels:Record<string,string>={
  '早餐':'Breakfast','午餐':'Lunch','晚餐':'Dinner','加餐':'Snack',
  '尚未记录':'not yet logged','无法可靠匹配':'could not reliably match','明确跳过':'confirmed skipped','替换餐食':'meal substituted','按计划食用':'eaten as planned','份量或称重已修改':'portion or measured weight changed',
  '水果':'Fruit','蔬菜':'Vegetables','肉类':'Meat','主食':'Staples','坚果及种子':'Nuts and Seeds','鱼虾水产':'Seafood','蛋奶':'Dairy and Eggs','豆类及制品':'Legumes and Legume Products','其他已识别':'Other Identified Foods',
  '蔬菜水果（记录分类）':'Vegetables and Fruit (logged category)','肉蛋水产（记录分类）':'Meat, Eggs, and Seafood (logged category)','主食杂粮（记录分类）':'Staples and Grains (logged category)','豆奶制品（记录分类）':'Soy and Dairy Products (logged category)','调味配料（记录分类）':'Seasonings and Condiments (logged category)',
  kcal:'Energy (kcal)',protein:'Protein',carbs:'Carbohydrates',fat:'Fat',fiber:'Fiber',calcium:'Calcium',iron:'Iron',vitaminC:'Vitamin C',sodium:'Sodium',
};
export const insightLabel=(locale:Locale,label:string)=>locale==='en'&&Object.hasOwn(labels,label)?labels[label]:label;

// Mirror exportLines' positive allowlist. Do not spread or serialize the raw report.
export function localizedInsightExport(locale:Locale,r:InsightsReport,includeNutrition:boolean){
  if(locale!=='en')return exportLines(r,includeNutrition);
  return ['SHIKE Insights · Food Log Summary',
    `${r.window.length}-day period · Days logged: ${r.recordedDays}`,
    `Days with historical targets: ${r.targetDays} · Comparable days: ${r.comparableDays}`,
    ...(includeNutrition?[
      `Known daily average calories: ${insightNumber(locale,r.metrics.kcal.knownMean)} kcal (${r.metrics.kcal.count} days)`,
      `Known daily average protein: ${insightNumber(locale,r.metrics.protein.knownMean)} g (${r.metrics.protein.count} days)`,
    ]:[]),
    'Missing logs do not mean zero intake. Known intake does not represent a full day’s intake.'];
}
