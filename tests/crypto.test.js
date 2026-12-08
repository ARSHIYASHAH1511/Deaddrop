// Owner: Yuvraj
import test from 'node:test';
import assert from 'node:assert/strict';
import { signData, verifyData, hashObject } from '../src/crypto.js';

test('a signed report verifies correctly', async () => {
  const keys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
  const payload = {
    type: 'deaddrop.incident',
    version: 1,
    incident: { incidentId: 'INC_1', priority: 'Critical', location: 'Block C' },
    ts: new Date().toISOString(),
  };
  const signature = await signData({ privateKey: keys.privateKey }, payload);
  assert.equal(await verifyData(publicJwk, payload, signature), true);
});

test('any edit to the payload breaks the signature', async () => {
  const keys = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
  const payload = {
    type: 'deaddrop.incident',
    version: 1,
    incident: { incidentId: 'INC_2', priority: 'Critical', location: 'Gate 3' },
    ts: new Date().toISOString(),
  };
  const signature = await signData({ privateKey: keys.privateKey }, payload);
  const tampered = { ...payload, incident: { ...payload.incident, priority: 'Low' } };
  assert.equal(await verifyData(publicJwk, tampered, signature), false);
});

test('hashObject returns a 64-char hex string', async () => {
  const h = await hashObject({ foo: 'bar' });
  assert.match(h, /^[0-9a-f]{64}$/);
});

test('different objects produce different hashes', async () => {
  const h1 = await hashObject({ a: 1 });
  const h2 = await hashObject({ a: 2 });
  assert.notEqual(h1, h2);
});
