// Solid map pieces (houses): their triangles, kept in a grid on the ground, so the player
// can't walk through walls, stands on floors and stairs, and shots and the camera stop at them.
import * as THREE from 'three';
import { outside as outsidePrism } from './wallHole.js';

const CELL = 2; // grid cell, metres
const STEP = 0.68; // anything lower than this under the feet is stepped up onto (a step of the stairs in the sofa, 0.63 m in the room as it is now; not the 0.7 m concrete base)
const RADIUS = 0.26; // the player's body (slim, so stairways about 0.9 m wide feel roomy)
const BODY = [0.45, 0.95, 1.45]; // heights of the body spheres above the feet

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _h = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Vector3();
const _tri = new THREE.Triangle();
const key = (x, z) => (x + 32768) * 65536 + (z + 32768);
const AXES = ['x', 'y', 'z'];
const BODY_LOW = BODY.slice(0, 2);
// A far soldier's body (push(..., coarse)): one sphere, one pass. A wall runs the body's whole height, so one sphere
// finds it; a waist-high barrier is still met at its middle. Nobody sees a few centimetres at that range.
const BODY_FAR = [0.75], BODY_FAR_LOW = [0.45];
const _ids = []; // (the wall faces round a body, gathered once per push)
const SWEEP = 0.12, TELEPORT = 4; // m (push)

export class Solids {
  constructor() {
    this.pos = []; // 9 floats per triangle
    this.kind = []; // 0 wall, 1 floor (faces up or down)
    this.furn = []; // 1: the furniture's (userData.furniture): the camera sees through it ('camwall'; main.js fades it)
    this.metal = []; // 1: metal (its material's metalness 0.2 or more, or userData.metal): a bullet sparks and pings off it
    this.see = []; // 0 solid, 1 see-through grille (bullets and the view pass), 2 + n glass pane n
    this.panes = []; // { mesh, broken, box } glass that breaks
    this.top = []; // highest point of each triangle
    this.bot = []; // and lowest
    this.cells = new Map();
    this.box = new THREE.Box3();
    this._stamp = new Uint32Array(0);
    this._mark = 0;
    this.lastNormal = new THREE.Vector3(0, 1, 0); // of the face the last ray() hit
    this.lastId = -1;
    this.panesHit = []; // [{ pane, t }] from the last 'shot' ray
    this.ascents = []; // ascender rides as climb paths { stand, y0, top, exit }, for the server map only
    this.ranges = new Map(); // mesh -> [first, last + 1] of its triangles, for remove()
    this._last = new WeakMap(); // where each body was at its last push (push: sweeps a long move)
    this.camThrough = []; // [first, last + 1] ranges the camera passes through (userData.camThrough: the forest's trunks and rocks; they dissolve near it instead)
    this.blockers = []; // other things the body can't pass, each { push(pos, radius) -> touched } (the forest's trees)
  }

  // Adds every mesh under `obj` (placed in the scene, matrices up to date). A mesh with
  // userData.see is a grille; with userData.glass, a pane of glass that breaks.
  add(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse((m) => {
      if (!m.isMesh || m.userData.ghost) return; // (leaves and the like: nothing stops at them)
      let see = m.userData.see ? 1 : 0;
      if (m.userData.glass) { see = 2 + this.panes.length; this.panes.push({ mesh: m, broken: false, box: new THREE.Box3() }); }
      const g = m.geometry, P = g.attributes.position, I = g.index;
      const n = I ? I.count : P.count;
      const first = this.kind.length;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material, metal = m.userData.metal || (mat?.metalness ?? 0) >= 0.2 ? 1 : 0;
      for (let i = 0; i < n; i += 3) {
        const ia = I ? I.getX(i) : i, ib = I ? I.getX(i + 1) : i + 1, ic = I ? I.getX(i + 2) : i + 2;
        _a.fromBufferAttribute(P, ia).applyMatrix4(m.matrixWorld);
        _b.fromBufferAttribute(P, ib).applyMatrix4(m.matrixWorld);
        _c.fromBufferAttribute(P, ic).applyMatrix4(m.matrixWorld);
        this._addTri(_a, _b, _c, see, m.userData.furniture ? 1 : 0, metal);
      }
      this.ranges.set(m, [first, this.kind.length]);
      if (m.userData.camThrough) this.camThrough.push([first, this.kind.length]);
    });
    this._stamp = new Uint32Array(this.kind.length);
  }

  // Triangles given as numbers (9 a triangle) with their see values (0 solid, 1 grille, 2 glass): the map as
  // the multiplayer server loads it (net/mapdata.js). The glass all counts as one pane, never broken.
  addTriangles(pos, see, furn = null) {
    if (!this.panes.length) this.panes.push({ mesh: null, broken: false, box: new THREE.Box3() });
    for (let i = 0; i < see.length; i++) {
      const o = i * 9;
      _a.set(pos[o], pos[o + 1], pos[o + 2]); _b.set(pos[o + 3], pos[o + 4], pos[o + 5]); _c.set(pos[o + 6], pos[o + 7], pos[o + 8]);
      this._addTri(_a, _b, _c, see[i] >= 2 ? 2 : see[i], furn ? furn[i] : 0);
    }
    this._stamp = new Uint32Array(this.kind.length);
  }

  _addTri(a, b, c, see, furn = 0, metal = 0) {
    _e1.subVectors(b, a); _e2.subVectors(c, a); _h.crossVectors(_e1, _e2);
    const area = _h.length();
    if (area < 1e-6) return;
    const id = this.kind.length;
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.kind.push(Math.abs(_h.y / area) > 0.6 ? 1 : 0);
    this.see.push(see);
    this.furn.push(furn);
    this.metal.push(metal);
    this.top.push(Math.max(a.y, b.y, c.y));
    this.bot.push(Math.min(a.y, b.y, c.y));
    this.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    if (see >= 2) this.panes[see - 2].box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    const x0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
    const z0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL), z1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = key(x, z);
      (this.cells.get(k) || this.cells.set(k, []).get(k)).push(id);
    }
  }

  // Takes a mesh's triangles out (to add it again after changing it, e.g. ground levelled under a tower).
  remove(mesh) {
    const r = this.ranges.get(mesh);
    if (!r) return;
    this.ranges.delete(mesh);
    const [a, b] = r;
    for (const [k, list] of this.cells) {
      const keep = list.filter((id) => id < a || id >= b);
      if (keep.length !== list.length) { if (keep.length) this.cells.set(k, keep); else this.cells.delete(k); }
    }
  }

  _load(id, a, b, c) {
    const p = this.pos, o = id * 9;
    a.set(p[o], p[o + 1], p[o + 2]); b.set(p[o + 3], p[o + 4], p[o + 5]); c.set(p[o + 6], p[o + 7], p[o + 8]);
  }

  // Each triangle in the cells round (x, z) within r, once.
  _near(x, z, r, fn) {
    if (!this.kind.length) return;
    const m = ++this._mark;
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const list = this.cells.get(key(cx, cz));
        if (list) for (const id of list) if (this._stamp[id] !== m) { this._stamp[id] = m; fn(id); }
      }
    }
  }

  // Height of the floor under (x, z): the highest one no more than a step above y (0, the field, if none).
  ground(x, z, y) {
    let best = 0;
    this._near(x, z, 0, (id) => {
      if (!this.kind[id] || this._gone(id)) return;
      this._load(id, _a, _b, _c);
      const t = rayTri(_p.set(x, y + STEP, z), _q.set(0, -1, 0), _a, _b, _c);
      if (t !== null) best = Math.max(best, y + STEP - t);
    });
    return best;
  }

  // The highest floor at or below y (0, the field, if none).
  groundAt(x, z, y) { return this.ground(x, z, y - STEP); }

  // The lowest face above y at (x, z) (a ceiling), or Infinity.
  ceilingAt(x, z, y) {
    let best = Infinity;
    this._near(x, z, 0, (id) => {
      if (this._gone(id)) return;
      this._load(id, _a, _b, _c);
      const t = rayTri(_p.set(x, y, z), _q.set(0, 1, 0), _a, _b, _c);
      if (t !== null) best = Math.min(best, y + t);
    });
    return best;
  }

  // ray() as { distance, normal } or null.
  raycast(from, dir, max = 300) {
    const t = this.ray(from, dir, max);
    return t < Infinity ? { distance: t, normal: this.lastNormal } : null;
  }

  // Pushes the body standing at `pos` (feet) out of the walls. Returns true if it touched one.
  // A move longer than SWEEP since the last push is pushed in steps along the way, so a fast move (a roll, a
  // long frame on a slow phone) can't carry the body past a wall's face in one go: once past it, the face would
  // push it further in, into the furniture. (A jump of more than TELEPORT m is a respawn: not swept.)
  // (sweep: only for a body that moves (the player); probes don't.)
  push(pos, crouched = false, sweep = false, coarse = false) {
    let hit = false;
    const last = sweep ? this._last.get(pos) : null, now = performance.now();
    if (last) {
      const dx = pos.x - last.x, dz = pos.z - last.z, d = Math.hypot(dx, dz);
      if (d > SWEEP && d < TELEPORT && now - last.t < 300) { // (not after a while without pushes: a ride, a climb)
        const n = Math.ceil(d / SWEEP);
        pos.x = last.x; pos.z = last.z;
        for (let i = 0; i < n; i++) { pos.x += dx / n; pos.z += dz / n; if (this.pushWalls(pos, crouched, coarse)) hit = true; }
      }
    } else if (sweep) this._last.set(pos, pos.clone());

    for (const b of this.blockers) if (b.push(pos, RADIUS)) hit = true;
    if (this.pushWalls(pos, crouched, coarse)) hit = true;
    if (sweep) { const l = this._last.get(pos); l.set(pos.x, pos.y, pos.z); l.t = now; }
    return hit;
  }

  // (The faces round the body are gathered once, a body's width wider than it reaches, then each pass runs over that
  // short list: a push moves the body less than that within one call. It used to walk the grid again for every
  // sphere of every pass. coarse: a far soldier: BODY_FAR, one pass.)
  pushWalls(pos, crouched = false, coarse = false) {
    if (!this.kind.length || pos.x < this.box.min.x - 1 || pos.x > this.box.max.x + 1 || pos.z < this.box.min.z - 1 || pos.z > this.box.max.z + 1) return false;
    let n = 0;
    const floorY = pos.y + STEP;
    this._near(pos.x, pos.z, RADIUS * 2, (id) => {
      if (this.kind[id] || this.top[id] < floorY || this._gone(id)) return; // floors, what is stepped onto, broken glass
      _ids[n++] = id;
    });
    if (!n) return false;
    const heights = coarse ? (crouched ? BODY_FAR_LOW : BODY_FAR) : crouched ? BODY_LOW : BODY;
    let touched = false;
    for (let it = 0, passes = coarse ? 1 : 3; it < passes; it++) {
      let moved = false;
      for (const h of heights) {
        _s.set(pos.x, pos.y + h, pos.z);
        for (let i = 0; i < n; i++) {
          this._load(_ids[i], _a, _b, _c);
          _tri.set(_a, _b, _c).closestPointToPoint(_s, _q);
          const dx = _s.x - _q.x, dz = _s.z - _q.z, dy = _s.y - _q.y;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= RADIUS * RADIUS) continue;
          const flat = Math.hypot(dx, dz);
          if (flat < 1e-5) continue;
          const k = (Math.sqrt(RADIUS * RADIUS - dy * dy) - flat) / flat;
          if (k <= 0) continue;
          pos.x += dx * k; pos.z += dz * k; _s.x = pos.x; _s.z = pos.z;
          moved = touched = true;
        }
      }
      if (!moved) break;
    }
    return touched;
  }

  // The camera's room: adds to `out` how far to move the point p so that no face (as the camera sees them: not
  // grilles or broken glass) is nearer than r. One pass over the faces round p (cheaper than rays each way).
  // Returns true if any face was that near.
  roomFor(p, r, out, walls = false) {
    if (!this.kind.length || p.x < this.box.min.x - r || p.x > this.box.max.x + r || p.z < this.box.min.z - r || p.z > this.box.max.z + r) return false;
    let near = false;
    this._near(p.x, p.z, r, (id) => {
      if (this.see[id] === 1 || (walls && this.furn[id]) || this.bot[id] > p.y + r || this.top[id] < p.y - r || this._gone(id)) return;
      this._load(id, _a, _b, _c);
      _tri.set(_a, _b, _c).closestPointToPoint(p, _q);
      const dx = p.x - _q.x, dy = p.y - _q.y, dz = p.z - _q.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= r || d < 1e-6) return;
      const k = (r - d) / d;
      out.x += dx * k; out.y += dy * k; out.z += dz * k;
      near = true;
    });
    return near;
  }

  _gone(id) { const s = this.see[id]; return s >= 2 && this.panes[s - 2].broken; }
  // A hole blown in the furniture (world/blastHole.js): everything of it inside the sphere (centre c, radius r)
  // goes, and the sphere's own surface where it's inside the furniture is left as the hollow's wall, so you
  // can walk in and stand in it. The faces it cuts through are split into pieces about `grain` long and those
  // inside it taken out. Only the furniture (furn), and only solid faces of it (not glass). Returns the
  // hollow's wall (9 numbers a triangle, facing into the hollow), for the game to draw. uncarve() puts it all back.
  // bump(u, v, w): how much further than r the wall is that way out from the middle (world/blastHole.js
  // holeBump: lumps), at most bump.max.
  // mat: what the hollow's wall is made of (solids.furn's numbers).
  carve(c, r, grain = 0.35, bump = null, mat = 1) {
    const C = [c.x, c.y, c.z], P = this.pos, B = bump ?? (() => 1), Rm = r * (bump?.max ?? 1), R2 = Rm * Rm;
    const rad = (x, y, z) => r * B(x - C[0], z - C[2], y - C[1]); // (its radius towards x y z; bump's w is up)
    // The furniture's faces round it, as they are now (for the inside test and the cutting).
    const near = [];
    this._near(c.x, c.z, Rm + 12, (id) => { if (this.furn[id] && this.see[id] === 0 && this.bot[id] < c.y + Rm + 12 && this.top[id] > c.y - Rm - 12) near.push(id); });
    if (!near.length) return [];
    const tri = (id) => P.slice(id * 9, id * 9 + 9);
    const boxDist2 = (t) => { let d = 0; for (let k = 0; k < 3; k++) { const lo = Math.min(t[k], t[k + 3], t[k + 6]), hi = Math.max(t[k], t[k + 3], t[k + 6]); const q = C[k] < lo ? lo - C[k] : C[k] > hi ? C[k] - hi : 0; d += q * q; } return d; };
    // Inside the furniture? Looking six ways, and along each counting the faces met: +1 from behind (going out:
    // the furniture's faces face out), -1 from the front (going in). More than 0: inside that many of its
    // boxes (they overlap). Inside at least four ways of the six.
    const nearTris = near.map(tri), o = new THREE.Vector3(), d = new THREE.Vector3();
    const lo = nearTris.map((t) => [0, 1, 2].map((k) => Math.min(t[k], t[k + 3], t[k + 6]))), hi = nearTris.map((t) => [0, 1, 2].map((k) => Math.max(t[k], t[k + 3], t[k + 6])));
    const DIR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const inside = (x, y, z) => {
      let votes = 0;
      const q = [x, y, z];
      for (const [dx, dy, dz] of DIR6) {
        o.set(x, y, z); d.set(dx, dy, dz);
        const ax = dx ? 0 : dy ? 1 : 2, sg = dx + dy + dz, u = (ax + 1) % 3, v = (ax + 2) % 3;
        let w = 0;
        for (let i = 0; i < nearTris.length; i++) {
          const L = lo[i], H = hi[i], t = nearTris[i];
          if (q[u] < L[u] || q[u] > H[u] || q[v] < L[v] || q[v] > H[v] || (sg > 0 ? H[ax] < q[ax] : L[ax] > q[ax])) continue; // (the line can't meet it)
          _a.set(t[0], t[1], t[2]); _b.set(t[3], t[4], t[5]); _c.set(t[6], t[7], t[8]);
          if (rayTri(o, d, _a, _b, _c) === null) continue;
          w += _h.crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a)).dot(d) > 0 ? 1 : -1;
        }
        if (w > 0) votes++;
      }
      return votes >= 4;
    };
    // The hollow's wall: the sphere, in rings, its triangles kept where their middle is inside the furniture.
    const wall = [], seg = Math.max(12, Math.round((2 * Math.PI * Rm) / grain / 1.5)), rings = Math.max(8, seg >> 1);
    const pt = (i, j) => {
      const th = (i / rings) * Math.PI, ph = (j / seg) * Math.PI * 2, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph), q = r * B(x, z, y);
      return [C[0] + q * x, C[1] + q * y, C[2] + q * z];
    };
    const keepWall = (a, b, e) => {
      if (!inside((a[0] + b[0] + e[0]) / 3, (a[1] + b[1] + e[1]) / 3, (a[2] + b[2] + e[2]) / 3)) return;
      // (facing in: towards the middle)
      _a.set(...a); _b.set(...b); _c.set(...e);
      _h.crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a));
      if (_h.x * (C[0] - a[0]) + _h.y * (C[1] - a[1]) + _h.z * (C[2] - a[2]) < 0) wall.push(...a, ...e, ...b); else wall.push(...a, ...b, ...e);
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const a = pt(i, j), b = pt(i + 1, j), e = pt(i + 1, j + 1), f = pt(i, j + 1);
      if (i > 0) keepWall(a, b, f);
      if (i < rings - 1) keepWall(b, e, f);
    }
    // The faces it cuts: out of the grid, and back in pieces, those inside the sphere left out.
    const base = this.kind.length, cut = [], g2 = grain * grain;
    const mid = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
    const in2 = (q) => (q[0] - C[0]) ** 2 + (q[1] - C[1]) ** 2 + (q[2] - C[2]) ** 2;
    const pieces = [];
    let from = 1; // (what the face being split is made of)
    const split = (a, b, e, depth) => {
      const t = [...a, ...b, ...e];
      if (boxDist2(t) > R2) { pieces.push(t, from); return; }
      const inq = (q) => { const r1 = rad(q[0], q[1], q[2]); return in2(q) < r1 * r1 * 0.98; };
      if (inq(a) && inq(b) && inq(e)) return; // (wholly inside the hole: gone, no need to cut it up)
      // (its nearest point to the middle outside the hole that way, with room for the lumps between: whole)
      _a.fromArray(t, 0); _b.fromArray(t, 3); _c.fromArray(t, 6);
      const cq = closestOnTri(_v1.set(C[0], C[1], C[2]), _a, _b, _c, _v2), qr = rad(cq.x, cq.y, cq.z);
      if (cq.distanceToSquared(_v1) > (qr * 1.12) ** 2) { pieces.push(t, from); return; }
      const d2 = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2, l = Math.max(d2(a, b), d2(b, e), d2(e, a));
      if (depth < 9 && l > g2) {
        const ab = mid(a, b), be = mid(b, e), ea = mid(e, a);
        split(a, ab, ea, depth + 1); split(ab, b, be, depth + 1); split(ea, be, e, depth + 1); split(ab, be, ea, depth + 1);
        return;
      }
      const x = (a[0] + b[0] + e[0]) / 3, y = (a[1] + b[1] + e[1]) / 3, z = (a[2] + b[2] + e[2]) / 3, q = rad(x, y, z);
      if (in2([x, y, z]) > q * q) pieces.push(t, from); // (outside the hole: kept)
    };
    for (let k = 0; k < near.length; k++) {
      const t = nearTris[k];
      if (boxDist2(t) > R2) continue;
      cut.push(near[k]);
      from = this.furn[near[k]];
      split(t.slice(0, 3), t.slice(3, 6), t.slice(6, 9), 0);
    }
    if (!cut.length && !wall.length) return [];
    for (const id of cut) this._unlist(id);
    for (let i = 0; i < pieces.length; i += 2) { const t = pieces[i]; _a.fromArray(t, 0); _b.fromArray(t, 3); _c.fromArray(t, 6); this._addTri(_a, _b, _c, 0, pieces[i + 1]); }
    for (let i = 0; i < wall.length; i += 9) { _a.fromArray(wall, i); _b.fromArray(wall, i + 3); _c.fromArray(wall, i + 6); this._addTri(_a, _b, _c, 0, mat); }
    this._stamp = new Uint32Array(this.kind.length);
    this.carved ??= { base, removed: [], holes: [] };
    this.carved.removed.push(...cut);
    this.carved.holes.push({ c: c.clone(), r }); // (the furniture round it weakened: world/blastHole.js)
    return wall;
  }

  // Pushes the faces of `range` ([first, last + 1] of a mesh's triangles: the ice mountain's) within r of c in
  // along dir, by up to depth (most at c, none at r): a crater knocked into it. Put back by uncarve().
  dent(range, c, r, depth, dir) {
    const [a0, a1] = range, base = this.kind.length, cut = [], add = [];
    this.dented ??= new Set();
    this._near(c.x, c.z, r + 0.5, (id) => {
      if (!((id >= a0 && id < a1) || this.dented.has(id)) || this.bot[id] > c.y + r || this.top[id] < c.y - r) return;
      this._load(id, _a, _b, _c);
      let any = false;
      for (const v of [_a, _b, _c]) {
        const d = v.distanceTo(c);
        if (d >= r) continue;
        const f = (1 - (d / r) ** 2) ** 2;
        v.addScaledVector(dir, depth * f); any = true;
      }
      if (!any) return;
      cut.push(id); add.push(_a.toArray(), _b.toArray(), _c.toArray());
    });
    if (!cut.length) return 0;
    this.carved ??= { base, removed: [], holes: [] };
    for (const id of cut) { this._unlist(id); this.dented.delete(id); }
    for (let i = 0; i < add.length; i += 3) {
      const id = this.kind.length;
      _a.fromArray(add[i]); _b.fromArray(add[i + 1]); _c.fromArray(add[i + 2]);
      this._addTri(_a, _b, _c, 0, 0);
      if (this.kind.length > id) this.dented.add(id);
    }
    this._stamp = new Uint32Array(this.kind.length);
    this.carved.removed.push(...cut);
    return cut.length;
  }
  // Is face id one of `range`'s (or what a dent made of them)?
  inRange(id, range) { return (range && id >= range[0] && id < range[1]) || !!this.dented?.has(id); }

  // A hole through a wall (world/wallHole.js): the faces pick(id) says are its walls, round c within r, cut round
  // the prism `planes` ([nx, ny, nz, d] each; inside: n.p < d for all), their parts outside it put back as new
  // faces (what each is made of kept). Returns the new faces' ids. Put back by uncarve().
  punch(planes, c, r, pick) {
    const near = [];
    this._near(c.x, c.z, r + 1.5, (id) => { if (this.bot[id] < c.y + r + 0.2 && this.top[id] > c.y - r - 0.2 && !this._hidden?.has(id) && pick(id)) near.push(id); });
    const base = this.kind.length, cut = [], added = [], P = this.pos;
    this.carved ??= { base, removed: [], holes: [] };
    for (const id of near) {
      const o = id * 9, tri = [[P[o], P[o + 1], P[o + 2]], [P[o + 3], P[o + 4], P[o + 5]], [P[o + 6], P[o + 7], P[o + 8]]];
      if (planes.some((Q) => tri.every((q) => q[0] * Q[0] + q[1] * Q[1] + q[2] * Q[2] > Q[3]))) continue; // (wholly outside one side)
      cut.push(id);
      for (const poly of outsidePrism(tri, planes)) for (let k = 1; k < poly.length - 1; k++) {
        const n0 = this.kind.length;
        _a.fromArray(poly[0]); _b.fromArray(poly[k]); _c.fromArray(poly[k + 1]);
        this._addTri(_a, _b, _c, this.see[id], this.furn[id], this.metal[id]);
        if (this.kind.length > n0) added.push(n0);
      }
    }
    if (!cut.length) return added;
    for (const id of cut) this._unlist(id);
    this.carved.removed.push(...cut);
    this._stamp = new Uint32Array(this.kind.length);
    return added;
  }

  // Faces [a, b) out of the grid (a tree felled, a rock broken: world/forestBreak.js); they stop nothing.
  // Put back by unhide().
  hide(a, b) {
    for (let id = a; id < b; id++) this.hideId(id);
  }
  hideId(id) {
    this._hidden ??= new Set();
    if (!this._hidden.has(id)) { this._hidden.add(id); this._unlist(id); }
  }
  unhide() {
    if (!this._hidden) return;
    for (const id of this._hidden) this._relist(id);
    this._hidden = null;
  }

  // Every hole carved put back (a new match).
  uncarve() {
    this.dented?.clear();
    const k = this.carved;
    if (!k) return;
    for (const [key2, list] of this.cells) {
      const keep = list.filter((id) => id < k.base);
      if (keep.length !== list.length) { if (keep.length) this.cells.set(key2, keep); else this.cells.delete(key2); }
    }
    for (const id of new Set(k.removed)) if (id < k.base) this._relist(id);
    if (this._hidden) for (const id of [...this._hidden]) if (id >= k.base) this._hidden.delete(id); // (faces a hole made, gone)
    for (const a of [this.kind, this.see, this.furn, this.top, this.bot]) a.length = k.base;
    this.pos.length = k.base * 9;
    this._stamp = new Uint32Array(this.kind.length);
    this.carved = null;
  }

  // A triangle out of the grid's cells (it stays in the lists), and back in.
  _cellsOf(id, fn) {
    const p = this.pos, o = id * 9;
    const x0 = Math.floor(Math.min(p[o], p[o + 3], p[o + 6]) / CELL), x1 = Math.floor(Math.max(p[o], p[o + 3], p[o + 6]) / CELL);
    const z0 = Math.floor(Math.min(p[o + 2], p[o + 5], p[o + 8]) / CELL), z1 = Math.floor(Math.max(p[o + 2], p[o + 5], p[o + 8]) / CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) fn(key(x, z));
  }
  _unlist(id) {
    this._cellsOf(id, (k) => { const l = this.cells.get(k); if (!l) return; const i = l.indexOf(id); if (i >= 0) l.splice(i, 1); if (!l.length) this.cells.delete(k); });
  }
  _relist(id) {
    if (id >= this.kind.length) return; // (a face a hole made, gone with uncarve)
    this._cellsOf(id, (k) => { const l = this.cells.get(k) || this.cells.set(k, []).get(k); if (!l.includes(id)) l.push(id); });
  }

  // The pane of glass a face belongs to, or null.
  paneOf(id) { const s = this.see[id]; return s >= 2 ? this.panes[s - 2] : null; }
  // Breaks a pane: it stops blocking (main.js hides it and throws the shards about).
  breakPane(pane, at, dir) {
    if (!pane || pane.broken) return;
    pane.broken = true;
    this.onBreak?.(pane, at, dir);
  }

  // Distance along the ray (dir normalised) to the first triangle within max, or Infinity
  // (lastNormal and lastId then tell which face it hit). Broken glass never stops it. mode:
  //   'solid' everything else does; 'see' (the view) and 'shot' go through grilles and glass, and
  //   a shot lists the panes it went through before what stopped it in this.panesHit; 'cam' (the
  //   camera) goes through grilles but not through glass that's still whole; 'camwall', the same but through the
  //   furniture too (the camera stays out of the room's walls only: furniture in the way fades instead); 'body' (a body moving, for the
  //   multiplayer server) meets only walls: not floors, and not glass (which may have been broken); 'wall' (the
  //   server: a gun poking out past its shooter) meets only solid walls: not floors, grilles or glass.
  ray(from, dir, max = 300, mode = 'solid') {
    if (mode === 'shot') this.panesHit.length = 0;
    if (!this.kind.length) return Infinity;
    // Only the part of the ray inside the solids' box needs looking at.
    const box = this.box;
    let t0 = 0, t1 = max;
    for (const ax of AXES) {
      const o = from[ax], d = dir[ax], lo = box.min[ax] - 0.01, hi = box.max[ax] + 0.01;
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
      let a = (lo - o) / d, b = (hi - o) / d;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return Infinity;
    }
    // Walk the grid cells the ray crosses.
    const m = ++this._mark;
    let best = Infinity;
    const sx = from.x + dir.x * t0, sz = from.z + dir.z * t0;
    let cx = Math.floor(sx / CELL), cz = Math.floor(sz / CELL);
    const stepX = dir.x > 0 ? 1 : -1, stepZ = dir.z > 0 ? 1 : -1;
    const dtX = Math.abs(dir.x) > 1e-9 ? CELL / Math.abs(dir.x) : Infinity, dtZ = Math.abs(dir.z) > 1e-9 ? CELL / Math.abs(dir.z) : Infinity;
    let tX = Math.abs(dir.x) > 1e-9 ? t0 + ((dir.x > 0 ? (cx + 1) * CELL - sx : sx - cx * CELL) / Math.abs(dir.x)) : Infinity;
    let tZ = Math.abs(dir.z) > 1e-9 ? t0 + ((dir.z > 0 ? (cz + 1) * CELL - sz : sz - cz * CELL) / Math.abs(dir.z)) : Infinity;
    let t = t0;
    for (let guard = 0; t <= t1 && t <= best && guard < 4096; guard++) {
      const list = this.cells.get(key(cx, cz));
      // The heights the ray passes through in this cell: faces wholly above or below them are skipped here
      // (not marked as looked at: the ray may still meet them in a later cell).
      const tn = Math.min(tX, tZ, t1, best), ya = from.y + dir.y * t, yb = from.y + dir.y * tn;
      const lo = Math.min(ya, yb) - 1e-4, hi = Math.max(ya, yb) + 1e-4;
      if (list) for (const id of list) {
        if (this._stamp[id] === m || this.top[id] < lo || this.bot[id] > hi) continue;
        this._stamp[id] = m;
        this._load(id, _a, _b, _c);
        const sv = this.see[id];
        if ((mode === 'body' || mode === 'wall') && (this.kind[id] || sv >= (mode === 'wall' ? 1 : 2))) continue;
        if (mode === 'camwall' && this.furn[id]) continue;
        if ((mode === 'cam' || mode === 'camwall') && this.camThrough.length && this.camThrough.some((r) => id >= r[0] && id < r[1])) continue;
        if (sv && (mode === 'see' || mode === 'shot' || ((mode === 'cam' || mode === 'camwall') && sv === 1) || this._gone(id))) {
          if (mode === 'shot' && sv >= 2 && !this._gone(id)) {
            const d = rayTri(from, dir, _a, _b, _c);
            if (d !== null && d <= max) this.panesHit.push({ pane: this.panes[sv - 2], t: d });
          }
          continue;
        }
        const d = rayTri(from, dir, _a, _b, _c);
        if (d !== null && d < best && d <= max) { best = d; this.lastNormal.crossVectors(_e1.subVectors(_b, _a), _e2.subVectors(_c, _a)).normalize(); this.lastId = id; }
      }
      if (tX < tZ) { t = tX; tX += dtX; cx += stepX; } else { t = tZ; tZ += dtZ; cz += stepZ; }
    }
    if (mode === 'shot') { const b = best; for (let i = this.panesHit.length - 1; i >= 0; i--) if (this.panesHit[i].t > b) this.panesHit.splice(i, 1); }
    return best;
  }
}

const _m1 = new THREE.Vector3(), _m2 = new THREE.Vector3(), _mh = new THREE.Vector3(), _ms = new THREE.Vector3(), _mq = new THREE.Vector3();
// Möller–Trumbore, both faces; distance along dir or null.
// The point of triangle a b c nearest p (into out).
const _ab = new THREE.Vector3(), _ac = new THREE.Vector3(), _ap = new THREE.Vector3(), _bp = new THREE.Vector3(), _cp = new THREE.Vector3();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
function closestOnTri(p, a, b, c, out) {
  _ab.subVectors(b, a); _ac.subVectors(c, a); _ap.subVectors(p, a);
  const d1 = _ab.dot(_ap), d2 = _ac.dot(_ap);
  if (d1 <= 0 && d2 <= 0) return out.copy(a);
  _bp.subVectors(p, b);
  const d3 = _ab.dot(_bp), d4 = _ac.dot(_bp);
  if (d3 >= 0 && d4 <= d3) return out.copy(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return out.copy(a).addScaledVector(_ab, d1 / (d1 - d3));
  _cp.subVectors(p, c);
  const d5 = _ab.dot(_cp), d6 = _ac.dot(_cp);
  if (d6 >= 0 && d5 <= d6) return out.copy(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return out.copy(a).addScaledVector(_ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return out.copy(b).addScaledVector(_bp.subVectors(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const den = 1 / (va + vb + vc);
  return out.copy(a).addScaledVector(_ab, vb * den).addScaledVector(_ac, vc * den);
}

function rayTri(o, d, a, b, c) {
  _m1.subVectors(b, a); _m2.subVectors(c, a);
  _mh.crossVectors(d, _m2);
  const det = _m1.dot(_mh);
  if (Math.abs(det) < 1e-9) return null;
  const f = 1 / det;
  _ms.subVectors(o, a);
  const u = f * _ms.dot(_mh);
  if (u < 0 || u > 1) return null;
  _mq.crossVectors(_ms, _m1);
  const v = f * d.dot(_mq);
  if (v < 0 || u + v > 1) return null;
  const t = f * _m2.dot(_mq);
  return t > 1e-4 ? t : null;
}
