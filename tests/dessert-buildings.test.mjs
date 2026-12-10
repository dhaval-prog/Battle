// Dessert, Phase 3: the buildings. Every labelled and unlabelled building is built, as its own object with its
// parts (walls, roof, parapets, doors, windows) as separate components, at its place and turn, on its footprint
// at its size; no two alike; B03 the tallest; solid (you stand on the roofs, walls stop you); every building has
// a door you can walk to from the lanes; the courtyard house's court is open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildBuildings, buildBuilding } from '../src/world/dessert/buildings.js';
import { design } from '../src/world/dessert/architecture.js';
import { buildTerrain } from '../src/world/dessert/terrain.js';
import { Solids } from '../src/world/solids.js';

const root = new THREE.Group();
const BG = new THREE.Group(); BG.name = 'BUILDINGS'; root.add(BG);
for (const n of ['LABELLED_BUILDINGS', 'UNLABELLED_BUILDINGS']) { const g = new THREE.Group(); g.name = n; BG.add(g); }
const B = buildBuildings(BG);
root.updateMatrixWorld(true);

test('every building is built, as its own object in the right group', () => {
  const lab = BG.getObjectByName('LABELLED_BUILDINGS').children.map((g) => g.name), unl = BG.getObjectByName('UNLABELLED_BUILDINGS').children.map((g) => g.name);
  assert.deepEqual([...lab, ...unl].sort(), P.BUILDINGS.map((b) => b.id).sort());
  assert.equal(lab.length, 16);
  assert.equal(unl.length, 26);
  assert.ok(lab.includes('B16A') && lab.includes('B16B'), 'both BLDG 16s');
  assert.notEqual(B.groups.B16A, B.groups.B16B);
});

test('walls, roofs, parapets, doors and windows are separate components', () => {
  for (const b of P.BUILDINGS) {
    const comps = B.groups[b.id].children.map((c) => c.userData.component);
    assert.ok(comps.includes('WALLS'), `${b.id} walls`);
    // (a roof over every block with a room inside its walls)
    const rooms = design(b).blocks.some((q) => !q.open && q.x1 - q.x0 > 2 * q.T + 0.1 && q.y1 - q.y0 > 2 * q.T + 0.1);
    assert.ok(comps.includes('ROOF') || !rooms, `${b.id} roof`);
    assert.ok(comps.includes('DOORS') || design(b).openings.some((o) => o.open), `${b.id} doors`);
    if (design(b).blocks.some((q) => q.parapet > 0 || q.crenel)) assert.ok(comps.includes('PARAPET'), `${b.id} parapet`);
    for (const c of B.groups[b.id].children) assert.equal(c.name, `${b.id}_${c.userData.component}`);
  }
});

test('each stands on its footprint at its size, at its place and turn', () => {
  for (const b of P.BUILDINGS) {
    const g = buildBuilding(b, { weather: false });
    const [cx, cy] = P.placed(b);
    assert.ok(Math.abs(g.position.x - cx) < 1e-9 && Math.abs(g.position.z + cy) < 1e-9, `${b.id} place`);
    assert.ok(Math.abs(g.rotation.y - (b.rot * Math.PI) / 180) < 1e-9, `${b.id} turn`);
    // the solid parts at the ground, in the building's own frame
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    g.traverse((m) => {
      if (!m.isMesh || m.userData.ghost) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.3) { x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)); }
    });
    const tol = 0.02;
    assert.ok(Math.abs(x0 + b.w / 2) < tol && Math.abs(x1 - b.w / 2) < tol, `${b.id} width ${(x1 - x0).toFixed(3)} (${b.w})`);
    assert.ok(Math.abs(z0 + b.d / 2) < tol && Math.abs(z1 - b.d / 2) < tol, `${b.id} depth ${(z1 - z0).toFixed(3)} (${b.d})`);
  }
});

test('the ground blocks tile each footprint without overlapping', () => {
  for (const b of P.BUILDINGS) {
    const d = design(b), ground = d.blocks.filter((q) => !q.zb && !d.inner?.includes(d.blocks.indexOf(q)));
    for (const q of ground) assert.ok(q.x0 >= -b.w / 2 - 1e-6 && q.x1 <= b.w / 2 + 1e-6 && q.y0 >= -b.d / 2 - 1e-6 && q.y1 <= b.d / 2 + 1e-6, `${b.id} ${q.id} inside`);
    for (let i = 0; i < ground.length; i++) for (let j = i + 1; j < ground.length; j++) {
      const a = ground[i], c = ground[j];
      const ox = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0), oy = Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0);
      assert.ok(ox < 1e-6 || oy < 1e-6, `${b.id}: ${a.id} overlaps ${c.id}`);
    }
  }
});

test('heights: each as tall as given, B03 the tallest, and no two buildings alike', () => {
  const tops = {}, sigs = new Set();
  for (const b of P.BUILDINGS) {
    const d = design(b);
    assert.ok(d.blocks.some((q) => Math.abs(q.h - b.h) < 1e-6), `${b.id} has a block ${b.h} m high`);
    const box = new THREE.Box3().setFromObject(B.groups[b.id]);
    tops[b.id] = box.max.y;
    assert.ok(box.max.y >= b.h - 0.05 && box.max.y < b.h + 3.2, `${b.id} top ${box.max.y.toFixed(2)}`);
    let tris = 0, sum = 0; B.groups[b.id].traverse((m) => { if (m.isMesh) { const p = m.geometry.attributes.position; tris += p.count / 3; for (let i = 0; i < p.count; i += 7) sum += p.getX(i) * 1.7 + p.getY(i) + p.getZ(i) * 0.6; } });
    sigs.add(`${tris}:${d.blocks.length}:${d.openings.length}:${sum.toFixed(2)}`);
  }
  assert.ok(Object.entries(tops).every(([id, t]) => id === 'B03' || t < tops.B03 - 1), 'B03 is visibly taller than every other building');
  assert.equal(sigs.size, P.BUILDINGS.length, 'every building is its own design');
});

test('solid: you stand on the roofs and walls stop you', () => {
  const S = new Solids();
  S.add(root);
  for (const id of ['B09', 'B15', 'U25']) {
    const b = P.BUILDINGS.find((q) => q.id === id), [cx, cy] = P.placed(b);
    const top = S.ground(cx, -cy, 30);
    assert.ok(Math.abs(top - b.h) < 0.05, `${id} roof at ${top.toFixed(2)} (${b.h})`);
  }
  // a body walked into the middle of a wall's face is pushed back out
  const b = P.BUILDINGS.find((q) => q.id === 'B14'), [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180;
  const inX = cx + Math.sin(a) * (b.d / 2 - 0.1), inY = cy - Math.cos(a) * (b.d / 2 - 0.1); // just inside its south wall
  const pos = new THREE.Vector3(inX, 0, -inY);
  S.push(pos);
  const moved = Math.hypot(pos.x - inX, pos.z + inY);
  assert.ok(moved > 0.05, `pushed ${moved.toFixed(2)} m`);
});

test('the courtyard house has an open court, reached by its passage', () => {
  const b = P.BUILDINGS.find((q) => q.id === 'B05'), d = design(b), [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180;
  const S = new Solids(); S.add(B.groups.B05);
  const at = (x, y) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)];
  for (const [x, y] of [[(d.court.x0 + d.court.x1) / 2, (d.court.y0 + d.court.y1) / 2], [(d.passage.x0 + d.passage.x1) / 2, (d.passage.y0 + d.passage.y1) / 2]]) {
    const [wx, wy] = at(x, y);
    assert.ok(S.ground(wx, -wy, 30) < 0.01, 'open to the sky');
  }
});

test('every building has a door you can walk to from the lanes', () => {
  const T = buildTerrain();
  const step = 0.4, x0 = -32, y0 = -28, nx = Math.ceil(64 / step), ny = Math.ceil(56 / step), free = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny);
  const cell = (x, y) => Math.round((y - y0) / step) * nx + Math.round((x - x0) / step);
  // where you can stand: inside the edge, not in a building's rooms or walls (a court, a passage or a walled
  // yard is open ground, its gateways open)
  const local = P.BUILDINGS.map((b) => { const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180; return { b, d: design(b), cx, cy, c: Math.cos(a), s: Math.sin(a) }; });
  const blocked = (x, y) => local.some(({ b, d, cx, cy, c, s }) => {
    const dx = x - cx, dy = y - cy, u = dx * c + dy * s, v = -dx * s + dy * c;
    if (Math.abs(u) > b.w / 2 + 0.1 || Math.abs(v) > b.d / 2 + 0.1) return false;
    return d.blocks.some((q, qi) => {
      if (q.zb || u < q.x0 - 0.05 || u > q.x1 + 0.05 || v < q.y0 - 0.05 || v > q.y1 + 0.05) return false;
      if (!q.open) return true;
      const near = { W: u - q.x0 < q.T + 0.05, E: q.x1 - u < q.T + 0.05, S: v - q.y0 < q.T + 0.05, N: q.y1 - v < q.T + 0.05 };
      return Object.entries(near).some(([side, on]) => on && !d.openings.some((o) => o.b === qi && o.side === side && o.open && Math.abs((side === 'S' || side === 'N' ? u : v) - o.at) < o.w / 2 - 0.1));
    });
  });
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, y = y0 + j * step; free[j * nx + i] = T.inside(x, y) && !blocked(x, y) ? 1 : 0; }
  const s = P.lanePaths(P.LANES[0])[1][2], todo = [cell(s[0], s[1])];
  seen[todo[0]] = 1;
  while (todo.length) {
    const c = todo.pop(), i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (j + dj) * nx + i + di; if (i + di >= 0 && j + dj >= 0 && i + di < nx && j + dj < ny && free[k] && !seen[k]) { seen[k] = 1; todo.push(k); } }
  }
  for (const b of P.BUILDINGS) {
    const d = design(b), [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180;
    const doors = d.openings.filter((o) => (o.kind === 'door' || o.kind === 'gate') && o.z0 === 0);
    assert.ok(doors.length, `${b.id} has a door`);
    const reach = doors.some((o) => {
      const bl = d.blocks[o.b], n = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] }[o.side];
      const lx = o.side === 'S' || o.side === 'N' ? o.at : o.side === 'W' ? bl.x0 : bl.x1, ly = o.side === 'W' || o.side === 'E' ? o.at : o.side === 'S' ? bl.y0 : bl.y1;
      for (const out of [0.5, 0.8, 1.1, 1.5]) {
        const x = lx + n[0] * out, y = ly + n[1] * out, wx = cx + x * Math.cos(a) - y * Math.sin(a), wy = cy + x * Math.sin(a) + y * Math.cos(a);
        for (const [ox, oy] of [[0, 0], [step, 0], [-step, 0], [0, step], [0, -step]]) if (seen[cell(wx + ox, wy + oy)]) return true;
      }
      return false;
    });
    assert.ok(reach, `${b.id}: a door you can walk to`);
  }
});
