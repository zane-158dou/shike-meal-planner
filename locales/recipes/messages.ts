import type { DisplayLocale } from '../grocery/messages.ts';

export const recipeMessages = {
  'zh-CN': {
    dates: '菜单日期', today: '今天', date: '日期', allDates: '全部日期', day: (n: number) => `第 ${n} 天`,
    minutes: (n: number) => `${n} 分钟`, servings: (n: number) => `${n} 人份`, mealCount: (n: number) => `${n} 餐`,
    replace: (title: string) => `替换${title}`, swap: '换一道', swapMeal: '替换这餐', pick: '从食谱库挑', reviewSwap: '确认换菜', assign: '加入计划',
    changes: (n: number) => `本餐用料变化 · ${n} 项`, back: '返回', closeDetail: '关闭食谱详情', mealServings: (n: number) => `本餐 ${n} 人份`,
    sections: '食谱章节', jumpIngredients: '看食材', jumpSteps: '看做法', ingredients: '食材', steps: '做法',
    scaled: (n: number) => `原食谱 ${n} 人份，以下已按本餐人数换算。`, saveRecipe: '保存与分享食谱',
    fitnessSwap: '换菜后会按此餐的营养目标重新核算食材份量。', recommend: '给我推荐', recommendFailed: '暂时无法推荐替换菜谱，请调整备餐时间或饮食偏好。',
    searchSwap: '搜索替换食谱', searchRecipes: '搜索菜名或食材', noMatch: '没有找到符合当前条件的食谱。',
    whichMeal: '要替换哪一餐？', chooseMeal: '选择要替换的餐次', selectMeal: '请选择餐次', meal: '餐次', mealDate: '用餐日期',
    oldRecipe: (title: string) => `原菜 · ${title}`, newRecipe: (title: string) => `换为 · ${title}`, sameRecipe: '该餐次已使用这道菜。',
    confirmFitnessProfile: '请先确认健身档案，再重新核算这餐。', openFitnessMeal: '请从健身餐单打开要换的那一餐。',
    calculating: '正在核算…', confirmFitnessSwap: '确认换餐并核算', updating: '正在更新…', confirmSwap: '确认替换', addThisMeal: '加入这餐', cancelSwap: '取消换菜',
  },
  en: {
    dates: 'Menu dates', today: 'Today', date: 'Date', allDates: 'All dates', day: (n: number) => `Day ${n}`,
    minutes: (n: number) => `${n} min`, servings: (n: number) => `${n} ${n === 1 ? 'serving' : 'servings'}`, mealCount: (n: number) => `${n} ${n === 1 ? 'meal' : 'meals'}`,
    replace: (title: string) => `Replace ${title}`, swap: 'Swap dish', swapMeal: 'Replace this meal', pick: 'Browse recipes', reviewSwap: 'Review replacement', assign: 'Add to plan',
    changes: (n: number) => `Ingredient changes · ${n} ${n === 1 ? 'item' : 'items'}`, back: 'Back', closeDetail: 'Close recipe details', mealServings: (n: number) => `This meal: ${n} ${n === 1 ? 'serving' : 'servings'}`,
    sections: 'Recipe sections', jumpIngredients: 'Jump to ingredients', jumpSteps: 'Jump to directions', ingredients: 'Ingredients', steps: 'Directions',
    scaled: (n: number) => `The original recipe serves ${n}. Quantities below are scaled for this meal.`, saveRecipe: 'Save and share recipe',
    fitnessSwap: 'Ingredient quantities will be recalculated to match this meal’s nutrition targets.', recommend: 'Suggest a recipe', recommendFailed: 'No replacement is available right now. Try adjusting prep time or dietary preferences.',
    searchSwap: 'Search replacement recipes', searchRecipes: 'Search dishes or ingredients', noMatch: 'No recipes match your search.',
    whichMeal: 'Which meal would you like to replace?', chooseMeal: 'Choose the meal to replace', selectMeal: 'Select a meal', meal: 'Meal', mealDate: 'Meal date',
    oldRecipe: (title: string) => `Current dish · ${title}`, newRecipe: (title: string) => `Replace with · ${title}`, sameRecipe: 'This meal already uses that recipe.',
    confirmFitnessProfile: 'Confirm your fitness profile before recalculating this meal.', openFitnessMeal: 'Open the meal you want to replace from the fitness plan.',
    calculating: 'Calculating…', confirmFitnessSwap: 'Replace and recalculate', updating: 'Updating…', confirmSwap: 'Confirm replacement', addThisMeal: 'Add this meal', cancelSwap: 'Cancel replacement',
  },
} as const;

export const mealNames = ['早餐', '午餐', '晚餐'] as const;
const englishMeals: Record<string, string> = { '早餐': 'Breakfast', '午餐': 'Lunch', '晚餐': 'Dinner' };
export function mealLabel(meal: string, locale: DisplayLocale) {
  return locale === 'en' && Object.hasOwn(englishMeals, meal) ? englishMeals[meal] : meal;
}
