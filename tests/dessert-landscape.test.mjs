// Dessert, Phase 5: the landscape. Every tree, plant, pole, wire span and object is its own group; trees have
// their own trunk, branches or fronds and canopy; poles their cross-arm, insulators and wires; everything is
// where the reference draws it (moved, with the reason recorded, only where that spot was taken); nothing
// stands on a lane, in a building or in front of a door; the planting stays sparse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { VEGETATION, DECOR, PERIMETER, TREE_DESIGN } from '../src/world/dessert/landscapeplan.js';
import { buildDessert } from '../src/world/dessert/index.js';
import { design } from '../src/world/dessert/architecture.js';
import { Solids } from '../src/world/solids.js';

const scene = new THREE.Scene();
const V = buildDessert(scene);
V.root.updateMatrixWorld(true);
const S = new Solids();
S.add(V.root);
const get = (name) => V.root.getObjectByName(name);
const blocked = (x, y) => { const p = new THREE.Vector3(x, V.terrain.heightAt(x, y), -y); const q = p.clone(); S.push(q); return Math.hypot(q.x - p.x, q.z - p.z) > 0.01; };
const planOf = (g) => [g.position.x, -g.position.z];

// distance from a plan point to the nearest building footprint (negative inside), to a lane's edge, to a door
const rects = P.BUILDINGS.map((b) => { const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180; return { cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2 }; });
const toBuilding = (x, y) => Math.min(...rects.map((r) => { const dx = x - r.cx, dy = y - r.cy, u = Math.abs(dx * r.c + dy * r.s) - r.hw, v = Math.abs(-dx * r.s + dy * r.c) - r.hd; return u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v); }));
const seg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
const toLane = (x, y) => Math.min(...P.LANES.flatMap((l) => P.lanePaths(l).flatMap((pts) => pts.slice(1).map((q, i) => seg(x, y, pts[i], q) - Math.max(...l.width) / 2))));
const doors = P.BUILDINGS.flatMap((b) => {
  const d = design(b), [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180;
  return d.openings.filter((o) => (o.kind === 'door' || o.kind === 'gate') && o.z0 === 0).map((o) => {
    const bl = d.blocks[o.b], n = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] }[o.side];
    const lx = (o.side === 'S' || o.side === 'N' ? o.at : o.side === 'W' ? bl.x0 : bl.x1) + n[0] * 0.8, ly = (o.side === 'W' || o.side === 'E' ? o.at : o.side === 'S' ? bl.y0 : bl.y1) + n[1] * 0.8;
    return [cx + lx * Math.cos(a) - ly * Math.sin(a), cy + lx * Math.sin(a) + ly * Math.cos(a)];
  });
});
const toDoor = (x, y) => Math.min(...doors.map(([u, v]) => Math.hypot(x - u, y - v)));

test('every tree, plant, edge detail, pole, wire span and object is its own group, in its own place in the scene', () => {
  assert.deepEqual(get('LANDSCAPING').children.map((c) => c.name).sort(), ['PERIMETER', 'TREES', 'VEGETATION']);
  assert.deepEqual(get('TREES').children.map((c) => c.name).sort(), P.TREES.map((t) => t.id).sort());
  // (phase 7: with one batch each, the plants' and the edge details' meshes drawn together: dessert-optimise.test)
  assert.deepEqual(get('VEGETATION').children.map((c) => c.name).sort(), [...VEGETATION.map((o) => o.id), 'VEGETATION_BATCH'].sort());
  assert.deepEqual(get('PERIMETER').children.map((c) => c.name).sort(), [...PERIMETER.map((o) => o.id), 'PERIMETER_BATCH'].sort());
  assert.deepEqual(get('ELECTRICAL_INFRASTRUCTURE').children.map((c) => c.name).sort(), [...P.POLES.map((p) => p.id), 'WIRES'].sort());
  assert.deepEqual(get('WIRES').children.map((c) => c.name).sort(), P.WIRES.map(([a, b]) => `WIRE_${a}_${b}`).sort());
  const objects = [...P.OBJECTS.filter((o) => /wall|crates|barrel/.test(o.kind)).map((o) => o.id), ...DECOR.map((o) => o.id)];
  assert.deepEqual(get('ENVIRONMENTAL_OBJECTS').children.map((c) => c.name).sort(), objects.sort());
});

test('each tree has its own trunk, branches or fronds and canopy, and casts a shadow; each pole its cross-arm, insulators and wires', () => {
  for (const t of P.TREES) {
    const comps = get(t.id).children.map((c) => c.name.slice(t.id.length + 1));
    const want = t.kind === 'palm' ? ['TRUNK', 'CROWN', 'FRONDS', 'DEAD_FRONDS', 'DATES', 'GROUND'] : ['TRUNK', 'BRANCHES', 'CANOPY', 'GROUND'];
    for (const c of want) assert.ok(comps.includes(c), `${t.id} ${c}`);
    const trunk = get(`${t.id}_TRUNK`).children[0];
    assert.ok(trunk.castShadow && !trunk.userData.ghost, `${t.id}: the trunk is solid and casts a shadow`);
    for (const c of t.kind === 'palm' ? ['FRONDS'] : ['CANOPY', 'BRANCHES']) for (const m of get(`${t.id}_${c}`).children) assert.ok(m.castShadow && m.userData.ghost, `${t.id} ${c}: seen, shadowed, not solid`);
    // its height is the masterplan's (to the top of its crown, within 15%)
    const box = new THREE.Box3().setFromObject(get(t.id)), h = box.max.y - get(t.id).position.y;
    assert.ok(Math.abs(h - t.h) / t.h < 0.15, `${t.id}: ${h.toFixed(1)} m tall, planned ${t.h}`);
    // and it stands on the ground: its trunk goes into it
    const tb = new THREE.Box3().setFromObject(get(`${t.id}_TRUNK`));
    assert.ok(tb.min.y < get(t.id).position.y, `${t.id} trunk reaches into the ground`);
  }
  const palms = P.TREES.filter((t) => t.kind === 'palm').length, leafy = P.TREES.filter((t) => t.kind === 'leafy').length;
  assert.ok(palms >= 5 && leafy >= 4, 'palms and broad leafy trees');
  for (const p of P.POLES) {
    for (const c of ['POLE', 'CROSSARM', 'INSULATORS']) assert.ok(get(`${p.id}_${c}`), `${p.id} ${c}`);
    const box = new THREE.Box3().setFromObject(get(`${p.id}_POLE`));
    assert.ok(Math.abs(box.max.y - get(p.id).position.y - p.h) < 0.1, `${p.id} is ${p.h} m`);
    assert.ok(!get(`${p.id}_POLE`).children[0].userData.ghost, `${p.id} is solid`);
  }
  for (const [a, b] of P.WIRES) {
    const runs = V.landscape.wires[`${a}-${b}`];
    assert.equal(runs.length, 3, 'three wires a span');
    for (const r of runs) {
      const ends = (r[0][2] + r.at(-1)[2]) / 2, mid = r[Math.floor(r.length / 2)][2], L = Math.hypot(r.at(-1)[0] - r[0][0], r.at(-1)[1] - r[0][1]);
      assert.ok(ends - mid > 0.01 * L && ends - mid < 0.05 * L, `${a}-${b}: sags ${(ends - mid).toFixed(2)} m over ${L.toFixed(1)} m`);
      assert.ok(Math.min(...r.map((q) => q[2])) > 9, 'the wires run high, over the roofs');
    }
    // the three run side by side, not crossing
    const d0 = runs.map((r) => Math.hypot(r[0][0] - runs[0][0][0], r[0][1] - runs[0][0][1])), d1 = runs.map((r) => Math.hypot(r.at(-1)[0] - runs[0].at(-1)[0], r.at(-1)[1] - runs[0].at(-1)[1]));
    assert.ok(d0[1] < d0[2] && d1[1] < d1[2], `${a}-${b}: wires in order`);
  }
});

test('trees, poles and objects are where the plan draws them, or moved to the nearest clear place with the reason recorded', () => {
  for (const o of [...P.TREES, ...P.POLES, ...P.OBJECTS.filter((q) => /wall|crates|barrel/.test(q.kind))]) {
    const [x, y] = planOf(get(o.id)), fix = P.PLACEMENT_FIXES.sheet02[o.id];
    assert.deepEqual([+x.toFixed(2), +y.toFixed(2)], P.placed(o), o.id);
    if (!fix) { assert.deepEqual(P.placed(o), P.toWorld(o.px), `${o.id} as drawn`); continue; }
    assert.equal(fix.phase, 5, o.id);
    assert.ok(fix.why, `${o.id}: why it moved`);
    assert.deepEqual(fix.was, P.toWorld(o.px), `${o.id}: was where it is drawn`);
    const moved = Math.hypot(fix.at[0] - fix.was[0], fix.at[1] - fix.was[1]);
    assert.ok(moved < (o.id === 'T08' ? 4.2 : 5.2), `${o.id} moved ${moved.toFixed(2)} m`);
  }
  // the court's tree stands in the Central Courtyard, about where the courtyard's centre is drawn relative to it
  const [cx, cy] = P.placed(P.SPACES.find((s) => s.id === 'COURT_C')), [tx, ty] = P.placed(P.TREES.find((t) => t.id === 'T08'));
  assert.ok(Math.hypot(tx - cx, ty - cy) < 0.5, 'T08 in the courtyard');
  for (const o of [...VEGETATION, ...DECOR]) {
    const raw = P.toWorld(o.px), moved = Math.hypot(o.at[0] - raw[0], o.at[1] - raw[1]);
    assert.ok(Math.abs(moved - (o.moved ?? 0)) < 0.06, `${o.id}: moved ${moved.toFixed(2)} (recorded ${o.moved ?? 0})`);
    assert.ok(moved < 5.2, `${o.id} stays near its drawn place`);
  }
});

test('nothing stands in a building, on a lane, in a doorway or off the edge', () => {
  const need = { palm: 0.8, leafy: 1.0 };
  for (const t of P.TREES) {
    const [x, y] = P.placed(t);
    assert.ok(toBuilding(x, y) >= need[t.kind] - 0.01, `${t.id} trunk ${toBuilding(x, y).toFixed(2)} m off buildings`);
    assert.ok(toLane(x, y) >= 0.49, `${t.id} off the lanes`);
    assert.ok(toDoor(x, y) >= 1.59, `${t.id} clear of doorways`);
    assert.ok(V.terrain.inside(x, y, 0.9), `${t.id} on the site`);
  }
  for (const p of P.POLES) {
    const [x, y] = P.placed(p);
    assert.ok(toBuilding(x, y) >= 0.59 && toLane(x, y) >= 0.39 && V.terrain.inside(x, y, 0.5) && toDoor(x, y) >= 1.59, `${p.id} clear`);
  }
  for (const w of P.OBJECTS.filter((o) => o.kind === 'low wall')) {
    const [x, y] = P.placed(w), a = (P.placedRot(w) * Math.PI) / 180;
    for (let t = -1; t <= 1; t += 0.125) {
      const u = x + Math.cos(a) * (w.w / 2) * t, v = y + Math.sin(a) * (w.w / 2) * t;
      assert.ok(toBuilding(u, v) >= 0.24 && toLane(u, v) >= 0.29 && V.terrain.inside(u, v, 0.35) && toDoor(u, v) >= 0.99, `${w.id} clear along its length (${t})`);
    }
  }
  for (const o of [...VEGETATION, ...DECOR]) {
    const [x, y] = o.at;
    assert.ok(toBuilding(x, y) > 0.3, `${o.id} out of the buildings`);
    assert.ok(toLane(x, y) > 0.1, `${o.id} off the lanes`);
    assert.ok(toDoor(x, y) > 1.3, `${o.id} clear of doorways`);
    assert.ok(V.terrain.inside(x, y, 0.5) && !V.publicSpaces.blocks(x, y, 0.3), `${o.id} on open ground`);
  }
  // and nothing solid of this phase is on a lane: walk every lane's centre line
  for (const l of P.LANES) for (const pts of P.lanePaths(l)) for (let i = 1; i < pts.length; i++) for (let t = 0; t < 1; t += 0.1) {
    const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
    assert.ok(!V.landscape.blocks(x, y, 0.3), `${l.id} clear at ${x.toFixed(1)},${y.toFixed(1)}`);
  }
  for (const o of PERIMETER) assert.ok(!V.terrain.inside(o.at[0], o.at[1], 2.6) && toBuilding(...o.at) > 0.7 && toLane(...o.at) > 0.19, `${o.id}: on the edge, clear`);
});

test('trunks, poles and walls stop you; leaves, plants and wires do not', () => {
  for (const id of ['T01', 'T06', 'P03', 'W02']) { const [x, y] = P.placed(P.TREES.find((t) => t.id === id) ?? P.POLES.find((p) => p.id === id) ?? P.OBJECTS.find((o) => o.id === id)); assert.ok(blocked(x, y), `${id} is solid`); }
  // under a leafy tree's canopy, off its trunk: open
  for (const t of P.TREES.filter((q) => q.kind === 'leafy')) {
    const [x, y] = P.placed(t); let open = 0, n = 0;
    for (let a = 0; a < 6.28; a += 0.5) { n++; if (!blocked(x + Math.cos(a) * 1.4, y + Math.sin(a) * 1.4)) open++; }
    assert.ok(open / n > 0.6, `${t.id}: under its canopy ${open}/${n} open`);
  }
  for (const o of VEGETATION) assert.ok(!blocked(...o.at), `${o.id} (a plant) is walked through`);
  for (const id of Object.keys(V.landscape.groups).filter((k) => k.startsWith('WIRE_'))) V.landscape.groups[id].traverse((m) => m.isMesh && assert.ok(m.userData.ghost, id));
});

test('the planting stays sparse: a desert village, not a garden', () => {
  // canopies and plants cover only a small share of the site
  const area = (r) => Math.PI * r * r;
  const canopy = P.TREES.reduce((s, t) => s + (t.kind === 'leafy' ? area(t.h * 0.5 * TREE_DESIGN.leafy.crown) : area(3)), 0);
  const plants = VEGETATION.length * area(0.6) + PERIMETER.filter((o) => o.kind === 'edgeplants').length * area(0.4);
  const site = P.SCALES[P.SITE.use].w * P.SCALES[P.SITE.use].d;
  assert.ok((canopy + plants) / site < 0.12, `${(((canopy + plants) / site) * 100).toFixed(1)}% of the site under green`);
  assert.ok(VEGETATION.length <= 30, `${VEGETATION.length} plants`);
  // each kind the brief names is there
  for (const k of ['agave', 'shrub', 'bush', 'tufts']) assert.ok(VEGETATION.some((o) => o.kind === k), k);
  for (const k of ['rocks', 'edgeplants', 'erosion']) assert.ok(PERIMETER.some((o) => o.kind === k), k);
  for (const k of ['bench', 'jars', 'crates', 'barrels', 'bucket', 'stones']) assert.ok(DECOR.some((o) => o.kind === k), k);
  // the edge details go all the way round: no stretch of more than about 18 m without one (the gaps are where
  // a building or a lane comes to the edge)
  const ang = PERIMETER.map((o) => Math.atan2(o.at[1], o.at[0])).sort((a, b) => a - b);
  const gaps = ang.map((a, i) => (i ? a - ang[i - 1] : a + 2 * Math.PI - ang.at(-1)));
  assert.ok(Math.max(...gaps) * 28 < 18, `largest gap round the edge ${(Math.max(...gaps) * 28).toFixed(1)} m`);
});

test('a tree, a pole or an object can be rebuilt on its own', () => {
  const before = get('T04').children.map((c) => c.name).sort();
  const g = V.landscape.rebuild('T04');
  assert.equal(get('T04'), g);
  assert.deepEqual(g.children.map((c) => c.name).sort(), before);
  V.landscape.rebuild('P01');
  assert.equal(get('ELECTRICAL_INFRASTRUCTURE').children.filter((c) => c.name === 'P01').length, 1);
  assert.equal(get('WIRES').children.length, P.WIRES.length);
  for (const id of ['W01', 'E01', 'V01', 'PE01']) assert.equal(V.landscape.rebuild(id).name, id);
});
