import { isIP } from 'node:net';

export const betaOrigin = 'https://beta.meal-shike.website';

const bindingNames = [
  'AUTH_RATE_SECRET', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY',
  'DEEPSEEK_API_KEY', 'DASHSCOPE_API_KEY', 'AI_DAILY_REQUEST_LIMIT', 'AI_DEVELOPER_POOL_ENABLED',
  'AI_DEVELOPER_DAILY_REQUEST_LIMIT', 'AI_DEVELOPER_CONCURRENT_LIMIT', 'AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT',
  'AMAP_WEB_KEY', 'GOOGLE_MAPS_SERVER_KEY', 'GOOGLE_MAPS_EMBED_KEY', 'GOOGLE_NEARBY_DAILY_LIMIT',
  'GOOGLE_TEXT_SEARCH_DAILY_LIMIT', 'GOOGLE_GEOCODING_DAILY_LIMIT', 'GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE',
  'AI_MODEL_RATE_CARDS_JSON', 'INSIGHTS_AI_ENABLED', 'SHIKE_PROCUREMENT_API_ORIGIN', 'AIPAY_APP_ID', 'AIPAY_SELLER_ID', 'AIPAY_PRIVATE_KEY',
  'AIPAY_ALIPAY_PUBLIC_KEY',
];

export function runtimeBindings(env, origin) {
  const mode = env.SHIKE_PAYMENT_MODE || 'disabled';
  if (!['disabled', 'production'].includes(mode)) throw new Error('Invalid ECS payment mode');
  if (mode === 'production' && (origin !== betaOrigin || env.AIPAY_SITE_ORIGIN !== origin ||
    !['AIPAY_APP_ID', 'AIPAY_SELLER_ID', 'AIPAY_PRIVATE_KEY', 'AIPAY_ALIPAY_PUBLIC_KEY'].every(name => env[name]?.trim()))) {
    throw new Error('Missing ECS production payment configuration');
  }
  const configured = [...new Set([...bindingNames, ...Object.keys(env).filter(name => /^(AI_|WEEKLY_)[A-Z0-9_]+$/.test(name))])];
  const bindings = Object.fromEntries(configured
    .filter(name => typeof env[name] === 'string' && env[name].trim())
    .map(name => [name, env[name]]));
  return {
    ...bindings,
    SHIKE_PAYMENT_MODE: mode,
    AIPAY_SITE_ORIGIN: origin,
    SHIKE_ECS_BETA_ORIGIN: origin,
  };
}

const privatePrefix = /^(cf-|mf-|x-forwarded-|oai-authenticated-user-)/i;
const hopHeaders = new Set([
  'accept-encoding', 'connection', 'forwarded', 'host', 'keep-alive', 'proxy-authorization',
  'proxy-authenticate', 'x-shike-client-ip', 'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

export function edgeRequest(origin, path, method, inputHeaders, peer, body) {
  const url = new URL(path, origin);
  if (!path.startsWith('/') || url.origin !== origin || url.username || url.password) {
    throw new Error('Invalid request target');
  }
  const headers = new Headers(inputHeaders);
  const connectionHeaders = (headers.get('connection') || '').toLowerCase().split(',').map(value => value.trim());
  for (const name of [...headers.keys()]) {
    if (privatePrefix.test(name) || hopHeaders.has(name) || connectionHeaders.includes(name)) headers.delete(name);
  }
  if (peer && isIP(peer)) headers.set('cf-connecting-ip', peer);
  return new Request(url, { method, headers, body, duplex: 'half', redirect: 'manual' });
}
