// The player-move batch (src/player/controller.js): the wall jump, climbing down off an edge, the dive to prone,
// the gun rested on a ledge, a hard hit at a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, WALL_JUMP, CLIMB_DOWN, DIVE, MOUNT, HANG } from '../src/player/controller.js';

// A stand-in for the character: every clip there, nothing drawn.
function fakeC() {
  const played = [];
  const actions = new Proxy({}, { get: (o, k) => (o[k] ??= { time: 0, timeScale: 1, paused: false, getClip: () => ({ duration: 2 }) }) });
  return { root: new THREE.Object3D(), played, actions, has: () => true, play: (n) => played.push(n), holster: () => false, armed: false, muzzleFlash() {}, aimTarget: {}, hangReach: 2.05 };
}
function ctlWith(solids, extra = {}) {
  const ctl = Object.create(PlayerController.prototype);
  Object.assign(ctl, { c: fakeC(), solids, input: {}, vel: new THREE.Vector3(), vy: 0, facing: 0, grounded: true, exert: 0, fireTimer: 0,
    box: { x0: -99, x1: 99, z0: -99, z1: 99 }, _tdir: [0, 0] }, extra);
  return ctl;
}
// A wall whose face is at z = `at`, facing -z (towards a body at smaller z), `h` m high.
const wallAhead = (at, h = 9) => ({
  raycast: (o, d, far) => (d.z > 0.3 && o.y < h && at - o.z >= 0 && (at - o.z) / d.z <= far ? { distance: (at - o.z) / d.z, normal: new THREE.Vector3(0, 0, -1) } : null),
  groundAt: (x, z, y) => (z >= at && y >= h ? h : 0), ground: () => 0, ceilingAt: () => 99,
});

test('wall jump: kicked up and away off a wall close by, once a jump', () => {
  const ctl = ctlWith(wallAhead(0.5), { grounded: false, vy: -1, _jumped: true, _airT: 0.4 });
  ctl.vel.set(0.5, 0, 3);
  assert.equal(ctl._wallJump(), true);
  assert.equal(ctl.vy, WALL_JUMP.up);
  assert.ok(ctl.vel.z < -WALL_JUMP.out + 0.01, `away from it: ${ctl.vel.z}`);
  assert.ok(Math.abs(ctl.vel.x - 0.5 * WALL_JUMP.along) < 1e-9); // (on along it)
  assert.equal(ctl._wallJump(), false); // (once, until it lands)
  const none = ctlWith(wallAhead(5), { grounded: false, vy: -1, _jumped: true, _airT: 0.4 });
  assert.equal(none._wallJump(), false); // (nothing in reach)
  const ground = ctlWith(wallAhead(0.5), { grounded: true });
  assert.equal(ground._wallJump(), false); // (on the ground it's a jump)
});

test('climbing down: walked off an edge, turned round and lowered onto the hands, hanging', () => {
  // a platform 2.6 m high for z < 0 (its face at z = 0, facing +z), the floor at 0 beyond
  const top = 2.6;
  const solids = {
    raycast: (o, d, far) => (d.z < -0.3 && o.y < top && o.z >= 0 && o.z / -d.z <= far ? { distance: o.z / -d.z, normal: new THREE.Vector3(0, 0, 1) } : null),
    groundAt: (x, z, y) => (z < 0 && y >= top - 0.01 ? top : 0), ground: (x, z, y) => (z < 0 && y >= top - 0.01 ? top : 0), ceilingAt: () => 99,
  };
  const ctl = ctlWith(solids, { _lastWay: [0, 1], facing: 0, climbDownOK: true });
  ctl.c.root.position.set(0, top, 0.04);
  assert.equal(ctl._climbDown(top), true);
  const m = ctl.move;
  assert.equal(m.kind, 'hang'); assert.ok(m.ledge?.on, 'left hanging there');
  assert.ok(Math.abs(Math.abs(m.down.to) - Math.PI) < 1e-6, 'turned to face the wall');
  const ys = [];
  for (let t = 0; t < CLIMB_DOWN.dur + 0.3; t += 1 / 60) { ctl._updateHang(1 / 60); ys.push(ctl.c.root.position.y); }
  assert.ok(ys.every((y, i) => i === 0 || y <= ys[i - 1] + 0.02), 'lowered, not dropped and bounced');
  assert.ok(Math.abs(ys.at(-1) - (top - Math.min(HANG.reach, 2.05))) < 0.15, `hanging under the edge: ${ys.at(-1)}`);
  assert.ok(Math.abs(Math.abs(ctl.facing) - Math.PI) < 1e-6);
  // a little step down is just walked off
  const low = ctlWith(solids, { _lastWay: [0, 1] });
  low.c.root.position.set(0, 1, 0.04);
  assert.equal(low._climbDown(1), false);
});

test('the dive: out forward onto the front from a run, a few metres on, lying down after', () => {
  const ctl = ctlWith({ ground: () => 0, groundAt: () => 0, push() {} }, { _moving: true, _gait: 'sprint' });
  ctl.vel.set(0, 0, 6);
  assert.equal(ctl._startDive(), true);
  assert.ok(ctl.c.played.includes('dive_roll')); // (the dive roll's leap)
  let t = 0;
  while (ctl._dive && t < 2) { ctl._updateDive(1 / 60); t += 1 / 60; }
  assert.ok(Math.abs(t - DIVE.dur) < 0.05, `about ${DIVE.dur} s: ${t}`);
  assert.equal(ctl.prone, true);
  const z = ctl.c.root.position.z;
  assert.ok(z > 1.5 && z < 4, `carried on ${z.toFixed(2)} m`);
  const slow = ctlWith({ ground: () => 0, groundAt: () => 0 });
  slow.vel.set(0, 0, 2);
  assert.equal(slow._startDive(), false); // (walking: it just lies down)
});

test('the gun rested on a sill just under it, not on one too high or too low', () => {
  const sill = (h) => ({ groundAt: (x, z, y) => (z > 0.3 && z < 0.7 && y >= h ? h : 0) });
  const on = (h, crouched = false) => ctlWith(sill(h), { crouched })._mountScan();
  assert.equal(on(1.15), true);
  assert.equal(on(MOUNT.gun.stand - MOUNT.gap / 2), false); // (right up at the gun: it can't sit on it)
  assert.equal(on(0.5), false); // (a knee-high wall: too far under the gun)
  assert.equal(on(0.75, true), true); // (crouched behind a low wall)
});

test('hit hard at a run: a catch step; walking, or a graze: nothing', () => {
  const run = ctlWith({}, {});
  run.vel.set(0, 0, 5);
  run.c.root.position.set(0, 0, 0);
  assert.equal(run.hitStagger(20, 0, 10), true);
  assert.equal(run._stumble.tier, 'step');
  const walk = ctlWith({});
  walk.vel.set(0, 0, 1.7);
  assert.equal(walk.hitStagger(40, 0, 10), false);
  const graze = ctlWith({});
  graze.vel.set(0, 0, 6);
  assert.equal(graze.hitStagger(5, 0, 10), false);
});
