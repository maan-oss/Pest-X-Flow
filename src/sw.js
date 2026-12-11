// PestX Flow service worker: keeps the app itself on the device so it opens on a weak connection or none at all.
// Only the page is handled. The website inbox, address lookups and file storage go straight to the network as before.
// The page is fetched fresh first; if the network has not answered within a couple of seconds (or is down) the copy
// on this device opens instead, and the fresh one replaces it when it arrives, ready for next time.
const CACHE = 'pestx-flow-shell-v1';
const WAIT = 2500;
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request('/', { cache: 'reload' }))).catch(() => {})); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  // code chunks have their content in their name, so a saved copy is always right
  if (u.pathname.startsWith('/chunks/')) { e.respondWith(caches.open(CACHE).then((c) => c.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; })))); return; }
  if (r.mode !== 'navigate') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(r).then((res) => { if (res.ok) cache.put('/', res.clone()); return res; });
    net.catch(() => {});
    const saved = await cache.match('/');
    if (!saved) return net;
    const timer = new Promise((ok) => setTimeout(() => ok(saved), WAIT));
    try { return await Promise.race([net, timer]); } catch { return saved; }
  })());
});
