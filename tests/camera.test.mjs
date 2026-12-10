// The camera's motion (src/player/camera.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CameraHeight, Shoulder, HEIGHT } from '../src/player/camera.js';

const DT = 1 / 60;
// A jump: up at 4.6 m/s under gravity (9.8) from y0, landing back at y0.
function jump(h, y0 = 0, v0 = 4.6, g = 9.8) {
  const out = []; let y = y0, vy = v0, ground = false;
  out.push(h.update(DT, y, { grounded: true }));
  for (let i = 0; i < 300; i++) {
    vy -= g * DT; y += vy * DT;
    if (y <= y0) { y = y0; ground = true; }
    out.push(h.update(DT, y, { grounded: ground, vy: ground ? 0 : vy }));
    if (ground) { vy = 0; for (let k = 0; k < 60; k++) out.push(h.update(DT, y, { grounded: true })); break; }
  }
  return out;
}

test('standing still: the camera stays put', () => {
  const h = new CameraHeight(1);
  for (let i = 0; i < 60; i++) assert.equal(h.update(DT, 1), 1);
});

test('a jump: the camera rises less than the body, never lags over 0.35 m, and settles back', () => {
  const h = new CameraHeight(0), ys = jump(h);
  const peakBody = (4.6 * 4.6) / (2 * 9.8);
  const peakCam = Math.max(...ys);
  assert.ok(peakCam < peakBody && peakCam > peakBody - HEIGHT.maxLag - 1e-9, `${peakCam} vs ${peakBody}`);
  assert.ok(Math.abs(ys.at(-1)) < 0.005, String(ys.at(-1)));
});

test('a hard landing dips the camera a little and it comes back without bouncing', () => {
  const h = new CameraHeight(3);
  let y = 3, vy = 0, ys = [];
  while (y > 0) { vy -= 9.8 * DT; y = Math.max(0, y + vy * DT); ys.push(h.update(DT, y, { grounded: y === 0, vy: y === 0 ? 0 : vy })); }
  const landedAt = ys.length;
  for (let k = 0; k < 60; k++) ys.push(h.update(DT, 0, { grounded: true }));
  const after = ys.slice(landedAt);
  const low = Math.min(...after);
  assert.ok(low < -0.02 && low >= -HEIGHT.dipMax - 0.05, String(low)); // dipped below the floor height, a few cm
  // No bounce above: once it starts coming back it doesn't overshoot past the rest height by more than a hair.
  assert.ok(Math.max(...after.slice(after.indexOf(low))) < 0.01);
  assert.ok(Math.abs(ys.at(-1)) < 0.005);
});

test('a small hop or a step down does not dip', () => {
  const h = new CameraHeight(0.2);
  h.update(DT, 0.2, { grounded: true });
  h.update(DT, 0.1, { grounded: false, vy: -1.5 });
  h.update(DT, 0, { grounded: true });
  for (let k = 0; k < 30; k++) h.update(DT, 0, { grounded: true });
  assert.equal(h.dip, 0);
});

test('stairs: steps of 0.18 m become a smooth climb (no frame jumps more than a step)', () => {
  const h = new CameraHeight(0), ys = [];
  let y = 0;
  for (let i = 0; i < 120; i++) { if (i % 15 === 0 && i) y += 0.18; ys.push(h.update(DT, y)); }
  const jumps = ys.slice(1).map((v, i) => v - ys[i]);
  assert.ok(Math.max(...jumps) < 0.18 * 0.25, String(Math.max(...jumps)));
  assert.ok(Math.abs(ys.at(-1) - y) < 0.1);
});

test('a teleport (respawn) snaps, no easing', () => {
  const h = new CameraHeight(0);
  assert.equal(h.update(DT, 12), 12);
});

test('climbing: the camera keeps up closely', () => {
  const h = new CameraHeight(0);
  let y = 0;
  for (let i = 0; i < 60; i++) { y += 1 * DT; h.update(DT, y, { grounded: false, climbing: true }); }
  assert.ok(y - h.y < 0.06, String(y - h.y));
});

test('shoulder: toggles side and glides there', () => {
  const s = new Shoulder();
  assert.equal(s.update(DT), 1);
  assert.equal(s.toggle(), -1);
  const mid = s.update(DT);
  assert.ok(mid < 1 && mid > -1);
  for (let i = 0; i < 60; i++) s.update(DT);
  assert.ok(s.side < -0.99);
  s.toggle(); for (let i = 0; i < 60; i++) s.update(DT);
  assert.ok(s.side > 0.99);
});
