// The hop over something knee high (src/player/controller.js VAULT, _startVault / _updateVault): on at the pace it
// came in at, just over the top, landing on the far side, straight on. Nothing higher is vaulted.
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

test('knee high: one smooth arc just over the top, on all the way, quickest in and out', () => {
  const { m, path, played, landed } = vault(0.5, 6);
  assert.equal(m.style, 'hop'); assert.equal(played.length, 0); // (the run's own legs)
  assert.ok(m.T >= VAULT.T[0] && m.T <= VAULT.T[1]);
  const over = path.filter((p) => p.z > 0.6 && p.z < 1.0);
  assert.ok(over.length > 0 && over.every((p) => p.y >= 0.5), JSON.stringify(over.map((p) => p.y.toFixed(2))));
  const ys = path.slice(0, -1).map((p) => p.y), top = ys.indexOf(Math.max(...ys));
  assert.ok(ys.every((y, i) => i === 0 || (i <= top ? y >= ys[i - 1] - 1e-9 : y <= ys[i - 1] + 1e-9)));
  const steps = path.slice(1, -1).map((p, i) => p.z - path[i].z), mid = steps[Math.floor(steps.length / 2)];
  assert.ok(steps.every((s) => s > 0) && steps[0] > mid * 1.2);
  assert.equal(path.at(-1).y, 0); assert.equal(landed.length, 1);
});

test('waist high (a barricade) and a window: Jump tuck-vaults over or through, never by itself', () => {
  // a bar `top` m high from z 0.6 to 0.9, the floor at 0 either side; `lintel`: a window's top that far over the bar
  const ledgeFor = (top, lintel = 99) => {
    const on = (z) => z >= 0.6 && z <= 0.9;
    const solids = {
      raycast: (o, d, far) => (o.y < top && d.z > 0 && 0.6 - o.z >= 0 && 0.6 - o.z <= far ? { distance: 0.6 - o.z, normal: new THREE.Vector3(0, 0, -1) } : null),
      groundAt: (x, z, y) => (on(z) && y >= top ? top : 0),
      ceilingAt: () => top + lintel,
    };
    const ctl = Object.create(PlayerController.prototype);
    Object.assign(ctl, { c: { root: new THREE.Object3D() }, solids, grounded: true, facing: 0 });
    return [ctl.ledge(), ctl.ledge(true)];
  };
  const [bar, barAuto] = ledgeFor(0.95); // (a barricade: the two-handed tuck vault, Jump only)
  assert.equal(bar?.kind, 'vault'); assert.equal(bar.tuck, true); assert.equal(barAuto, null);
  assert.equal(ledgeFor(1.5)[0], null); // (chest high: a jump, the hands catch it)
  const [win, winAuto] = ledgeFor(1.1, 1.2); // (a window)
  assert.equal(win?.kind, 'vault'); assert.equal(win.window, true); assert.equal(winAuto, null);
  assert.equal(ledgeFor(1.1, 0.6)[0], null); // (too small an opening to get through)
  assert.equal(ledgeFor(0.5)[1]?.kind, 'vault'); assert.ok(!ledgeFor(0.5)[1].tuck); // (knee high: still hopped over)
  assert.equal(ledgeFor(0.5, 1.2)[1], null); // (a low window: not by itself)
  assert.equal(ledgeFor(0.6, 1.2)[0]?.window, true); // (but Jump climbs through a low one)
});

test('the tuck vault: the gun onto the back, the body low over the top, quick, the gun back after', async () => {
  const { TUCK } = await import('../src/player/controller.js');
  const hol = [], landed = [];
  const c = { root: new THREE.Object3D(), play() {}, land: (v) => landed.push(v), has: () => true, armed: true, holster: (v) => { hol.push(v); return true; } };
  const ctl = Object.create(PlayerController.prototype);
  Object.assign(ctl, { c, _lastSpeed: 6, solids: { groundAt: () => 0, raycast: () => null }, onClimb() {}, onLand() {}, onVault() {} });
  ctl._startVault({ kind: 'vault', d: 0.6, top: 1.0, deep: 0.3, bar: 0.3, to: new THREE.Vector3(0, 0, 2.1), tuck: true }, 1.0);
  const m = ctl.move;
  assert.equal(m.style, 'tuck'); assert.deepEqual(hol, [true]);
  assert.ok(m.T >= TUCK.T[0] && m.T <= TUCK.T[1], `${m.T}`);
  let minOver = Infinity;
  for (let i = 0; i < 200 && ctl.move; i++) { ctl._updateVault(1 / 60); const z = c.root.position.z; if (ctl.move && z > 0.6 && z < 0.9) minOver = Math.min(minOver, c.root.position.y); }
  assert.ok(minOver >= 1.0 - TUCK.sink - 0.01 && minOver < 1.0, `the floor under the top, the feet drawn up: ${minOver}`);
  assert.deepEqual(hol, [true, false]); assert.equal(landed.length, 1);
});

test('a drop behind lands harder (the knees bend more)', () => {
  const flat = vault(0.5, 6).landed[0], drop = vault(0.5, 6, -0.6).landed[0];
  assert.ok(drop > flat * 1.2, `${flat} vs ${drop}`);
});

test('a long drop behind: off the top into a real fall, still going', () => {
  const { ctl } = vault(0.5, 6, -2.5);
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

test('ledges: on the ground a top HOP_UP or more is a jump (lower, a hop up); in the air the hands catch it in reach; the climb from a hang is slow', async () => {
  const THREE = await import('three');
  const { PlayerController, HOP_UP, HANG } = await import('../src/player/controller.js');
  const make = (H, extra = {}) => {
    // a block from z 0.6 to 3 m, H m high; nothing over it
    const inBlock = (z) => z >= 0.6 && z <= 3;
    const solids = {
      raycast: (o, d, far) => (o.y < H && d.z > 0 && 0.6 - o.z >= 0 && 0.6 - o.z <= far ? { distance: 0.6 - o.z, normal: new THREE.Vector3(0, 0, -1) } : null),
      groundAt: (x, z, y) => (inBlock(z) && y >= H ? H : 0),
      ceilingAt: () => 99,
    };
    const ctl = Object.create(PlayerController.prototype);
    Object.assign(ctl, { c: { root: new THREE.Object3D(), hangReach: 2.05 }, solids, grounded: true, facing: 0, input: { moveX: 0, moveY: 1 }, ...extra });
    return ctl;
  };
  assert.equal(make(HOP_UP - 0.1).ledge()?.kind, 'climb');
  assert.equal(make(1.3).ledge(), null);
  assert.equal(make(1.7).ledge(), null);
  // (off the ground in a jump, going at it: the edge caught while the hands reach it)
  const air = (H) => make(H, { grounded: false, _jumped: true, _grabbed: false })._airLedge();
  assert.ok(Math.abs(air(1.3)?.top - 1.3) < 1e-6);
  assert.ok(Math.abs(air(1.9)?.top - 1.9) < 1e-6);
  assert.equal(air(2.6), null); // (out of reach)
  // weighted from a hang: from catching to standing takes its time
  const T = HANG.catch + HANG.hold + HANG.pull + HANG.press + HANG.knee + HANG.stand;
  assert.ok(T > 2.5, `the climb takes ${T.toFixed(2)} s`);
});

test('caught at a run: the quick clamber, up and on in about a second', async () => {
  const { PlayerController } = await import('../src/player/controller.js');
  const H = 1.9, inBlock = (z) => z >= 0.6 && z <= 3;
  const solids = {
    raycast: (o, d, far) => (o.y < H && d.z > 0 && 0.6 - o.z >= 0 && 0.6 - o.z <= far ? { distance: 0.6 - o.z, normal: new THREE.Vector3(0, 0, -1) } : null),
    groundAt: (x, z, y) => (inBlock(z) && y >= H ? H : 0), ceilingAt: () => 99,
  };
  const c = { root: new THREE.Object3D(), hangReach: 2.05, play() {}, has: () => true, holster: () => false, actions: {}, armed: false };
  c.root.position.set(0, 0.4, 0.1);
  const ctl = Object.create(PlayerController.prototype);
  Object.assign(ctl, { c, solids, grounded: false, facing: 0, _jumped: true, _grabbed: false, vy: -1, vel: new THREE.Vector3(0, 0, 5), input: { moveX: 0, moveY: 1 }, onClimb() {}, onHang() {}, _endMove() { this.move = null; } });
  const l = ctl._airLedge();
  assert.ok(l && !l.hang);
  ctl._startHang(l);
  assert.equal(ctl.move.fast, true);
  let t = 0;
  while (ctl.move && t < 5) { ctl._updateHang(1 / 60); t += 1 / 60; }
  assert.ok(t < 1.3 && t > 0.6, `up in ${t.toFixed(2)} s`);
  assert.ok(Math.abs(c.root.position.y - H) < 1e-6);
  assert.ok(ctl.vel.z > 3, 'on into the run');
});
