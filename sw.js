// 书架 service worker: the app works offline once opened
const V = 'shujia-20261212-1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
// libraries and data never change under the same address: they live in a cache kept across updates, filled at install so the app opens books offline
const STATIC = 'shujia-static-2';
const LIBS = ['lib/jszip.min.js', 'lib/pdf.min.js',
  'lib/pdf.worker.min.js', 'lib/mobi.js', 'lib/fb2.js', 'lib/fflate.js', 'data/cmaps.json'];
self.addEventListener('install', e => {
  // cache: 'reload' = straight from the server, never a stale copy from the browser's HTTP cache
  // Keep the previous worker active if an essential reader dependency is missing.
  e.waitUntil(Promise.all([
    caches.open(V).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))),
    caches.open(STATIC).then(async c => {
      const missing = [];
      for (const url of LIBS) if (!(await c.match(url))) missing.push(url);
      if (missing.length) await c.addAll(missing);
    })
  ]).then(() => self.skipWaiting()));
});
// only this app's own old caches: the other apps on tbrapor-arch.github.io share the same cache storage
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shujia-') && k !== V && k !== STATIC).map(k => caches.delete(k))))); self.clients.claim(); });
// only complete answers are kept (an opaque error page or a font stylesheet that failed must not stick forever)
const cacheFirst = async req => { const c = await caches.open(STATIC); const hit = await c.match(req); if (hit) return hit; const r = await fetch(req); if (r.ok || (r.type === 'opaque' && req.destination === 'script')) c.put(req, r.clone()); return r; };
// a weak mobile connection must not keep the app from opening: after a few seconds, the copy on the phone is used
const timeout = ms => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    if (/\/data\/(cedict|words|wikt)\.txt$/.test(u.pathname)) return; // the app keeps these in its own database
    if (u.pathname.includes('/data/') || u.pathname.includes('/lib/')) { e.respondWith(cacheFirst(req)); return; }
    // the app page: network first (updates show at once), cache when offline or slow
    e.respondWith(caches.open(V).then(async c => {
      const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
      try { return await Promise.race([net, timeout(4000)]); }
      catch { return (await c.match(req)) || (await c.match('index.html')) || net; }
    }));
    return;
  }
  // any other origin is left to the network: podcast audio streams (range requests), the GitHub API and YouTube (its API
  // script and embedded player, TV tab) are never cached here
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(cacheFirst(req));
});
