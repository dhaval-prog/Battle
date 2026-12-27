// Where the CPU soldiers can walk, and the way from one place to another (A* on a grid).
//
// The grid covers the play area in square cells (CELL metres). Each cell is either walkable, with the height
// of the floor there, or not (a wall, a tree trunk, a closed-in spot). It is found by spreading out from
// the open field at the grid's edge (a flood fill), one cell to the next, the way a soldier would walk: up a
// step no higher than UP, down a drop no deeper than DOWN, and only where the body fits (sample() below).
// So it follows the ground's slopes, the houses' steps and stairs and the towers' pads, and leaves out what
// nobody can walk to. One floor per cell: where floors stack (a house's upper floor), the first one reached
// from outside (the lower) is kept; the soldiers walk the rest of the way straight (see ai/enemy.js).
//
// The fill is a generator (build()), so the game can spread it over frames and not stall while loading.
// Nothing here knows about three.js or the world's meshes: sample() is given (see solidsSampler), so the
// pathfinding is tested on its own (tests/nav.test.mjs).

export const NAV = {
  cell: 0.5, // m
  up: 0.72, // m: the highest step from one cell to the next (the body steps up 0.68)
  down: 2.0, // m: the deepest drop it will walk off
  nearCost: 1.5, // extra cost of a cell beside a wall or a trunk (paths keep off them, through the middle of doors)
  maxExpand: 60000, // cells A* looks at before it gives up
  greed: 2, // A*'s guess of the way left counts double: it looks at far fewer cells (measured: the longest
  // search on the map 5 ms -> 0.7 ms), for ways about 1.5% longer
};

const SQ2 = Math.SQRT2;
// The 8 neighbours: dx, dz, cost.
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];
const NDX = NB.map((n) => n[0]), NDZ = NB.map((n) => n[1]), NCOST = NB.map((n) => n[2]);

export class NavGrid {
  // The rectangle x0..x0 + nx * cell, z0..z0 + nz * cell.
  constructor({ x0, z0, nx, nz, cell = NAV.cell }) {
    Object.assign(this, { x0, z0, nx, nz, cell });
    const n = nx * nz;
    this.h = new Float32Array(n).fill(NaN); // floor height, NaN: not walkable
    this.state = new Uint8Array(n); // 0 not looked at, 1 walkable, 2 tried and blocked
    this.near = new Uint8Array(n); // 1: beside a cell that isn't walkable
    this.region = new Int32Array(n).fill(-1); // walkable cells joined to each other share a number
    this.ready = false;
    this.greed = NAV.greed; this.nearCost = NAV.nearCost; this.maxExpand = NAV.maxExpand;
    // A*'s working arrays, reused.
    this._g = new Float32Array(n);
    this._from = new Int32Array(n);
    this._seen = new Uint32Array(n);
    this._done = new Uint32Array(n);
    this._gen = 0;
    this._heap = new Heap();
  }

  // From world metres to a cell's (column, row) and index, and back to its middle.
  col(x) { return Math.floor((x - this.x0) / this.cell); }
  row(z) { return Math.floor((z - this.z0) / this.cell); }
  idx(c, r) { return r * this.nx + c; }
  inside(c, r) { return c >= 0 && r >= 0 && c < this.nx && r < this.nz; }
  cx(i) { return this.x0 + ((i % this.nx) + 0.5) * this.cell; }
  cz(i) { return this.z0 + (Math.floor(i / this.nx) + 0.5) * this.cell; }
  walkable(i) { return this.state[i] === 1; }
  at(x, z) { const c = this.col(x), r = this.row(z); return this.inside(c, r) ? this.idx(c, r) : -1; }

  // sample(x, z, fromY): the floor's height at (x, z) for a soldier coming from a floor at fromY (at most a
  // step up from it), or NaN if the body doesn't fit there. seeds: [x, z, y] places known to be walkable
  // (default: every cell round the edge, on the field at y = 0). Yields every `chunk` cells sampled, so the
  // caller can stop for the frame; returns when the whole grid is done.
  *build(sample, { seeds = null, chunk = 400 } = {}) {
    const { nx, nz, h, state } = this, q = new Int32Array(nx * nz);
    const tried = new Float32Array(nx * nz); // the floor a blocked cell was last tried from
    let head = 0, tail = 0, n = 0;
    const visit = (i, from) => {
      const y = sample(this.cx(i), this.cz(i), from);
      n++;
      if (Number.isNaN(y) || y - from > NAV.up || from - y > NAV.down) { state[i] = 2; tried[i] = from; return; }
      state[i] = 1; h[i] = y; q[tail++] = i;
    };
    if (seeds) for (const [x, z, y] of seeds) { const i = this.at(x, z); if (i >= 0 && state[i] !== 1) visit(i, y); }
    else for (let c = 0; c < nx; c++) for (let r = 0; r < nz; r++) if (c === 0 || r === 0 || c === nx - 1 || r === nz - 1) visit(this.idx(c, r), 0);
    while (head < tail) {
      const i = q[head++], c = i % nx, r = (i - c) / nx;
      // (4 neighbours spread the fill; A* still moves diagonally between them.)
      for (let k = 0; k < 4; k++) {
        const c2 = c + NB[k][0], r2 = r + NB[k][1];
        if (!this.inside(c2, r2)) continue;
        const j = this.idx(c2, r2);
        if (state[j] === 1) continue;
        // Tried and blocked: tried again only from a floor at a different height (a house's floor inside, a
        // step above the field outside, where the base's side stops the body only from outside).
        if (state[j] === 2 && Math.abs(tried[j] - h[i]) < 0.3) continue;
        visit(j, h[i]);
        if (n % chunk === 0) yield n;
      }
    }
    // Cells beside something that isn't walkable cost more (keeps the paths off walls).
    for (let i = 0; i < nx * nz; i++) {
      if (state[i] !== 1) continue;
      const c = i % nx, r = (i - c) / nx;
      for (const [dx, dz] of NB) {
        const c2 = c + dx, r2 = r + dz;
        if (this.inside(c2, r2) && state[this.idx(c2, r2)] !== 1) { this.near[i] = 1; break; }
      }
    }
    // Regions: so a way to somewhere that can't be reached (a roof, a closed-in spot) isn't searched for at all.
    let next = 0;
    const R = this.region, stack = [];
    for (let s0 = 0; s0 < nx * nz; s0++) {
      if (state[s0] !== 1 || R[s0] >= 0) continue;
      R[s0] = next; stack.push(s0);
      while (stack.length) {
        const i = stack.pop(), c = i % nx, r = (i - c) / nx;
        for (let k = 0; k < 4; k++) {
          const c2 = c + NDX[k], r2 = r + NDZ[k];
          if (!this.inside(c2, r2)) continue;
          const j = this.idx(c2, r2);
          if (state[j] === 1 && R[j] < 0 && (this._step(i, j) || this._step(j, i))) { R[j] = next; stack.push(j); }
        }
      }
      next++;
    }
    this.ready = true;
    return n;
  }

  // Somewhere opened up (a door or furniture broken: main.js, world/townBreak.js): the cells over the box
  // (x0, z0, x1, z1, padded a cell) looked at again from the walkable ones round them, and on from there into what
  // couldn't be reached before (the room behind the door), at most maxCells; then the regions joined afresh.
  // Returns how many cells became walkable.
  reopen(x0, z0, x1, z1, sample, maxCells = 3000) {
    if (!this.ready) return 0;
    const { nx, h, state } = this, q = [], c0 = Math.max(0, this.col(x0) - 1), c1 = Math.min(nx - 1, this.col(x1) + 1), r0 = Math.max(0, this.row(z0) - 1), r1 = Math.min(this.nz - 1, this.row(z1) + 1);
    let opened = 0, looked = 0;
    const tryCell = (j, from) => {
      looked++;
      const y = sample(this.cx(j), this.cz(j), from);
      if (Number.isNaN(y) || y - from > NAV.up || from - y > NAV.down) return;
      if (state[j] !== 1) opened++;
      state[j] = 1; h[j] = y; q.push(j);
    };
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const j = this.idx(c, r);
      if (state[j] === 1) continue;
      for (let k = 0; k < 4; k++) { const c2 = c + NDX[k], r2 = r + NDZ[k]; if (!this.inside(c2, r2)) continue; const i = this.idx(c2, r2); if (state[i] === 1) { tryCell(j, h[i]); break; } }
    }
    while (q.length && looked < maxCells) {
      const i = q.shift(), c = i % nx, r = (i - c) / nx;
      for (let k = 0; k < 4; k++) { const c2 = c + NDX[k], r2 = r + NDZ[k]; if (!this.inside(c2, r2)) continue; const j = this.idx(c2, r2); if (state[j] !== 1) tryCell(j, h[i]); }
    }
    if (!opened) return 0;
    // (the walls' extra cost and the regions, again)
    this.near.fill(0);
    for (let i = 0; i < nx * this.nz; i++) {
      if (state[i] !== 1) continue;
      const c = i % nx, r = (i - c) / nx;
      for (const [dx, dz] of NB) { const c2 = c + dx, r2 = r + dz; if (this.inside(c2, r2) && state[this.idx(c2, r2)] !== 1) { this.near[i] = 1; break; } }
    }
    this.region.fill(-1);
    let next = 0; const R = this.region, stack = [];
    for (let s0 = 0; s0 < nx * this.nz; s0++) {
      if (state[s0] !== 1 || R[s0] >= 0) continue;
      R[s0] = next; stack.push(s0);
      while (stack.length) {
        const i = stack.pop(), c = i % nx, r = (i - c) / nx;
        for (let k = 0; k < 4; k++) { const c2 = c + NDX[k], r2 = r + NDZ[k]; if (!this.inside(c2, r2)) continue; const j = this.idx(c2, r2); if (state[j] === 1 && R[j] < 0 && (this._step(i, j) || this._step(j, i))) { R[j] = next; stack.push(j); } }
      }
      next++;
    }
    return opened;
  }

  // The walkable cell nearest (x, z) within maxR metres (preferring one whose floor is near y, if given; only
  // in region `region`, if given), or -1.
  nearest(x, z, maxR = 6, y = null, region = -1) {
    const c0 = this.col(x), r0 = this.row(z), R = Math.ceil(maxR / this.cell);
    let best = -1, bd = Infinity;
    for (let rad = 0; rad <= R; rad++) {
      for (let dc = -rad; dc <= rad; dc++) for (let dr = -rad; dr <= rad; dr++) {
        if (Math.max(Math.abs(dc), Math.abs(dr)) !== rad) continue; // (this ring only)
        const c = c0 + dc, r = r0 + dr;
        if (!this.inside(c, r)) continue;
        const i = this.idx(c, r);
        if (this.state[i] !== 1 || (region >= 0 && this.region[i] !== region)) continue;
        const d = Math.hypot(this.cx(i) - x, this.cz(i) - z) + (y === null ? 0 : Math.abs(this.h[i] - y) * 2);
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0 && rad * this.cell > bd) break; // (no nearer one can be further out)
    }
    return best;
  }

  // Can a soldier walk from cell a to its neighbour b (the floor's step between them)?
  _step(a, b) { const dh = this.h[b] - this.h[a]; return dh <= NAV.up && dh >= -NAV.down; }

  // The way from (sx, sz) to (gx, gz): a list of [x, z] points, the first a step along from the start and
  // the last the goal (or the walkable spot nearest it), with the corners cut where the way is clear.
  // null if there's no way (or the grid isn't ready). sy, gy: the floors' heights, where known.
  findPath(sx, sz, gx, gz, sy = null, gy = null) {
    if (!this.ready) return null;
    const s = this.nearest(sx, sz, 3, sy), g = s < 0 ? -1 : this.nearest(gx, gz, 8, gy, this.region[s]);
    if (s < 0 || g < 0) return null;
    const cells = this._astar(s, g);
    if (!cells) return null;
    const pts = this._smooth(cells);
    // The goal itself if it's on the grid's floor there; else the cell's middle.
    const last = pts[pts.length - 1], gi = this.at(gx, gz);
    if (gi === g) { last[0] = gx; last[1] = gz; }
    pts.shift(); // (the start)
    return pts.length ? pts : [last];
  }

  _astar(s, g) {
    const { nx, _g: G, _from: from, _seen: seen, _done: done, _heap: open } = this;
    const gen = ++this._gen;
    const gc = g % nx, gr = (g - gc) / nx;
    const W = this.greed, hcost = (i) => { const c = i % nx, r = (i - c) / nx, dx = Math.abs(c - gc), dz = Math.abs(r - gr); return W * (Math.max(dx, dz) + (SQ2 - 1) * Math.min(dx, dz)); };
    open.clear();
    G[s] = 0; from[s] = -1; seen[s] = gen; open.push(s, hcost(s));
    let n = 0;
    while (open.size) {
      const i = open.pop();
      if (done[i] === gen) continue;
      done[i] = gen;
      if (i === g) break;
      if (++n > this.maxExpand) return null;
      const c = i % nx, r = (i - c) / nx;
      for (let k = 0; k < 8; k++) {
        const c2 = c + NDX[k], r2 = r + NDZ[k];
        if (c2 < 0 || r2 < 0 || c2 >= nx || r2 >= this.nz) continue;
        const j = r2 * nx + c2;
        if (this.state[j] !== 1 || done[j] === gen || !this._step(i, j)) continue;
        // Diagonally only where both cells beside the move are walkable too (no cutting a wall's corner).
        if (k >= 4 && (this.state[r * nx + c2] !== 1 || this.state[r2 * nx + c] !== 1)) continue;
        const ng = G[i] + NCOST[k] + (this.near[j] ? this.nearCost : 0);
        if (seen[j] === gen && ng >= G[j]) continue;
        seen[j] = gen; G[j] = ng; from[j] = i;
        open.push(j, ng + hcost(j));
      }
    }
    if (done[g] !== gen) return null;
    const out = [];
    for (let i = g; i !== -1; i = from[i]) out.push(i);
    return out.reverse();
  }

  // Is the straight line from a to b (cell indices) walkable all the way (every cell it crosses, with no step
  // too high between them)? Checked every quarter cell.
  clear(a, b) {
    const ax = this.cx(a), az = this.cz(a), bx = this.cx(b), bz = this.cz(b);
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / (this.cell / 4));
    let prev = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n, i = this.at(ax + (bx - ax) * t, az + (bz - az) * t);
      if (i < 0 || this.state[i] !== 1) return false;
      if (i !== prev) {
        if (!this._step(prev, i)) return false;
        // Stepping diagonally from one cell to the next: both cells beside it must be walkable.
        const pc = prev % this.nx, pr = (prev - pc) / this.nx, ic = i % this.nx, ir = (i - ic) / this.nx;
        if (pc !== ic && pr !== ir && (this.state[this.idx(ic, pr)] !== 1 || this.state[this.idx(pc, ir)] !== 1)) return false;
        prev = i;
      }
    }
    return true;
  }

  // Somewhere out of a shooter's sight: the walkable spot near (fx, fz) (within maxR metres) where
  // hidden(x, y, z) says the shooter at (sx, sz) can't see a crouched soldier (its head: the floor + 1 m; with a
  // margin over the chest, so a hump in the ground that only just hides it isn't taken).
  // Spots are tried best first (near, and not towards the shooter), at most `tries` of them (hidden() casts a
  // ray: the costly part), none nearer the shooter than minD. Returns { x, z, y, low } or null; low: standing
  // up there the head is in sight (cover to peek over: crouch to hide, stand to shoot).
  findCover(fx, fz, sx, sz, hidden, { maxR = 14, minD = 6, tries = 30, stride = 2, fy = null } = {}) {
    const c0 = this.col(fx), r0 = this.row(fz), R = Math.ceil(maxR / this.cell);
    const dShooter = Math.hypot(fx - sx, fz - sz), cand = [];
    for (let dr = -R; dr <= R; dr += stride) for (let dc = -R; dc <= R; dc += stride) {
      const c = c0 + dc, r = r0 + dr;
      if (!this.inside(c, r)) continue;
      const i = this.idx(c, r);
      if (this.state[i] !== 1 || (fy !== null && Math.abs(this.h[i] - fy) > 2.5)) continue;
      const x = this.cx(i), z = this.cz(i), d = Math.hypot(x - fx, z - fz), ds = Math.hypot(x - sx, z - sz);
      if (d > maxR || ds < minD) continue;
      // Near is good; running towards the shooter to get there is not; a spot beside a wall is a little better.
      cand.push({ i, x, z, score: d + Math.max(0, dShooter - ds) * 1.5 - this.near[i] * 0.5 });
    }
    cand.sort((a, b) => a.score - b.score);
    for (let k = 0; k < cand.length && k < tries; k++) {
      const { i, x, z } = cand[k], y = this.h[i];
      if (hidden(x, y + 1, z)) return { x, z, y, low: !hidden(x, y + 1.55, z) };
    }
    return null;
  }

  // Cuts the corners: from each kept point, on to the furthest one in a clear straight line.
  _smooth(cells) {
    const keep = [cells[0]];
    let a = 0;
    while (a < cells.length - 1) {
      let b = cells.length - 1;
      // (furthest first, but no more than 40 tries back; then the next cell, which is always clear)
      const lo = a + 1;
      for (let tries = 0; b > lo && tries < 40; tries++) { if (this.clear(cells[a], cells[b])) break; b = Math.max(lo, b - Math.max(1, (b - lo) >> 2)); }
      if (b > lo && !this.clear(cells[a], cells[b])) b = lo;
      keep.push(cells[b]);
      a = b;
    }
    return keep.map((i) => [this.cx(i), this.cz(i), this.h[i]]);
  }
}

// A binary min-heap of cell indices by key.
class Heap {
  constructor() { this.i = []; this.k = []; }
  get size() { return this.i.length; }
  clear() { this.i.length = 0; this.k.length = 0; }
  push(v, key) {
    const I = this.i, K = this.k;
    let n = I.length; I.push(v); K.push(key);
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (K[p] <= key) break;
      I[n] = I[p]; K[n] = K[p]; n = p;
    }
    I[n] = v; K[n] = key;
  }
  pop() {
    const I = this.i, K = this.k, top = I[0], v = I.pop(), key = K.pop(), len = I.length;
    if (!len) return top;
    let n = 0;
    for (;;) {
      let c = 2 * n + 1;
      if (c >= len) break;
      if (c + 1 < len && K[c + 1] < K[c]) c++;
      if (K[c] >= key) break;
      I[n] = I[c]; K[n] = K[c]; n = c;
    }
    I[n] = v; K[n] = key;
    return top;
  }
}

// sample() from the world's solids (world/solids.js): the floor a step up from fromY at most, and whether the
// standing body fits there (it isn't pushed out of a wall or a trunk).
export function solidsSampler(solids) {
  const p = { x: 0, y: 0, z: 0 };
  return (x, z, fromY) => {
    const y = solids.ground(x, z, fromY);
    p.x = x; p.y = y; p.z = z;
    solids.push(p);
    return Math.abs(p.x - x) + Math.abs(p.z - z) > 0.01 ? NaN : y;
  };
}
