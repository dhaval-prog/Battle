// The battle royale safe zone (src/game/zone.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SafeZone, PHASES } from '../src/game/zone.js';
import { PLAY, inWater } from '../src/world/ridge/plan.js';

test('each circle lies inside the one before, and its middle on the play area', () => {
  for (let seed = 1; seed < 200; seed++) {
    const z = new SafeZone({ area: PLAY, seed });
    for (let i = 1; i < z.circles.length; i++) {
      const a = z.circles[i - 1], b = z.circles[i];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) + b.r <= a.r + 1e-6, `seed ${seed} circle ${i}`);
      assert.ok(b.x > PLAY.x0 && b.x < PLAY.x1 && b.z > PLAY.z0 && b.z < PLAY.z1);
    }
    assert.equal(z.circles.length, PHASES.length + 1);
  }
});

test('the first circle covers the whole play area', () => {
  const z = new SafeZone({ area: PLAY, seed: 3 });
  for (const [x, zz] of [[PLAY.x0, PLAY.z0], [PLAY.x1, PLAY.z0], [PLAY.x0, PLAY.z1], [PLAY.x1, PLAY.z1]]) assert.ok(z.outside(x, zz) < 0);
});

test('same seed, same circles; another seed, others', () => {
  const a = new SafeZone({ area: PLAY, seed: 42 }), b = new SafeZone({ area: PLAY, seed: 42 }), c = new SafeZone({ area: PLAY, seed: 43 });
  assert.deepEqual(a.circles, b.circles);
  assert.notDeepEqual(a.circles, c.circles);
});

test('waits, shrinks, then the next phase; ends at nothing', () => {
  const z = new SafeZone({ area: PLAY, seed: 5 }), p = PHASES[0];
  z.update(p.wait - 1);
  assert.equal(z.phase, 0); assert.equal(z.shrinking, false); assert.equal(z.cur.r, z.circles[0].r);
  z.update(1 + p.shrink / 2);
  assert.equal(z.shrinking, true);
  assert.ok(Math.abs(z.cur.r - (z.circles[0].r + z.circles[1].r) / 2) < 1e-6);
  z.update(p.shrink / 2 + 0.01);
  assert.equal(z.phase, 1); assert.ok(Math.abs(z.cur.r - z.circles[1].r) < 1e-6);
  for (let i = 0; i < 2000; i++) z.update(0.5); // (small steps, as frames)
  assert.equal(z.done, true); assert.equal(z.cur.r, 0); assert.equal(z.dps, PHASES.at(-1).dps);
  const total = PHASES.reduce((s, q) => s + q.wait + q.shrink, 0);
  assert.ok(total > 360 && total < 720, `a match's zone lasts ${total} s`);
});

test('a big step lands in the right phase', () => {
  const a = new SafeZone({ area: PLAY, seed: 9 }), b = new SafeZone({ area: PLAY, seed: 9 });
  a.update(300);
  for (let i = 0; i < 3000; i++) b.update(0.1);
  assert.equal(a.phase, b.phase);
  assert.ok(Math.abs(a.cur.r - b.cur.r) < 1e-3);
});

test('land(): the circles keep their middles off the river', () => {
  for (let seed = 1; seed < 60; seed++) {
    const z = new SafeZone({ area: PLAY, seed, land: (x, zz) => !inWater(x, zz) });
    for (const c of z.circles.slice(1)) assert.ok(!inWater(c.x, c.z), `seed ${seed}`);
  }
});
