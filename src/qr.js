// Owner: Yuvraj
// QR generation (qrcode npm) and scanning (html5-qrcode).
// 280-char description cap → QR stays ~105×105 modules, scannable by all phones.

import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';

const MAX_DESC_LENGTH = 280;

// ─────────────────────────────────────────────────────────────
// PAYLOAD BUILDER
// ─────────────────────────────────────────────────────────────

/**
 * Wrap data into the standard DeadDrop envelope.
 * type: 'identity' | 'incident' | 'receipt' | 'status'
 */
export function buildPayload(type, data) {
  if (data.description) {
    data = { ...data, description: data.description.slice(0, MAX_DESC_LENGTH) };
  }
  return { type: `deaddrop.${type}`, version: 1, ...data, ts: new Date().toISOString() };
}

// ─────────────────────────────────────────────────────────────
// QR RENDERING  (uses npm qrcode — no CDN needed)
// ─────────────────────────────────────────────────────────────

/**
 * Render a QR code into containerEl as an <img>.
 * Error correction level L → smallest modules, most scannable.
 * @param {HTMLElement} containerEl
 * @param {string} text  — JSON string to encode
 */
export async function renderQR(containerEl, text) {
  containerEl.innerHTML = '';
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: { dark: '#0b1220', light: '#ffffff' },
    });
    const img = document.createElement('img');
    img.src    = dataUrl;
    img.width  = 240;
    img.height = 240;
    img.alt    = 'DeadDrop QR code';
    containerEl.appendChild(img);
  } catch (err) {
    console.error('QR render failed:', err);
    containerEl.textContent = 'QR generation failed.';
  }
}

// ─────────────────────────────────────────────────────────────
// PAYLOAD PARSER
// ─────────────────────────────────────────────────────────────

/**
 * Parse a raw string from a QR scan into a typed payload.
 * Returns null if the string is not valid DeadDrop JSON.
 */
export function parsePayload(raw) {
  if (typeof raw !== 'string' || raw.length > 12000) return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj?.type?.startsWith('deaddrop.')) return null;
    return obj;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────
// CAMERA SCANNER  (class-based, wraps html5-qrcode)
// ─────────────────────────────────────────────────────────────

/**
 * CameraScanner wraps html5-qrcode for reliable mobile camera scanning.
 *
 * Usage:
 *   const scanner = new CameraScanner('camera-container', async (payload) => {
 *     await handleScan(payload);
 *   });
 *   await scanner.start();
 *   await scanner.stop();
 */
export class CameraScanner {
  constructor(elementId, onDecoded) {
    this.elementId = elementId;
    this.onDecoded = onDecoded; // called with parsed payload object (or null)
    this.instance  = null;
    this.running   = false;
    this.locked    = false;    // debounce: ignore rapid double-reads
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera unavailable. Use HTTPS or localhost and allow camera permission.');
    }
    if (this.running) return;

    this.instance = new Html5Qrcode(this.elementId, { verbose: false });

    await this.instance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
      async (decodedText) => {
        if (this.locked) return;
        this.locked = true;
        try {
          const payload = parsePayload(decodedText);
          await this.onDecoded(payload);
        } finally {
          // 1.5 s cooldown — prevents the same QR firing twice
          setTimeout(() => { this.locked = false; }, 1500);
        }
      },
      () => {} // frame-level errors (no QR found) — ignore
    );

    this.running = true;
  }

  async stop() {
    if (!this.instance) return;
    try {
      if (this.running) await this.instance.stop();
      await this.instance.clear();
    } catch (err) {
      console.warn('Scanner cleanup warning:', err);
    }
    this.running  = false;
    this.instance = null;
    this.locked   = false;
  }

  get isRunning() {
    return this.running;
  }
}
