export const advancedMessages = {
  'zh-CN': {
    unknown: '未知', errors: { lot: '已用量或日期不合理。', changed: '快照或替换条件已变化，请重新核价。', plus: '需要有效 Plus 权益。', signIn: '请重新登录。', invalid: '请核对输入后重试。', failed: '请求失败' },
    title: '高级采购 · 库存与方案比较', note: '以本次确认的未勾选清单模拟，包括已应用的七天方案。不会改动真实库存、餐单或打卡。',
    inventory: '本人盘点 · 每项一批，不要重复分配同一库存', ingredient: '库存食材', quantity: '盘点原量', unit: '库存单位', used: '盘点后已用量', loss: '预计损耗 %',
    purchased: '购买日期（可选）', expiry: '到期日期（可选）', confirmLot: '确认这批库存',
    confirmed: (lots: string[]) => `已确认 ${lots.length} 批：${lots.join('、')||'无'}。用量和损耗仅用于本次估算。`,
    settings: '方案设置', useBy: '预计最晚使用日期', weeklyBudget: (currency: string) => `周采购预算（${currency}）`, unset: '未设置',
    extra: (currency: string) => `多跑一店至少想省（${currency}，非车费）`, unrestricted: '确认所有用餐者无限制、原食材均为可互换清蒸配菜',
    noSwap: '不替换（默认）', compare: '按当前快照比较方案', loading: '正在复核快照…', results: '高级采购结果', sameBasket: '同一清单 · 同一快照',
    baseline: (money: string, priced: number, total: number) => `不扣库存的基础小计 ${money}（${priced}/${total}）。门店策略只比较同一批有报价的食材；用户参考价不归入任何门店。`,
    strategyLine: (labels: string, money: string, coverage: number, total: number, stores: number) => `${labels}：${money} · ${coverage}/${total} · 官方 ${stores} 店`,
    strategy: '查看采购策略',
    coverage: (money: string, covered: number, total: number, budget: string, stores: number, single: boolean) => `已覆盖小计 ${money} · ${covered}/${total} 项可核算（含库存足量） · ${budget}。官方报价涉及 ${stores} 店；${single?'有同覆盖单店报价':'无同覆盖单店报价'}。不保证到店有货，不含出行成本。`,
    menu: (minutes: number, repeats: number, items: number) => `同一菜单，原计划烹饪合计约 ${minutes} 分钟，重复餐次 ${repeats}，清单 ${items} 项。采购策略不改变菜谱营养；不另造营养或时间优先菜单。`,
    store: (id: number, place: string | null | undefined, names: string[], money: string) => `#${id} ${place??''}：${names.join('、')} · 该店小计 ${money}`,
    net: '净购', noBuy: '无需购买', noPrice: '缺价',
    balance: (gross: string, reason: string, used: string, loss: string, remaining: string, unit: string) => `需求 ${gross}；库存：${reason}，模拟使用 ${used}，预计损耗 ${loss}，库内预计剩余 ${remaining}（${unit}）。`,
    buy: (bought: string, remaining: string, unit: string) => `实购 ${bought}，新购预计剩余 ${remaining} ${unit}`,
    userPrice: '用户参考价（非门店）', proposalUserSource: 'user', map: '地图核对并导航', applied: '已应用至本次模拟', pendingSwap: '待确认 · 清蒸配菜替换',
    proposal: (from: string, grams: string, to: string, added: string, before: string, after: string) => `${from} ${grams}g → ${to} ${added}g。按能量接近调整份量；同覆盖小计 ${before} → ${after}。`,
    delta: (v: Record<string,number>, version: string) => `预计变化：能量 ${v.kcal} kcal，蛋白质 ${v.protein} g，脂肪 ${v.fat} g，碳水 ${v.carbs} g，纤维 ${v.fiber} g。${version}`,
    confirmSwap: '确认替换，仅应用本次采购', noProposal: '未应用替换。仅对清单内已分别核价、可食率明确为 100% 的生西兰花与胡萝卜清蒸配菜检查；有过敏、排除项、报价不可比或无节省时不推荐。',
  },
  en: {
    unknown: 'Unknown', errors: { lot: 'Check the amount used and the dates.', changed: 'The snapshot or substitution conditions have changed. Check prices again.', plus: 'An active Plus membership is required.', signIn: 'Please sign in again.', invalid: 'Review your entries and try again.', failed: 'The request failed.' },
    title: 'Advanced Shopping · Inventory & Plan Comparison', note: 'This simulates shopping for unchecked items on your confirmed list, including any seven-day plan you have applied. It does not change your actual inventory, meal plan, or logs.',
    inventory: 'Inventory Check · One Batch per Item, No Double-Counting', ingredient: 'Ingredient in Stock', quantity: 'Original Quantity', unit: 'Inventory Unit', used: 'Amount Used Since the Check', loss: 'Estimated Loss %',
    purchased: 'Purchase Date (Optional)', expiry: 'Expiration Date (Optional)', confirmLot: 'Confirm This Batch',
    confirmed: (lots: string[]) => lots.length ? `Confirmed ${lots.length} ${lots.length===1?'batch':'batches'}: ${lots.join(', ')}. Amounts used and losses are only for this estimate.` : 'No batches confirmed. Amounts used and losses are only for this estimate.',
    settings: 'Plan Settings', useBy: 'Latest Expected Use Date', weeklyBudget: (currency: string) => `Weekly Shopping Budget (${currency})`, unset: 'Not set',
    extra: (currency: string) => `Minimum Savings for an Extra Store (${currency}, Excluding Travel Costs)`, unrestricted: 'Confirm that no diner has dietary restrictions and the original ingredients are interchangeable steamed sides',
    noSwap: 'No Substitution (Default)', compare: 'Compare Plans Using This Snapshot', loading: 'Rechecking the snapshot…', results: 'Advanced Shopping Results', sameBasket: 'Same List, Same Snapshot',
    baseline: (money: string, priced: number, total: number) => `Subtotal before using inventory: ${money} (${priced}/${total} items priced). All store strategies compare the same set of priced ingredients. User reference prices are not assigned to stores.`,
    strategyLine: (labels: string, money: string, coverage: number, total: number, stores: number) => `${labels}: ${money} · ${coverage}/${total} · official prices from ${stores} ${stores===1?'store':'stores'}`,
    strategy: 'View Shopping Strategy',
    coverage: (money: string, covered: number, total: number, budget: string, stores: number, single: boolean) => `Covered subtotal: ${money} · ${covered}/${total} items covered (including those already in stock) · ${budget}. Official prices are from ${stores} ${stores===1?'store':'stores'}. ${single?'One store can cover the same items.':'No single store can cover the same items.'} Stock is not guaranteed. Travel costs are not included.`,
    menu: (minutes: number, repeats: number, items: number) => `The menu is unchanged: about ${minutes} minutes of cooking, ${repeats} repeated ${repeats===1?'meal':'meals'}, and ${items} list ${items===1?'item':'items'}. Shopping strategies do not change recipe nutrition or create separate menus based on nutrition or cooking time.`,
    store: (id: number, place: string | null | undefined, names: string[], money: string) => `#${id} ${place??''}: ${names.join(', ')} · store subtotal: ${money}`,
    net: 'To buy', noBuy: 'Nothing to buy', noPrice: 'No price',
    balance: (gross: string, reason: string, used: string, loss: string, remaining: string, unit: string) => `Quantity needed: ${gross}. Inventory: ${reason}. Estimated use: ${used}; estimated loss: ${loss}; estimated quantity left on hand: ${remaining} (${unit}).`,
    buy: (bought: string, remaining: string, unit: string) => `Purchase quantity: ${bought}; estimated leftovers from purchase: ${remaining} ${unit}`,
    userPrice: 'User reference price (not a store price)', proposalUserSource: 'User reference price', map: 'Check Map & Get Directions', applied: 'Applied to This Simulation', pendingSwap: 'Confirm Steamed Side Substitution',
    proposal: (from: string, grams: string, to: string, added: string, before: string, after: string) => `${from} ${grams} g → ${to} ${added} g. Portions are adjusted to keep calories similar. Subtotal for the same covered items: ${before} → ${after}.`,
    delta: (v: Record<string,number>, version: string) => `Estimated change: energy ${v.kcal} kcal, protein ${v.protein} g, fat ${v.fat} g, carbs ${v.carbs} g, and fiber ${v.fiber} g. ${version}`,
    confirmSwap: 'Confirm Substitution for This Shop Only', noProposal: 'No substitution was applied. This check only covers raw broccoli and carrots on the list for steamed side dishes, with a separate price for each and a confirmed edible yield of 100%. It does not recommend a substitution when allergies or exclusions apply, prices are not comparable, or there are no savings.',
  },
} as const;

// The advanced API uses legacy Chinese display strings. Translate at render time without changing the response contract.
const advancedResultEnglish = {
  '当前报价顺序':'Current Price Order', '单店优先':'Prefer One Store', '成本优先':'Lowest Cost', '平衡':'Balanced',
  '未设置':'no budget set', '已覆盖小计超预算':'covered subtotal exceeds budget', '预算内':'within budget', '缺价，无法判断':'cannot assess budget due to missing prices',
  '未填写':'not entered', '未确认':'not confirmed', '单位不兼容':'incompatible units', '尚未购入':'not yet purchased', '预计使用前已过期':'expires before planned use', '已确认':'confirmed',
} as const;

export function advancedResultLabel(value: string, locale: keyof typeof advancedMessages) {
  return locale==='en'&&Object.hasOwn(advancedResultEnglish,value) ? advancedResultEnglish[value as keyof typeof advancedResultEnglish] : value;
}
