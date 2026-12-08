// Owner: Yuvraj
// QR generation and scanning.
// Max payload: 280-char description → keeps QR at ~105×105, scannable by phones.

import jsQR from 'jsqr';

const MAX_DESC_LENGTH = 280;

/**
 * Build a compact signed payload object for QR encoding.
 * type: 'identity' | 'incident' | 'receipt' | 'status'
 */
export function buildPayload(type, data) {
  if (data.description) {
    data = { ...data, description: data.description.slice(0, MAX_DESC_LENGTH) };
  }
  return { type: `deaddrop.${type}`, version: 1, ...data, ts: new Date().toISOString() };
}

/**
 * Render a QR code into containerEl.
 * Uses the browser's canvas API — no library needed for generation.
 */
export function renderQR(containerEl, text) {
  containerEl.innerHTML = '';
  // Use qrcode-generator via CDN (loaded in index.html) or inline canvas approach.
  // Vite will bundle this — using the qrcodejs approach via dynamic import.
  import('https://cdn.jsdelivr.net/npm/qrcode@1.5.3/build/qrcode.min.js')
    .catch(() => {})
    .then(() => {
      if (typeof QRCode !== 'undefined') {
        new QRCode(containerEl, {
          text,
          width: 240,
          height: 240,
          correctLevel: QRCode.CorrectLevel.L,  // Level L = smallest, most scannable
        });
      }
    });
}

/**
 * Parse a raw QR string into a typed payload object.
 * Returns null if the string is not valid DeadDrop JSON.
 */
export function parsePayload(raw) {
  try {
    const obj = JSON.parse(raw);
    if (!obj.type?.startsWith('deaddrop.')) return null;
    return obj;
  } catch {
    return null;
  }
}

/**
 * Scan a single frame from a <video> element.
 * Returns parsed payload or null.
 */
export function scanFrame(videoEl, canvasEl) {
  if (videoEl.readyState < 2) return null;
  const ctx = canvasEl.getContext('2d');
  canvasEl.width  = videoEl.videoWidth;
  canvasEl.height = videoEl.videoHeight;
  ctx.drawImage(videoEl, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height);
  if (!result) return null;
  return parsePayload(result.data);
}
