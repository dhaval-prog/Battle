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
  Object.assign(ctl, { c, _lastSpeed: speed, solids: { groundAt: (x, z) => (z > 1.0 ? beyond : 0) }, onClimb() {}, onLand() {} });
  const d = 0.6, deep = 0.4, to = new THREE.Vector3(0, beyond, d + deep + 0.6);
  ctl._startVault({ kind: 'vault', d, top, deep, to }, top);
  const m = ctl.move, path = [];
  for (let i = 0; i < 200 && ctl.move; i++) { ctl._updateVault(1 / 60); path.push(c.root.position.clone()); }
  return { m, path, played, landed, ctl };
}

test('waist high: a side vault at the pace it came in at, just clearing the top', () => {
  const { m, path, played, landed } = vault(0.9, 6.5);
  assert.equal(m.style, 'side');
  assert.ok(played.includes('jump_loop'));
  assert.ok(Math.abs(m.v - 6.5) < 1.5, `pace kept: ${m.v}`);
  assert.ok(m.T >= VAULT.T[0] && m.T <= VAULT.T[1]);
  // over the barrier's top (z 0.6 to 1.0) the feet are above it, but not by much
  const over = path.filter((p) => p.z > 0.6 && p.z < 1.0);
  assert.ok(over.length > 0 && over.every((p) => p.y > 0.9 && p.y < 0.9 + 0.2), JSON.stringify(over.map((p) => p.y.toFixed(2))));
  // it goes forward at an even pace (no stop at the top)
  const steps = path.slice(1, -1).map((p, i) => p.z - path[i].z); // (the last one's cut short at the end)
  assert.ok(Math.max(...steps) / Math.min(...steps.filter((s) => s > 0)) < 1.05);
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
