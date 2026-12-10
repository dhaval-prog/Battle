// Dessert: every building can be gone into and up (no three.js; buildings.js builds it). After a design is made
// (architecture.js), interiorise(d) adds to it, in the building's own plan frame:
//  - every door left open (its leaf swung back against the reveal, seen only), so you can walk in;
//  - a doorway between blocks of the building where a block has no door of its own, until every room is reached;
//  - a door into a roof-top block (a raised block) that had none;
//  - the upper floors of the two-storey blocks (slabs with a hole for the way up);
//  - in every roofed room, a way up each storey and onto the roof: a straight stair along a wall where the
//    room is long enough, else a wooden ladder up the wall, through a hatch in the slab above.
// d.slabs: [{ b, z (top), th, holes }], d.roofHoles: { b: [rect] }, d.access: [stair or ladder]. A rect is
// [x0, x1, y0, y1] (plan). Values are estimates (design choices), not taken from the drawings.
import { sideLine, SIDES } from './architecture.js';

export const INTERIOR = {
  passage: { w: 0.9, h: 2.1 }, // a doorway between two blocks (m)
  stair: { width: 0.9, maxRise: 0.22, tread: 0.27, landing: 0.75, headroom: 2.0 }, // (two risers under a step of the body: Solids STEP 0.55)
  ladder: { width: 0.5, hatch: [0.9, 1.0], small: [0.7, 0.75], rung: 0.3, off: 0.2 }, // hatch: along the wall x out from it (small: in a room under 1.7 m)
  floor: 0.2, // an upper floor's slab
  clear: { door: 1.0, minRoom: 1.05 }, // kept clear in front of a door (m); the smallest room given a way up
};

// A side's frame: (t along it, w inward from its outer face) -> plan (x, y).
export function sideXY(bl, side) {
  if (side === 'S') return (t, w) => [t, bl.y0 + w];
  if (side === 'N') return (t, w) => [t, bl.y1 - w];
  if (side === 'W') return (t, w) => [bl.x0 + w, t];
  return (t, w) => [bl.x1 - w, t];
}
const rectOf = (F, t0, t1, w0, w1) => {
  const a = F(t0, w0), b = F(t1, w1);
  return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
};
const overlaps = (a, b, pad = 0) => a[0] < b[1] + pad && a[1] > b[0] - pad && a[2] < b[3] + pad && a[3] > b[2] - pad;
const within = (a, b) => a[0] >= b[0] - 1e-6 && a[1] <= b[1] + 1e-6 && a[2] >= b[2] - 1e-6 && a[3] <= b[3] + 1e-6;
const gap = (a, b) => Math.hypot(Math.max(0, a[0] - b[1], b[0] - a[1]), Math.max(0, a[2] - b[3], b[2] - a[3]));
const r2 = (v) => Math.round(v * 1000) / 1000;
const isDoor = (o) => o.kind === 'door' || o.kind === 'gate' || o.kind === 'passage';
const roofed = (bl) => !bl.open && !bl.slope;

// Whether a block's side has its own wall (buildings.js: a side is left out where another block, higher, or as
// high and listed first, stands against all of it).
function ownWall(d, bi, side) {
  const bl = d.blocks[bi], L = sideLine(bl, side), F = sideXY(bl, side);
  for (let t = L.a0 + 0.12; t < L.a1 - 0.1; t += 0.25) {
    const [x, y] = F(t, -0.05);
    const covered = d.blocks.some((o, oi) => oi !== bi && !o.open && (o.zb ?? 0) <= (bl.zb ?? 0) + 1e-6 && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1 && (o.h > bl.h + 1e-6 || (Math.abs(o.h - bl.h) < 1e-6 && oi < bi)));
    if (!covered) return true;
  }
  return false;
}

// The room inside a block (inside its walls).
const innerOf = (bl) => [bl.x0 + bl.T, bl.x1 - bl.T, bl.y0 + bl.T, bl.y1 - bl.T];

// The rect a door keeps clear inside its block (its width and a bit, INTERIOR.clear.door deep).
function doorClear(d, o, depth = INTERIOR.clear.door) {
  const bl = d.blocks[o.b], F = sideXY(bl, o.side);
  return rectOf(F, o.at - o.w / 2 - 0.15, o.at + o.w / 2 + 0.15, 0, bl.T + depth);
}

// ---- doors and passages ----------------------------------------------------------------------------------------

function openDoors(d) {
  for (const o of d.openings) if ((o.kind === 'door' || o.kind === 'gate') && !o.open) { o.open = true; o.leaf = true; }
}

// Shared stretch of two blocks' sides: { side (of a), at, len } or null.
function shared(a, b) {
  const e = 1e-6;
  const ov = (p0, p1, q0, q1) => [Math.max(p0, q0), Math.min(p1, q1)];
  const cands = [
    [Math.abs(a.x1 - b.x0) < e, 'E', 'W', ov(a.y0, a.y1, b.y0, b.y1)],
    [Math.abs(a.x0 - b.x1) < e, 'W', 'E', ov(a.y0, a.y1, b.y0, b.y1)],
    [Math.abs(a.y1 - b.y0) < e, 'N', 'S', ov(a.x0, a.x1, b.x0, b.x1)],
    [Math.abs(a.y0 - b.y1) < e, 'S', 'N', ov(a.x0, a.x1, b.x0, b.x1)],
  ];
  for (const [ok, sa, sb, [l0, l1]] of cands) if (ok && l1 - l0 > 0) return { sa, sb, l0, l1 };
  return null;
}

// Doorways between the ground blocks until every roofed one is reached from a door or an open yard.
function addPassages(d) {
  const ground = (bl) => !(bl.zb > 0);
  const reached = new Set();
  d.blocks.forEach((bl, bi) => {
    if (!ground(bl)) return;
    if (bl.open || d.openings.some((o) => o.b === bi && isDoor(o) && Math.abs(o.z0 - (bl.zb ?? 0)) < 0.05)) reached.add(bi);
  });
  for (let pass = 0; pass < d.blocks.length; pass++) {
    let grew = false;
    d.blocks.forEach((bl, bi) => {
      if (reached.has(bi) || !ground(bl) || !roofed(bl) || Math.min(bl.x1 - bl.x0, bl.y1 - bl.y0) - 2 * bl.T < INTERIOR.clear.minRoom) return;
      for (const oi of [...reached]) {
        const o = d.blocks[oi], s = shared(bl, o);
        if (!s) continue;
        const pad = Math.max(bl.T, o.T) + 0.15, w = INTERIOR.passage.w;
        const l0 = s.l0 + pad, l1 = s.l1 - pad;
        if (l1 - l0 < w) continue;
        const z1 = Math.min(INTERIOR.passage.h, Math.min(bl.h - bl.slab, o.open ? bl.h : o.h - o.slab) - 0.25);
        if (z1 < 1.9) continue;
        const at = r2((l0 + l1) / 2);
        // (a window or slit already in that stretch of the wall gives way to it)
        for (const [b, side] of [[bi, s.sa], [oi, s.sb]]) d.openings = d.openings.filter((q) => !(q.b === b && q.side === side && !isDoor(q) && Math.abs(q.at - at) < (q.w + w) / 2 + 0.2 && q.z0 < z1));
        for (const [b, side] of [[bi, s.sa], [oi, s.sb]]) d.openings.push({ b, side, at, w, z0: 0, z1: r2(z1), kind: 'passage', arch: false, leaves: 1, open: true, inner: true });
        reached.add(bi); grew = true;
        break;
      }
    });
    if (!grew) break;
  }
}

// A door into each block on a roof that has none (a raised block), on its most open side.
function addRoofDoors(d) {
  d.blocks.forEach((bl, bi) => {
    if (!(bl.zb > 0) || !roofed(bl) || d.openings.some((o) => o.b === bi && isDoor(o))) return;
    const z1 = bl.h - bl.slab - 0.2;
    if (z1 - bl.zb < 1.85) return;
    const side = SIDES.map((s) => { const L = sideLine(bl, s); return [s, L.a1 - L.a0]; }).sort((a, c) => c[1] - a[1])[0][0];
    const L = sideLine(bl, side);
    d.openings.push({ b: bi, side, at: r2((L.a0 + L.a1) / 2), w: 0.8, z0: bl.zb, z1: r2(Math.min(bl.zb + 1.95, z1)), kind: 'door', arch: false, leaves: 1, open: true, leaf: true });
  });
}

// ---- ways up ---------------------------------------------------------------------------------------------------

// What must stay clear on the roof of block bi (a block standing on it, jars, a vent).
function roofKeep(d, bi) {
  const bl = d.blocks[bi], out = [];
  d.blocks.forEach((o, oi) => {
    if (oi === bi || Math.abs((o.zb ?? 0) - bl.h) > 0.05) return;
    out.push([o.x0 - 0.12, o.x1 + 0.12, o.y0 - 0.12, o.y1 + 0.12]);
    // and the ground in front of its door
    for (const q of d.openings) if (q.b === oi && isDoor(q)) out.push(rectOf(sideXY(o, q.side), q.at - q.w / 2 - 0.2, q.at + q.w / 2 + 0.2, -1.2, 0));
  });
  for (const e of d.extras) {
    if (e.kind === 'jars' && e.z !== undefined && Math.abs(e.z - bl.h) < 0.05) for (const [x, y] of e.pts) out.push([x - 0.5, x + 0.5, y - 0.5, y + 0.5]);
    if (e.kind === 'vent') out.push([e.x - 0.7, e.x + 0.7, e.y - 0.7, e.y + 0.7]);
  }
  return out;
}

// The best way up from floor zf to zt in block bi, clear of `keep` (rects to stay off) and `keepTop` (rects to
// stay off at the top: what stands on the roof, the hole of the way up below). Returns a stair or a ladder, or null.
function wayUp(d, bi, zf, zt, keep, keepTop, opens) {
  const bl = d.blocks[bi], room = innerOf(bl), S = INTERIOR.stair, Lr = INTERIOR.ladder;
  const H = zt - zf, n = Math.ceil(H / S.maxRise - 1e-6), rise = H / n, run = n * S.tread;
  const slab = Math.abs(zt - bl.h - 0.012) < 0.02 ? bl.slab + 0.012 : INTERIOR.floor; // (the roof's slab, or an upper floor's)
  const head = Math.max(0, Math.floor((zt - slab - S.headroom - zf) / rise)); // steps with headroom under the slab
  const best = { score: -Infinity, way: null };
  const consider = (way, score) => { if (score > best.score) Object.assign(best, { score, way }); };
  const windowsOn = (side) => opens.filter((o) => o.b === bi && o.side === side && !isDoor(o));
  for (const side of SIDES) {
    if (!ownWall(d, bi, side)) continue; // (no wall of its own there: the next block's stands beyond it)
    const L = sideLine(bl, side), F = sideXY(bl, side), T = bl.T;
    const a0 = L.a0 + T, a1 = L.a1 - T; // along the room
    const depth = side === 'S' || side === 'N' ? room[3] - room[2] : room[1] - room[0];
    // a stair: up along the wall, either way, with a landing at the top
    if (depth >= S.width + 0.6) {
      for (const dir of [1, -1]) {
        for (let s = a0 + 0.02; s + run + S.landing <= a1 + 1e-6; s += 0.25) {
          const lo = dir > 0 ? s : a1 - (s - a0) - run, hi = lo + run; // the flight from lo to hi along
          const foot = rectOf(F, lo, hi, T, T + S.width);
          const top = dir > 0 ? rectOf(F, hi, hi + S.landing, T, T + S.width) : rectOf(F, lo - S.landing, lo, T, T + S.width);
          const hole = dir > 0 ? rectOf(F, lo + head * S.tread, hi, T, T + S.width + 0.05) : rectOf(F, lo, hi - head * S.tread, T, T + S.width + 0.05);
          const approach = dir > 0 ? rectOf(F, lo - 0.6, lo, T, T + S.width) : rectOf(F, hi, hi + 0.6, T, T + S.width);
          if (!within(foot, room) || !within(top, room)) continue;
          if (keep.some((k) => overlaps(k, foot) || overlaps(k, approach)) || keepTop.some((k) => overlaps(k, top, 0.05) || overlaps(k, hole, 0.05))) continue;
          const hidden = windowsOn(side).filter((o) => o.z0 < zt && o.z1 > zf && o.at + o.w / 2 > lo && o.at - o.w / 2 < hi).length;
          const far = Math.min(3, ...keep.map((k) => gap(k, foot)));
          consider({ kind: 'stair', b: bi, side, dir, lo: r2(lo), hi: r2(hi), n, rise: r2(rise), tread: S.tread, width: S.width, zf: r2(zf), zt: r2(zt), hole }, 10 + far - hidden * 2);
        }
      }
    }
    // a ladder: up the wall to a hatch, off at the top away from the wall (or to one side in a narrow room)
    const [hl, hd] = Math.min(room[1] - room[0], room[3] - room[2]) < 1.7 ? Lr.small : Lr.hatch;
    if (depth < Math.max(hd, 0.9) + 0.05) continue;
    for (let t = a0 + hl / 2 + 0.05; t <= a1 - hl / 2 - 0.05 + 1e-6; t += 0.2) {
      const hatch = rectOf(F, t - hl / 2, t + hl / 2, T, T + hd);
      // (the ladder's foot and where you stand at it must be clear; the hatch is overhead)
      const foot = rectOf(F, t - 0.35, t + 0.35, T, T + 0.75);
      if (!within(hatch, room) || keep.some((k) => overlaps(k, foot)) || keepTop.some((k) => overlaps(k, hatch, 0.05))) continue;
      // where you get off at the top: out past the hatch, or beside it
      const offs = [[t, T + hd + 0.4], [t + hl / 2 + 0.3, T + 0.4], [t - hl / 2 - 0.3, T + 0.4]];
      let exit = null;
      for (const [et, ew] of offs) {
        const p = F(et, ew), spot = [p[0] - 0.26, p[0] + 0.26, p[1] - 0.26, p[1] + 0.26];
        if (within(spot, room) && !keepTop.some((k) => overlaps(k, spot)) && !overlaps(spot, hatch)) { exit = [et, ew]; break; }
      }
      if (!exit) continue;
      const hidden = windowsOn(side).filter((o) => o.z0 < zt && o.z1 > zf && Math.abs(o.at - t) < o.w / 2 + 0.3).length;
      const far = Math.min(3, ...keep.map((k) => gap(k, foot)));
      consider({ kind: 'ladder', b: bi, side, t: r2(t), zf: r2(zf), zt: r2(zt), exit: exit.map(r2), hole: hatch, rung: Lr.rung, off: Lr.off, width: Lr.width }, far - hidden * 2);
    }
  }
  return best.way;
}

// Adds the upper floors and a way up every storey of every roofed room on the ground.
function addWaysUp(d) {
  d.slabs = []; d.roofHoles = {}; d.access = [];
  d.blocks.forEach((bl, bi) => {
    if (!roofed(bl) || bl.zb > 0) return;
    const room = innerOf(bl);
    if (room[1] - room[0] < INTERIOR.clear.minRoom || room[3] - room[2] < INTERIOR.clear.minRoom) return;
    const storey = (bl.h - (bl.zb ?? 0)) / bl.floors;
    let below = null; // the hole of the way up from the storey below
    for (let f = 0; f < bl.floors; f++) {
      const zf = (bl.zb ?? 0) + f * storey, last = f === bl.floors - 1, zt = last ? bl.h + 0.012 : zf + storey;
      // (its doors and doorways on this floor kept clear; a doorway through to the next block is on both blocks)
      const keep = d.openings.filter((o) => o.b === bi && isDoor(o) && Math.abs(o.z0 - zf) < 0.35).map((o) => doorClear(d, o, Math.min(room[1] - room[0], room[3] - room[2]) < 1.7 ? 0.45 : INTERIOR.clear.door));
      if (below) keep.push([below[0] - 0.4, below[1] + 0.4, below[2] - 0.4, below[3] + 0.4]);
      const keepTop = last ? roofKeep(d, bi) : [];
      const way = wayUp(d, bi, zf, zt, keep, keepTop, d.openings);
      if (!way) break;
      d.access.push(way);
      if (last) (d.roofHoles[bi] ??= []).push(way.hole);
      else d.slabs.push({ b: bi, z: r2(zt), th: INTERIOR.floor, rect: room, holes: [way.hole] });
      below = way.hole;
    }
  });
}

export function interiorise(d) {
  openDoors(d);
  addPassages(d);
  addRoofDoors(d);
  addWaysUp(d);
  return d;
}
