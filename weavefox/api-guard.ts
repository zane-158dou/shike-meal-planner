import { asLocale, translator } from '@/lib/i18n';

// Static preview has no backend. Fail closed before any request made by the
// shared UI can send data to an API. Normal user-initiated links do not use fetch.
const browserFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const request = input instanceof Request ? input : undefined;
  const url = new URL(request?.url ?? String(input), document.baseURI);
  const signal = init?.signal === null ? undefined : init?.signal ?? request?.signal;
  signal?.throwIfAborted();
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if (url.origin === window.location.origin && (method === 'GET' || method === 'HEAD') &&
      !/(?:^|\/)api(?:[\/\\]|$)/i.test(decodeURIComponent(url.pathname))) {
    return browserFetch(input, init);
  }
  const t = translator(asLocale(document.documentElement.lang) ?? 'zh-CN');
  return Response.json({ code: 'WEAVEFOX_STATIC_ONLY', error: t('weavefox.apiUnavailable') },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
};