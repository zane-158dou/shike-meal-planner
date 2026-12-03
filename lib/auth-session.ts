import { ApiError, runtimeSecret } from "./server-helpers";
import { EFFECTIVE_TIER_SQL } from './entitlements';

export type Account = { id: string; email: string; role: "user" | "admin"; membership: "free" | "plus" };
type Identity = { issuer: string; subject: string; email: string };
const cookieName = "__Host-shike_session";
const lifetime = 7 * 24 * 3600;
const utf8 = new TextEncoder();
const unavailable = () => new ApiError("账户服务暂不可用。", 503, "AUTH_UNAVAILABLE");
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const digest = async (token: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(token))));

async function stored<T>(action: (db: D1Database) => Promise<T>): Promise<T> {
  try {
    const { env } = await import("cloudflare:workers");
    if (!env.DB) throw unavailable();
    return await action(env.DB);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw unavailable();
  }
}

function cookieToken(request: Request) {
  const found = (request.headers.get("cookie") || "").split(";").map(c => c.trim()).filter(c => c.startsWith(cookieName + "="));
  const value = found[0]?.slice(cookieName.length + 1);
  return found.length === 1 && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

export function sessionCookie(token: string | null) {
  return `${cookieName}=${token ?? ""}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token ? lifetime : 0}`;
}

export async function getAccount(request: Request): Promise<Account | null> {
  const token = cookieToken(request);
  if (!token) return null;
  return stored(async db => db.prepare(`SELECT a.id,a.email,a.role,${EFFECTIVE_TIER_SQL} AS membership FROM auth_sessions sess
    JOIN auth_accounts a ON a.id=sess.account_id WHERE sess.token_hash=? AND sess.expires_at>?`).bind(await digest(token),Date.now()).first<Account>());
}

export async function requireAccount(request: Request): Promise<Account> {
  const account = await getAccount(request);
  if (!account) throw new ApiError("请先登录。", 401, "AUTH_REQUIRED");
  return account;
}

export async function createSession(request: Request, identity: Identity) {
  const { issuer, subject, email } = identity;
  if (!issuer || !subject || issuer.length > 2048 || subject.length > 512) throw unavailable();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const old = cookieToken(request);
  return stored(async db => {
    // One transaction: concurrent first logins converge on the same local account.
    const result = await db.batch<Account>([
      db.prepare(`INSERT INTO auth_accounts(id,issuer,subject,email) SELECT ?,?,?,? WHERE NOT EXISTS
        (SELECT 1 FROM provider_erasure_queue WHERE issuer=? AND subject=?)
        ON CONFLICT(issuer,subject) DO UPDATE SET email=excluded.email`).bind(crypto.randomUUID(), issuer, subject, email,issuer,subject),
      db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(old ? await digest(old) : null),
      db.prepare(`INSERT INTO auth_sessions(token_hash,account_id,expires_at)
        SELECT ?,id,? FROM auth_accounts WHERE issuer=? AND subject=?`).bind(await digest(token), Date.now() + lifetime * 1000, issuer, subject),
      db.prepare(`SELECT a.id,a.email,a.role,${EFFECTIVE_TIER_SQL} AS membership FROM auth_accounts a WHERE a.issuer=? AND a.subject=?`).bind(issuer,subject),
    ]);
    const user = result[3].results[0];
    if (result.some(r => !r.success) || result[2].meta.changes !== 1 || !user) throw unavailable();
    return { user, cookie: sessionCookie(token) };
  });
}

export async function revokeSession(request: Request) {
  const token = cookieToken(request);
  if (token) await stored(async db => {
    const result = await db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await digest(token)).run();
    if (!result.success) throw unavailable();
  });
}

export async function reserveAuthAttempt(request: Request, email: string, operation: "otp" | "verify") {
  const secret = await runtimeSecret("AUTH_RATE_SECRET");
  if (secret.length < 32) throw unavailable();
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bucket = async (scope: string, value: string) => hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8.encode(JSON.stringify([operation, scope, value])))));
  // Only the Workers-provided connecting address; missing IP shares a conservative bucket.
  const [ip, mailbox] = await Promise.all([bucket("ip", request.headers.get("cf-connecting-ip") || "unknown"), bucket("mail", email)]);
  await stored(async db => {
    const now = Date.now();
    const results = await db.batch([
      db.prepare("DELETE FROM auth_rate WHERE bucket IN (SELECT bucket FROM auth_rate WHERE expires_at<=? ORDER BY expires_at LIMIT 32)").bind(now),
      db.prepare("DELETE FROM auth_sessions WHERE token_hash IN (SELECT token_hash FROM auth_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT 32)").bind(now),
      // Admit both dimensions or neither; a blocked IP cannot allocate more mailbox rows.
      db.prepare(`WITH candidates(bucket,cap) AS (VALUES (?,?),(?,?)), admitted AS MATERIALIZED (
        SELECT bucket FROM candidates WHERE NOT EXISTS (
          SELECT 1 FROM candidates c JOIN auth_rate r ON c.bucket=r.bucket WHERE r.expires_at>? AND r.hits>=c.cap))
        INSERT INTO auth_rate(bucket,hits,expires_at) SELECT bucket,1,? FROM admitted WHERE true
        ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END,
          expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END`).bind(
        ip, operation === "otp" ? 12 : 30, mailbox, operation === "otp" ? 3 : 6, now, now + 15 * 60_000, now, now),
    ]);
    if (results.some(r => !r.success)) throw unavailable();
    if (results[2].meta.changes === 0) throw new ApiError("请求过于频繁，请稍后重试。", 429, "AUTH_RATE_LIMIT");
    if (results[2].meta.changes !== 2) throw unavailable();
  });
}
