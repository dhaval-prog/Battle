// Coming down from a height (src/player/controller.js FALL_LAND, OFF_EDGE; camera.js HEIGHT.dipBig): the landing
// by how far it fell: the pace lost and got back, and the camera's dip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, FALL_LAND, WALL_SLIDE } from '../src/player/controller.js';
import { CameraHeight, HEIGHT } from '../src/player/camera.js';

test('the pace after a deep landing: slowed, then back to it; still while down on the hand', () => {
  const ctl = Object.create(PlayerController.prototype);
  ctl._landSlow = { t: 0, hold: 0, back: 0.4, k: FALL_LAND.slow };
  assert.equal(ctl._landK(), FALL_LAND.slow);
  ctl._landSlow.t = 0.2; const mid = ctl._landK();
  assert.ok(mid > FALL_LAND.slow && mid < 1, `getting back to it: ${mid}`);
  ctl._landSlow.t = 0.4; assert.equal(ctl._landK(), 1);
  ctl._landSlow = { t: 0.1, hold: 0.28, back: 0.56, k: 0.3 };
  assert.equal(ctl._landK(), 0.3); // (down on the hand: the hold first)
  ctl._landSlow = null; assert.equal(ctl._landK(), 1);
});

test('the camera: a long fall dips harder with Camera shake on (still capped), as before with it off', () => {
  const dip = (big, h) => {
    const cam = new CameraHeight(h); cam.big = big;
    let y = h, vy = 0, low = 0;
    for (let i = 0; i < 400; i++) {
      const air = y > 0; if (air) { vy -= 18 / 120; y = Math.max(0, y + vy / 120); }
      low = Math.min(low, cam.update(1 / 120, y, { grounded: y <= 0, vy }) - y);
      if (!air) vy = 0;
    }
    return -low;
  };
  const off = dip(false, 10), on = dip(true, 10), small = dip(true, 1);
  assert.ok(off <= HEIGHT.dipMax + 1e-3, `off: ${off}`);
  assert.ok(on > off * 1.6 && on <= HEIGHT.dipBig + 1e-3, `on: ${on} vs ${off}`);
  assert.ok(small < 0.06, `a small drop still small: ${small}`);
});

// Down a wall face (controller.js WALL_SLIDE, _wallSlide): a wall `d` m ahead (+z) at chest height.
function wallFall(d, y, vy = -6) {
  const c = { root: new THREE.Object3D(), airLand: 0.5 };
  c.root.position.set(0, y, 0);
  const ctl = Object.create(PlayerController.prototype);
  const events = [];
  Object.assign(ctl, { c, vy, facing: 0, onWallSlide: (w) => events.push(w) });
  ctl.solids = { raycast: (o, dir, max) => (dir.z > 0.5 && d <= max ? { distance: d, normal: new THREE.Vector3(0, 0, -1) } : null) };
  return { ctl, c, events };
}

test('a fall past a wall face: on it, facing it, kept just off it, a little slowed; let go with no wall', () => {
  const W = WALL_SLIDE;
  const { ctl, c, events } = wallFall(0.2, 8);
  assert.equal(ctl._wallSlide(1 / 60, 0), true);
  assert.ok(c.wallSlide && c.wallSlide.n.z < -0.99, 'the wall\'s face');
  assert.ok(Math.abs(ctl.vy - (-6 + 18 * W.grip / 60)) < 1e-9, `a little of the pull taken: ${ctl.vy}`);
  assert.ok(Math.abs(c.root.position.z + (W.gap - 0.2)) < 1e-9, `kept ${W.gap} m off it: ${c.root.position.z}`);
  assert.deepEqual(events, ['start']);
  ctl.solids.raycast = () => null;
  assert.equal(ctl._wallSlide(1 / 60, 0), false);
  assert.equal(c.wallSlide, null);
  assert.deepEqual(events, ['start', 'end']);
});

test('not on a wall: too slow a fall, too far from it, or just over the floor', () => {
  assert.equal(wallFall(0.3, 8, -1).ctl._wallSlide(1 / 60, 0), false); // (hardly falling: a jump's top)
  assert.equal(wallFall(1.2, 8).ctl._wallSlide(1 / 60, 0), false); // (out of reach)
  assert.equal(wallFall(0.3, 0.5).ctl._wallSlide(1 / 60, 0), false); // (the ground: the landing takes it)
});
