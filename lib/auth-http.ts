import { getAuthProvider } from "./auth-provider";
import { createSession, getAccount, reserveAuthAttempt, revokeSession, sessionCookie } from "./auth-session";
import { ApiError, boundedText, errorResponse, jsonResponse } from "./server-helpers";

async function body(request: Request, allowed: string[]) {
  const site = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== new URL(request.url).origin || (site !== null && site !== "same-origin")) {
    throw new ApiError("请从本站页面发起请求。", 403, "ORIGIN_MISMATCH");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError("请求需使用 JSON 格式。", 415, "JSON_REQUIRED");
  }
  const text = await boundedText(request, 2048);
  let fields;
  try { fields = JSON.parse(text); } catch { throw new ApiError("请求中的 JSON 无法解析。", 400, "INVALID_JSON"); }
  if (!fields || typeof fields !== "object" || Array.isArray(fields) || Object.keys(fields).some(key => !allowed.includes(key))) {
    throw new ApiError("账户请求字段不正确。");
  }
  return fields as Record<string, unknown>;
}

function mailbox(value: unknown) {
  if (typeof value !== "string" || value.length > 254 || !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(value.trim())) {
    throw new ApiError("请输入有效的邮箱地址。");
  }
  return value.trim().toLowerCase();
}

export async function authOtp(request: Request) {
  try {
    const email = mailbox((await body(request, ["email"])).email);
    await reserveAuthAttempt(request, email, "otp");
    await (await getAuthProvider()).requestOtp(email);
    return jsonResponse({ ok: true });
  } catch (e) { return errorResponse(e); }
}

export async function authVerify(request: Request) {
  try {
    const fields = await body(request, ["email", "code"]);
    const email = mailbox(fields.email);
    if (typeof fields.code !== "string" || !/^\d{6,10}$/.test(fields.code)) throw new ApiError("验证码格式不正确。");
    await reserveAuthAttempt(request, email, "verify");
    const identity = await (await getAuthProvider()).verifyOtp(email, fields.code);
    if (identity.email.trim().toLowerCase() !== email) throw new ApiError("身份验证失败。", 401, "AUTH_IDENTITY_MISMATCH");
    const { cookie, user } = await createSession(request, { ...identity, email });
    const response = jsonResponse({ user });
    response.headers.set("Set-Cookie", cookie);
    return response;
  } catch (e) { return errorResponse(e); }
}

export async function authLogout(request: Request) {
  try {
    await body(request, []);
    await revokeSession(request);
    const response = jsonResponse({ ok: true });
    response.headers.set("Set-Cookie", sessionCookie(null));
    return response;
  } catch (e) { return errorResponse(e); }
}

export async function authSession(request: Request) {
  try { return jsonResponse({ user: await getAccount(request) }); }
  catch (e) { return errorResponse(e); }
}
