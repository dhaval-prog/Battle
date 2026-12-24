// Coming down from a height (src/player/controller.js FALL_LAND, OFF_EDGE; camera.js HEIGHT.dipBig): the landing
// by how far it fell: the pace lost and got back, and the camera's dip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, FALL_LAND } from '../src/player/controller.js';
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
