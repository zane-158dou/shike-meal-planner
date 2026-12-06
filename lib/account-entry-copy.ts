import type { Locale } from './i18n';

const zh = {
  account: '账户', signIn: '登录', myAccount: '我的账户', myShike: '我的食刻',
  verifyEmail: '验证邮箱', signInTitle: '登录食刻', close: '关闭账户窗口',
  plus: 'Plus 会员', free: '免费账户', admin: '管理员', member: '普通用户',
  resumeNote: (label: string) => `已登录。是否按刚才的选择重新生成${label}？`,
  resume: (label: string) => `重新生成${label}`, skipResume: '暂不生成',
  retryNote: (label: string) => `使用共享模型生成${label}需要登录。刚才的选择已保留。`,
  mealPlan: '用餐计划', fitnessPlan: '健身饮食计划', mealPlanAction: '用餐计划', fitnessPlanAction: '健身饮食计划',
  dietLog: '查看我的饮食打卡', signOut: '退出登录', signingOut: '正在退出…',
  signInNote: '通过邮箱验证码登录，即可使用共享模型。本地菜谱规划无需登录。',
  checkEmailBefore: '验证码已发往 ', checkEmailAfter: '。请检查收件箱或垃圾邮件。',
  email: '邮箱地址', code: '邮箱验证码', codeTitle: '请输入 6 至 10 位数字', codePlaceholder: '6 至 10 位数字',
  sending: '正在发送…', verifying: '正在验证…', sendCode: '发送验证码', verifyAndSignIn: '验证并登录',
  changeEmail: '更换邮箱', resend: '重新发送', cancel: '取消',
  codeSent: '验证码已发送，请查看邮箱。', codeResent: '新验证码已发送，请使用最新邮件中的验证码。',
  signInSuccess: '登录成功。', signedIn: '已登录食刻。', signedOut: '已退出登录，设备上的计划已保留。',
  expiredToast: '登录状态已过期。设备上的计划已保留。', expiredNotice: '登录状态已过期，请重新登录。',
  unavailable: '账户服务暂时不可用，请稍后重试。你仍可使用本地规划。', requestFailed: '请求失败，请重试。',
};

const en: typeof zh = {
  account: 'Account', signIn: 'Sign In', myAccount: 'My Account', myShike: 'My SHIKE',
  verifyEmail: 'Verify Your Email', signInTitle: 'Sign In to SHIKE', close: 'Close account dialog',
  plus: 'Plus Member', free: 'Free Account', admin: 'Administrator', member: 'Member',
  resumeNote: (label) => `You’re signed in. Generate your ${label} again using the same choices?`,
  resume: (label) => `Regenerate ${label}`, skipResume: 'Not Now',
  retryNote: (label) => `Sign in to use the shared model to generate your ${label}. Your choices have been saved.`,
  mealPlan: 'meal plan', fitnessPlan: 'fitness meal plan', mealPlanAction: 'Meal Plan', fitnessPlanAction: 'Fitness Meal Plan',
  dietLog: 'View My Food Log', signOut: 'Sign Out', signingOut: 'Signing out…',
  signInNote: 'Sign in with an email code to use the shared model. You don’t need to sign in to plan meals on this device.',
  checkEmailBefore: 'We sent a code to ', checkEmailAfter: '. Check your inbox or spam folder.',
  email: 'Email Address', code: 'Email Verification Code', codeTitle: 'Enter 6 to 10 digits', codePlaceholder: '6 to 10 digits',
  sending: 'Sending…', verifying: 'Verifying…', sendCode: 'Send Code', verifyAndSignIn: 'Verify and Sign In',
  changeEmail: 'Change Email', resend: 'Resend Code', cancel: 'Cancel',
  codeSent: 'Code sent. Check your email.', codeResent: 'A new code was sent. Use the code from the latest email.',
  signInSuccess: 'Signed in successfully.', signedIn: 'You’re signed in to SHIKE.', signedOut: 'You’re signed out. Your plans are still on this device.',
  expiredToast: 'Your session expired. Your plans are still on this device.', expiredNotice: 'Your session expired. Please sign in again.',
  unavailable: 'The account service is temporarily unavailable. Try again later. You can still plan meals on this device.',
  requestFailed: 'The request failed. Please try again.',
};

export const accountEntryCopy = { 'zh-CN': zh, en } satisfies Record<Locale, typeof zh>;
export type AccountNotice = 'codeSent' | 'codeResent' | 'signInSuccess' | 'expiredNotice';
export type AccountResponseError = { status: number; code?: unknown; error?: unknown };

export function accountRetryLabel(locale: Locale, label: string, forAction = false): string {
  const copy = accountEntryCopy[locale];
  if (label === zh.mealPlan) return forAction ? copy.mealPlanAction : copy.mealPlan;
  if (label === zh.fitnessPlan) return forAction ? copy.fitnessPlanAction : copy.fitnessPlan;
  return label;
}

export function accountErrorText(locale: Locale, failure: AccountResponseError | 'unavailable'): string {
  const copy = accountEntryCopy[locale];
  if (failure === 'unavailable' || failure.status >= 500) return copy.unavailable;
  // Preserve the original Chinese API error. For English, use the existing codes;
  // INVALID_REQUEST is shared by several validation errors, so handle their known messages.
  if (locale === 'zh-CN') return typeof failure.error === 'string' ? failure.error : copy.requestFailed;
  switch (failure.code) {
    case 'AUTH_RATE_LIMIT': return 'Too many attempts. Please try again later.';
    case 'AUTH_INVALID_CODE': return 'The code is invalid or expired. Check it and try again.';
    case 'AUTH_IDENTITY_MISMATCH': return 'We couldn’t verify your identity.';
    case 'ORIGIN_MISMATCH': return 'Please make this request from the SHIKE website.';
    case 'INVALID_REQUEST':
      if (failure.error === '请输入有效的邮箱地址。') return 'Enter a valid email address.';
      if (failure.error === '验证码格式不正确。') return 'The verification code format is invalid.';
      break;
  }
  if (failure.status === 429) return 'Too many attempts. Please try again later.';
  return copy.requestFailed;
}
