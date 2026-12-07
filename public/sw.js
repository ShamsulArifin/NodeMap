/* NodeMap service worker: network-first so deployed builds never serve stale HTML. */
const CACHE = 'nodemap-v4';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const cacheThenFallback = () => caches.match(request).then((cached) => cached || caches.match('/index.html'));

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request).catch(() => cacheThenFallback()));
    return;
  }

  // Network first: always get the current index.html and asset hashes.
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => cacheThenFallback()),
  );
});
