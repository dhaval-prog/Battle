// Dessert, Phase 2: the road network. Every lane is there at its given width, the lanes join into one network,
// no lane runs into a building, the market can be walked to from the lanes, and the perimeter path follows the
// site's edge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildTerrain } from '../src/world/dessert/terrain.js';
import { buildRoads, laneSections, clearance } from '../src/world/dessert/roads.js';
import { rectAt, insidePoly } from '../tools/dessert/geom.mjs';

const T = buildTerrain();
const room = clearance(P.SITE.use);
const inside = (x, y) => T.inside(x, y, -0.45);
const S = Object.fromEntries(P.LANES.map((l) => [l.id, P.lanePaths(l).map((p) => laneSections(l, p, { inside, room }))]));
const feet = P.BUILDINGS.map((b) => rectAt(P.placed(b), b.rot, b.w, b.d));

test('all five lanes, the perimeter path and the well path are there', () => {
  for (const id of ['LANE1', 'LANE2', 'LANE3', 'LANE4', 'LANE5', 'PERIM', 'WELLPATH']) {
    assert.ok(S[id]?.length && S[id].every((s) => s.length > 10), id);
  }
  const g = new THREE.Group(), R = buildRoads(g, T);
  const plan = P.LANES.reduce((n, l) => n + l.paths.length, 0) + P.ALLEYS.length; // (and one mesh per alley: CHANGES-3)
  assert.equal(g.children.length, plan);
  for (const m of g.children) assert.ok(m.name.startsWith(m.userData.lane), m.name);
  // each lane rebuilds on its own (editable one at a time)
  R.rebuild('LANE3');
  assert.equal(g.children.length, plan);
});

test('widths are kept', () => {
  for (const l of P.LANES) for (const secs of S[l.id]) for (const s of secs) {
    const w = s.half * 2;
    assert.ok(w >= l.width[0] - 1e-6 && w <= l.width[1] + 1e-6, `${l.id} ${w.toFixed(2)} at ${s.along.toFixed(1)}`);
  }
});

test('no lane runs into a building', () => {
  for (const l of P.LANES) for (const secs of S[l.id]) for (const s of secs) {
    for (const [w, sg] of [[s.l, 1], [s.r, -1]]) for (let f = 0; f <= 1; f += 0.25) {
      const p = [s.x + s.nx * w * sg * f, s.y + s.ny * w * sg * f];
      for (let i = 0; i < feet.length; i++) assert.ok(!insidePoly(p, feet[i]), `${l.id} at ${s.along.toFixed(1)} in ${P.BUILDINGS[i].id}`);
    }
  }
});

test('the lanes join into one network', () => {
  const ids = Object.keys(S), pieces = ids.flatMap((id) => S[id].map((secs, n) => ({ id: `${id}#${n}`, secs })));
  const touch = (a, b) => a.secs.some((p) => b.secs.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= p.half + q.half));
  const seen = new Set([pieces[0].id]), todo = [pieces[0]];
  while (todo.length) { const a = todo.pop(); for (const b of pieces) if (!seen.has(b.id) && touch(a, b)) { seen.add(b.id); todo.push(b); } }
  assert.deepEqual(pieces.map((p) => p.id).filter((id) => !seen.has(id)), []);
});

test('the market and the wells can be walked to from the lanes', () => {
  // A 0.5 m grid over the site: walkable where it is inside the edge and outside every building.
  const step = 0.5, x0 = -32, y0 = -28, nx = 129, ny = 113, free = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny);
  const cell = (x, y) => Math.round((y - y0) / step) * nx + Math.round((x - x0) / step);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = [x0 + i * step, y0 + j * step];
    free[j * nx + i] = T.inside(p[0], p[1]) && !feet.some((f) => insidePoly(p, f)) ? 1 : 0;
  }
  const s0 = S.LANE1[0][Math.floor(S.LANE1[0].length / 2)], todo = [cell(s0.x, s0.y)];
  seen[todo[0]] = 1;
  while (todo.length) {
    const c = todo.pop(), i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, k = b * nx + a;
      if (a >= 0 && b >= 0 && a < nx && b < ny && free[k] && !seen[k]) { seen[k] = 1; todo.push(k); }
    }
  }
  for (const id of Object.keys(S)) for (const secs of S[id]) assert.ok(secs.some((s) => seen[cell(s.x, s.y)]), `${id} reachable`);
  for (const sp of [...P.SPACES.filter((s) => s.id.startsWith('MARKET')), ...P.WELLS]) {
    const [x, y] = P.placed(sp);
    assert.ok(seen[cell(x, y)], `${sp.id} reachable`);
  }
});

test('the perimeter path follows the edge', () => {
  // its centre keeps within a few metres of the edge all along (and inside it)
  for (const s of S.PERIM[0]) {
    const a = Math.atan2(s.y, s.x), toEdge = T.radius(a) - Math.hypot(s.x, s.y);
    assert.ok(toEdge > -0.5 && toEdge < 4.5, `${s.along.toFixed(1)}: ${toEdge.toFixed(2)} m from the edge`);
  }
});
