import test from 'node:test';
import assert from 'node:assert/strict';
import { hasTimeOverlap } from '../src/services/overlap.service.js';

test('detects overlapping booking windows', () => {
  assert.equal(
    hasTimeOverlap('2026-07-17T10:00:00.000Z', '2026-07-17T11:00:00.000Z', '2026-07-17T10:30:00.000Z', '2026-07-17T11:30:00.000Z'),
    true
  );
});

test('does not treat separate windows as overlapping', () => {
  assert.equal(
    hasTimeOverlap('2026-07-17T10:00:00.000Z', '2026-07-17T11:00:00.000Z', '2026-07-17T11:00:00.000Z', '2026-07-17T12:00:00.000Z'),
    false
  );
});
