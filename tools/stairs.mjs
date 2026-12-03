// Finds where to put stairs on each ruined house so its upper floor or roof can be reached on
// foot, and entry steps for houses standing on a plinth too high to step onto.
// Usage: node tools/stairs.mjs   (after tools/map.mjs; reads public/models/ruins-col.glb)
// Writes src/world/stairs.json: per house, a list of straight flights in the house's own frame
// (metres, origin = middle of its base): { x, z (bottom of the flight, centre), dir (0 +X,
// 1 +Z, 2 -X, 3 -Z: the way it climbs), y0, rise, run, steps, width }.
//
// How: a 0.2 m grid of everything you can stand on (upward faces with 1.8 m of headroom); what
// can be reached on foot from the field (steps up to 0.45 m, no walking through walls); then,
// for each floor above that can't be reached, every straight flight that would end right beside
// it, keeping only flights with nothing in their way (each step and 2 m above it clear); the
// shortest outside flight wins. Repeated until nothing more can be joined up.
import { readFileSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const CELL = 0.2, STEP = 0.45, HEAD = 1.8;
const DROP = 1.3; // you can step off an edge and drop this far (no fall damage below 3.5 m)
const RISE = 0.17, RUN = 0.28, WIDTH = 1.0; // a comfortable stair
const MAX_RISE = 4.6; // one flight goes no higher than this
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read('public/models/ruins-col.glb');

function houseGeometry(node) {
  const m = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  const prim = node.getMesh().listPrimitives()[0];
  const pa = prim.getAttribute('POSITION'), n = pa.getCount(), arr = new Float32Array(n * 3), e = [], v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { pa.getElement(i, e); v.fromArray(e).applyMatrix4(m).toArray(arr, i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  g.setIndex(Array.from(prim.getIndices().getArray()));
  g.computeBoundingBox();
  return g;
}

// A flight as boxes (one per step, solid down to its bottom), in the house frame.
function flightBoxes(f) {
  const [dx, dz] = DIRS[f.dir], boxes = [];
  for (let i = 0; i < f.steps; i++) {
    const a = (i + 0.5) * f.run, top = f.y0 + (i + 1) * f.rise;
    const cx = f.x + dx * a, cz = f.z + dz * a;
    const hx = dx ? f.run / 2 : f.width / 2, hz = dz ? f.run / 2 : f.width / 2;
    boxes.push(new THREE.Box3(new THREE.Vector3(cx - hx, f.y0 - 0.05, cz - hz), new THREE.Vector3(cx + hx, top, cz + hz)));
  }
  return boxes;
}

const out = {};
const report = [];
for (const node of doc.getRoot().listScenes()[0].listChildren()) {
  const name = node.getName();
  const geo = houseGeometry(node);
  const bvh = new MeshBVH(geo);
  const bb = geo.boundingBox;
  const flights = [];
  const x0 = bb.min.x - 7, z0 = bb.min.z - 7;
  const nx = Math.ceil((bb.max.x - bb.min.x + 14) / CELL), nz = Math.ceil((bb.max.z - bb.min.z + 14) / CELL);
  const ray = new THREE.Ray(), DOWN = new THREE.Vector3(0, -1, 0);
  const extra = []; // flights added so far, as boxes

  // Standable heights per cell.
  function grid() {
    const cells = new Array(nx * nz);
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
      const x = x0 + (ix + 0.5) * CELL, z = z0 + (iz + 0.5) * CELL;
      ray.set(new THREE.Vector3(x, bb.max.y + 2, z), DOWN);
      const hits = bvh.raycast(ray, THREE.DoubleSide).map((h) => ({ y: h.point.y, up: Math.abs(h.face.normal.y) > 0.7 }));
      for (const b of extra) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) hits.push({ y: b.max.y, up: true });
      const tops = [0, ...hits.filter((h) => h.up && h.y > 0.02).map((h) => h.y)].sort((a, b) => a - b);
      const solid = hits.map((h) => h.y).concat(extra.filter((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z).map((b) => b.max.y));
      const stand = [];
      for (const y of tops) {
        const above = solid.filter((q) => q > y + 0.05);
        if (!above.length || Math.min(...above) - y >= HEAD) stand.push(+y.toFixed(3));
      }
      cells[ix * nz + iz] = [...new Set(stand)];
    }
    return cells;
  }
  // Nothing solid between two neighbouring cells at body height.
  const _a = new THREE.Vector3(), _d = new THREE.Vector3();
  function open(ax, az, bx, bz, y) {
    for (const h of [0.6, 1.1, 1.6]) {
      _a.set(x0 + (ax + 0.5) * CELL, y + h, z0 + (az + 0.5) * CELL);
      _d.set((bx - ax) * CELL, 0, (bz - az) * CELL);
      const len = _d.length();
      ray.set(_a, _d.normalize());
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, len + 0.3);
      if (hit && Math.abs(hit.face.normal.y) < 0.7) return false;
    }
    return true;
  }
  function reach(cells, links = null) {
    const seen = new Map(), q = [];
    for (let ix = 0; ix < nx; ix++) for (const iz of [0, nz - 1]) { seen.set(`${ix},${iz},0`, true); q.push([ix, iz, 0]); }
    while (q.length) {
      const [ix, iz, y] = q.pop();
      const ln = links?.get(`${ix},${iz},${y}`);
      if (ln && !seen.has(ln.join(','))) { seen.set(ln.join(','), true); q.push(ln); }
      for (const [dx, dz] of DIRS) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        for (const y2 of cells[jx * nz + jz]) {
          if (y2 - y > STEP || y - y2 > DROP) continue; // up a step, or down a small drop
          const k = `${jx},${jz},${y2}`;
          if (seen.has(k) || !open(ix, iz, jx, jz, Math.max(y, y2))) continue;
          seen.set(k, true);
          q.push([jx, jz, y2]);
        }
      }
    }
    return seen;
  }
  const clear = (f) => flightBoxes(f).every((b) => {
    const probe = new THREE.Box3(new THREE.Vector3(b.min.x + 0.05, b.max.y + 0.05, b.min.z + 0.05), new THREE.Vector3(b.max.x - 0.05, b.max.y + 2.0, b.max.z - 0.05));
    const body = new THREE.Box3(new THREE.Vector3(b.min.x + 0.05, Math.max(0.02, b.min.y), b.min.z + 0.05), new THREE.Vector3(b.max.x - 0.05, b.max.y - 0.02, b.max.z - 0.05));
    return !bvh.intersectsBox(probe, new THREE.Matrix4()) && !bvh.intersectsBox(body, new THREE.Matrix4()) && !extra.some((e) => e.intersectsBox(probe));
  });

  for (let round = 0; round < 3; round++) {
    const cells = grid();
    const seen = reach(cells);
    const reached = (ix, iz, y) => seen.has(`${ix},${iz},${y}`);
    const maxReached = Math.max(...[...seen.keys()].map((k) => +k.split(',')[2]));
    // What to join up: floors above the highest one reached (or a plinth if the house can't be
    // entered), biggest first.
    const want = [];
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) for (const y of cells[ix * nz + iz]) {
      if (reached(ix, iz, y) || y < 0.3) continue;
      if (maxReached < 0.3 ? y < 1.6 : y > maxReached + 1.5 && y - maxReached < MAX_RISE) want.push({ ix, iz, y });
    }
    if (!want.length) break;
    // Only real floors: pieces you can walk about on (4 m² or more), not wall tops or ledges.
    const key = (c) => `${c.ix},${c.iz},${c.y}`;
    const byKey = new Map(want.map((c) => [key(c), c]));
    const done = new Set();
    for (const c of want) {
      if (done.has(key(c))) continue;
      const comp = [c], stack = [c];
      done.add(key(c));
      while (stack.length) {
        const a = stack.pop();
        for (const [dx, dz] of DIRS) {
          const jx = a.ix + dx, jz = a.iz + dz;
          if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
          for (const y2 of cells[jx * nz + jz]) {
            const b = byKey.get(`${jx},${jz},${y2}`);
            if (!b || done.has(key(b)) || Math.abs(y2 - a.y) > STEP || !open(a.ix, a.iz, jx, jz, Math.max(a.y, y2))) continue;
            done.add(key(b)); comp.push(b); stack.push(b);
          }
        }
      }
      for (const b of comp) b.area = comp.length * CELL * CELL;
    }
    // A flight ends right at the edge of a real floor (or a parapet just in front of one), so
    // walking straight off the top step puts you on it.
    const targets = want.filter((c) => c.area >= 4);
    const cands = [];
    // Something to stand on across the whole width of the top step, for the first 0.6 m past it
    // (a floor, or a parapet with a floor just behind it).
    const lands = (f) => {
      const [dx, dz] = DIRS[f.dir], len = f.steps * f.run, ty = f.y0 + f.steps * f.rise;
      for (const a of [0.1, 0.35, 0.6]) for (const sd of [-0.4, 0, 0.4]) {
        const x = f.x + dx * (len + a) + dz * sd, z = f.z + dz * (len + a) + dx * sd;
        const ix = Math.floor((x - x0) / CELL), iz = Math.floor((z - z0) / CELL);
        if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return false;
        if (!cells[ix * nz + iz].some((y) => y <= ty + 0.05 && y >= ty - DROP)) return false;
      }
      return true;
    };
    const consider = (fs, t, len) => {
      if (!lands(fs[fs.length - 1])) return;
      for (const f of fs) if (!clear(f)) return;
      const f = fs[fs.length - 1], [dx, dz] = DIRS[f.dir];
      const mid = new THREE.Vector3(f.x + dx * f.steps * f.run / 2, 0, f.z + dz * f.steps * f.run / 2);
      const outside = mid.x < bb.min.x || mid.x > bb.max.x || mid.z < bb.min.z || mid.z > bb.max.z;
      // Prefer flights outside the house (out of the way), then short ones, then big floors.
      const score = (outside ? 0 : 3) + len * 0.2 - Math.min(t.area, 20) * 0.1 + (fs.length - 1) * 1.5;
      cands.push({ fs, score, t });
    };
    for (const t of targets) {
      for (let dir = 0; dir < 4; dir++) {
        const [dx, dz] = DIRS[dir];
        // The top step ends right before the target cell; the bottom is on a reached surface.
        const tx = x0 + (t.ix + 0.5) * CELL - dx * (CELL / 2 + 0.02), tz = z0 + (t.iz + 0.5) * CELL - dz * (CELL / 2 + 0.02);
        for (const side of [-0.3, 0, 0.3]) {
          const sx = tx + (dz ? side : 0), sz = tz + (dx ? side : 0);
          // Guess the bottom height, then check it.
          // The top at the floor's height, or a little above it (over a parapet, then a drop down).
          for (const [y0, over] of [0, maxReached].flatMap((a) => [0, 0.5, 1.0].map((o) => [a, o]))) {
            const ty = t.y + over;
            const steps = Math.round((ty - y0) / RISE);
            if (steps < 2 || (ty - y0) > MAX_RISE) continue;
            const rise = (ty - y0) / steps, len = steps * RUN;
            const f = { x: +(sx - dx * len).toFixed(3), z: +(sz - dz * len).toFixed(3), dir, y0: +y0.toFixed(3), rise: +rise.toFixed(4), run: RUN, steps, width: WIDTH };
            const bx = Math.floor((f.x - dx * 0.3 - x0) / CELL), bz = Math.floor((f.z - dz * 0.3 - z0) / CELL);
            if (bx < 0 || bz < 0 || bx >= nx || bz >= nz) continue;
            const below = cells[bx * nz + bz].find((y) => Math.abs(y - y0) < 0.1 && reached(bx, bz, y));
            if (below !== undefined) consider([f], t, len);
            // Or two flights with a 1 m square landing halfway, the lower one coming in from the side.
            if (steps < 8) continue;
            const s2 = Math.floor(steps / 2), s1 = steps - s2, ym = y0 + s1 * rise, len2 = s2 * RUN;
            const f2 = { x: +(sx - dx * len2).toFixed(3), z: +(sz - dz * len2).toFixed(3), dir, y0: +ym.toFixed(3), rise: +rise.toFixed(4), run: RUN, steps: s2, width: WIDTH };
            // Landing: a 1 m square just before the bottom of f2 (4 flat 0.25 m "steps").
            const lx = f2.x - dx * 0.5, lz = f2.z - dz * 0.5;
            const landing = { x: +(lx - dx * 0.5).toFixed(3), z: +(lz - dz * 0.5).toFixed(3), dir, y0: +ym.toFixed(3), rise: 0, run: 0.25, steps: 4, width: WIDTH, landing: true };
            for (const turn of [1, 3]) {
              const d1 = (dir + turn) % 4, [ex, ez] = DIRS[d1], len1 = s1 * RUN;
              // f1 ends at the landing's side.
              const ax = lx - ex * 0.5, az = lz - ez * 0.5;
              const f1 = { x: +(ax - ex * len1).toFixed(3), z: +(az - ez * len1).toFixed(3), dir: d1, y0: +y0.toFixed(3), rise: +rise.toFixed(4), run: RUN, steps: s1, width: WIDTH };
              const b1x = Math.floor((f1.x - ex * 0.3 - x0) / CELL), b1z = Math.floor((f1.z - ez * 0.3 - z0) / CELL);
              if (b1x < 0 || b1z < 0 || b1x >= nx || b1z >= nz) continue;
              if (cells[b1x * nz + b1z].find((y) => Math.abs(y - y0) < 0.1 && reached(b1x, b1z, y)) === undefined) continue;
              consider([f1, landing, f2], t, len1 + len2 + 1);
            }
          }
        }
      }
    }
    // Try the best ones for real: keep the first that lets you walk onto at least 4 m² more of
    // the floors above (a flight can end at a parapet or a hole and join nothing).
    cands.sort((a, b) => a.score - b.score);
    const lift = maxReached < 0.3 ? 0.3 : maxReached + 1; // a plinth (house not entered yet), or a floor above
    const upCount = (sn) => [...sn.keys()].filter((k) => +k.split(',')[2] > lift).length;
    const before = upCount(seen);
    let took = null;
    const tried = new Set();
    for (const c of cands) {
      const sig = JSON.stringify(c.fs.map((f) => [f.dir, Math.round(f.x * 2), Math.round(f.z * 2), f.steps]));
      if (tried.has(sig)) continue;
      tried.add(sig);
      if (tried.size > 500) break;
      const boxes = c.fs.flatMap(flightBoxes);
      extra.push(...boxes);
      const after = reach(grid());
      const gained = upCount(after) - before;
      if (gained * CELL * CELL >= 4 && after.has(`${c.t.ix},${c.t.iz},${c.t.y}`)) { took = c; break; }
      extra.splice(extra.length - boxes.length, boxes.length);
    }
    if (!took) break;
    flights.push(...took.fs);
  }
  // ---- ladders, where no stairs fit --------------------------------------------------------
  // Against an outside wall, from ground you can reach up to a floor just over its top (or a
  // parapet with the floor behind it): a column of air in front for the climber, and a way over.
  const ladders = [], links = new Map();
  for (let round = 0; round < 2; round++) {
    const cells = grid();
    const seen = reach(cells, links);
    const maxReached = Math.max(...[...seen.keys()].map((k) => +k.split(',')[2]));
    const wantK = new Set();
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) for (const y of cells[ix * nz + iz]) {
      if (!seen.has(`${ix},${iz},${y}`) && y > maxReached + 1.5) wantK.add(`${ix},${iz},${y}`);
    }
    if (!wantK.size) break;
    const cands = [];
    for (const k of seen.keys()) {
      const [ix, iz, y0] = k.split(',').map(Number);
      if (y0 > 0.6) continue; // ladders stand on the ground or a low slab
      const bx = x0 + (ix + 0.5) * CELL, bz = z0 + (iz + 0.5) * CELL;
      for (let dir = 0; dir < 4; dir++) {
        const [dx, dz] = DIRS[dir];
        ray.set(new THREE.Vector3(bx, y0 + 1.0, bz), new THREE.Vector3(dx, 0, dz));
        const wall = bvh.raycastFirst(ray, THREE.DoubleSide, 0, 0.45);
        if (!wall || Math.abs(wall.face.normal.y) > 0.3 || wall.distance < 0.15) continue;
        const fx = bx + dx * wall.distance, fz = bz + dz * wall.distance; // the foot, at the wall
        for (const kk of [0.35, 0.55, 0.75]) {
          const tx = Math.floor((fx + dx * kk - x0) / CELL), tz = Math.floor((fz + dz * kk - z0) / CELL);
          if (tx < 0 || tz < 0 || tx >= nx || tz >= nz) continue;
          for (const y of cells[tx * nz + tz]) {
            if (!wantK.has(`${tx},${tz},${y}`) || y - y0 < 1.6 || y - y0 > 7.5) continue;
            // The lowest way over the top: straight onto the floor, or over a parapet.
            let over = null;
            for (const o of [0, 0.5, 1.0]) {
              let free = true;
              for (const hh of [0.6, 1.1, 1.6]) {
                ray.set(new THREE.Vector3(bx, y + o + hh, bz), new THREE.Vector3(dx, 0, dz));
                if (bvh.raycastFirst(ray, THREE.DoubleSide, 0, wall.distance + kk + 0.1)) { free = false; break; }
              }
              if (free) { over = o; break; }
            }
            if (over === null) continue;
            // Air for the climber: 0.6 m wide, from the wall out 0.55 m, all the way up.
            const px = dz, pz = dx;
            const a = new THREE.Vector3(fx - dx * 0.55 - px * 0.3, y0 + 0.3, fz - dz * 0.55 - pz * 0.3);
            const b = new THREE.Vector3(fx - dx * 0.03 + px * 0.3, y + over + 1.7, fz - dz * 0.03 + pz * 0.3);
            const box = new THREE.Box3(a.clone().min(b), a.clone().max(b));
            if (bvh.intersectsBox(box, new THREE.Matrix4()) || extra.some((e) => e.intersectsBox(box))) continue;
            cands.push({ from: [ix, iz, y0], to: [tx, tz, y], l: { x: +fx.toFixed(3), z: +fz.toFixed(3), dir, y0: +y0.toFixed(3), y1: +y.toFixed(3), over }, score: y - y0 + over * 2 });
          }
        }
      }
    }
    cands.sort((a, b) => a.score - b.score);
    const lift = maxReached + 1;
    const upCount = (sn) => [...sn.keys()].filter((k) => +k.split(',')[2] > lift).length;
    const before = upCount(seen);
    let took = null, tries = 0;
    for (const c of cands) {
      if (++tries > 300) break;
      links.set(c.from.join(','), c.to);
      const after = reach(cells, links);
      if ((upCount(after) - before) * CELL * CELL >= 4) { took = c; break; }
      links.delete(c.from.join(','));
    }
    if (!took) break;
    ladders.push(took.l);
  }
  const cells = grid();
  const seen = reach(cells, links);
  const top = Math.max(...[...seen.keys()].map((k) => +k.split(',')[2]));
  for (const l of ladders) flights.push({ ladder: true, ...l });
  out[name] = flights;
  const real = flights.filter((f) => !f.landing && !f.ladder);
  report.push(`${name}: ${real.length} flight(s) [${real.map((f) => `${f.steps} steps to ${(f.y0 + f.steps * f.rise).toFixed(2)} m`).join('; ')}]${ladders.length ? `, ladder(s) to ${ladders.map((l) => l.y1.toFixed(2)).join(', ')} m` : ''}, highest reached on foot ${top.toFixed(2)} m`);
}
writeFileSync('src/world/stairs.json', JSON.stringify(out, null, 1) + '\n');
console.log(report.join('\n'));
