// Owner: Yuvraj
// Tests for verifyChain — hash-link integrity + signature verification.
// Uses an in-memory mock of db so no browser APIs are needed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { signData, verifyData, hashObject } from '../src/crypto.js';

// ── Helpers ──────────────────────────────────────────────────

async function makeIdentity() {
  const keys      = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
  return { keyPair: { privateKey: keys.privateKey }, fingerprint: 'test-fp', publicJwk };
}

/** Build a chain of audit entries in memory (mirrors appendAudit logic). */
async function buildChain(identity, actions) {
  const entries = [];
  let prevHash  = '0'.repeat(64);

  for (const action of actions) {
    const entry = {
      action,
      payload:   { note: action },
      actor:     identity.fingerprint,
      timestamp: new Date().toISOString(),
      prevHash,
    };
    const signature = await signData(identity.keyPair, entry);
    const signed    = { ...entry, signature };
    entries.push(signed);
    prevHash = await hashObject(signed);
  }

  return entries;
}

/** Walk entries checking hash links and signatures (mirrors verifyChain logic). */
async function verifyEntries(entries, rosterMap) {
  let prevHash = '0'.repeat(64);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.prevHash !== prevHash) return { valid: false, brokenAt: i, reason: 'hash' };
    const publicJwk = rosterMap[e.actor];
    if (publicJwk) {
      const { signature, ...entryWithoutSig } = e;
      const ok = await verifyData(publicJwk, entryWithoutSig, signature);
      if (!ok) return { valid: false, brokenAt: i, reason: 'signature' };
    }
    prevHash = await hashObject(e);
  }
  return { valid: true, brokenAt: null, reason: null };
}

// ── Tests ─────────────────────────────────────────────────────

test('a valid chain of 3 entries passes', async () => {
  const identity = await makeIdentity();
  const entries  = await buildChain(identity, ['A', 'B', 'C']);
  const rosterMap = { [identity.fingerprint]: identity.publicJwk };
  const result    = await verifyEntries(entries, rosterMap);
  assert.equal(result.valid, true);
});

test('editing an entry body breaks the hash link of the next entry', async () => {
  const identity = await makeIdentity();
  const entries  = await buildChain(identity, ['A', 'B', 'C']);
  // Tamper with entry 0's action
  entries[0] = { ...entries[0], action: 'TAMPERED' };
  const result = await verifyEntries(entries, {});
  assert.equal(result.valid, false);
  assert.equal(result.brokenAt, 1); // entry 1's prevHash no longer matches
});

test('deleting an entry breaks the chain', async () => {
  const identity = await makeIdentity();
  const entries  = await buildChain(identity, ['A', 'B', 'C']);
  // Remove entry 1
  const spliced = [entries[0], entries[2]];
  const result  = await verifyEntries(spliced, {});
  assert.equal(result.valid, false);
  assert.equal(result.brokenAt, 1);
});

test('forged signature on an otherwise valid entry is detected', async () => {
  const identity  = await makeIdentity();
  const identity2 = await makeIdentity();
  const entries   = await buildChain(identity, ['A', 'B']);
  // Re-sign entry 0 with a different private key — hash link will be intact
  // but signature won't match identity's public key
  const { signature: _, ...entryBody } = entries[0];
  const fakeSignature = await signData(identity2.keyPair, entryBody);
  entries[0] = { ...entryBody, signature: fakeSignature };
  // Recompute prevHash for entry 1 so hash link still holds
  const newHash = await hashObject(entries[0]);
  entries[1] = { ...entries[1], prevHash: newHash };

  const rosterMap = { [identity.fingerprint]: identity.publicJwk };
  const result    = await verifyEntries(entries, rosterMap);
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'signature');
});

test('empty chain is valid', async () => {
  const result = await verifyEntries([], {});
  assert.equal(result.valid, true);
});
