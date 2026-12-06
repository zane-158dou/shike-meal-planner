export const exportMessages = {
  'zh-CN': {
    plan: '多日饮食计划', day: (date: string) => `${date} 单日食谱`,
    range: (first: string, last: string, people: number, meals: number) => `${first} 至 ${last} · ${people} 人 · ${meals} 餐`,
    ingredients: '食材：', directions: '做法：', source: '来源：', separator: '、', shopping: '【分类采购清单】',
    nutrition: (servings: number, partial: boolean) => `营养（${servings} 人份${partial ? '，仅列已知小计' : ''}）：`,
    macros: {kcal:'能量', protein:'蛋白质', carbs:'碳水', fat:'脂肪'}, unknown: '未知',
    heading: (date: string, meal: string, title: string) => `【${date} ${meal}】${title}`,
    badDate: '计划开始日期无效', badDay: '计划天数无效', noMeals: '所选范围没有可导出的餐次', badServings: '菜谱份数无效', badPeople: '用餐人数应为 1–8 人。',
    printBlocked: '浏览器阻止了打印窗口，请允许弹窗后重试', canvasUnavailable: '浏览器不支持图片导出', pngFailed: 'PNG 编码失败',
    mark: {classic:'食刻  /  餐桌手册', minimal:'食刻  /  极简食谱', warm:'食刻  /  健身营养'}, page: (n: number) => `第 ${n} 页`,
  },
  en: {
    plan: 'Multi-day meal plan', day: (date: string) => `${date} One-day meal plan`,
    range: (first: string, last: string, people: number, meals: number) => `${first} to ${last} · ${people} ${people === 1 ? 'person' : 'people'} · ${meals} ${meals === 1 ? 'meal' : 'meals'}`,
    ingredients: 'Ingredients: ', directions: 'Directions:', source: 'Source: ', separator: ', ', shopping: '[Shopping list by category]',
    nutrition: (servings: number, partial: boolean) => `Nutrition (${servings} ${servings === 1 ? 'serving' : 'servings'}${partial ? ', known values only' : ''}): `,
    macros: {kcal:'Energy', protein:'Protein', carbs:'Carbs', fat:'Fat'}, unknown: 'unknown',
    heading: (date: string, meal: string, title: string) => `[${date} ${meal}] ${title}`,
    badDate: 'Invalid plan start date', badDay: 'Invalid plan day', noMeals: 'No meals to export in this selection', badServings: 'Invalid recipe serving count', badPeople: 'Choose between 1 and 8 people.',
    printBlocked: 'Your browser blocked the print window. Allow pop-ups and try again', canvasUnavailable: 'This browser does not support image export', pngFailed: 'Could not encode the PNG',
    mark: {classic:'SHIKE  /  TABLE NOTES', minimal:'SHIKE  /  MINIMAL RECIPES', warm:'SHIKE  /  FITNESS NUTRITION'}, page: (n: number) => `Page ${n}`,
  },
} as const;
