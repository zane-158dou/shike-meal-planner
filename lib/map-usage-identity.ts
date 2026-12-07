import { getAccount } from './auth-session';
import { runtimeSecret, ApiError } from './server-helpers';
import { unavailable } from './map-usage-store';

const guestCookie = '__Host-shike_map_guest';
const lifetime = 24 * 60 * 60;
const utf8 = new TextEncoder();
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2,'0')).join('');

export async function mapIdentity(request: Request) {
  const account = await getAccount(request); // Auth DB errors must not downgrade an account to guest.
  const cookies = (request.headers.get('cookie') || '').split(';').map(c => c.trim());
  if (!account && cookies.some(c => c.startsWith('__Host-shike_session='))) throw new ApiError('请重新登录。',401,'AUTH_REQUIRED');
  const secret = await runtimeSecret('AUTH_RATE_SECRET');
  if (secret.length < 32) throw unavailable();
  const key = await crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const bytes = (scope: string, value: string) => utf8.encode(JSON.stringify(['map-usage-v1',scope,value]));
  const sign = async (scope: string, value: string) => hex(await crypto.subtle.sign('HMAC',key,bytes(scope,value)));
  if (account) return { principal: await sign('account',account.id), network:null, setCookie:null, accountId:account.id };
  const now = Math.floor(Date.now()/1000);
  const matches = cookies.filter(c => c.startsWith(guestCookie+'='));
  const parts = matches.length === 1 && /^([0-9a-f-]{36})\.(\d{10})\.([a-f0-9]{64})$/.exec(matches[0].slice(guestCookie.length+1));
  let id: string, setCookie: string|null = null;
  if (parts && +parts[2] > now && +parts[2] <= now+lifetime && await crypto.subtle.verify('HMAC', key,
    Uint8Array.from(parts[3].match(/../g)!, b => parseInt(b,16)),bytes('cookie',parts[1]+'.'+parts[2]))) {
    id = parts[1];
  } else {
    id = crypto.randomUUID();
    const token = `${id}.${now+lifetime}`;
    setCookie = `${guestCookie}=${token}.${await sign('cookie',token)}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${lifetime}`;
  }
  // Trust connecting-IP only on original Cloudflare ingress Requests. Other runtimes share a bucket.
  const ip = ('cf' in request && request.cf && request.headers.get('cf-connecting-ip')) || 'unknown';
  return {principal:await sign('guest',id),network:await sign('network',String(ip)),setCookie,accountId:null};
}
