// The vault over a barrier or a low wall (src/player/controller.js VAULT, _startVault / _updateVault): on at the
// pace it came in at, just over the top, landing on the far side, straight on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, VAULT } from '../src/player/controller.js';

// A barrier `top` m high, its near face 0.6 m ahead along +z, 0.4 m deep; flat floor at 0 (or `beyond` past it).
function vault(top, speed, beyond = 0) {
  const played = [], landed = [];
  const c = { root: new THREE.Object3D(), play: (n) => played.push(n), land: (v) => landed.push(v), has: () => true };
  const ctl = Object.create(PlayerController.prototype);
  Object.assign(ctl, { c, _lastSpeed: speed, solids: { groundAt: (x, z) => (z > 1.0 ? beyond : 0), raycast: () => null }, onClimb() {}, onLand() {} });
  const d = 0.6, deep = 0.4, to = new THREE.Vector3(0, beyond, d + deep + 0.6);
  ctl._startVault({ kind: 'vault', d, top, deep, to }, top);
  const m = ctl.move, path = [];
  for (let i = 0; i < 200 && ctl.move; i++) { ctl._updateVault(1 / 60); path.push(c.root.position.clone()); }
  return { m, path, played, landed, ctl };
}

test('waist high: a side vault, low over the top (the hips just over it), slower over the top than in and out', () => {
  const { m, path, played, landed } = vault(0.9, 6.5);
  assert.equal(m.style, 'side');
  assert.ok(played.includes('jump_loop'));
  assert.ok(m.v > 6.5 * 0.65 && m.v < 6.5, `pace: ${m.v}`);
  assert.ok(m.T >= VAULT.T[0] && m.T <= VAULT.T[1]);
  // over the barrier's top (z 0.6 to 1.0) the hips (0.9 m up off the body's floor here) just over it, not thrown high
  const over = path.filter((p) => p.z > 0.6 && p.z < 1.0);
  assert.ok(over.length > 0 && over.every((p) => p.y + 0.9 > 0.9 + 0.08 && p.y + 0.9 < 0.9 + 0.25), JSON.stringify(over.map((p) => p.y.toFixed(2))));
  // one arc (a thrown body's): the height's second difference the same all the way, no flat top, no sudden pop up
  // (after the take-off step on the floor: VAULT_PREP)
  const air = path.findIndex((p) => p.y > 1e-6), arc = path.slice(air + 1, -1);
  assert.ok(air > 2, `step: ${air}`);
  // one smooth arc: up then down once (its top over the bar: the hand's push sends it on and down), no pop
  const ys = arc.map((p) => p.y), top = ys.indexOf(Math.max(...ys));
  assert.ok(top > 0 && top < ys.length - 1);
  assert.ok(ys.every((y, i) => i === 0 || (i <= top ? y >= ys[i - 1] : y <= ys[i - 1])));
  const dd = arc.slice(2).map((p, i) => p.y - 2 * arc[i + 1].y + arc[i].y);
  assert.ok(dd.every((d) => d < 1e-6 && d > -0.02), JSON.stringify(dd.map((d) => d.toFixed(3))));
  // on all the way (no stop), quickest in and out, slowest over the top
  const steps = path.slice(1, -1).map((p, i) => p.z - path[i].z); // (the last one's cut short at the end)
  const mid = steps[Math.floor(steps.length / 2)];
  assert.ok(steps.every((s) => s > 0) && steps[0] > mid * 1.3 && steps.at(-1) > mid * 1.3);
  assert.equal(path.at(-1).y, 0); assert.equal(landed.length, 1);
});

test('knee high: a hop over, no clip change', () => {
  const { m, played } = vault(0.45, 5);
  assert.equal(m.style, 'hop');
  assert.equal(played.length, 0);
});

test('a drop behind lands harder (the knees bend more)', () => {
  const flat = vault(0.9, 6).landed[0], drop = vault(0.9, 6, -0.6).landed[0];
  assert.ok(drop > flat * 1.2, `${flat} vs ${drop}`);
});

test('a long drop behind: off the top into a real fall, still going', () => {
  const { ctl } = vault(0.9, 6, -2.5);
  assert.equal(ctl.grounded, false);
  assert.ok(ctl._fling && Math.hypot(ctl._fling.x, ctl._fling.z) > 3);
});

test('the camera glides over a vault: only some of its rise, smooth, back level after', async () => {
  const { CameraHeight, HEIGHT } = await import('../src/player/camera.js');
  const cam = new CameraHeight(0), T = 0.4, ys = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 60, s = Math.min(1, t / T), on = t <= T, y = on ? 4.6 * s * (1 - s) : 0;
    ys.push([y, cam.update(1 / 60, y, { grounded: !on, climbing: on, vaulting: on })]);
  }
  const peak = Math.max(...ys.map(([, c]) => c)), body = Math.max(...ys.map(([y]) => y));
  assert.ok(peak < body * (HEIGHT.vault + 0.05) && peak > body * (HEIGHT.vault - 0.05), `${peak} of ${body}`);
  for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i][1] - ys[i - 1][1]) < 0.08); // (no pop)
  assert.ok(Math.abs(ys.at(-1)[1]) < 0.01);
});

test('a window: the same side vault, ducking under a low top', async () => {
  const THREE = await import('three');
  const { PlayerController } = await import('../src/player/controller.js');
  const run = (room) => {
    const c = { root: new THREE.Object3D(), play() {}, land() {}, has: () => true };
    const ctl = Object.create(PlayerController.prototype);
    Object.assign(ctl, { c, _lastSpeed: 4, solids: { groundAt: () => 0 }, onClimb() {}, onLand() {} });
    ctl._startLedge({ kind: 'vault', d: 0.5, top: 0.9, deep: 0.3, bar: 0.3, win: true, room, to: new THREE.Vector3(0, 0, 1.4) });
    return ctl.move;
  };
  const tall = run(1.6), low = run(0.6);
  assert.equal(tall.style, 'side'); assert.equal(tall.duck, 0); // (room to spare: upright)
  assert.ok(low.duck > 0.5, `ducks under a low top: ${low.duck}`);
});

test('a low ledge to climb: a hop up onto it at the run pace, landing on the top', async () => {
  const THREE = await import('three');
  const { PlayerController } = await import('../src/player/controller.js');
  const played = [], c = { root: new THREE.Object3D(), play: (n) => played.push(n), land() {}, has: () => true };
  const ctl = Object.create(PlayerController.prototype);
  Object.assign(ctl, { c, _lastSpeed: 4, solids: { groundAt: (x, z) => (z > 0.5 ? 0.6 : 0) }, onClimb() {}, onLand() {}, input: { moveX: 0, moveY: 1 } });
  ctl._startLedge({ kind: 'climb', d: 0.5, top: 0.6, to: new THREE.Vector3(0, 0.6, 0.9) });
  const m = ctl.move;
  assert.equal(m.style, 'hop'); assert.equal(played.length, 0); // (the run's own legs)
  assert.ok(m.v >= 2.4, `on, not stopping: ${m.v}`); // (a short hop: at least VAULT.T[0] long)
  let minOver = Infinity;
  for (let i = 0; i < 200 && ctl.move; i++) { ctl._updateVault(1 / 60); if (c.root.position.z > 0.55 && ctl.move) minOver = Math.min(minOver, c.root.position.y); }
  assert.ok(minOver >= 0.6, `over the top edge: ${minOver}`);
  assert.equal(c.root.position.y, 0.6);
});

test('no mantling: a top HOP_UP or more above the feet is not climbed (a jump); lower, a hop up onto it', async () => {
  const THREE = await import('three');
  const { PlayerController, HOP_UP } = await import('../src/player/controller.js');
  const ledgeFor = (H) => {
    // a block from z 0.6 to 3 m, H m high; nothing over it
    const inBlock = (z) => z >= 0.6 && z <= 3;
    const solids = {
      raycast: (o, d, far) => (o.y < H && d.z > 0 && 0.6 - o.z >= 0 && 0.6 - o.z <= far ? { distance: 0.6 - o.z, normal: new THREE.Vector3(0, 0, -1) } : null),
      groundAt: (x, z, y) => (inBlock(z) && y >= H ? H : 0),
      ceilingAt: () => 99,
    };
    const ctl = Object.create(PlayerController.prototype);
    Object.assign(ctl, { c: { root: new THREE.Object3D() }, solids, grounded: true, facing: 0 });
    return ctl.ledge();
  };
  assert.equal(ledgeFor(HOP_UP - 0.1)?.kind, 'climb');
  assert.equal(ledgeFor(1.3), null);
  assert.equal(ledgeFor(1.7), null);
  assert.equal(typeof PlayerController.prototype._startHang, 'undefined');
  assert.equal(typeof PlayerController.prototype._airLedge, 'undefined');
});
