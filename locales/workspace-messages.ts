import type { Locale } from '../lib/i18n';

const zh = {
  recipeSearch:'搜索菜谱或食材', recipeFilters:'菜谱分类', favoriteRecipes:'我的收藏', recipeCredits:'食谱图片来源',
  openRecipe:(title:string)=>`打开${title}食谱`, prep:(minutes:number)=>`${minutes} 分钟`, servings:(count:number)=>`${count} 人份`,
  planInAccount:'账户计划仅在本次会话使用', planLocal:'计划保存在此设备', loading:'正在准备', saveFailed:'计划保存失败',
  saveDeviceFailed:'此设备无法保存当前计划。', exportBackup:'导出备份', dismissError:'关闭错误提示',
  usage:'本次 Token 用量', input:'输入', output:'输出', total:'合计', cacheHit:'缓存命中', cacheMiss:'缓存未命中', reasoning:'推理', unavailable:'未返回', noUsage:'当前页面暂无这份计划的 Token 记录。',
  shoppingSubtitle:(people:number,meals:number)=>`${people} 人 · ${meals} 餐的备料量`, fitnessPrefix:'健身餐单 · ', shop:'找附近超市', shopMalaysia:'查找适合的采购门店',
  diners:'用餐人数', less:'减少人数', more:'增加人数', days:'安排天数', dayCount:(count:number)=>`${count} 天`,
  prepTime:'每餐备餐时间', maxTime:(minutes:number)=>`${minutes} 分钟以内`, budget:'预算参考（元）', avoid:'排除食材（选填）', avoidExample:'例如：花生、香菜',
  budgetHelp:'预算仅用于选材。偏好会在生成下一份计划时生效。', restrictions:'账户硬性限制仍会另外核验。修改本次用餐偏好或点击「完成」不会修改账户设置。', saveDefaults:'保存为默认偏好', done:'完成',
  loadingSettings:'正在加载设置…', model:'模型服务', qwen:'通义千问 · 阿里云百炼', sharedModel:'共享模型需登录；使用自己的密钥无需登录。',
  modelKey:'模型 API Key', optional:'（可选）', keyNote:'此密钥只在当前页面会话使用。', doneSettings:'完成设置',
  amapReady:'高德门店查询已由服务端配置。', amapKey:'高德 Web 服务 API Key', amapConsole:'高德开放平台', backToShop:'返回采购', applyAndShop:'应用并返回采购',
  backupHelp:'将计划、个人菜谱、收藏和采购进度保存在一份食刻 JSON 备份中。', exportPlan:'导出完整计划备份', restorePlan:'恢复计划备份（访客）', restoreLabel:'恢复食刻计划备份', backupWarning:'恢复会替换当前计划和采购进度；含收藏的备份也会替换本机收藏。',
  mapCountry:'采购地区', mapAutoCountry:'从采购位置判断', mapProvider:'地图服务', mapAuto:'自动选择', amap:'高德地图', shopInMalaysia:'在马来西亚采购',
  mapPrivacy:'地图隐私与条款', saveMap:'保存地图偏好到当前账户', saveMapHint:'只保存地图服务选项，不保存采购地区、地址或定位。',
  mapChoose:'请选择采购地区或定位。', mapSelected:(provider:string)=>`已为你选择${provider}。`, mapCompatible:'请定位或选择兼容的采购地址。', mapLiveUnavailable:'实时门店查询不可用，可在外部地图继续搜索。',
  mapPrivacyHint:'定位需授权；查找地址、实时门店或查看地图时，采购位置可能发送给所选地图服务商。',
} as const;

const en: { [K in keyof typeof zh]: typeof zh[K] extends (...args: infer P) => string ? (...args: P) => string : string } = {
  recipeSearch:'Search Recipes or Ingredients', recipeFilters:'Recipe Categories', favoriteRecipes:'My Favorites', recipeCredits:'Recipe Image Credits',
  openRecipe:title=>`Open Recipe: ${title}`, prep:minutes=>`${minutes} min`, servings:count=>`Serves ${count}`,
  planInAccount:'The account plan is only available in this session.', planLocal:'Your plan is saved on this device.', loading:'Getting ready…', saveFailed:'Couldn’t save the plan.',
  saveDeviceFailed:'This device couldn’t save the current plan.', exportBackup:'Export Backup', dismissError:'Dismiss Error',
  usage:'Token Usage', input:'Input', output:'Output', total:'Total', cacheHit:'Cache Hits', cacheMiss:'Cache Misses', reasoning:'Reasoning', unavailable:'Unavailable', noUsage:'Token usage isn’t available for this plan.',
  shoppingSubtitle:(people,meals)=>`Ingredients for ${people} ${people===1?'person':'people'} across ${meals} ${meals===1?'meal':'meals'}`, fitnessPrefix:'Fitness Menu · ', shop:'Find Nearby Supermarkets', shopMalaysia:'Find Stores for This List',
  diners:'Number of People', less:'Remove One Person', more:'Add One Person', days:'Planning Days', dayCount:count=>`${count} ${count===1?'day':'days'}`,
  prepTime:'Prep Time per Meal', maxTime:minutes=>`Up to ${minutes} minutes`, budget:'Estimated Budget (CNY)', avoid:'Exclude Ingredients (Optional)', avoidExample:'For example: peanuts, cilantro',
  budgetHelp:'The budget is used to choose ingredients. Your preferences apply to the next plan you generate.', restrictions:'We check your account’s dietary restrictions separately. Changing these meal preferences or selecting Done won’t change your account settings.', saveDefaults:'Save as Defaults', done:'Done',
  loadingSettings:'Loading settings…', model:'Model Provider', qwen:'Qwen · Alibaba Cloud Model Studio', sharedModel:'Sign in to use the shared model. You don’t need to sign in to use your own key.',
  modelKey:'Model API Key', optional:' (optional)', keyNote:'This key is only used during the current page session.', doneSettings:'Finish Setup',
  amapReady:'Amap store search is configured by the server.', amapKey:'Amap Web Service API Key', amapConsole:'Amap Developer Console', backToShop:'Back to Shopping', applyAndShop:'Apply and Return to Shopping',
  backupHelp:'Save your plan, personal recipes, favorites, and shopping progress to a Shike JSON backup.', exportPlan:'Export Full Plan Backup', restorePlan:'Restore Plan Backup as a Guest', restoreLabel:'Restore Shike Plan Backup', backupWarning:'Restoring replaces your current plan and shopping progress. If the backup contains favorites, it also replaces the favorites on this device.',
  mapCountry:'Shopping Region', mapAutoCountry:'Use Shopping Location', mapProvider:'Map Service', mapAuto:'Select Automatically', amap:'Amap', shopInMalaysia:'Shop in Malaysia',
  mapPrivacy:'Map Privacy and Terms', saveMap:'Save Map Preference to Account', saveMapHint:'This saves your map service, not your shopping region, address, or location.',
  mapChoose:'Choose a shopping region or use your location.', mapSelected:provider=>`Selected map service: ${provider}. `, mapCompatible:'Use your location or choose a compatible shopping address. ', mapLiveUnavailable:'Live store lookup is unavailable. You can still search in the external map. ',
  mapPrivacyHint:'Location access requires permission. When you look up an address or store, or open a map, your shopping location may be sent to the selected map service.',
};

export const workspaceMessages = { 'zh-CN': zh, en };

const translations: Record<string,string> = {
  '本地菜谱规划': 'Recipe Library Plan', '本地健身规划':'Local Fitness Plan', '已恢复计划':'Restored Plan', '个人菜谱':'Personal Recipes',
  '家常':'Home Cooking', '中式':'Chinese', '全部':'All', '早餐':'Breakfast', '高蛋白':'High Protein', '素食':'Vegetarian', '快手':'Quick Meals',
  '已按人数更新采购数量。':'Shopping quantities were updated for the new number of people.',
  '用餐计划已更新，食材清单已同步。':'Your meal plan and shopping list were updated.',
  'AI 计划已生成，采购清单已同步。':'Your AI meal plan and shopping list are ready.',
  '采购勾选已重置。':'Shopping checkmarks were reset.', '采购勾选已恢复。':'Shopping checkmarks were restored.',
  '食材已加入清单。':'The ingredient was added to your list.', '请填写食材名称和有效数量。':'Enter an ingredient name and a valid quantity.',
  '自定义食材最多 100 项。':'You can add up to 100 custom ingredients.', '计划已导出。':'Your plan was exported.',
  '无法生成备份。':'We couldn’t create a backup.', '计划和采购进度已恢复。':'Your plan and shopping progress were restored.',
  '先连接你的模型，就能按自然语言定制计划。':'Connect a model to create a plan from your instructions.',
  '模型请求超时，请减少天数后重试。':'The model timed out. Try planning fewer days.',
  '暂时无法连接用餐规划服务，请稍后重试。':'We couldn’t connect to the meal planning service. Try again later.',
  '暂时无法连接 AI 规划服务，请稍后重试。':'We couldn’t connect to the AI planning service. Try again later.',
  '已取消，原菜单未更改。':'Cancelled. Your menu wasn’t changed.', '健身方案不完整，请重试。':'The fitness plan was incomplete. Try again.',
  '收到的方案不完整，请重试。':'The plan we received was incomplete. Try again.',
  '这道菜不符合饮食限制，请选择其他菜谱。':'This recipe doesn’t meet your dietary restrictions. Choose another recipe.',
  '已选择 AI 规划服务。':'The AI planning service is ready.', '可以直接使用本地菜谱规划。':'You can plan meals using the recipe library.',
  '未能恢复上次计划，已打开新的用餐计划。':'We couldn’t restore your last plan, so we opened a new one.',
  '浏览器不支持定位。可以选择示例城区或填写坐标。':'This browser doesn’t support location access. Choose a sample location or enter coordinates.',
  '定位坐标无效，请重新定位。':'The location coordinates are invalid. Try again.', '已更新采购位置。':'Your shopping location was updated.',
  '定位未授权。可以选择示例城区或填写坐标。':'Location permission was denied. Choose a sample location or enter coordinates.',
  '暂时无法定位。可以稍后重试或手动设置位置。':'We couldn’t find your location. Try again later or set it manually.',
  '暂时无法查询门店，可在外部地图继续搜索。':'Store search is unavailable. You can still search in the external map.',
  '请输入有效的经纬度。':'Enter a valid latitude and longitude.',
};

export function workspaceText(value:string, locale:Locale):string {
  if (locale !== 'en') return value;
  if (Object.hasOwn(translations, value)) return translations[value];
  if (value.startsWith('AI 规划 · ')) return `AI Plan · ${value.slice('AI 规划 · '.length)}`;
  if (value.startsWith('AI 健身规划 · ')) return `AI Fitness Plan · ${value.slice('AI 健身规划 · '.length)}`;
  return value;
}

export const workspaceDetails = {
  'zh-CN': {
    history:'计划历史与收藏', syncRetry:'重试同步', fork:'另存本地修改为副本', saveFavorite:'收藏到我的账户',
    mapPreview:(provider:string)=>`${provider}地图预览`, mapSearch:(provider:string,query:string)=>`在${provider==='高德地图'?'高德':provider}搜索「${query}」`, embedRange:'地图搜索范围', refreshEmbed:'更新嵌入地图',
    geoUse:'使用我的当前位置', geoHelp:'点击后申请定位。查找地址或门店时，位置可能发送给所选地图服务商；采购位置不会写入计划备份。', geoSample:'示例城区', geoChoose:'选择城市与城区', geoAddress:'查找具体地址', geoPlaceholder:'城市、街道与门牌号', geoSearch:'查找地址', geoPick:'请选择地址', geoAccuracy:'地址精度：', geoManual:'手动填写坐标', geoSystem:'坐标系统', geoName:'位置名称', geoNameExample:'例如：公司楼下', lng:'经度', lat:'纬度', geoConfirm:'使用这个位置', coordPicker:'打开高德坐标拾取器',
    distance:(n:number,straight:boolean)=>`${straight?'直线距离约':'距搜索中心 '}${n>=1000?(n/1000).toFixed(1)+' 公里':Math.round(n)+' 米'}`,
    sync:{idle:'',invalid:'未保存：请核对饮食限制、餐次和自定义食材后修改。',syncing:'正在同步…',synced:'已同步',pending:'待同步：未保存的修改暂存在本页',conflict:'版本冲突：未覆盖云端修改'},
  },
  en:{
    history:'Plan History and Favorites', syncRetry:'Retry Sync', fork:'Save Local Changes as a Copy', saveFavorite:'Save to My Account',
    mapPreview:(provider:string)=>`${provider} Map Preview`, mapSearch:(provider:string,query:string)=>`Search ${provider} for “${query}”`, embedRange:'Map Search Area', refreshEmbed:'Update Embedded Map',
    geoUse:'Use My Current Location', geoHelp:'Selecting this option requests location access. Looking up an address or store may send your location to the map provider. Your plan backup doesn’t include it.', geoSample:'Sample District', geoChoose:'Choose a City and District', geoAddress:'Find a Street Address', geoPlaceholder:'City, street, and house number', geoSearch:'Find Address', geoPick:'Choose an address', geoAccuracy:'Address precision: ', geoManual:'Enter Coordinates Manually', geoSystem:'Coordinate System', geoName:'Location Name', geoNameExample:'For example: near the office', lng:'Longitude', lat:'Latitude', geoConfirm:'Use This Location', coordPicker:'Open Amap Coordinate Picker',
    distance:(n:number,straight:boolean)=>`${n>=1000?(n/1000).toFixed(1)+' km':Math.round(n)+' m'} ${straight?'away (straight line)':'from the search center'}`,
    sync:{idle:'',invalid:'Not saved. Review dietary restrictions, meals, and custom ingredients.',syncing:'Syncing…',synced:'Synced',pending:'Changes are still on this page and haven’t synced.',conflict:'Version conflict. Your cloud changes weren’t overwritten.'},
  },
} as const;
