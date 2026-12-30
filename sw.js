/*
 * Trip Tijori offline support. The app's own files are fetched fresh when the
 * phone is online (so updates arrive straight away) and served from this cache
 * when it is offline. Weather, maps and other services are never cached here.
 * Tour data lives in IndexedDB, not in this cache.
 */
const CACHE = 'triptijori-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png']))
      // The rest of the app, one file at a time: one missing file must not stop the update.
      .then(() => fetch('./offline.json', { cache: 'no-store' }))
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => caches.open(CACHE).then((c) => Promise.allSettled(list.map((f) => c.add(f)))))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('triptijori-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // The offline map is large and the app keeps its own copy, so it is never saved here as well.
  if (url.pathname.includes('/maps/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        // Some servers add "Vary: Origin"; without this option the saved script would be skipped.
        const hit = await caches.match(req, { ignoreVary: true });
        if (hit) return hit;
        // Offline, any saved size of a photo is better than a gap.
        if (/-(1600|2400)\.webp$/.test(url.pathname)) {
          const small = await caches.match(req.url.replace(/-(1600|2400)\.webp$/, '-800.webp'), { ignoreVary: true });
          if (small) return small;
        }
        if (req.mode === 'navigate') return (await caches.match('./index.html')) || (await caches.match('./'));
        return Response.error();
      }),
  );
});
