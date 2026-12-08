// Owner: Yuvraj
import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, STATUS_ORDER } from '../src/rules.js';

test('valid forward transitions are accepted', () => {
  assert.ok(canTransition('Pending', 'Acknowledged'));
  assert.ok(canTransition('Pending', 'In Progress'));
  assert.ok(canTransition('Pending', 'Resolved'));
  assert.ok(canTransition('Acknowledged', 'In Progress'));
  assert.ok(canTransition('Acknowledged', 'Resolved'));
  assert.ok(canTransition('In Progress', 'Resolved'));
});

test('backward transitions are rejected', () => {
  assert.ok(!canTransition('Resolved', 'Pending'));
  assert.ok(!canTransition('In Progress', 'Acknowledged'));
  assert.ok(!canTransition('Acknowledged', 'Pending'));
});

test('same-status replay is rejected', () => {
  for (const s of STATUS_ORDER) {
    assert.ok(!canTransition(s, s), `replay of ${s} should be rejected`);
  }
});

test('unknown status is rejected', () => {
  assert.ok(!canTransition('Pending', 'Hacked'));
  assert.ok(!canTransition('Unknown', 'Resolved'));
});
