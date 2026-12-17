// Only the public offline page and its logo are cached. API, audio, balances,
// profiles, HTML navigation responses, and third-party requests are never saved.
const CACHE = 'santa-offline-v5';
const OFFLINE = '/offline.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([OFFLINE, '/brand/icon-128.png'])));
  // A page requests activation at a safe point. Each tab independently decides when to reload.
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('santa-offline-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'APPLY_UPDATE' || !event.source?.id) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // This worker only intercepts navigation and a public image. Activation
    // does not navigate other clients or touch their calls or drafts.
    if (!windows.some(client => client.id === event.source.id)) return;
    await self.skipWaiting();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cached = await (await caches.open(CACHE)).match(OFFLINE);
      // Asset hosts may redirect .html to a clean URL. A redirected Response
      // cannot satisfy a navigation with redirect mode manual; normalize it.
      return cached ? new Response(cached.body, {status:200, headers:cached.headers}) : Response.error();
    }));
  } else if (url.pathname === '/brand/icon-128.png') {
    event.respondWith(caches.open(CACHE).then(cache => cache.match('/brand/icon-128.png')).then(cached => cached || fetch(request)));
  }
});
