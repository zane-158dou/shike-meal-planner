import { cloudAccount } from '@/lib/cloud-boundary';
import { ApiError } from '@/lib/server-helpers';

export async function onboardingAccount(request: Request) {
  if (!request.headers.get('X-Shike-Expected-Account')) {
    throw new ApiError('请重新确认登录账户。', 401, 'AUTH_REQUIRED');
  }
  return cloudAccount(request);
}
