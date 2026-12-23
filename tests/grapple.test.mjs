// The grappling rope: the shared reach check (net/grapple.js), the launcher, and the rope's life from shot to put
// away (world/ropeSwing.js GrappleRope).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GRAPPLE, onRope } from '../src/net/grapple.js';
import { GrappleRope, HookLauncher, ROPE_LOOK } from '../src/world/ropeSwing.js';

test('reach: a body counts as on a rope within GRAPPLE.far of its anchor', () => {
  const a = [5, 12, 5];
  assert.ok(onRope([a[0], a[1] - 11, a[2]], a));
  assert.ok(!onRope([a[0] + GRAPPLE.far + 1, a[1], a[2]], a));
});

test('launcher: in the hand pointing where it aims, the muzzle ahead along it, kicking back as it fires', () => {
  const L = new HookLauncher(new THREE.Scene());
  const hand = new THREE.Vector3(1, 1.5, 2), dir = new THREE.Vector3(0, 1, 1).normalize();
  L.show(true);
  L.place(hand, dir, true, 1 / 60);
  const m = L.muzzle(new THREE.Vector3()), along = m.clone().sub(hand).dot(dir);
  assert.ok(along > 0.25 && along < 0.45, `muzzle ${along}`);
  assert.ok(L.head.visible);
  L.fire(); L.place(hand, dir, false, 1 / 60);
  const kicked = L.muzzle(new THREE.Vector3()).sub(hand).dot(dir);
  assert.ok(kicked < along - 0.03, 'kicks back');
  assert.ok(!L.head.visible, 'the hook gone from it once fired');
  for (let i = 0; i < 60; i++) L.place(hand, dir, false, 1 / 60);
  assert.ok(Math.abs(L.muzzle(new THREE.Vector3()).sub(hand).dot(dir) - along) < 0.01, 'and settles');
});

test('rope: shot out to where it bites, bites, holds taut, lets go, comes back and is put away', () => {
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

test('auto swing: the throw from the rope goes furthest let go on the way up, at about 45° on level ground', async () => {
  const { throwLength } = await import('../src/player/controller.js');
  assert.ok(Math.abs(throwLength(10, 0, 4.9) - 10) < 0.01, '1 s down from 4.9 m at 10 m/s');
  const at = (deg, h = 0) => throwLength(8 * Math.cos(deg * Math.PI / 180), 8 * Math.sin(deg * Math.PI / 180), h);
  const best = [15, 30, 45, 60, 75].reduce((b, d) => (at(d) > at(b) ? d : b), 15);
  assert.equal(best, 45);
  assert.ok(at(40, 3) > at(45, 3), 'higher up: a flatter throw goes further');
  assert.ok(at(30) > at(-10, 0.01), 'up beats down');
});
