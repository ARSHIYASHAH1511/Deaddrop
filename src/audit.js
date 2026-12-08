// Owner: keep
// Hash-chained signed audit log.
// Each entry contains the hash of the previous entry, making tampering detectable.

import { signData, hashObject } from './crypto.js';
import { db } from './db.js';

/**
 * Append one entry to the audit log.
 * @param {object} identity  - { keyPair, fingerprint }
 * @param {string} action    - e.g. 'INCIDENT_CREATED', 'STATUS_UPDATED'
 * @param {object} payload   - whatever is relevant to log
 */
export async function appendAudit(identity, action, payload) {
  const entries = await db.getAuditLog();
  const prev = entries[entries.length - 1];
  const prevHash = prev ? await hashObject(prev) : '0'.repeat(64);

  const entry = {
    action,
    payload,
    actor: identity.fingerprint,
    timestamp: new Date().toISOString(),
    prevHash,
  };

  const signature = await signData(identity.keyPair, entry);
  const signed = { ...entry, signature };
  await db.addAuditEntry(signed);
  return signed;
}

/**
 * Verify the entire chain. Returns { valid: bool, brokenAt: index|null }.
 */
export async function verifyChain(identityMap) {
  const entries = await db.getAuditLog();
  let prevHash = '0'.repeat(64);

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    // Check hash link
    if (e.prevHash !== prevHash) return { valid: false, brokenAt: i };
    // Check signature (need public key from roster)
    // identityMap: fingerprint → publicJwk
    // TODO: Yuvraj — wire in roster lookup here
    const computedHash = await hashObject(e);
    prevHash = computedHash;
  }
  return { valid: true, brokenAt: null };
}
