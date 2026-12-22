// The grappling rope: the shared anchor checks (net/grapple.js) and the rope's life from throw to put away
// (world/ropeSwing.js GrappleRope).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ANCHORS, GRAPPLE, anchorAt, onRope } from '../src/net/grapple.js';
import { GrappleRope, ROPE_LOOK } from '../src/world/ropeSwing.js';

test('anchors: found near the ring only; a body counts as on it within reach', () => {
  const a = ANCHORS[0].at;
  assert.equal(anchorAt(a), 0);
  assert.equal(anchorAt([a[0] + 0.3, a[1], a[2]]), 0);
  assert.equal(anchorAt([a[0] + 3, a[1], a[2]]), -1);
  assert.ok(onRope([a[0], a[1] - 11, a[2]], 0));
  assert.ok(!onRope([a[0] + GRAPPLE.far + 1, a[1], a[2]], 0));
  assert.ok(!onRope(a, 5));
});

test('rope: flies to the anchor, bites, holds taut, lets go, comes back and is put away', () => {
  const rope = new GrappleRope(new THREE.Scene());
  const hand = new THREE.Vector3(0, 1.6, 0), at = new THREE.Vector3(3, 10, 4);
  rope.throwTo(hand, at, true);
  const events = [];
  let t = 0;
  for (; t < 3 && rope.state === 'fly'; t += 1 / 60) { const e = rope.update(1 / 60, hand); if (e) events.push(e); }
  assert.deepEqual(events, ['attach']);
  // (it takes about as long as the distance at the throw's speed)
  assert.ok(Math.abs(t - hand.distanceTo(at) / ROPE_LOOK.fly) < 0.1, `flight ${t}`);
  // Held: both ends where they should be, and no longer than from the hand to the ring.
  const grip = new THREE.Vector3(1, 2, 1);
  for (let i = 0; i < 60; i++) rope.update(1 / 60, grip);
  const p = rope.p, N = ROPE_LOOK.N;
  assert.ok(new THREE.Vector3(p[0], p[1], p[2]).distanceTo(grip) < 1e-4);
  assert.ok(new THREE.Vector3(p[(N - 1) * 3], p[(N - 1) * 3 + 1], p[(N - 1) * 3 + 2]).distanceTo(at) < 1e-4);
  let len = 0;
  for (let i = 1; i < N; i++) len += Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
  assert.ok(len < grip.distanceTo(at) * 1.03, `taut: ${len} vs ${grip.distanceTo(at)}`);
  // Let go: it hangs, then reels back in and is put away.
  rope.letGo();
  assert.equal(rope.state, 'loose');
  let done = false;
  for (let i = 0; i < 600 && !done; i++) done = rope.update(1 / 60, hand) === 'done';
  assert.ok(done);
  assert.equal(rope.state, 'off');
  assert.equal(rope.tube.visible, false);
});

test('rope: a throw at nothing falls back and comes in', () => {
  const rope = new GrappleRope(new THREE.Scene());
  const hand = new THREE.Vector3(0, 1.6, 0);
  rope.throwTo(hand, new THREE.Vector3(0, 8, 8), false);
  const events = [];
  for (let i = 0; i < 600 && rope.state !== 'off'; i++) { const e = rope.update(1 / 60, hand); if (e) events.push(e); }
  assert.deepEqual(events, ['miss', 'done']);
});
