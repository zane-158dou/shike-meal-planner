import { z } from 'zod';
import { cloudBody } from '@/lib/cloud-boundary';
import { hasHistoryNutrition } from '@/lib/history-store';
import { recordOnboardingTask } from '@/lib/onboarding-store';
import { ApiError, errorResponse, jsonResponse } from '@/lib/server-helpers';
import { onboardingAccount } from '../request';

const reference = z.object({
  planId: z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i),
  version: z.number().int().min(1).max(2 ** 31 - 1),
}).strict();

export async function POST(request: Request) {
  try {
    const { id } = await onboardingAccount(request);
    const input = reference.safeParse(await cloudBody(request, 256));
    if (!input.success) throw new ApiError('餐单版本无效。', 400, 'INVALID_NUTRITION_REFERENCE');
    if (!await hasHistoryNutrition(id, input.data.planId, input.data.version)) {
      throw new ApiError('未找到可查看的营养报告。', 404, 'NUTRITION_REPORT_NOT_FOUND');
    }
    await recordOnboardingTask(id, 'nutrition_viewed');
    return jsonResponse({ ok: true });
  } catch (error) { return errorResponse(error); }
}
