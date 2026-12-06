import type { Locale } from '../../lib/i18n.ts';

export const deleteConfirmation = '永久注销我的账号'; // The existing account-data API requires this exact value.
export const privacyMessages = {
  'zh-CN': {
    label:'账户隐私', title:'账号数据与隐私',
    exportDescription:'导出包含个人资料、饮食与营养历史、收藏、导入归档、记忆和用量。请妥善保存文件。',
    export:'导出我的账号数据', next:'继续导出下一部分', status:'查看导入状态',
    partExported:'本部分已导出，请继续下载下一部分。', exported:'账号数据已全部导出。', noImports:'本账号尚无导入记录。',
    counts:{complete:'完成','archive-only':'仅归档',pending:'待重试',other:'其他'}, separator:'，', count:(label:string,n:number)=>`${label} ${n} 项`,
    delete:'永久注销账号', deleteDescription:'将删除云端账号、登录身份及所属数据，并清除此浏览器内本账号的训练模板。其他设备也将退出，但需在相应设备清除本地数据。本机游客副本不会被删除。',
    sendCode:'发送注销验证码', checkEmail:'请查收当前账号邮箱的一次性验证码。', code:'邮箱验证码',
    phrase:deleteConfirmation, enterPhrase:(value:string)=>`请输入「${value}」`, confirmDelete:'确认永久注销',
    localFailure:'账号已注销，但无法清除本机模板，请清除此站点的浏览器数据。', providerPending:'食刻账号与云端数据已删除，邮箱服务商身份仍待管理员清理。',
    error:'账户请求失败，请重试。',
  },
  en: {
    label:'Account Privacy', title:'Account Data and Privacy',
    exportDescription:'Your export includes your profile, meal and nutrition history, favorites, import archives, food memories, and usage. Keep the file somewhere safe.',
    export:'Export My Account Data', next:'Export the Next Part', status:'View Import Status',
    partExported:'This part has been exported. Continue to download the next part.', exported:'All account data has been exported.', noImports:'This account has no import records yet.',
    counts:{complete:'Complete','archive-only':'Archived only',pending:'Pending retry',other:'Other'}, separator:', ', count:(label:string,n:number)=>`${label}: ${n} ${n===1?'item':'items'}`,
    delete:'Permanently Delete Account', deleteDescription:'This deletes your cloud account, sign-in identity, and associated data. It also clears this account’s training templates in this browser. You’ll be signed out on other devices, but you must clear local data on each device separately. Guest copies on this device won’t be deleted.',
    sendCode:'Send Verification Code', checkEmail:'Check your account email for the one-time verification code.', code:'Email Verification Code',
    phrase:'Permanently delete my account', enterPhrase:(value:string)=>`Type “${value}” to continue.`, confirmDelete:'Confirm Permanent Deletion',
    localFailure:'Your account was deleted, but this browser’s training templates couldn’t be cleared. Clear this site’s browser data.', providerPending:'Your Shike account and cloud data were deleted. An administrator still needs to remove your identity from the email provider.',
    error:'Couldn’t complete the account request. Try again.',
  },
} as const;

export function accountDeletionConfirmation(locale: Locale, typed: string) {
  return typed === privacyMessages[locale].phrase ? deleteConfirmation : null;
}

export function importStatus(locale: Locale, counts: {status:string;count:number}[]) {
  const m=privacyMessages[locale];
  return counts.map(({status,count})=>m.count(Object.hasOwn(m.counts,status)?m.counts[status as keyof typeof m.counts]:m.counts.other,count)).join(m.separator)||m.noImports;
}

export const guestImportMessages = {
  'zh-CN': {
    label:'导入本机游客数据', title:'本机游客数据', lastComplete:'已完成上次导入。', previewError:'无法预览：旧数据格式或大小不受支持，未上传或删除。',
    progress:(n:number,total:number)=>`正在导入 ${n}/${total}`,
    completed:(n:number,archived:number)=>`导入完成，共 ${n} 项，其中 ${archived} 项仅存历史归档；可从账号导出查看。`,
    paused:(n:number,error:string)=>`在第 ${n} 项暂停：${error} 已提交的记录不会重复。`,
    openPreview:'查看导入预览', description:'可选择将下列记录复制到当前账号。若账号还没有饮食档案，将采用游客餐单的默认用餐参数。不会替换已有档案、推算身体数据或删除本机副本。',
    preview:(n:number)=>`导入预览（${n} 项）`,
    workspace:(date:string,meals:number,extras:number,checked:number)=>`餐单 ${date}：${meals} 餐、${extras} 项自选采购、${checked} 项勾选`,
    favorite:(title:string)=>`收藏：${title}`, custom:(title:string)=>`自定义菜谱：${title}`, checked:(n:number)=>`采购进度：${n} 项勾选`,
    agree:'同意并导入到当前账号', later:'稍后再说', laterNotice:'本次暂不导入。', skip:'跳过导入', skipNotice:'已跳过，游客记录仍在本机。',
  },
  en: {
    label:'Import Guest Data from This Device', title:'Guest Data on This Device', lastComplete:'Your previous import is complete.', previewError:'Couldn’t preview the guest data because its format or size isn’t supported. Nothing was uploaded or deleted.',
    progress:(n:number,total:number)=>`Importing ${n} of ${total}…`,
    completed:(n:number,archived:number)=>`Imported ${n} ${n===1?'record':'records'}; ${archived} ${archived===1?'is':'are'} available only in the archive. View them in your account export.`,
    paused:(n:number,error:string)=>`Import paused at record ${n}. ${error} Records already submitted won’t be imported twice.`,
    openPreview:'View Import Preview', description:'You can copy these records to your current account. If the account doesn’t have a dietary profile, Shike will use the guest plan’s default meal settings. This won’t replace an existing profile, infer body measurements, or delete the local copies.',
    preview:(n:number)=>`Import Preview (${n} ${n===1?'Record':'Records'})`,
    workspace:(date:string,meals:number,extras:number,checked:number)=>`Meal plan for ${date}: ${meals} ${meals===1?'meal':'meals'}, ${extras} ${extras===1?'extra shopping item':'extra shopping items'}, ${checked} checked`,
    favorite:(title:string)=>`Favorite: ${title}`, custom:(title:string)=>`Custom recipe: ${title}`, checked:(n:number)=>`Shopping progress: ${n} checked`,
    agree:'Agree and Import to This Account', later:'Decide Later', laterNotice:'No records were imported this time.', skip:'Skip Import', skipNotice:'Import skipped. Your guest records are still on this device.',
  },
} as const;

export const memoryMessages = {
  'zh-CN': {
    title:'饮食记忆', description:'开启后，食刻记录你主动换掉的食材。重复换菜仅用于提出建议；只有经你确认的偏好才会用于模型规划。不会将推荐或采购清单当作喜好。',
    disable:'关闭偏好学习', enable:'同意并开启偏好学习', ingredient:'食材名称', placeholder:'例如：西兰花', like:'记为喜欢', dislike:'记为不喜欢',
    empty:'还没有记忆。过敏原和禁忌仍以饮食档案为准。', liked:'你确认喜欢', disliked:'你确认不喜欢',
    swaps:(n:number)=>`换菜时移出 ${n} 次，尚未确定偏好`, confirmDislike:'确认不喜欢', forget:'忘记',
    clearPrompt:'清除所有食材记忆？不会更改过敏原或饮食档案。', clear:'清空记忆', load:'读取记忆设置',
    readError:'未能读取饮食记忆。', error:'请求失败。',
  },
  en: {
    title:'Food Memory', description:'When enabled, Shike records ingredients you choose to swap out. Repeated swaps only inform suggestions. Shike uses preferences in meal planning only after you confirm them. Recommendations and shopping lists aren’t treated as preferences.',
    disable:'Turn Off Preference Learning', enable:'Agree and Enable Preference Learning', ingredient:'Ingredient Name', placeholder:'e.g., broccoli', like:'Mark as Liked', dislike:'Mark as Disliked',
    empty:'No food memories yet. Your dietary profile still determines allergies and exclusions.', liked:'You confirmed you like this', disliked:'You confirmed you dislike this',
    swaps:(n:number)=>`Swapped out ${n} ${n===1?'time':'times'}; no preference confirmed`, confirmDislike:'Confirm Dislike', forget:'Forget',
    clearPrompt:'Clear all ingredient memories? This won’t change your allergens or dietary profile.', clear:'Clear Food Memory', load:'Load Memory Settings',
    readError:'Couldn’t load your food memory settings.', error:'Couldn’t update your food memory settings. Try again.',
  },
} as const;

const englishErrors: Record<string,string> = {
  '请先登录。':'Sign in to continue.', '账号已切换，请刷新后重试。':'Your account changed. Refresh and try again.',
  '云端存储不可用。':'Cloud storage is unavailable.', '账户服务暂不可用。':'The account service is unavailable right now.',
  '请填写具体食材并选择有效操作。':'Enter a specific ingredient and choose a valid action.',
  '学习未启用，或已达到 64 种食材上限。':'Preference learning is off, or you’ve reached the limit of 64 ingredients.',
  '需要明确同意导入。':'You must agree before importing.', '游客记录无效。':'This guest record is invalid.',
  '单项记录过大。':'This record is too large.', '导入记录已达上限。':'You’ve reached the import limit.',
  '数据过大，请减少本次处理的内容。':'The request is too large. Try sending less data.',
  '分页位置无效。':'This export position is invalid. Start a new export.', '导出暂不可用，请稍后重试。':'Export is unavailable right now. Try again later.',
  '请输入完整的注销确认和邮箱验证码。':'Enter the exact confirmation phrase and email verification code.',
  '邮箱登录服务暂不可用，请稍后重试。':'Email verification is unavailable right now. Try again later.',
  '验证码无效或已过期，请重新确认。':'The code is invalid or expired. Check the code or request a new one.',
  '操作过于频繁，请稍后再试。':'Too many attempts. Try again later.', '请求过于频繁，请稍后重试。':'Too many attempts. Try again later.',
  '身份验证不匹配。':'Verification doesn’t match your account.', '本地注销未完成，请重试。':'Account deletion wasn’t completed. Try again.',
  '身份已变更或此账号是最后一名管理员。':'The account identity changed, or this is the last administrator account.',
  '邮箱身份删除服务未配置或暂不可用。':'The email identity deletion service is unavailable or not configured.',
};

export function accountControlError(error: unknown, locale: Locale, fallback: string) {
  const message=error instanceof Error?error.message:typeof error==='string'?error:'';
  if (!message) return fallback;
  return locale==='zh-CN'?message:Object.hasOwn(englishErrors,message)?englishErrors[message]:fallback;
}
