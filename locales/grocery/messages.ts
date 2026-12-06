export type DisplayLocale = 'zh-CN' | 'en';

export const groceryMessages = {
  'zh-CN': {
    title: '采购清单', more: '更多', copy: '复制清单', download: '下载', reset: '重置勾选', undo: '撤销重置',
    progress: '采购进度', pendingCount: (n: number) => `${n} 项待买`, boughtCount: (n: number, total: number) => `已买 ${n} / ${total} 项`,
    purchasedItems: '已采购食材', itemStatus: '食材状态', pending: '待买', purchased: '已买', collapse: '收起', addItem: '添加食材',
    ingredient: '食材', example: '例如：苹果', quantity: '数量', unit: '单位', defaultUnit: '份', add: '添加', reconfirm: '需重新确认', itemCount: (n: number) => `${n} 项`,
    purchasedItem: (name: string) => `已买到${name}`, previousQuantity: (quantity: string) => `原计划用量 ${quantity}`,
    removeItem: (name: string) => `删除自定义食材${name}`, removeExtraQuantity: '移除此行的额外采购量',
    sources: (name: string) => `查看${name}用于哪些菜`, usedIn: (names: string[]) => `用于 ${names.join('、')}`, customSource: '手动添加',
    noPurchased: '还没有已买食材', allDone: '食材买齐了，回家开饭吧。', noItems: '这份计划暂时没有待采购的食材。',
    viewPending: '查看待买食材', backToPlan: '回到用餐计划',
    textTitle: '食刻 · 食材采购清单', textNote: '用量为菜谱备料量，请按实际包装和家中余量调整。',
    filename: '食刻-采购清单.txt', copied: '采购清单已复制。', downloadedInstead: '已改为下载清单文件。', unknownQuantity: '待确认',
  },
  en: {
    title: 'Shopping List', more: 'More', copy: 'Copy List', download: 'Download', reset: 'Reset Checkmarks', undo: 'Undo Reset',
    progress: 'Shopping Progress', pendingCount: (n: number) => `${n} to buy`, boughtCount: (n: number, total: number) => `Bought ${n} of ${total}`,
    purchasedItems: 'Ingredients Purchased', itemStatus: 'Ingredient Status', pending: 'To Buy', purchased: 'Bought', collapse: 'Collapse', addItem: 'Add Ingredient',
    ingredient: 'Ingredient', example: 'e.g. Apples', quantity: 'Quantity', unit: 'Unit', defaultUnit: 'portion', add: 'Add', reconfirm: 'Review Quantities', itemCount: (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`,
    purchasedItem: (name: string) => `Purchased: ${name}`, previousQuantity: (quantity: string) => `Previously planned: ${quantity}`,
    removeItem: (name: string) => `Remove custom ingredient: ${name}`, removeExtraQuantity: 'Remove the extra quantity from this row',
    sources: (name: string) => `See which recipes use ${name}`, usedIn: (names: string[]) => `Used in ${names.join(', ')}`, customSource: 'Added manually',
    noPurchased: 'No ingredients purchased yet', allDone: 'Everything is bought. Time to cook!', noItems: 'There are no ingredients to buy for this plan yet.',
    viewPending: 'View Ingredients to Buy', backToPlan: 'Back to Meal Plan',
    textTitle: 'Shike · Grocery Shopping List', textNote: 'Quantities are for recipe prep. Adjust for package sizes and what you already have.',
    filename: 'Shike-shopping-list.txt', copied: 'Shopping list copied.', downloadedInstead: 'Downloaded the shopping list instead.', unknownQuantity: 'To be confirmed',
  },
} as const;

const categories: Record<string, string> = {
  '蔬菜水果': 'Fruit & Vegetables', '肉蛋水产': 'Meat, Eggs & Seafood', '主食杂粮': 'Grains & Staples',
  '豆奶制品': 'Soy & Dairy', '调味配料': 'Seasonings & Extras',
};

export function categoryLabel(category: string, locale: DisplayLocale) {
  return locale === 'en' && Object.hasOwn(categories, category) ? categories[category] : category;
}

const units: Record<string, readonly [string, string]> = {
  '个': ['pc', 'pcs'], '枚': ['pc', 'pcs'], '颗': ['pc', 'pcs'], '份': ['portion', 'portions'],
  '片': ['slice', 'slices'], '根': ['pc', 'pcs'], '张': ['sheet', 'sheets'], '瓣': ['clove', 'cloves'], '块': ['piece', 'pieces'],
  '把': ['handful', 'handfuls'], '袋': ['bag', 'bags'], '包': ['pack', 'packs'], '罐': ['can', 'cans'],
  '瓶': ['bottle', 'bottles'], '杯': ['cup', 'cups'], '汤匙': ['tbsp', 'tbsp'], '茶匙': ['tsp', 'tsp'],
  '克': ['g', 'g'], '千克': ['kg', 'kg'], '公斤': ['kg', 'kg'], '斤': ['jin', 'jin'], '毫升': ['ml', 'ml'], '升': ['L', 'L'],
};

export function englishUnit(unit: string, quantity: number) {
  return Object.hasOwn(units, unit) ? units[unit][quantity === 1 ? 0 : 1] : unit;
}
