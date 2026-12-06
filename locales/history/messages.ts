import type { Locale } from '../../lib/i18n.ts';

export const historyMessages = {
  'zh-CN': {
    title: '计划历史与收藏', close: '关闭', history: '历史计划', favorites: '账户收藏', refresh: '刷新',
    search: '搜索标题', mode: '规划模式', allModes: '全部模式', ordinary: '日常', fitness: '健身', method: '生成方式', allMethods: '全部方式',
    methods: { local: '本地规划', ai: 'AI 规划', fitness: '本地健身规划', manual: '手动组合' },
    working: '处理中…', empty: '没有符合条件的记录。', versionDetails: '版本详情', back: '返回列表',
    version: (n: number) => `第 ${n} 版`, days: (n: number) => `${n} 天`,
    planDetails: (date: string, people: number, method: string) => `${date} 起 · ${people} 人 · ${method}`,
    conflict: '饮食限制冲突：', conflictSeparator: '；', dishSeparator: '、',
    reuse: '重新使用此菜单', importList: '导入采购清单', confirmImport: '确认导入',
    importDescription: (n: number) => `仅添加到采购清单，不修改菜单或营养目标。共 ${n} 项；新增用量均待买。以下为采购总量，清单内已买和待买分别显示。`,
    nothingToImport: '已导入或没有待导入的食材。',
    importRow: (name: string, amount: string, total: string, merged: boolean, split: boolean) => `${name} · 本次 ${amount} · ${merged?'合并后':'新增'} ${total}${split?'（不同规格分列）':''}`,
    reuseDate: '复用起始日期', keepExtras: '保留历史额外食材', resetChecks: '重置采购勾选状态',
    keepWeekly: '附带原七天优化报告（仅限原日期；可取消，仅复用菜单与营养目标）',
    reuseDescription: '替换当前菜单，另存一份新计划，不改动历史和实际打卡。', restoreVersion: '恢复此版本', confirmReuse: '确认复用',
    weeklyTitle: '历史七天优化报告',
    slot: (day: string, meal: string, title: string) => `${day} · ${meal}：${title}`,
    recipeIngredient: (name: string, amount: string, servings: number) => `${name} · ${amount}（原方 ${servings} 人份）`,
    shoppingProgress: '采购清单与勾选进度', more: '更多', regenerate: '按此偏好重新生成', exportVersion: '导出此版本',
    favoriteCombo: '收藏组合', favoriteRecipe: '收藏菜谱', unfavorite: '取消收藏', latest: '最新详情', original: '原始版本',
    versionPrompt: (n: number) => `输入版本号（1–${n}）`, selectVersion: '选择版本', renamePrompt: '新标题', rename: '重命名',
    unstar: '取消星标', star: '星标', copy: '复制', delete: '删除', deletePrompt: '删除此计划及历史版本？', loadMore: '加载更多',
    requestError: '历史记录服务暂不可用。',
  },
  en: {
    title: 'Plan History and Favorites', close: 'Close', history: 'Plan History', favorites: 'Account Favorites', refresh: 'Refresh',
    search: 'Search Titles', mode: 'Planning Mode', allModes: 'All Modes', ordinary: 'Everyday', fitness: 'Fitness', method: 'Planning Method', allMethods: 'All Methods',
    methods: { local: 'Local Planning', ai: 'AI Planning', fitness: 'Local Fitness Planning', manual: 'Manual Planning' },
    working: 'Working…', empty: 'No records match your search.', versionDetails: 'Version Details', back: 'Back to List',
    version: (n: number) => `Version ${n}`, days: (n: number) => `${n} ${n===1?'day':'days'}`,
    planDetails: (date: string, people: number, method: string) => `Starts ${date} · ${people} ${people===1?'person':'people'} · ${method}`,
    conflict: 'Dietary restriction conflicts: ', conflictSeparator: '; ', dishSeparator: ', ',
    reuse: 'Reuse This Menu', importList: 'Import Shopping List', confirmImport: 'Confirm Import',
    importDescription: (n: number) => `Adds ${n} ${n===1?'item':'items'} to your shopping list without changing your menu or nutrition targets. Added quantities are marked to buy. Combined quantities are shown below; bought quantities and quantities still to buy appear separately on your list.`,
    nothingToImport: 'These ingredients were already imported, or there are none to import.',
    importRow: (name: string, amount: string, total: string, merged: boolean, split: boolean) => `${name} · This import: ${amount} · ${merged?'Combined total':'New total'}: ${total}${split?' (listed separately by unit)':''}`,
    reuseDate: 'New Start Date', keepExtras: 'Keep Extras from History', resetChecks: 'Reset Shopping Checkmarks',
    keepWeekly: 'Keep the Original Seven-Day Optimization Report (original start date only). Uncheck to reuse just the menu and nutrition targets.',
    reuseDescription: 'This replaces your current menu and saves it as a new plan. It won’t change your history or meal logs.', restoreVersion: 'Restore This Version', confirmReuse: 'Confirm Reuse',
    weeklyTitle: 'Saved Seven-Day Optimization Report',
    slot: (day: string, meal: string, title: string) => `${day} · ${meal}: ${title}`,
    recipeIngredient: (name: string, amount: string, servings: number) => `${name} · ${amount} (original recipe serves ${servings})`,
    shoppingProgress: 'Shopping List and Progress', more: 'More', regenerate: 'Regenerate with These Preferences', exportVersion: 'Export This Version',
    favoriteCombo: 'Favorite Combo', favoriteRecipe: 'Favorite Recipe', unfavorite: 'Remove from Favorites', latest: 'Latest Version', original: 'Original Version',
    versionPrompt: (n: number) => `Enter a version number (1–${n}).`, selectVersion: 'Select Version', renamePrompt: 'Enter a new title.', rename: 'Rename',
    unstar: 'Remove Star', star: 'Star', copy: 'Copy', delete: 'Delete', deletePrompt: 'Delete this plan and all its versions?', loadMore: 'Load More',
    requestError: 'Couldn’t complete the history request. Try again.',
  },
} as const;

const historyErrors: Record<string, string> = {
  '额外采购食材最多 100 项。': 'You can add up to 100 extra shopping items.',
  '导入用量超出清单支持范围。': 'The quantity to import is outside the supported range.',
  '版本冲突，请刷新后重试。': 'This version has changed. Refresh and try again.',
  '记录不存在。': 'This record doesn’t exist.',
  '餐单数据无效。': 'This meal plan is invalid.',
  '餐单不符合当前饮食限制。': 'This meal plan doesn’t meet your current dietary restrictions.',
  '七天报告与餐单不符。': 'The seven-day report doesn’t match this meal plan.',
  '七天报告未由本站为此账号和餐单生成，请重新计算或移除旧报告。': 'This report wasn’t generated for this account and meal plan. Recalculate or remove the old report.',
  '请选择有效的起始日期。': 'Select a valid start date.',
  '账户或菜单正在更新，请稍后重试。': 'Your account or menu is being updated. Try again shortly.',
  '暂不能复用菜单，请重试。': 'Couldn’t reuse this menu right now. Try again.',
  '此版本已导入。': 'This version has already been imported.',
  '请先完成当前菜单的同步，再导入采购清单。': 'Sync your current menu before importing the shopping list.',
  '未收到采购导入确认，请刷新历史后重试。': 'The import wasn’t confirmed. Refresh your history and try again.',
};

export function historyConflict(reason: string, locale: Locale, displayRestriction: (value: string) => string): string {
  if (locale === 'zh-CN') return reason;
  // The API currently returns prose rather than structured conflicts. Split at the last
  // marker so saved titles containing punctuation or the marker itself remain intact.
  const marker = '：无法确认符合';
  const i = reason.lastIndexOf(marker);
  if (i < 0 || !reason.endsWith('限制。')) return 'Couldn’t verify compliance with the current dietary restrictions.';
  const restrictions = reason.slice(i+marker.length,-'限制。'.length);
  return `${reason.slice(0,i)}: Couldn’t verify compliance with ${restrictions==='当前备餐时间'?'the current prep time limit':restrictions.split('、').map(displayRestriction).join(', ')}.`;
}

export function historyError(error: unknown, locale: Locale, displayRestriction: (value: string) => string): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!message) return historyMessages[locale].requestError;
  if (locale === 'zh-CN') return message;
  if (Object.hasOwn(historyErrors,message)) return historyErrors[message];
  if (message.includes('：无法确认符合') && message.endsWith('限制。')) {
    return message.split('限制。；').map((reason,i,all)=>historyConflict(i===all.length-1?reason:`${reason}限制。`,locale,displayRestriction)).join(' ');
  }
  return historyMessages.en.requestError;
}
