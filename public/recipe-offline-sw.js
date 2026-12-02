// Cache only the public, static reader. Never cache personalized HTML or API traffic.
const CACHE = 'shike-offline-reader-v1';
const READER = '/recipe-offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(READER)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.mode !== 'navigate' || request.method !== 'GET' || url.origin !== self.location.origin || !['/', READER, '/recipe-offline'].includes(url.pathname)) return;
  event.respondWith(fetch(request).catch(async () => {
    const reader = await (await caches.open(CACHE)).match(READER);
    return reader ? new Response(reader.body, {headers: {'Content-Type':'text/html; charset=utf-8'}}) : Response.error();
  }));
});
