// Owner: Adeeb
// Precache-on-install: everything cached on the FIRST visit, not the second.
// This is what makes the app genuinely offline.

const CACHE = 'deaddrop-v1';

// Vite injects the asset list at build time via vite-plugin-pwa.
// For now, cache the app shell manually.
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/deaddrop.svg',
];

self.addEventListener('install', (e) => {
  // Skip waiting so the new SW activates immediately (no second visit needed)
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(PRECACHE))
  );
});

self.addEventListener('activate', (e) => {
  // Delete old caches
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())  // Take control of open tabs immediately
  );
});

self.addEventListener('fetch', (e) => {
  // Cache-first for navigation and assets; network-first for API calls (none here)
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(response => {
        // Cache new assets we didn't precache (JS/CSS chunks from Vite)
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return response;
      }).catch(() => caches.match('/index.html')); // Offline fallback
    })
  );
});
