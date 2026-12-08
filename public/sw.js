
// Owner: Adeeb
// DeadDrop offline-first service worker.

const CACHE = 'deaddrop-v2';
const PRECACHE_MANIFEST = '/precache-manifest.json';

// Install: cache every required file before declaring installation successful.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch(PRECACHE_MANIFEST, {
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error('Could not download precache manifest');
    }

    const files = await response.json();

    if (!Array.isArray(files) || files.length === 0) {
      throw new Error('Invalid precache manifest');
    }

    const requiredFiles = [...new Set([
      ...files,
      PRECACHE_MANIFEST,
    ])];

    for (const file of requiredFiles) {
      const url = new URL(file, self.location.origin);

      if (url.origin !== self.location.origin) {
        throw new Error('External file in precache manifest: ' + file);
      }
    }

    const cache = await caches.open(CACHE);

    try {
      // addAll fails if any required file cannot be cached.
      await cache.addAll(requiredFiles);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }

    // Activate only after successful precaching.
    await self.skipWaiting();
  })());
});

// Activate: remove older DeadDrop caches only.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter((key) =>
          key.startsWith('deaddrop-') && key !== CACHE
        )
        .map((key) => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

// Fetch: serve cached files first, then use the network.
self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Do not intercept requests to other websites.
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);

    if (cached) {
      return cached;
    }

    try {
      const response = await fetch(request);

      if (response.ok) {
        const cache = await caches.open(CACHE);

        try {
          await cache.put(request, response.clone());
        } catch (error) {
          console.warn('Could not cache response:', error);
        }
      }

      return response;
    } catch (error) {
      // Offline navigation fallback.
      if (request.mode === 'navigate') {
        const fallback = await caches.match('/index.html');

        if (fallback) return fallback;
      }

      return new Response('You are offline. This file is not cached.', {
        status: 503,
        headers: {
          'Content-Type': 'text/plain',
        },
      });
    }
  })());
});
