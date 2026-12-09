// Dessert, Phase 4: the market, the courtyards and the wells. The Market Square is 12.5 x 11.2 at its place
// with independent stalls (not one building), and its west cluster beside it; you can walk round the stalls
// and up to each counter; the two wells are separate stone rings 1.8 m across with an open, deep shaft,
// reached from the lanes without crossing a building; the courtyards stay open; everything at its place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { MARKET_ITEMS, COURT_ITEMS } from '../src/world/dessert/publicplan.js';
import { buildDessert } from '../src/world/dessert/index.js';
import { design } from '../src/world/dessert/architecture.js';
import { Solids } from '../src/world/solids.js';

const scene = new THREE.Scene();
const V = buildDessert(scene);
V.root.updateMatrixWorld(true);
const S = new Solids();
S.add(V.root);
const get = (name) => V.root.getObjectByName(name);
const SPACE_GROUP = { MARKET: 'MARKET_SQUARE', MARKET_W: 'MARKET_WEST', COURT_C: 'COURT_C', COURT_B05: 'COURT_B05' };
// A body standing at plan (x, y): is it pushed (something solid there)?
const blocked = (x, y) => { const p = new THREE.Vector3(x, 0, -y); S.push(p); return Math.hypot(p.x - x, p.z + y) > 0.01 || S.ground(x, -y, 0.3) > 0.35; };
// Plan point in a space group's frame.
const toLocal = (g, x, y) => { const v = new THREE.Vector3(x, 0, -y).applyMatrix4(g.matrixWorld.clone().invert()); return [v.x, -v.z]; };
const toWorld = (g, u, v) => { const p = new THREE.Vector3(u, 0, -v).applyMatrix4(g.matrixWorld); return [p.x, -p.z]; };

test('the market, the courtyards and the wells are there, each object its own group', () => {
  assert.deepEqual(get('MARKET').children.map((c) => c.name).sort(), ['MARKET_SQUARE', 'MARKET_WEST']);
  assert.deepEqual(get('COURTYARDS').children.map((c) => c.name).sort(), ['COURT_B05', 'COURT_C']);
  assert.deepEqual(get('WELLS').children.map((c) => c.name).sort(), ['WELL01', 'WELL02']);
  for (const [sid, items] of [...Object.entries(MARKET_ITEMS), ...Object.entries(COURT_ITEMS)]) {
    const sg = get(SPACE_GROUP[sid]);
    assert.deepEqual(sg.children.map((c) => c.name).sort(), items.map((o) => o.id).sort(), sid);
  }
  const stalls = get('MARKET_SQUARE').children.filter((g) => g.userData.kind === 'stall');
  assert.ok(stalls.length >= 7, `${stalls.length} stalls`);
  for (const g of stalls) for (const c of ['COUNTER', 'CANOPY', 'GOODS', 'SEAT']) assert.ok(get(`${g.name}_${c}`), `${g.name} ${c}`);
  assert.ok(get('MARKET_WEST').children.filter((g) => g.userData.kind === 'table').length >= 3, 'tables in the west cluster');
  assert.notEqual(get('WELL01'), get('WELL02'));
  for (const id of ['WELL01', 'WELL02']) for (const c of ['WALL', 'RIM', 'SHAFT', 'PAVING']) assert.ok(get(`${id}_${c}`), `${id} ${c}`);
});

test('the Market Square is 12.5 x 11.2 at its place, and every object stands inside its space', () => {
  const m = get('MARKET_SQUARE'), sp = P.SPACES.find((s) => s.id === 'MARKET');
  assert.equal(m.userData.w, 12.5);
  assert.equal(m.userData.d, 11.2);
  for (const [sid, gname] of Object.entries(SPACE_GROUP)) {
    const g = get(gname), at = sid === 'COURT_B05' ? P.placed(P.BUILDINGS.find((b) => b.id === 'B05')) : P.placed(P.SPACES.find((s) => s.id === sid));
    assert.ok(Math.hypot(g.position.x - at[0], -g.position.z - at[1]) < 0.01, `${sid} at its place`);
    const w = g.userData.w / 2 + 0.05, d = g.userData.d / 2 + 0.05;
    for (const item of g.children) {
      if (item.userData.kind === 'track') continue; // (a worn track runs out of its court to the lanes)
      item.traverse((mesh) => {
        if (!mesh.isMesh) return;
        mesh.geometry.computeBoundingBox();
        const b = mesh.geometry.boundingBox;
        for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) {
          const p = new THREE.Vector3(x, 0, z).applyMatrix4(mesh.matrixWorld), [u, v] = toLocal(g, p.x, -p.z);
          assert.ok(Math.abs(u) <= w && Math.abs(v) <= d, `${mesh.name} inside ${sid} (${u.toFixed(2)}, ${v.toFixed(2)})`);
        }
      });
    }
  }
  assert.ok(sp.measured);
});

test('no market or courtyard object stands in a building', () => {
  for (const gname of ['MARKET_SQUARE', 'MARKET_WEST', 'COURT_C']) {
    get(gname).traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.ghost) return;
      const box = new THREE.Box3().setFromObject(mesh);
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) assert.ok(!V.buildings.inFootprint(x, -z, 0), `${mesh.name} clear of the buildings`);
    });
  }
});

test('the stalls leave room to walk: round them, through the square, and up to every counter', () => {
  const step = 0.25, x0 = -9, y0 = -19, nx = Math.ceil(26 / step), ny = Math.ceil(20 / step);
  const free = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny);
  const cell = (x, y) => Math.round((y - y0) / step) * nx + Math.round((x - x0) / step);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * step, y = y0 + j * step; free[j * nx + i] = V.terrain.inside(x, y, 0.6) && !blocked(x, y) ? 1 : 0; }
  const s0 = P.lanePaths(P.LANES.find((l) => l.id === 'LANE1'))[1][3], todo = [cell(...s0)];
  assert.ok(free[todo[0]], 'the lane is clear');
  seen[todo[0]] = 1;
  while (todo.length) {
    const c = todo.pop(), i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj, k = b * nx + a; if (a >= 0 && b >= 0 && a < nx && b < ny && free[k] && !seen[k]) { seen[k] = 1; todo.push(k); } }
  }
  for (const gname of ['MARKET_SQUARE', 'MARKET_WEST']) {
    const g = get(gname), w = g.userData.w, d = g.userData.d;
    let n = 0, open = 0, reached = 0;
    for (let u = -w / 2 + 0.2; u < w / 2 - 0.1; u += step) for (let v = -d / 2 + 0.2; v < d / 2 - 0.1; v += step) {
      const k = cell(...toWorld(g, u, v)); n++;
      if (free[k]) { open++; if (seen[k]) reached++; }
    }
    assert.ok(open / n > 0.7, `${gname}: ${((open / n) * 100).toFixed(0)}% open ground`);
    assert.ok(reached / open > 0.97, `${gname}: ${((reached / open) * 100).toFixed(0)}% of its open ground reached from the lane`);
    // across the square both ways: reached somewhere along each side's middle third
    if (gname === 'MARKET_SQUARE') for (const [u, v, du, dv] of [[-w / 2 + 0.4, 0, 0, 1], [w / 2 - 0.4, 0, 0, 1], [0, -d / 2 + 0.4, 1, 0], [0, d / 2 - 0.4, 1, 0]]) {
      let ok = false;
      for (let t = -w / 6; t <= w / 6; t += step) if (seen[cell(...toWorld(g, u + du * t, v + dv * t))]) ok = true;
      assert.ok(ok, `${gname}: reached along the side at (${u}, ${v})`);
    }
  }
  // the customer's side of every counter
  for (const g of get('MARKET_SQUARE').children.filter((q) => q.userData.kind === 'stall')) {
    const o = MARKET_ITEMS.MARKET.find((q) => q.id === g.name), front = new THREE.Vector3(0, 0, (o.depth ?? 1.4) / 2 + 0.45).applyMatrix4(g.matrixWorld);
    const ok = [[0, 0], [step, 0], [-step, 0], [0, step], [0, -step]].some(([dx, dy]) => seen[cell(front.x + dx, -front.z + dy)]);
    assert.ok(ok, `${g.name}: its counter can be walked up to`);
  }
});

test('the wells: two separate stone rings, 1.8 m across, a raised rim, an open deep shaft', () => {
  for (const w of P.WELLS) {
    const g = get(w.id), [cx, cy] = P.toWorld(w.px);
    assert.ok(Math.hypot(g.position.x - cx, -g.position.z - cy) < 0.01, `${w.id} at its place`);
    assert.equal(w.dia, 1.8);
    const ring = new THREE.Box3().union(new THREE.Box3().setFromObject(get(`${w.id}_WALL`))).union(new THREE.Box3().setFromObject(get(`${w.id}_RIM`)));
    const dx = ring.max.x - ring.min.x, dz = ring.max.z - ring.min.z;
    assert.ok(Math.abs(dx - 1.8) < 0.06 && Math.abs(dz - 1.8) < 0.06, `${w.id} ${dx.toFixed(2)} x ${dz.toFixed(2)} m across`);
    assert.ok(ring.max.y > 0.7 && ring.max.y < 0.95, `${w.id} rim at ${ring.max.y.toFixed(2)} m`);
    assert.ok(g.userData.stones >= 60, `${w.id}: ${g.userData.stones} stones`);
    const shaft = new THREE.Box3().setFromObject(get(`${w.id}_SHAFT`));
    assert.ok(shaft.min.y < -2.5, `${w.id} shaft ${shaft.min.y.toFixed(2)} m deep`);
    // the opening: nothing of the ground or the lanes across it
    const ray = new THREE.Raycaster(), targets = [get('TERRAIN_GROUND'), ...get('ROAD_NETWORK').children];
    for (let r = 0; r <= 0.5; r += 0.25) for (let a = 0; a < 6.28; a += 0.8) {
      ray.set(new THREE.Vector3(cx + Math.cos(a) * r, 5, -(cy + Math.sin(a) * r)), new THREE.Vector3(0, -1, 0));
      assert.equal(ray.intersectObjects(targets, false).length, 0, `${w.id} open at ${r} m`);
    }
    // solid: the wall stops you; you can't drop into the shaft (its unseen lid is at the rim)
    const p = new THREE.Vector3(cx + 0.75, 0, -cy); S.push(p);
    assert.ok(Math.hypot(p.x - cx - 0.75, p.z + cy) > 0.05, `${w.id} wall is solid`);
    assert.ok(Math.abs(S.ground(cx, -cy, 2) - g.userData.top) < 0.02, `${w.id} lid at the rim`);
  }
});

test('both wells are reached from the lanes without crossing a building; the 2 m well path leads to WELL01', () => {
  const step = 0.4, x0 = -32, y0 = -28, nx = Math.ceil(64 / step), ny = Math.ceil(56 / step), seen = new Uint8Array(nx * ny);
  const wells = P.WELLS.map((w) => P.toWorld(w.px));
  const free = (i, j) => { const x = x0 + i * step, y = y0 + j * step; return V.terrain.inside(x, y, 0.6) && !V.buildings.inFootprint(x, y, 0.05) && wells.every(([wx, wy]) => Math.hypot(x - wx, y - wy) > 0.95); };
  const cell = (x, y) => Math.round((y - y0) / step) * nx + Math.round((x - x0) / step);
  const s0 = P.lanePaths(P.LANES[0])[1][2], todo = [cell(...s0)];
  seen[todo[0]] = 1;
  while (todo.length) {
    const c = todo.pop(), i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj, k = b * nx + a; if (a >= 0 && b >= 0 && a < nx && b < ny && !seen[k] && free(a, b)) { seen[k] = 1; todo.push(k); } }
  }
  for (const [k, [wx, wy]] of wells.entries()) {
    let ok = false;
    for (let a = 0; a < 6.28; a += 0.2) if (seen[cell(wx + Math.cos(a) * 1.3, wy + Math.sin(a) * 1.3)]) ok = true;
    assert.ok(ok, `${P.WELLS[k].id} reached`);
  }
  const path = P.LANES.find((l) => l.id === 'WELLPATH');
  assert.deepEqual(path.width, [2.0, 2.0]);
  const [wx, wy] = wells[P.WELLS.findIndex((w) => w.id === 'WELL01')];
  const pts = P.lanePaths(path)[0];
  const near = Math.min(...pts.slice(1).map((q, i) => { const p = pts[i], ex = q[0] - p[0], ey = q[1] - p[1], t = Math.max(0, Math.min(1, ((wx - p[0]) * ex + (wy - p[1]) * ey) / (ex * ex + ey * ey))); return Math.hypot(p[0] + ex * t - wx, p[1] + ey * t - wy); }));
  assert.ok(near < 1.0, `the well path comes within ${near.toFixed(2)} m of WELL01`);
});

test('the courtyards stay open', () => {
  // the Central Courtyard: on the site, and nearly all open ground
  const c = get('COURT_C'), sp = P.SPACES.find((s) => s.id === 'COURT_C');
  assert.deepEqual(P.placed(sp), P.PLACEMENT_FIXES.sheet02.COURT_C.at);
  let n = 0, open = 0, on = 0, walk = 0;
  for (let u = -3.3; u <= 3.3; u += 0.3) for (let v = -3.0; v <= 3.0; v += 0.3) {
    const [x, y] = toWorld(c, u, v); n++;
    if (!blocked(x, y)) open++;
    if (V.terrain.inside(x, y)) on++;
    if (V.terrain.inside(x, y, 0.6)) walk++;
  }
  assert.equal(on, n, 'the whole courtyard is on the site');
  assert.ok(walk / n > 0.95, `${((walk / n) * 100).toFixed(0)}% inside the walkable edge`);
  assert.ok(open / n > 0.95, `${((open / n) * 100).toFixed(0)}% open`);
  // the Courtyard House's court: open, its north door and the passage mouth clear
  const b = P.BUILDINGS.find((q) => q.id === 'B05'), d = design(b), g = get('COURT_B05');
  let m = 0, o = 0;
  for (let u = d.court.x0 + 0.3; u <= d.court.x1 - 0.3; u += 0.2) for (let v = d.court.y0 + 0.3; v <= d.court.y1 - 0.3; v += 0.2) { m++; if (!blocked(...toWorld(g, u, v))) o++; }
  assert.ok(o / m > 0.7, `B05's court ${((o / m) * 100).toFixed(0)}% open`);
  for (const [u, v] of [[0, d.court.y1 - 0.5], [0, d.court.y0 + 0.4], [0, d.passage.y0 + 0.6]]) assert.ok(!blocked(...toWorld(g, u, v)), `B05 clear at (${u}, ${v})`);
});

test('the public spaces are at their places: the market as fitted, the courts as corrected, the wells as drawn', async () => {
  const { PLACEMENT } = await import('../src/world/dessert/placement.js');
  for (const id of ['MARKET', 'MARKET_W']) assert.deepEqual(P.placed(P.SPACES.find((s) => s.id === id)), PLACEMENT.sheet02[id], id);
  assert.deepEqual(Object.entries(P.PLACEMENT_FIXES.sheet02).filter(([, f]) => f.phase === 4).map(([id]) => id).sort(), ['COURT_B05', 'COURT_C'], 'phase 4 corrected only the courts');
  assert.deepEqual(P.placed(P.SPACES.find((s) => s.id === 'COURT_B05')), P.placed(P.BUILDINGS.find((b) => b.id === 'B05')), 'the court of BLDG 05 is in the house');
  for (const w of P.WELLS) { const g = get(w.id), [x, y] = P.toWorld(w.px); assert.ok(Math.hypot(g.position.x - x, -g.position.z - y) < 0.01, w.id); }
});
