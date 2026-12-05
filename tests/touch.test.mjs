// The touch controls' arithmetic (src/ui/touchmath.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stickRadius, stickVector, sprintLockZone, lookGain, lookCurve, DEAD } from '../src/ui/touchmath.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('joystick size follows the screen, within 50-75 px', () => {
  assert.equal(stickRadius(844, 390), 59); // iPhone 12-15, landscape
  assert.equal(stickRadius(667, 375), 56); // iPhone SE
  assert.equal(stickRadius(300, 200), 50);
  assert.equal(stickRadius(2560, 1440), 75);
});

test('a resting thumb inside the dead zone does not move the player', () => {
  assert.deepEqual(stickVector(0, 0, 60), { x: 0, y: 0 });
  assert.deepEqual(stickVector(3, -4, 60), { x: 0, y: 0 }); // 5 px of 60: inside 12 %
});

test('past the dead zone the move starts from zero and reaches 1 at the ring', () => {
  const r = 60, edge = stickVector(0, -(DEAD * r + 0.01), r);
  assert.ok(edge.y > 0 && edge.y < 0.01);
  near(stickVector(0, -r, r).y, 1);
  near(stickVector(0, -3 * r, r).y, 1); // (beyond the ring: still 1)
  const half = stickVector(r / 2, 0, r);
  near(half.x, (0.5 - DEAD) / (1 - DEAD));
  near(half.y, 0);
  const diag = stickVector(r, r, r); // down-right: right and back, length 1
  near(Math.hypot(diag.x, diag.y), 1);
  assert.ok(diag.x > 0 && diag.y < 0);
});

test('run lock only when pulled well up, not sideways or down', () => {
  assert.ok(sprintLockZone(0, -100, 60));
  assert.ok(!sprintLockZone(0, -80, 60)); // still inside 1.6 radii
  assert.ok(!sprintLockZone(70, -120, 60)); // too far to the side
  assert.ok(!sprintLockZone(0, 120, 60)); // down
});

test('look gain: slow drags exact, quick flicks up to 1.5x, smoothly', () => {
  assert.equal(lookGain(0), 1);
  assert.equal(lookGain(0.5), 1);
  near(lookGain(1.5), 1.25);
  assert.equal(lookGain(2.5), 1.5);
  assert.equal(lookGain(10), 1.5);
  let prev = 1;
  for (let v = 0; v < 4; v += 0.05) { const g = lookGain(v); assert.ok(g >= prev - 1e-12); prev = g; }
});

test('look curve: off passes moves through; on, a slow drag is unchanged and a flick turns further', () => {
  const off = lookCurve({ accel: false });
  assert.deepEqual(off.move(40, 10, 16), [40, 10]);
  const on = lookCurve();
  let t = 0, sum = 0;
  for (let i = 0; i < 20; i++) { t += 16; sum += on.move(4, 0, t)[0]; } // 0.25 px/ms
  near(sum, 80);
  on.reset(); t = 1000; let fsum = 0;
  for (let i = 0; i < 10; i++) { t += 16; fsum += on.move(60, 0, t)[0]; } // 3.75 px/ms
  assert.ok(fsum > 600 * 1.4 && fsum <= 600 * 1.5 + 1e-9, String(fsum));
});
