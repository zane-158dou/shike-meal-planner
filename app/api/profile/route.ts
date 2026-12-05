import { requireAccount } from '../../../lib/auth-session';
import { getProfile, putProfile } from '../../../lib/profile-store';
import { ApiError, boundedText, errorResponse, jsonResponse } from '../../../lib/server-helpers';

function assertExpected(request:Request,account:{id:string}) {
  const expected = request.headers.get('X-Shike-Expected-Account');
  if (expected !== null && expected !== account.id) throw new ApiError('请重新确认登录账户。', 401, 'AUTH_REQUIRED');
}

function checkOrigin(request: Request, write: boolean) {
  const origin = request.headers.get('origin'), site = request.headers.get('sec-fetch-site');
  if (((write || origin !== null) && origin !== new URL(request.url).origin) || (site !== null && site !== 'same-origin')) {
    throw new ApiError('请从本站页面发起请求。', 403, 'ORIGIN_MISMATCH');
  }
}

export async function GET(request: Request) {
  try {
    const account = await requireAccount(request);
    assertExpected(request,account);
    checkOrigin(request, false);
    return jsonResponse(await getProfile(account.id));
  } catch (e) { return errorResponse(e); }
}

export async function PUT(request: Request) {
  try {
    const account = await requireAccount(request);
    checkOrigin(request, true);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      throw new ApiError('请求需使用 JSON 格式。', 415, 'JSON_REQUIRED');
    }
    const text = await boundedText(request, 32 * 1024);
    assertExpected(request,account);
    let patch: unknown;
    try { patch = JSON.parse(text); } catch { throw new ApiError('请求中的 JSON 无法解析。', 400, 'INVALID_JSON'); }
    if (patch && typeof patch==='object' && ('mapMode' in patch || 'fitnessDefaults' in patch) && !request.headers.has('X-Shike-Expected-Account')) {
      throw new ApiError('请重新确认登录账户。',401,'AUTH_REQUIRED');
    }
    return jsonResponse(await putProfile(account.id, patch, request.headers.get('X-Shike-Profile-Version'),request.headers.get('X-Shike-Time-Zone')));
  } catch (e) { return errorResponse(e); }
}
