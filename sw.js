/* Service worker «День»: сначала сеть, нет сети — последнее сохранённое; уведомления. */
'use strict';
const CACHE = 'den-a9c822e30c';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'nexus-180.png', 'nexus-192.png', 'nexus-512.png', 'nexus-icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(CORE.map(u => new Request(u, {cache: 'no-store'}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  // old versions are deleted, otherwise the phone could get stuck on an old page
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('den-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function markOffline(res) {
  const h = new Headers(res.headers);
  h.set('x-den-offline', '1');
  return new Response(res.body, {status: res.status, statusText: res.statusText, headers: h});
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;  // ntfy etc. go straight to the network
  const navigate = req.mode === 'navigate';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cacheKey = navigate ? new Request(new URL('index.html', self.registration.scope).href)
      : url.pathname.endsWith('/data.enc') ? new Request(url.origin + url.pathname) : req;
    try {
      const res = await fetch(navigate ? new Request(req.url, {cache: 'no-store'}) : new Request(req, {cache: 'no-store'}));
      if (res.ok) await cache.put(cacheKey, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(cacheKey, {ignoreSearch: true});
      if (hit) return markOffline(hit);
      if (navigate) {
        const page = await cache.match(new URL('./', self.registration.scope).href);
        if (page) return markOffline(page);
      }
      return Response.error();
    }
  })());
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'NEXUS', {
    body: d.body || '',
    tag: d.tag || undefined,
    data: {tab: d.tab || 'today'},
    icon: 'nexus-192.png',
    badge: 'nexus-192.png',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = (e.notification.data && e.notification.data.tab) || 'today';
  const url = new URL('./?tab=' + encodeURIComponent(tab), self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const c of list) {
      if ('focus' in c) { await c.focus(); c.postMessage({type: 'tab', tab}); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
