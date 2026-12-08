// Owner: Adeeb
// Offline GPS. The browser's Geolocation API works without internet.
// Falls back gracefully if the user denies permission or the device has no GPS.

/**
 * Get current position. Returns { lat, lon, accuracy } or null.
 */
export function getPosition() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
      }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60000, enableHighAccuracy: true }
    );
  });
}

/**
 * Format coords as a readable string for the location field.
 * e.g. "12.9716° N, 77.5946° E (±12 m)"
 */
export function formatCoords({ lat, lon, accuracy }) {
  const fmt = (n, pos, neg) => `${Math.abs(n).toFixed(5)}° ${n >= 0 ? pos : neg}`;
  return `${fmt(lat, 'N', 'S')}, ${fmt(lon, 'E', 'W')} (±${accuracy} m)`;
}
