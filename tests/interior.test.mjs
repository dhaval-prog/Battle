// The kit buildings' insides: the indoor physics (world/interior/physics.js: things fall, come to rest and sleep;
// shot, blasted and shoved; the cap on how many move at once; put back for the next match), what the rooms hold
// (world/interior/dress.js: in the rooms, on the furniture's tops, clear of doors and stairs), the furniture that
// breaks (world/townBreak.js 'furniture', its rules in world/forestRules.js) and the store room's locked door.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPropPhysics, PROP_PHYS } from '../src/world/interior/physics.js';
import { dressKit, PROP_TYPES } from '../src/world/interior/dress.js';
import { FOREST_RULES, forestBlast, shotDamage } from '../src/world/forestRules.js';
import { KIT_LAYOUTS } from '../src/world/kit/layouts.js';

globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: (t, k) => (k === 'canvas' ? {} : typeof k === 'string' ? () => ({ addColorStop() {} }) : undefined), set: () => true }), width: 0, height: 0 }) };
const { buildTown } = await import('../src/world/town.js');
const town = buildTown({ scene: new THREE.Scene(), solids: { add() {} } });

const table = (x, z, y) => (x > 0 && x < 1 && z > 0 && z < 1 && y >= 0.75 ? 0.75 : 0);
const run = (P, n) => { for (let i = 0; i < n; i++) P.step(1 / 60); };

test('interior physics: a tumbling box lands flat and sleeps; a cup rests on a table', () => {
  const P = createPropPhysics({ ground: table, walls: [] });
  const box = P.add({ type: 'box', half: [0.15, 0.1, 0.12], mass: 1, mat: 'paper', pos: [-1, 1.2, 0], q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0.3, 0.4)) });
  const cup = P.add({ type: 'cup', half: [0.04, 0.05, 0.04], mass: 0.25, mat: 'ceramic', breaks: 'ceramic', pos: [0.5, 0.8, 0.5] });
  P.wake(box); P.wake(cup); // (things start at rest: dropped here)
  run(P, 300);
  assert.ok(box.sleep && cup.sleep, 'both asleep');
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(box.q);
  assert.ok(Math.max(Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)) > 0.97, 'on a face');
  assert.ok(box.pos.y < 0.2 && box.pos.y > 0.08, `box on the floor (${box.pos.y})`);
  assert.ok(Math.abs(cup.pos.y - 0.8) < 0.02, `cup on the table (${cup.pos.y})`);
});

test('interior physics: a blast breaks china and throws a chair; a shot shoves; a wall stops; reset puts back', () => {
  const broke = [];
  const P = createPropPhysics({ ground: table, walls: [{ box: [3, 0, -5, 3.3, 3, 5] }], onBreak: (b, why) => broke.push(b.type + ':' + why) });
  const cup = P.add({ type: 'cup', half: [0.04, 0.05, 0.04], mass: 0.25, mat: 'ceramic', breaks: 'ceramic', pos: [0.5, 0.8, 0.5] });
  const chair = P.add({ type: 'chair', half: [0.22, 0.45, 0.22], mass: 5, mat: 'wood', hp: 3, pos: [2, 0.45, 0] });
  const box = P.add({ type: 'box', half: [0.15, 0.1, 0.12], mass: 1, mat: 'paper', pos: [2.4, 0.1, 2] });
  run(P, 120);
  const c0 = chair.pos.clone();
  P.blast(new THREE.Vector3(0.5, 0.8, 0.9));
  run(P, 240);
  assert.ok(cup.gone && broke.includes('cup:blast'), 'cup broke');
  assert.ok(chair.pos.distanceTo(c0) > 0.05 || chair.gone, 'chair moved');
  P.push(new THREE.Vector3(box.pos.x - 0.3, 0, box.pos.z), new THREE.Vector3(5, 0, 0));
  run(P, 300);
  assert.ok(box.pos.x < 3, `the wall stopped the box (${box.pos.x})`);
  const b = P.add({ type: 'box', half: [0.15, 0.1, 0.12], mass: 1, mat: 'paper', pos: [-2, 0.1, -2] });
  run(P, 60);
  const h = P.shot(new THREE.Vector3(-2, 0.1, -5), new THREE.Vector3(0, 0, 1), 10);
  assert.equal(h?.body, b, 'the shot found the box');
  assert.ok(b.v.z > 0.3, 'and shoved it on');
  P.reset();
  assert.ok(!cup.gone && Math.abs(cup.pos.y - 0.8) < 0.01, 'cup back');
  assert.ok(!P.bodies.includes(b) || !b.temp, 'temporary bodies gone');
});

test('interior physics: no more than the cap move at once', () => {
  const P = createPropPhysics({ ground: () => 0, walls: [], lite: true });
  const list = Array.from({ length: 30 }, (_, i) => P.add({ type: 'can', half: [0.033, 0.06, 0.033], mass: 0.35, mat: 'metal', pos: [i * 0.2, 1 + i * 0.01, 0] }));
  for (const b of list) P.wake(b);
  assert.ok(P.awake() <= PROP_PHYS.lite, `${P.awake()} awake`);
});

test('interior dressing: every kit building furnished, everything inside it, on a floor or a top, fittings', () => {
  let total = 0;
  for (const k of town.kits) {
    const L = KIT_LAYOUTS[k.name], d = dressKit(k, L);
    total += d.items.length;
    assert.ok(d.items.length >= 12, `${k.name}: ${d.items.length} things`);
    assert.ok(d.lamps.length >= 3, `${k.name}: lamps`);
    assert.equal(d.fans.length, 1, `${k.name}: a fan`);
    for (const it of d.items) {
      assert.ok(PROP_TYPES[it.type], it.type);
      const [x, y, z] = it.pos;
      assert.ok(it.pos.every(Number.isFinite), `${k.name} ${it.type} NaN`);
      assert.ok(Math.abs(x - k.x) < L.hx && Math.abs(z - k.z) < L.hz, `${k.name} ${it.type} outside (${x - k.x}, ${z - k.z})`);
      if (!it.hung) {
        const tops = [0, ...(L.storeys ?? [L]).flatMap((S) => (S.props ?? []).map((p) => p.h ?? 1))];
        const above = y - it.half[1] - k.y, F = k.out.floors.map((f) => f.F);
        assert.ok(F.some((f) => tops.some((t) => Math.abs(above - f - t) < 0.02)), `${k.name} ${it.type} floating at ${above.toFixed(2)}`);
      }
    }
    // (none in the doorways)
    for (const dr of d.doors) {
      const mx = dr.hinge[0] + dr.along[0] * dr.w / 2, mz = dr.hinge[1] + dr.along[1] * dr.w / 2;
      assert.ok(!d.items.some((it) => !it.hung && Math.hypot(it.pos[0] - mx, it.pos[2] - mz) < 0.5 && Math.abs(it.pos[1] - dr.y) < 1), `${k.name}: a doorway blocked`);
    }
  }
  assert.ok(total > 120, `${total} things in all`);
});

test('interior furniture: breaks by the town rules; the store room in BLDG 2 is locked', () => {
  assert.ok(town.furniture.length >= 30, `${town.furniture.length} pieces`);
  for (const f of town.furniture) {
    assert.ok(FOREST_RULES.furniture[f.kind] > 0, `${f.kind} hp`);
    assert.ok(f.range[1] > f.range[0], `${f.name} ${f.kind}: its vertices`);
    assert.ok(f.solid, 'its collision box');
  }
  assert.ok(town.furniture.some((f) => f.kind === 'flip'), 'overturned tables');
  assert.ok(town.furniture.some((f) => f.name === 'BLDG 2' && f.kind === 'door'), 'the locked door');
  assert.ok(shotDamage({ kind: 'furniture' }, 100) < 100, 'bullets do less');
  const it = { kind: 'furniture', pos: { x: 0, y: 0, z: 0 }, foot: [0.6, 0.4, 0], h: 0.75 };
  assert.ok(forestBlast(it, { x: 0.8, y: 0.5, z: 0 }) >= FOREST_RULES.furniture.table, 'a grenade beside a table breaks it');
  assert.equal(forestBlast(it, { x: 5, y: 0.5, z: 0 }), 0, 'not from across the room');
});

test('interior physics online: what you moved is told once at rest; what another moved is not; their state applies', () => {
  const told = [];
  const P = createPropPhysics({ ground: table, walls: [], onSettle: (b) => told.push(b.id) });
  const a = P.add({ type: 'box', half: [0.15, 0.1, 0.12], mass: 1, mat: 'paper', pos: [-1, 0.1, 0] });
  const b = P.add({ type: 'box', half: [0.15, 0.1, 0.12], mass: 1, mat: 'paper', pos: [-3, 0.1, 0] });
  const cup = P.add({ type: 'cup', half: [0.04, 0.05, 0.04], mass: 0.25, mat: 'ceramic', breaks: 'ceramic', pos: [0.5, 0.8, 0.5] });
  assert.deepEqual([a.id, b.id, cup.id], [0, 1, 2]);
  run(P, 60);
  P.cause(true); P.wake(a); a.v.set(2, 1, 0);
  P.cause(false); P.wake(b); b.v.set(-2, 1, 0);
  run(P, 400);
  assert.deepEqual(told, [0], 'only yours, once');
  const s = P.packState(a);
  assert.equal(s.length, 9); assert.equal(s[0], 0); assert.equal(s[8], 0);
  // (another game's word: the cup broken, the box over there)
  P.netState(2, 0, 0, 0, 0, 0, 0, 1, 3);
  assert.ok(cup.gone);
  P.netState(1, 4, 0.1, 4, 0, 0, 0, 1, 0);
  assert.ok(b.sleep && Math.abs(b.pos.x - 4) < 1e-9 && !b.mine);
  assert.deepEqual(told, [0], 'their word is not told back');
});

test('interior fixtures: the kitchens have sinks (their pipes spray), the booths padding (it bursts)', () => {
  let sinks = 0, booths = 0;
  for (const k of town.kits ?? []) {
    const L = KIT_LAYOUTS[k.name]; if (!L) continue;
    const d = dressKit(k, L, {});
    sinks += d.sinks.length; booths += d.booths.length;
    for (const s of d.sinks) { const [x0, , z0, x1, , z1] = s.box; assert.ok(s.pos[0] >= x0 - 1e-6 && s.pos[0] <= x1 + 1e-6 && s.pos[2] >= z0 - 1e-6 && s.pos[2] <= z1 + 1e-6, 'the sink in its counter'); }
  }
  assert.ok(sinks >= 1, `sinks ${sinks}`);
  assert.ok(booths >= 2, `booths ${booths}`);
});
