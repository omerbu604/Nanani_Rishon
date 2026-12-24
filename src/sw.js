/* Service worker: the whole app is cached on first visit, so it opens instantly and works offline.
   The build stamps VERSION and PRECACHE (see scripts/build.mjs). Every deploy that changes a file
   gets a new VERSION, which makes installed apps download the new files and switch to them. */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const PREFIX = 'nahanani-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 'reload' skips the browser's HTTP cache, so a new version never mixes in stale files
    await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // articles, podcasts etc. go straight to the network

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // any page navigation inside the app gets the cached app shell
    const hit = req.mode === 'navigate'
      ? await cache.match('./')
      : await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (err) {
      if (req.mode === 'navigate') {
        const shell = await cache.match('./');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
