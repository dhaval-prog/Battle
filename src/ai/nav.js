// The CPU soldier's map of where it can go: points on the ground joined where it can walk straight from one
// to the other (nothing solid in the way at knee and chest height, no tree trunk, no cliff), built once.
//  - the dirt road, point by point;
//  - a grid every 8 m over the rest of the play area;
//  - a ring round the foot of each tower, and the bottom and top of every ladder (joined by the ladder itself:
//    up a tower, onto a house roof);
//  - in front of each house's door and just inside it (joined only if the doorway lets it through).
// route() finds the shortest way (A*) between the points nearest two places.
import * as THREE from 'three';
import { ROAD, TOWERS, HOUSES, houseRect, insideBorder, borderDistance } from '../world/layout.js';

const GRID = 8; // m between grid points
const LINK = 12.5; // m: points this close are tested for a straight walk
const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();

let built = null;

// The trees' feet in world metres (felling builds them for pushing bodies out of trunks).
function treeFeet(felling) {
  if (!felling) return [];
  felling.push(_v.set(1e6, -1e6, 1e6), 0); // builds its grid (and each tree's world foot)
  return felling.trees;
}

export class Nav {
  constructor(solids, felling) {
    this.solids = solids;
    this.felling = felling;
    this.nodes = [];
    const t0 = performance.now();
    this.trees = treeFeet(felling);
    // The trees in 4 m cells, for the trunk test on each link.
    this.tgrid = new Map();
    for (const tr of this.trees) {
      if (tr.wx === undefined) continue;
      const k = `${Math.floor(tr.wx / 4)},${Math.floor(tr.wz / 4)}`;
      (this.tgrid.get(k) ?? this.tgrid.set(k, []).get(k)).push(tr);
    }
    const houses = HOUSES.map((h) => houseRect(h, 0.8));
    const inHouse = (x, z) => houses.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    const nearTower = (x, z, r) => TOWERS.some((t) => Math.hypot(x - t.x, z - t.z) < r);
    const free = (x, z) => insideBorder(x, z) && borderDistance(x, z) > 2 && !inHouse(x, z) && !nearTower(x, z, 4.2) && this.trunkGap(x, z) > 0.9;
    const ground = (x, z) => solids.groundAt(x, z, 60);

    for (const [x, z] of ROAD) this.add(x, ground(x, z), z, 'road');
    for (let x = -110; x <= 80; x += GRID) for (let z = -150; z <= 30; z += GRID) {
      // Nudged a little (so the grid doesn't line up with anything), and not on top of a road point.
      const gx = x + ((z / GRID) % 2 ? GRID / 2 : 0), gz = z;
      if (!free(gx, gz) || this.nodes.some((n) => n.tag === 'road' && Math.hypot(n.x - gx, n.z - gz) < 4)) continue;
      this.add(gx, ground(gx, gz), gz, 'grid');
    }
    // Round each tower's foot.
    for (const t of TOWERS) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, x = t.x + Math.sin(a) * 5.5, z = t.z + Math.cos(a) * 5.5;
      if (free(x, z) || (insideBorder(x, z) && this.trunkGap(x, z) > 0.9 && !inHouse(x, z))) this.add(x, ground(x, z), z, 'tower');
    }
    // Each house: in front of its door and just inside (its door is on the house's own -z side).
    for (const h of HOUSES) {
      const a = (h.deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const W = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c];
      const [ox, oz] = W(-1.75, -9.2), [ix, iz] = W(-1.75, -3.2);
      const out = this.add(ox, ground(ox, oz), oz, 'door');
      this.add(ix, solids.groundAt(ix, iz, out.y + 1.2), iz, 'inside');
    }
    // Ladders: the bottom (a step back from the rungs) and the top (where it lets you off).
    for (const l of solids.ladders) {
      const bx = l.stand.x - l.dir.x * 1.1, bz = l.stand.z - l.dir.z * 1.1;
      const bottom = this.add(bx, solids.groundAt(bx, bz, l.y0 + 1), bz, 'ladder');
      const top = this.add(l.exit.x, l.top, l.exit.z, 'top');
      bottom.edges.push({ to: top.i, ladder: l, down: false, cost: (l.top - l.y0) * 2.5 });
      top.edges.push({ to: bottom.i, ladder: l, down: true, cost: (l.top - l.y0) * 2.5 });
      top.ladder = l; bottom.ladder = l;
    }
    // Join the points it can walk straight between.
    const N = this.nodes;
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j], d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d > LINK || (a.tag === 'top' && b.tag === 'top')) continue;
      if (!this.walkable(a, b)) continue;
      const cost = d + Math.abs(a.y - b.y) * 1.5 + (a.tag === 'road' && b.tag === 'road' ? 0 : d * 0.15); // roads are quicker
      a.edges.push({ to: j, ladder: null, cost });
      b.edges.push({ to: i, ladder: null, cost });
    }
    this.ms = performance.now() - t0;
  }

  add(x, y, z, tag) {
    const n = { i: this.nodes.length, x, y, z, tag, edges: [] };
    this.nodes.push(n);
    return n;
  }

  // How far (x, z) is from the nearest standing trunk's middle (within 4 m; Infinity if none).
  trunkGap(x, z) {
    let best = Infinity;
    const cx = Math.floor(x / 4), cz = Math.floor(z / 4);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      for (const tr of this.tgrid.get(`${i},${j}`) ?? []) {
        if (tr.state !== 'stand' && tr.state !== 'sway') continue;
        best = Math.min(best, Math.hypot(x - tr.wx, z - tr.wz));
      }
    }
    return best;
  }

  // Nearest standing trunk to the line a-b (ground points), as a distance.
  trunkToLine(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    let best = Infinity;
    const x0 = Math.floor((Math.min(a.x, b.x) - 1) / 4), x1 = Math.floor((Math.max(a.x, b.x) + 1) / 4);
    const z0 = Math.floor((Math.min(a.z, b.z) - 1) / 4), z1 = Math.floor((Math.max(a.z, b.z) + 1) / 4);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      for (const tr of this.tgrid.get(`${i},${j}`) ?? []) {
        if (tr.state !== 'stand' && tr.state !== 'sway') continue;
        const t = Math.max(0, Math.min(1, ((tr.wx - a.x) * dx + (tr.wz - a.z) * dz) / L2));
        best = Math.min(best, Math.hypot(a.x + dx * t - tr.wx, a.z + dz * t - tr.wz));
      }
    }
    return best;
  }

  // Can a body walk straight from a to b (ground points { x, y, z })? Nothing solid in the way at knee and
  // chest height, no trunk within reach of the line, and the ground in between not far above or below it.
  walkable(a, b, trunk = 0.55) {
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < 0.05) return true;
    if (Math.abs(a.y - b.y) > Math.max(1.0, d * 0.5)) return false;
    for (const h of [0.55, 1.4]) {
      _a.set(a.x, a.y + h, a.z);
      _d.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const L = _d.length();
      _d.divideScalar(L);
      if (this.solids.ray(_a, _d, L, 'solid') < L - 0.05) return false;
    }
    for (let k = 1; k < 4; k++) {
      const t = k / 4, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      if (Math.abs(this.solids.groundAt(x, z, y + 1.0) - y) > 1.1) return false;
    }
    return this.trunkToLine(a, b) > trunk;
  }

  // The points nearest p (up to k), nearest first.
  nearest(p, k = 6) {
    return this.nodes
      .map((n) => ({ n, d: Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 2 }))
      .sort((a, b) => a.d - b.d).slice(0, k).map((e) => e.n);
  }

  // The nearest point that can be walked to straight from p (or just the nearest).
  reach(p) {
    const near = this.nearest(p, 7);
    return near.find((n) => this.walkable(p, n, 0.4)) ?? near[0];
  }

  // The shortest way from `from` to `to` (world points): [{ x, y, z, ladder, down }, ...] ending at `to`, or null.
  route(from, to) {
    const s = this.reach(from), g = this.reach(to);
    if (!s || !g) return null;
    const N = this.nodes, cost = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), via = new Array(N.length);
    const open = [s.i], closed = new Uint8Array(N.length);
    const h = (n) => Math.hypot(n.x - g.x, n.z - g.z);
    const f = new Float64Array(N.length).fill(Infinity);
    cost[s.i] = 0; f[s.i] = h(s);
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const i = open[bi];
      open[bi] = open[open.length - 1]; open.pop();
      if (i === g.i) break;
      if (closed[i]) continue;
      closed[i] = 1;
      for (const e of N[i].edges) {
        const c = cost[i] + e.cost;
        if (c >= cost[e.to]) continue;
        cost[e.to] = c; prev[e.to] = i; via[e.to] = e; f[e.to] = c + h(N[e.to]);
        open.push(e.to);
      }
    }
    if (cost[g.i] === Infinity) return null;
    const path = [];
    for (let i = g.i; i !== -1; i = prev[i]) {
      const e = via[i];
      path.unshift({ x: N[i].x, y: N[i].y, z: N[i].z, ladder: e?.ladder ?? null, down: e?.down ?? false, node: N[i] });
    }
    path.push({ x: to.x, y: to.y, z: to.z, ladder: null, down: false, node: null });
    return path;
  }

  // A random point (optionally near `near`, within r metres) with a 'tag' (any if omitted).
  pick(near = null, r = Infinity, tag = null) {
    const list = this.nodes.filter((n) => n.edges.length && (!tag || n.tag === tag) && (!near || Math.hypot(n.x - near.x, n.z - near.z) < r));
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }
}

// One map for every CPU soldier.
export function getNav(solids, felling) {
  // (Again once the towers are in: their ladders and legs.)
  if (!built || built.solids !== solids || built.felling !== felling || built.ladders !== solids.ladders.length || built.tris !== solids.kind.length) {
    built = new Nav(solids, felling);
    built.ladders = solids.ladders.length;
    built.tris = solids.kind.length;
  }
  return built;
}
