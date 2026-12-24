import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blastCover, BLAST_COVER, blastDamage } from '../src/player/vitals.js';

// A wall in the plane x = 1, from the floor up to `top` m.
const wall = (top) => (a, b) => {
  if ((a[0] - 1) * (b[0] - 1) >= 0) return true; // (both on one side)
  const t = (1 - a[0]) / (b[0] - a[0]), y = a[1] + (b[1] - a[1]) * t;
  return y > top;
};

test('a blast in the open reaches in full', () => {
  assert.equal(blastCover(() => true, [0, 0, 0], [3, 1.1, 0]), 1);
});

test('a wall between shields: low wall part of it, a high one most of it', () => {
  assert.equal(blastCover(wall(0.75), [0, 0.1, 0], [3, 1.1, 0]), BLAST_COVER.k[1]); // (the head clears it)
  assert.equal(blastCover(wall(3), [0, 0.1, 0], [3, 1.1, 0]), BLAST_COVER.k[2]);
  assert.ok(blastDamage(3) * BLAST_COVER.k[2] < blastDamage(3) * 0.5);
});
