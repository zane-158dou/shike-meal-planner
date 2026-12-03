import { cloudAccount as requireAccount } from './cloud-boundary';
import { DEVELOPER_ACTIVE_SQL, PLUS_TEST_ACTIVE_SQL, effectiveCapabilities, type Capability } from './authorization';
import { ApiError } from './server-helpers';

export { requireAccount as requireAuthenticatedAccount };

export async function getAccountCapabilities(request: Request) {
  const account = await requireAccount(request);
  try {
    const { env } = await import('cloudflare:workers');
    if (!env.DB) throw new ApiError('权限服务暂不可用。', 503, 'AUTH_UNAVAILABLE');
    const row = await env.DB.prepare(`SELECT a.role, ${DEVELOPER_ACTIVE_SQL} AS dev,
      ${PLUS_TEST_ACTIVE_SQL} AS plusTest FROM auth_accounts a WHERE a.id=?`).bind(account.id)
      .first<{role: 'user' | 'admin'; dev: number; plusTest: number}>();
    if (!row) throw new ApiError('请先登录。', 401, 'AUTH_REQUIRED');
    return { account: { ...account, role: row.role }, capabilities: effectiveCapabilities(row.role, row.dev === 1, row.plusTest === 1) };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('权限服务暂不可用。', 503, 'AUTH_UNAVAILABLE');
  }
}

export async function requireCapability(request: Request, capability: Capability) {
  const ctx = await getAccountCapabilities(request);
  if (!ctx.capabilities.includes(capability)) throw new ApiError('当前账号没有此项权限。', 403, 'FORBIDDEN');
  return ctx;
}
export const requireDeveloper = (request: Request) => requireCapability(request, 'developer_access');
export const requireAdmin = (request: Request) => requireCapability(request, 'user_management');
