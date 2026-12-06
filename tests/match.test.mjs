// Battle royale match helpers (src/game/match.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSpawns, roamGoal, ordinal, chooseTarget } from '../src/game/match.js';

const D = ['village', 'market', 'base', 'quarry', 'riverside', 'forest'];
const spots = [];
D.forEach((d, i) => { for (let k = 0; k < 30; k++) spots.push({ x: i * 200 + (k % 6) * 15, y: 0, z: Math.floor(k / 6) * 15, district: d }); });

test('spawns: as many as asked, spread over the districts, apart', () => {
  const s = pickSpawns(spots, 16, { seed: 3 });
  assert.equal(s.length, 16);
  const per = {}; for (const p of s) per[p.district] = (per[p.district] ?? 0) + 1;
  assert.equal(Object.keys(per).length, 6);
  for (const n of Object.values(per)) assert.ok(n >= 2 && n <= 3);
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) >= 20);
  assert.deepEqual(pickSpawns(spots, 16, { seed: 3 }), s);
});

test('spawns: more than fit far apart still get placed, closer', () => {
  assert.equal(pickSpawns(spots, 60, { seed: 1 }).length, 60);
});

test('roam goal: inside the circle, away from where it stands', () => {
  for (let i = 0; i < 50; i++) {
    const g = roamGoal(spots, { x: 400, z: 30, r: 60 }, { x: 400, y: 0, z: 0 });
    assert.ok(Math.hypot(g.x - 400, g.z - 30) < 48);
    assert.ok(Math.hypot(g.x - 400, g.z) > 15);
  }
  assert.deepEqual(roamGoal(spots, { x: -500, z: -500, r: 20 }, { x: 0, y: 2, z: 0 }), { x: -500, y: 2, z: -500 });
});

test('ordinals', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
});

test('chooseTarget: attacker first, then the nearest in sight, then the nearest', () => {
  const at = (x, z, alive = true) => ({ pos: { x, z }, alive });
  const me = at(0, 0), a = at(10, 0), b = at(20, 0), c = at(5, 0, false), you = at(40, 0);
  const all = [me, a, b, c, you];
  assert.equal(chooseTarget(me, all), a); // nearest living (c is dead, me skipped)
  assert.equal(chooseTarget(me, all, { sees: (x) => x === b }), b); // nearest in sight
  assert.equal(chooseTarget(me, all, { sees: (x) => x === you }), a); // in sight but beyond the checks: the nearest
  assert.equal(chooseTarget(me, all, { attacker: you, sees: (x) => x === a }), you);
  assert.equal(chooseTarget(me, all, { attacker: c }), a); // a dead attacker is forgotten
  assert.equal(chooseTarget(me, [me, c]), null);
});
