import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assistTarget, assistTurn, ASSIST } from '../src/player/aimAssist.js';

const cam = { position: { x: 0, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: -1 } };

test('picks the target nearest the crosshair inside the cone, and only in the open', () => {
  const a = { x: 0.4, y: 1.3, z: -20 }, b = { x: -0.15, y: 1.4, z: -20 }, far = { x: 0, y: 1.4, z: -80 };
  const hit = assistTarget('low', cam, [a, b, far], () => true);
  assert.equal(hit.target, b);
  assert.ok(hit.near > 0 && hit.near <= 1);
  assert.equal(assistTarget('low', cam, [b], () => false), null); // (behind a wall)
  assert.equal(assistTarget('off', cam, [b], () => true), null);
  assert.equal(assistTarget('low', cam, [{ x: 8, y: 1.4, z: -20 }], () => true), null); // (well off to the side)
});

test('friction slows the turn, the pull only bends a turn you make, towards the target, never past it', () => {
  const hit = assistTarget('high', cam, [{ x: -0.3, y: 1.5, z: -10 }], () => true);
  assert.ok(hit.err > 0); // (to the left: yaw turns up to face it)
  const still = assistTurn('high', hit, 0);
  assert.equal(still.bend, 0); // no turn of your own: no pull
  assert.ok(still.scale < 1 && still.scale >= 1 - ASSIST.high.friction);
  const turning = assistTurn('high', hit, -0.05); // turning the other way: still bends a little towards it
  assert.ok(turning.bend > 0 && turning.bend <= hit.err);
  assert.deepEqual(assistTurn('off', hit, 0.1), { scale: 1, bend: 0 });
});
