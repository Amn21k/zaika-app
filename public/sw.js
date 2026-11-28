/*
  Zaika Service Worker
  Cache strategy: Cache-first for assets, network-first for API/data
*/

const CACHE_NAME = 'zaika-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/staff.html',
  '/kitchen.html',
  '/qr.html',
  '/css/style.css',
  '/css/kitchen.css',
  '/css/table.css',
  '/js/table.js',
  '/js/kitchen.js',
  '/js/qr.js',
  '/manifest.json',
  '/icons/icons-192.png',
  '/icons/icons-512.png',
];

// Install event - cache core assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    }),
  );
});

// Fetch event - cache-first for assets, network-first for data
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Only cache same-origin requests
  if (url.origin !== self.origin) {
    event.respondWith(fetch(event.request));
    return;
  }

  // HTML documents: network-first so updates are immediate
  if (url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(event.request).then((response) => {
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone);
        });
        return response;
      }).catch(() => {
        // Fallback to cache if network fails
        return caches.match(event.request);
      }),
    ),
  );
  // CSS/JS: cache-first
  else if (url.pathname.endsWith('.css') || url.pathname.endsWith('.js')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
          return response;
        });
      }),
    );
  // Images and manifest: cache-first
  else if (url.pathname.endsWith('.png') || url.pathname.endsWith('.json')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request);
      }),
    );
  // Everything else: network-first
  else {
    event.respondWith(fetch(event.request));
  }
});