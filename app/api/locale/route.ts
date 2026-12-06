import { requireAccount } from '../../../lib/auth-session';
import { getAccountLocale, isAccountLocale, putAccountLocale } from '../../../lib/locale-store';
import { ApiError, boundedText, errorResponse, jsonResponse } from '../../../lib/server-helpers';

async function requireSelf(request: Request, write: boolean) {
  const account = await requireAccount(request);
  const expected = request.headers.get('X-Shike-Expected-Account');
  if ((write || expected !== null) && expected !== account.id) {
    throw new ApiError('请重新确认登录账户。', 401, 'AUTH_REQUIRED');
  }
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (((write || origin !== null) && origin !== new URL(request.url).origin) || (site !== null && site !== 'same-origin')) {
    throw new ApiError('请从本站页面发起请求。', 403, 'ORIGIN_MISMATCH');
  }
  return account;
}

export async function GET(request: Request) {
  try {
    const account = await requireSelf(request, false);
    return jsonResponse(await getAccountLocale(account.id));
  } catch (e) { return errorResponse(e); }
}

export async function PUT(request: Request) {
  try {
    const account = await requireSelf(request, true);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      throw new ApiError('请求需使用 JSON 格式。', 415, 'JSON_REQUIRED');
    }
    const text = await boundedText(request, 256);
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new ApiError('请求中的 JSON 无法解析。', 400, 'INVALID_JSON'); }
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 ||
        !Object.hasOwn(body, 'locale') || !('locale' in body) || !isAccountLocale(body.locale)) {
      throw new ApiError('不支持该语言偏好设置。', 400, 'INVALID_LOCALE');
    }
    return jsonResponse(await putAccountLocale(account.id, body.locale));
  } catch (e) { return errorResponse(e); }
}
