// The team match's rules (ai/teams.js) and the Dessert's alleys and covered passages (CHANGES-3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TEAM_SIZES, NAMES, pickTarget, standing } from '../src/ai/teams.js';
import * as P from '../src/world/dessert/masterplan.js';
import { buildDessert } from '../src/world/dessert/index.js';
import { SABAT } from '../src/world/dessert/sabats.js';
import { rectAt, lineToPoly, overlapDepth } from '../tools/dessert/geom.mjs';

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

const V = buildDessert(new THREE.Scene(), { sand: false, air: false, scans: false });
const feet = P.BUILDINGS.map((b) => ({ id: b.id, R: rectAt(P.placed(b), b.rot, b.w, b.d) }));

test('alleys: walkable, clear of every building, between the two they are named for', () => {
  assert.ok(P.ALLEYS.length >= 5, `${P.ALLEYS.length} alleys`);
  for (const a of P.ALLEYS) {
    const line = a.m[0];
    assert.ok(a.width[0] >= 1.2 && a.gap >= 1.4, `${a.id} wide enough to walk`);
    for (const f of feet) assert.ok(lineToPoly(line, f.R).d >= a.width[0] / 2 - 0.05, `${a.id} clear of ${f.id}`);
    for (const id of a.between) assert.ok(lineToPoly(line, feet.find((f) => f.id === id).R).d < a.gap / 2 + 0.2, `${a.id} runs beside ${id}`);
    assert.ok(V.roads.meshes[a.id]?.length === 1, `${a.id} is built`);
  }
  // no building overlaps another after the moves
  for (let i = 0; i < feet.length; i++) for (let j = i + 1; j < feet.length; j++) assert.ok(overlapDepth(feet[i].R, feet[j].R) < 0.05, `${feet[i].id} x ${feet[j].id}`);
  // every move for an alley is recorded, and small
  const moves = Object.entries(P.PLACEMENT_FIXES[P.SITE.use]).filter(([, f]) => f.phase === 'alleys');
  for (const [id, f] of moves) assert.ok(Math.hypot(f.at[0] - f.was[0], f.at[1] - f.was[1]) < 1.5 && f.why, id);
});

test('covered passages: over alleys, with headroom, bridging the two houses', () => {
  const plan = V.sabats.plan;
  assert.ok(plan.length >= 2 && plan.length <= SABAT.most);
  for (const s of plan) {
    const g = V.root.getObjectByName(`SABAT_${s.alley.id}`);
    assert.ok(g, s.alley.id);
    const box = new THREE.Box3().setFromObject(g);
    assert.ok(box.min.y - s.ground >= SABAT.head - 0.01, `${s.alley.id}: ${(box.min.y - s.ground).toFixed(2)} m headroom`);
    // its ends rest in the two walls
    const ends = [-1, 1].map((k) => { const ax = [s.dir[1], -s.dir[0]]; return [s.mid[0] + ax[0] * k * (s.across / 2 - 0.05), s.mid[1] + ax[1] * k * (s.across / 2 - 0.05)]; });
    for (const e of ends) assert.ok(s.alley.between.some((id) => lineToPoly([e, e], feet.find((f) => f.id === id).R).d < 0.01), `${s.alley.id} rests on a wall`);
  }
});
