// The drop-in (src/game/drop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chute, DROP, dropReach } from '../src/game/drop.js';

// Falls a chute from `height` with nothing pulled; returns { t, landVy, openedAt, across }.
function fall(height, { pullAt = -1, dt = 1 / 60 } = {}) {
  const c = new Chute();
  c.release();
  let y = height, t = 0, openedAt = null, across = 0;
  while (y > 0 && t < 120) {
    if (pullAt >= 0 && t >= pullAt) c.pull();
    c.step(dt, y);
    if (c.opened && openedAt === null) openedAt = y;
    y += c.vy * dt; across += c.speed * dt; t += dt;
  }
  return { t, landVy: c.vy, openedAt, across };
}

test('held for the countdown, it does not move', () => {
  const c = new Chute();
  c.step(1, 100);
  assert.equal(c.vy, 0);
  assert.equal(c.speed, 0);
  c.pull(); // (not while held)
  assert.equal(c.opened, false);
});

test('falls fast, opens by itself near the ground, lands slowly', () => {
  const r = fall(DROP.height);
  assert.ok(r.openedAt <= DROP.open && r.openedAt > DROP.open - 2, `opened at ${r.openedAt}`);
  assert.ok(Math.abs(r.landVy + DROP.canopy) < 0.3, `lands at ${r.landVy} m/s`);
  assert.ok(r.t > 8 && r.t < 16, `took ${r.t} s`);
});

test('pulling early opens it straight away, and it takes longer down', () => {
  const early = fall(DROP.height, { pullAt: 1 }), late = fall(DROP.height);
  assert.ok(early.openedAt > 90);
  assert.ok(early.t > late.t * 1.5, `${early.t} vs ${late.t}`);
  assert.ok(early.across > late.across); // (more time steering)
});

test('reach: about 100 m across from the default height', () => {
  const r = dropReach();
  assert.ok(r > 80 && r < 130, String(r));
  const sim = fall(DROP.height).across;
  assert.ok(Math.abs(sim - r) < 25, `${sim} vs ${r}`);
});
