import { ApiError, boundedText, runtimeSecret } from './server-helpers.ts';

/** Exchange an email proof for a SHIKE identity, never return upstream tokens. */
export interface AuthProvider {
  requestOtp(email: string): Promise<void>;
  verifyOtp(email: string, code: string): Promise<{ issuer: string; subject: string; email: string }>;
}

const unavailable = () => new ApiError('邮箱登录服务暂不可用，请稍后重试。', 503, 'AUTH_PROVIDER_UNAVAILABLE');
const invalidCode = () => new ApiError('验证码无效或已过期，请重新确认。', 401, 'AUTH_INVALID_CODE');

export function supabaseEmailProvider(projectUrl: string, key: string, send: typeof fetch = fetch): AuthProvider {
  let origin: URL;
  try { origin = new URL(projectUrl); } catch { throw unavailable(); }
  // Only a configured HTTPS origin is allowed, never a caller-provided URL or a secret admin key.
  if (origin.protocol !== 'https:' || origin.href !== `${origin.origin}/` || !/^sb_publishable_[\w-]+$/.test(key)) throw unavailable();
  const issuer = `${origin.origin}/auth/v1`;
  async function call(path: 'otp' | 'verify', data: Record<string, unknown>) {
    let response: Response;
    try {
      response = await send(`${issuer}/${path}`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify(data), redirect: 'manual', signal: AbortSignal.timeout(9000) });
    } catch { throw unavailable(); }
    if (response.status === 429) throw new ApiError('操作过于频繁，请稍后再试。', 429, 'AUTH_RATE_LIMIT');
    if (response.status === 400 || response.status === 422 || response.status === 403) {
      // Never reveal whether the submitted address belongs to an existing or disabled account.
      if (path === 'otp') return null;
      throw invalidCode();
    }
    if (!response.ok) throw unavailable();
    return response;
  }
  return {
    async requestOtp(email) { await call('otp', { email, create_user: true }); },
    async verifyOtp(email, code) {
      const r = await call('verify', { email, token: code, type: 'email' });
      if (!r) throw invalidCode();
      let payload;
      try { payload = JSON.parse(await boundedText(r, 64 * 1024)); } catch { throw unavailable(); }
      const user = payload?.user;
      if (typeof payload?.access_token !== 'string' || !payload.access_token || typeof user?.id !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user.id) || !user.email_confirmed_at ||
        typeof user.email !== 'string' || user.email.toLowerCase() !== email.toLowerCase()) throw invalidCode();
      return { issuer, subject: user.id, email: user.email.toLowerCase() };
    },
  };
}

export async function getAuthProvider(): Promise<AuthProvider> {
  const [url, key] = await Promise.all([runtimeSecret('SUPABASE_URL'), runtimeSecret('SUPABASE_PUBLISHABLE_KEY')]);
  return supabaseEmailProvider(url, key);
}
