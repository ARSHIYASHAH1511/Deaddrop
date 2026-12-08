// Owner: keep (completed by Yuvraj — verifyChain signature check)
// Hash-chained signed audit log.
// Each entry contains the hash of the previous entry, making tampering detectable.

import { signData, verifyData, hashObject } from './crypto.js';
import { db } from './db.js';

/**
 * Append one entry to the audit log.
 * @param {object} identity  - { keyPair, fingerprint }
 * @param {string} action    - e.g. 'INCIDENT_CREATED', 'STATUS_UPDATED'
 * @param {object} payload   - whatever is relevant to log
 */
export async function appendAudit(identity, action, payload) {
  const entries  = await db.getAuditLog();
  const prev     = entries[entries.length - 1];
  const prevHash = prev ? await hashObject(prev) : '0'.repeat(64);

  const entry = {
    action,
    payload,
    actor:     identity.fingerprint,
    timestamp: new Date().toISOString(),
    prevHash,
  };

  const signature = await signData(identity.keyPair, entry);
  const signed    = { ...entry, signature };
  await db.addAuditEntry(signed);
  return signed;
}

/**
 * Verify the entire audit chain.
 *
 * Checks two things per entry:
 *   1. Hash link  — prevHash matches the computed hash of the prior entry.
 *   2. Signature  — ECDSA signature is valid (requires the signer's public key
 *                   to be in the roster, looked up by fingerprint).
 *
 * @param {Record<string, JsonWebKey>} rosterMap  fingerprint → publicJwk
 *        Pass an empty object {} to skip signature checks (hash-chain only).
 * @returns {{ valid: boolean, brokenAt: number|null, reason: string|null }}
 */
export async function verifyChain(rosterMap = {}) {
  const entries = await db.getAuditLog();
  if (entries.length === 0) return { valid: true, brokenAt: null, reason: null };

  let prevHash = '0'.repeat(64);

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];

    // 1. Check hash link
    if (e.prevHash !== prevHash) {
      return {
        valid:    false,
        brokenAt: i,
        reason:   `Hash link broken at entry ${i} — entry was edited or deleted.`,
      };
    }

    // 2. Check signature (if we have this actor's public key)
    const publicJwk = rosterMap[e.actor];
    if (publicJwk) {
      // The signed object is the entry WITHOUT the signature field,
      // because that's exactly what appendAudit passed to signData.
      const { signature, ...entryWithoutSig } = e;
      const valid = await verifyData(publicJwk, entryWithoutSig, signature);
      if (!valid) {
        return {
          valid:    false,
          brokenAt: i,
          reason:   `Signature invalid at entry ${i} — entry may have been forged.`,
        };
      }
    }

    // Advance the hash pointer
    prevHash = await hashObject(e);
  }

  return { valid: true, brokenAt: null, reason: null };
}
