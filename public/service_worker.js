// Keeps a copy of the app on the device so it opens with no internet.
// Online, the newest version is always fetched first.
const CACHE_NAME = 'piano-practice-v1';
const SHELL = ['./', './manifest.webmanifest', './connection-test.html', './icons/icon-192.png', './icons/icon-512.png'];

async function cacheShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(SHELL);
  const page = await (await fetch('./', { cache: 'no-store' })).text();
  const assets = Array.from(page.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g), (match) => match[1]);
  await cache.addAll(assets);
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(cacheShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    // The page itself always comes fresh from the server, so a new version is never missed.
    (request.mode === 'navigate' ? fetch(request.url, { cache: 'no-store' }) : fetch(request))
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate') return caches.match('./');
        return Response.error();
      }),
  );
});
