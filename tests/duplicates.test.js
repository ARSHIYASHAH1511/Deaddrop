// Owner: Yuvraj
import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateScore, findDuplicates, metersBetween, DUPLICATE_THRESHOLD } from '../src/duplicates.js';

const now = Date.now();
const base = {
  incidentId: 'A',
  category: 'Fire / smoke',
  title: 'Fire in Block C',
  description: 'Smoke coming from 2nd floor lab',
  location: 'Block C 2nd floor',
  createdAt: new Date(now).toISOString(),
  status: 'Pending',
};

test('same fire reported differently scores above threshold', () => {
  const b = {
    ...base,
    incidentId: 'B',
    title: 'Smoke near Block C stairs',
    description: 'Burning smell and smoke on 2nd floor',
    location: 'Block C second floor',
    createdAt: new Date(now + 5 * 60000).toISOString(),
  };
  const { score, reasons } = duplicateScore(base, b);
  assert.ok(score >= DUPLICATE_THRESHOLD, `score ${score} below threshold`);
  assert.ok(reasons.some(r => r.startsWith('same category')));
});

test('GPS within 150 m scores strongly', () => {
  const a = { ...base, geo: { lat: 12.97160, lon: 77.59460 } };
  const b = { ...base, incidentId: 'B', geo: { lat: 12.97190, lon: 77.59470 } };
  const { score, reasons } = duplicateScore(a, b);
  assert.ok(score >= 0.7, `score ${score}`);
  assert.ok(reasons.some(r => r.endsWith('m apart')));
});

test('GPS beyond 500 m does not get distance score', () => {
  const a = { ...base, geo: { lat: 12.97160, lon: 77.59460 } };
  const b = { ...base, incidentId: 'B', geo: { lat: 12.98500, lon: 77.60000 } };
  const { reasons } = duplicateScore(a, b);
  assert.ok(!reasons.some(r => r.endsWith('m apart')));
});

test('different category, place and time is not a duplicate', () => {
  const b = {
    ...base,
    incidentId: 'B',
    category: 'Medical emergency',
    title: 'Student fainted',
    description: 'Needs first aid',
    location: 'Library',
    createdAt: new Date(now + 3 * 3600000).toISOString(),
  };
  assert.equal(findDuplicates(b, [base]).length, 0);
});

test('resolved incidents are excluded from duplicate search', () => {
  const resolved = { ...base, incidentId: 'B', status: 'Resolved' };
  assert.equal(findDuplicates(base, [resolved]).length, 0);
});

test('incident does not match itself', () => {
  assert.equal(findDuplicates(base, [base]).length, 0);
});

test('metersBetween returns reasonable distance', () => {
  const m = metersBetween({ lat: 12.9716, lon: 77.5946 }, { lat: 12.9717, lon: 77.5947 });
  assert.ok(m > 0 && m < 200, `unexpected distance ${m}`);
});
