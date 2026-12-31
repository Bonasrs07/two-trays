// Keeps the page's own files, so it opens without a connection. Orders are not handled here: web/tray.ts does that.
// The build fills in the two values below.
const FILES = __FILES__;
const CACHE = 'two-trays-__VERSION__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // The page itself: the network first, so a new version shows up. Its files have new names in every version.
  event.respondWith(
    request.mode === 'navigate'
      ? fetch(request).catch(() => caches.match('/'))
      : caches.match(request).then((kept) => kept ?? fetch(request)),
  );
});
