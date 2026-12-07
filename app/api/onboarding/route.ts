import { cloudBody } from '@/lib/cloud-boundary';
import { commandSchema } from '@/lib/onboarding';
import { applyOnboardingCommand, getOnboarding } from '@/lib/onboarding-store';
import { ApiError, errorResponse, jsonResponse } from '@/lib/server-helpers';
import { onboardingAccount } from './request';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { id } = await onboardingAccount(request);
    return jsonResponse(await getOnboarding(id));
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { id } = await onboardingAccount(request);
    const command = commandSchema.safeParse(await cloudBody(request, 4096));
    if (!command.success) throw new ApiError('引导操作无效。', 400, 'INVALID_ONBOARDING_COMMAND');
    return jsonResponse(await applyOnboardingCommand(id, command.data));
  } catch (error) { return errorResponse(error); }
}
