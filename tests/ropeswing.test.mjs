import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { swingStep, swingAngle } from '../src/world/ropeSwing.js';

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
