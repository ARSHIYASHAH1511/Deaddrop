// Owner: Adeeb
// Offline-ready detection and badge management.

/**
 * Register the service worker and show the offline badge once the app is cached.
 * Call this once at app startup.
 */
export async function initOffline() {
  if (!('serviceWorker' in navigator)) return;

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

    // Show badge as soon as the SW controls the page (i.e. cache is warm)
    if (reg.active) {
      showOfflineBadge();
    }

    // First install: waiting → activating → activated
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') showOfflineBadge();
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', showOfflineBadge);
  } catch (err) {
    console.warn('SW registration failed:', err);
  }
}

function showOfflineBadge() {
  const badge = document.getElementById('offline-badge');
  if (badge) badge.classList.remove('hidden');
}
