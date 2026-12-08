// Owner: keep (from friend's repo — do not modify)
// ECDSA P-256 signing. Private key is non-extractable.

const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN_ALG = { name: 'ECDSA', hash: 'SHA-256' };

export async function generateKeyPair() {
  return crypto.subtle.generateKey(ALG, false, ['sign', 'verify']);
}

export async function exportPublicKey(publicKey) {
  return crypto.subtle.exportKey('jwk', publicKey);
}

export async function importPublicKey(jwk) {
  return crypto.subtle.importKey('jwk', jwk, ALG, true, ['verify']);
}

/** Sign any serialisable object. Returns base64 signature string. */
export async function signData(keyPair, data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const sig = await crypto.subtle.sign(SIGN_ALG, keyPair.privateKey, bytes);
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

/** Verify a base64 signature against a public key JWK and data object. */
export async function verifyData(publicJwk, data, signatureB64) {
  try {
    const key = await importPublicKey(publicJwk);
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    const sig = Uint8Array.from(atob(signatureB64), c => c.charCodeAt(0));
    return await crypto.subtle.verify(SIGN_ALG, key, sig, bytes);
  } catch {
    return false;
  }
}

/** SHA-256 of any serialisable object. Returns hex string. */
export async function hashObject(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Short fingerprint (first 16 hex chars) for display. */
export function fingerprint(hex) {
  return hex.slice(0, 4) + ' ' + hex.slice(4, 8) + ' ' + hex.slice(8, 12) + ' ' + hex.slice(12, 16);
}
