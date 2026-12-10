// The team match's rules (ai/teams.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TEAM_SIZES, NAMES, pickTarget, standing } from '../src/ai/teams.js';

const cb = (team, x, z, o = {}) => ({ team, name: team + x, pos: new THREE.Vector3(x, 0, z), alive: true, out: false, ...o });
const openField = { ray: (from, dir, max) => max + 1 }; // (nothing in the way)
const wallAt5 = { ray: (from, dir, max) => (Math.abs(dir.x) > 0.5 && from.x < 5 ? 5 - from.x : max + 1) }; // (a wall at x = 5)

test('team sizes and names: 3v3 and 5v5, a call sign for everyone', () => {
  assert.deepEqual(TEAM_SIZES, { team3: [2, 3], team5: [4, 5] });
  assert.ok(NAMES.blue.length >= 4 && NAMES.red.length >= 5);
  assert.equal(new Set([...NAMES.blue, ...NAMES.red]).size, NAMES.blue.length + NAMES.red.length);
});

test('the last team standing wins, even with one left; the plane and the air still count', () => {
  const me = cb('blue', 0, 0), b1 = cb('blue', 1, 0), r1 = cb('red', 9, 0), r2 = cb('red', 9, 2);
  assert.equal(standing([me, b1, r1, r2]).winner, null);
  r1.out = true;
  assert.deepEqual(standing([me, b1, r1, r2]).left, { blue: 2, red: 1 });
  r2.alive = false; // (in the air: can't be gone for, but still in)
  assert.equal(standing([me, b1, r1, r2]).winner, null);
  r2.out = true;
  me.out = true;
  const s = standing([me, b1, r1, r2]);
  assert.equal(s.winner, 'blue');
  assert.deepEqual(s.left, { blue: 1, red: 0 });
  b1.out = true;
  assert.equal(standing([me, b1, r1, r2]).winner, 'none');
});

test('who a soldier goes for: whoever hit it, else the nearest it can see, else the nearest', () => {
  const at = new THREE.Vector3(0, 0, 0);
  const near = cb('red', 8, 0), far = cb('red', 0, 20), hitter = cb('red', -30, 0);
  assert.equal(pickTarget(openField, at, [far, near]), near);
  assert.equal(pickTarget(wallAt5, at, [far, near]), far, 'the nearer one is behind a wall');
  assert.equal(pickTarget(openField, at, [far, near], hitter), hitter);
  near.alive = false; far.alive = false;
  assert.equal(pickTarget(openField, at, [far, near]), null);
});

test('bot lineup: random bodies, never all the same while there is a choice', async () => {
  const { botLineup } = await import('../src/ai/teams.js');
  const bodies = ['cyborg', 'sayan', 'nini'];
  for (let k = 0; k < 200; k++) {
    for (const n of [2, 3, 5, 9]) {
      const l = botLineup(n, bodies);
      assert.equal(l.length, n);
      assert.ok(new Set(l).size >= Math.min(n, 2), l.join());
      assert.ok(l.every((b) => bodies.includes(b)));
      // each body at most one more than any other (drawn from full bags)
      const c = bodies.map((b) => l.filter((x) => x === b).length);
      assert.ok(Math.max(...c) - Math.min(...c) <= 1, l.join());
    }
  }
  assert.deepEqual(botLineup(3, ['cyborg']), ['cyborg', 'cyborg', 'cyborg']);
  const seen = new Set(Array.from({ length: 50 }, () => botLineup(3, bodies).join()));
  assert.ok(seen.size > 3, 'different orders from match to match');
});
