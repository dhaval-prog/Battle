import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { swingStep, swingAngle, swingArc } from '../src/world/ropeSwing.js';

test('rope swing: a pendulum on the rope, the length kept, the period right', () => {
  const pivot = new THREE.Vector3(0, 12, 0), R = 9;
  const pos = new THREE.Vector3(Math.sin(0.2) * R, 12 - Math.cos(0.2) * R, 0), vel = new THREE.Vector3();
  const zero = new THREE.Vector3(), dt = 1 / 240;
  let t = 0, last = pos.x, crossings = [];
  while (t < 60 && crossings.length < 5) {
    swingStep(pos, vel, pivot, R, zero, 0, dt);
    t += dt;
    assert.ok(Math.abs(pos.distanceTo(pivot) - R) < 1e-9);
    if (last > 0 && pos.x <= 0) crossings.push(t);
    last = pos.x;
  }
  const period = crossings[4] - crossings[3], want = 2 * Math.PI * Math.sqrt(R / 9.8);
  assert.ok(Math.abs(period - want) / want < 0.02, `period ${period} vs ${want}`);
  assert.ok(Math.abs(swingAngle(pos, pivot)) < 0.25); // (no more than it started with)
});

test('rope swing: drag takes the swing down, a push along it builds it up', () => {
  const pivot = new THREE.Vector3(0, 12, 0), R = 9, dt = 1 / 120;
  const swing = (push, damp) => {
    const pos = new THREE.Vector3(Math.sin(0.4) * R, 12 - Math.cos(0.4) * R, 0), vel = new THREE.Vector3(), F = new THREE.Vector3();
    let most = 0;
    for (let i = 0; i < 120 * 15; i++) {
      const sp = Math.hypot(vel.x, vel.z);
      F.set(sp > 0.5 ? (vel.x / sp) * push : 0, 0, 0);
      swingStep(pos, vel, pivot, R, F, damp, dt);
      if (i > 120 * 12) most = Math.max(most, swingAngle(pos, pivot));
    }
    return most;
  };
  assert.ok(swing(0, 0.1) < 0.4 * 0.6);
  assert.ok(swing(2, 0.04) > 0.8);
});

test('rope swing: a rope only pulls: nearer the pivot than its length the bob falls free till it is taut', () => {
  const pivot = new THREE.Vector3(0, 12, 0), R = 5, dt = 1 / 120, zero = new THREE.Vector3();
  // (thrown up level with the pivot, inward: it goes slack, rises no higher than a free throw, and comes taut again)
  const pos = new THREE.Vector3(4, 12, 0), vel = new THREE.Vector3(-1, 4, 0);
  let top = 0, slack = false;
  for (let i = 0; i < 240; i++) {
    swingStep(pos, vel, pivot, R, zero, 0, dt);
    const l = pos.distanceTo(pivot);
    assert.ok(l <= R + 1e-9);
    if (l < R - 0.05) slack = true;
    top = Math.max(top, pos.y);
  }
  assert.ok(slack, 'went slack');
  assert.ok(top <= 12 + 16 / (2 * 9.8) + 0.05, `top ${top}`);
  assert.ok(Math.abs(pos.distanceTo(pivot) - R) < 1e-6, 'taut again');
});

test('rope swing: the preview arc follows the swing, on the rope, reeled in toward its goal', () => {
  const pivot = new THREE.Vector3(0, 10, 0), hands = new THREE.Vector3(-4, 6, 0), vel = new THREE.Vector3(3, 0, 0);
  const R = hands.distanceTo(pivot), out = [];
  const n = swingArc(out, pivot, hands, vel, R, R - 1, { n: 40, dt: 1 / 30, reel: 4 });
  assert.equal(n, 40);
  for (let i = 0; i < n; i++) assert.ok(out[i].distanceTo(pivot) <= R + 1e-6);
  assert.ok(Math.abs(out[n - 1].distanceTo(pivot) - (R - 1)) < 0.05); // (taken in to the goal)
  // (it swings through under the pivot to the far side)
  assert.ok(Math.max(...out.map((p) => p.x)) > 1);
  assert.ok(Math.min(...out.map((p) => p.y)) < pivot.y - (R - 1) + 0.2);
  // (the array is reused)
  const again = out[0];
  swingArc(out, pivot, hands, vel, R, R, { n: 10 });
  assert.equal(out[0], again);
});
