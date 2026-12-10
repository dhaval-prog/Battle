// Dessert, Phase 3: each building's architecture, as data (no three.js): buildings.js builds it.
//
// A design is in the building's own plan frame: metres, x along its width w (east before turning), y along its
// depth d (north), z up, the footprint's middle at the origin; so the footprint is x in [-w/2, w/2], y in
// [-d/2, d/2]. A design is
//   blocks:   the masses that make the building, each { id, x0, x1, y0, y1, zb (its foot: 0 on the ground,
//             else on a roof), h (top of its walls = top of its roof slab), T (wall thickness), open (a walled
//             yard: no roof), parapet (height above h, 0 for none), crenel, slab (roof slab thickness), eave (no
//             parapet: the slab overhangs instead), floors, band (a ledge between floors), batter }.
//             The blocks on the ground tile the footprint without overlapping (a yard may hold a house).
//   openings: doors, gates, windows and slits, each { b (block index), side ('S', 'N', 'W', 'E'), at (its
//             middle along the side, in the building's x for S/N and y for W/E), w, z0, z1, kind, arch,
//             leaves (doors: 1 or 2), open (no door in it: a passage) }.
//   extras:   outside stairs, balconies, awnings, canopies, rooftop jars and spouts.
// The labelled buildings with a special form (3.3) have their own recipe below; the rest are designed from
// their masterplan entry (type, roof, features, height) with a seeded random choice for what the drawing
// doesn't show (window style, parapet height, slab thickness), so no two come out the same.
import * as P from './masterplan.js';
import { interiorise } from './interior.js';

export const SIDES = ['S', 'N', 'W', 'E'];
export const DOOR = { w: 1.0, h: 2.15 };
const WIN = { sill: 1.1 };

const rngFor = (id) => {
  let s = ([...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round2 = (v) => Math.round(v * 100) / 100;

// The side's line: its fixed coordinate, the range along it, and its outward direction (plan, building frame).
export function sideLine(bl, side) {
  if (side === 'S') return { fixed: bl.y0, a0: bl.x0, a1: bl.x1, n: [0, -1], along: 'x' };
  if (side === 'N') return { fixed: bl.y1, a0: bl.x0, a1: bl.x1, n: [0, 1], along: 'x' };
  if (side === 'W') return { fixed: bl.x0, a0: bl.y0, a1: bl.y1, n: [-1, 0], along: 'y' };
  return { fixed: bl.x1, a0: bl.y0, a1: bl.y1, n: [1, 0], along: 'y' };
}
// A point on a side (at `t` along it), `out` metres outward.
export function sidePoint(bl, side, t, out = 0) {
  const L = sideLine(bl, side);
  return L.along === 'x' ? [t, L.fixed + L.n[1] * out] : [L.fixed + L.n[0] * out, t];
}
const inBlock = (bl, [x, y]) => x > bl.x0 + 1e-6 && x < bl.x1 - 1e-6 && y > bl.y0 + 1e-6 && y < bl.y1 - 1e-6;

// Of a block's side, which of `ts` (along it) is covered by another of the building's blocks that stands at
// least as high (`minH`): that part of the side is inside the building (no window, no parapet).
export function coveredBy(design, bi, side, t, minH) {
  const bl = design.blocks[bi], p = sidePoint(bl, side, t, 0.05);
  return design.blocks.some((o, oi) => oi !== bi && (o.zb ?? 0) <= (bl.zb ?? 0) + 1e-6 && o.h >= minH && !o.open && inBlock(o, p));
}

// ---- The site: where each building's sides face (for doors and windows) --------------------------------------

let outline = null; // (worked out when first used: the town, if on, has moved the edge out by then)
function insidePoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
let _site = null;
function site() {
  if (_site) return _site;
  const rects = P.BUILDINGS.map((b) => {
    const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180;
    return { id: b.id, cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2 };
  });
  const lanes = P.LANES.flatMap((l) => P.lanePaths(l));
  _site = {
    // world plan point of a point in building b's frame
    world: (b, [x, y]) => { const r = rects.find((q) => q.id === b.id); return [r.cx + x * r.c - y * r.s, r.cy + x * r.s + y * r.c]; },
    // inside another building's footprint (grown by `pad`)
    inOther: (id, [x, y], pad = 0) => rects.some((r) => {
      if (r.id === id) return false;
      const dx = x - r.cx, dy = y - r.cy, u = dx * r.c + dy * r.s, v = -dx * r.s + dy * r.c;
      return Math.abs(u) < r.hw + pad && Math.abs(v) < r.hd + pad;
    }),
    inside: (p) => insidePoly(p, outline ??= P.SITE_OUTLINE_PX.map((q) => P.toWorld(q))),
    laneDist: (p) => Math.min(...lanes.flatMap((path) => path.slice(1).map((q, i) => segDist(p, path[i], q)))),
  };
  return _site;
}

// ---- Helpers for the recipes ------------------------------------------------------------------------------

function block(id, x0, x1, y0, y1, h, o = {}) {
  return { id, x0: round2(x0), x1: round2(x1), y0: round2(y0), y1: round2(y1), zb: 0, h, T: 0.45, open: false, parapet: 0, crenel: false, slab: 0.25, eave: false, floors: 1, band: false, batter: 0.008, ...o };
}
// Roof style from the masterplan's words, with seeded variety where it says only "flat".
function roofStyle(b, r) {
  const roof = b.roof.toLowerCase();
  const slab = round2(0.2 + r() * 0.14);
  if (roof.includes('crenellated')) return { parapet: round2(0.55 + r() * 0.25), crenel: true, slab };
  if (roof.includes('parapet')) return { parapet: round2(0.45 + r() * 0.4), slab };
  if (roof.includes('sloped')) return { parapet: 0, slab: 0.08, slope: true };
  // plain "flat": a low parapet or an overhanging slab edge
  return r() < 0.5 ? { parapet: round2(0.22 + r() * 0.16), slab } : { parapet: 0, eave: true, slab };
}

// Which side of the whole footprint a door should go on: the given side if it opens onto free ground, else
// the free side nearest a lane.
function doorSide(b, d, want, sides = SIDES, anyBlock = false) {
  const S = site(), hw = b.w / 2, hd = b.d / 2;
  const mid = { S: [0, -hd], N: [0, hd], W: [-hw, 0], E: [hw, 0] }, n = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] };
  const score = (side) => {
    const [mx, my] = mid[side], out = [mx + n[side][0] * 1.3, my + n[side][1] * 1.3];
    const wp = S.world(b, out);
    const free = !S.inOther(b.id, wp, 0.2) && S.inside(wp) && (anyBlock || blockOnSide(b, d, side) >= 0);
    return free ? S.laneDist(wp) : Infinity;
  };
  if (want && score(want) < Infinity) return want;
  const best = sides.map((s) => [s, score(s)]).sort((a, c) => a[1] - c[1])[0];
  return best[1] < Infinity ? best[0] : (want ?? 'S');
}

// The ground block with the longest stretch of `side` on the footprint's edge (where a door can go).
function blockOnSide(b, d, side) {
  const hw = b.w / 2, hd = b.d / 2, edge = { S: -hd, N: hd, W: -hw, E: hw }[side];
  let best = -1, len = 0;
  d.blocks.forEach((bl, i) => {
    if (bl.zb || bl.open) return;
    const L = sideLine(bl, side);
    if (Math.abs(L.fixed - edge) > 1e-6) return;
    if (L.a1 - L.a0 > len) { len = L.a1 - L.a0; best = i; }
  });
  return best;
}

// Door on `side` (of block bi or the best block there) at `frac` (-1..1) of the room along it.
function addDoor(d, bi, side, frac = 0, o = {}) {
  const bl = d.blocks[bi], L = sideLine(bl, side), w = o.w ?? DOOR.w, room = (L.a1 - L.a0) / 2 - bl.T - w / 2 - 0.15;
  const at = round2((L.a0 + L.a1) / 2 + clamp(frac, -1, 1) * Math.max(0, room));
  d.openings.push({ b: bi, side, at, w, z0: o.z0 ?? 0, z1: o.z1 ?? DOOR.h, kind: o.kind ?? 'door', arch: !!o.arch, leaves: o.leaves ?? 1, open: !!o.open });
  return d.openings.at(-1);
}

// Windows on every outside wall: evenly spaced, a row per floor, clear of doors and of walls that face a
// neighbour too close to see out (party walls) or one of the building's own taller blocks.
function addWindows(b, d, r, o = {}) {
  const S = site(), arch = o.arch ?? false, wW = o.w ?? round2(0.55 + r() * 0.2), wH = o.h ?? round2(wW * (1.25 + r() * 0.35));
  d.blocks.forEach((bl, bi) => {
    if (bl.open || o.skipBlocks?.includes(bl.id)) return;
    const storey = (bl.h - (bl.zb ?? 0)) / bl.floors;
    for (const side of SIDES) {
      if (o.sides && !o.sides.includes(side)) continue;
      const L = sideLine(bl, side), len = L.a1 - L.a0 - 2 * bl.T;
      const n = clamp(Math.floor((len + 0.5) / (o.spacing ?? 2.3)), 0, o.max ?? 3);
      if (!n) continue;
      for (let f = 0; f < bl.floors; f++) {
        if (o.floor !== undefined && f !== o.floor) continue;
        const z0 = round2((bl.zb ?? 0) + f * storey + (f ? 0.95 : WIN.sill)), z1 = round2(z0 + wH * (f ? 1.1 : 1));
        if (z1 > bl.h - 0.35) continue;
        for (let i = 0; i < n; i++) {
          const at = round2((L.a0 + L.a1) / 2 + (i - (n - 1) / 2) * (len / n));
          // inside the building, or looking at a wall too close by
          if (coveredBy(d, bi, side, at, z0 + 0.2)) continue;
          if (S.inOther(b.id, S.world(b, sidePoint(bl, side, at, 0.7)))) continue;
          if (d.openings.some((q) => q.b === bi && q.side === side && Math.abs(q.at - at) < (q.w + wW) / 2 + 0.35 && q.z0 < z1 && q.z1 > z0)) continue;
          d.openings.push({ b: bi, side, at, w: wW, z0, z1, kind: o.kind ?? 'window', arch, leaves: 1, open: false });
        }
      }
    }
  });
}

// Spouts (canales): wooden water spouts through the parapet, one or two per roof.
function addSpouts(b, d, r) {
  d.blocks.forEach((bl, bi) => {
    if (bl.open || bl.zb || !bl.parapet) return;
    const count = 1 + (r() < 0.4 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const side = SIDES[Math.floor(r() * 4)], L = sideLine(bl, side), at = round2(L.a0 + (0.25 + r() * 0.5) * (L.a1 - L.a0));
      if (coveredBy(d, bi, side, at, bl.h)) continue;
      d.extras.push({ kind: 'spout', b: bi, side, at, z: round2(bl.h + 0.06) });
    }
  });
}

// An outside stair up a strip of the footprint beside block bi's `side`, from its lower end to the roof.
function addStair(d, bi, side, strip, up = 1) {
  const bl = d.blocks[bi];
  d.extras.push({ kind: 'stair', b: bi, side, x0: strip[0], x1: strip[1], y0: strip[2], y1: strip[3], h: bl.h, up });
}

// ---- Special buildings (3.3), and a few with a form of their own -------------------------------------------

const RECIPES = {
  // North Gate: a low west block and a taller east block; an arched gateway with heavy double doors (south).
  B01(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2, cut = -hw + 2.8;
    d.blocks.push(block('west', -hw, cut, -hd, hd, 4.2, { parapet: 0.5, slab: 0.26 }));
    d.blocks.push(block('gate', cut, hw, -hd, hd, b.h, { parapet: 0.7, crenel: true, T: 0.55, floors: 2, slab: 0.3 }));
    addDoor(d, 1, 'S', 0, { w: 1.9, z1: 3.1, arch: true, leaves: 2, kind: 'gate' });
    addWindows(b, d, r, { arch: true, w: 0.55 });
  },
  // BLDG 03, two storeys, the tallest: a ledge between the floors, a door and small windows below, larger
  // paired windows above, a stair hut on the roof.
  B03(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('house', -hw, hw, -hd, hd, b.h, { parapet: 0.7, floors: 2, band: true, slab: 0.3, T: 0.5 }));
    d.blocks.push(block('hut', hw - 2.1, hw - 0.5, hd - 2.0, hd - 0.5, b.h + 2.2, { zb: b.h, parapet: 0, eave: true, slab: 0.18, T: 0.3 }));
    addDoor(d, 0, doorSide(b, d, 'S'), -0.3);
    addDoor(d, 1, 'S', 0, { w: 0.8, z0: b.h, z1: b.h + 1.9 });
    // ground floor: two small windows a side; upper floor: three taller arched ones
    addWindows(b, d, r, { w: 0.5, h: 0.6, max: 2, spacing: 2.6, skipBlocks: ['hut'], floor: 0 });
    addWindows(b, d, r, { w: 0.7, h: 1.2, arch: true, max: 3, spacing: 1.6, skipBlocks: ['hut'], floor: 1 });
  },
  // Courtyard House: four wings round an open courtyard, the south wing parted by a passage into it;
  // a crenellated parapet, arched windows out and onto the court.
  B05(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2, ns = 2.2, ew = 3.0, gap = 0.7;
    const o = { parapet: 0.6, crenel: true, slab: 0.28, T: 0.45 };
    d.blocks.push(block('north', -hw, hw, hd - ns, hd, b.h, o));
    d.blocks.push(block('southW', -hw, -gap, -hd, -hd + ns, b.h, o));
    d.blocks.push(block('southE', gap, hw, -hd, -hd + ns, b.h, o));
    d.blocks.push(block('west', -hw, -hw + ew, -hd + ns, hd - ns, b.h, o));
    d.blocks.push(block('east', hw - ew, hw, -hd + ns, hd - ns, b.h, o));
    d.court = { x0: -hw + ew, x1: hw - ew, y0: -hd + ns, y1: hd - ns };
    d.passage = { x0: -gap, x1: gap, y0: -hd, y1: -hd + ns };
    // the street gate is on the north lane (the passage opens south onto ground closed in by neighbours);
    // through the north hall to the court, and from the passage into the two south rooms
    addDoor(d, 0, 'N', 0, { arch: true, w: 1.4, z1: 2.4, leaves: 2 });
    addDoor(d, 1, 'E', 0.2, { arch: true });
    addDoor(d, 2, 'W', -0.2, { arch: true });
    addDoor(d, 0, 'S', 0, { arch: true });
    addWindows(b, d, r, { arch: true, w: 0.6, h: 0.9, spacing: 2.0 });
  },
  // Granary: a walled yard of thick walls with a raised, crenellated north wall; a gateway in (open) and
  // storage jars inside.
  B06(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('yard', -hw, hw, -hd, hd - 0.75, b.h, { open: true, T: 0.6, crenel: true, batter: 0.015 }));
    d.blocks.push(block('raised', -hw, hw, hd - 0.75, hd, 4.4, { T: 0.75, parapet: 0.6, crenel: true, slab: 0.3, batter: 0.015 }));
    // the gate is in the yard wall (not the raised north block), on the side nearest a lane
    const side = doorSide(b, d, null, ['S', 'E', 'W'], true);
    addDoor(d, 0, side, 0, { w: 1.5, z1: 2.4, arch: true, kind: 'gate', open: true });
    d.extras.push({ kind: 'jars', pts: [[-hw + 1.1, hd - 1.4], [-hw + 1.9, hd - 1.3], [hw - 1.2, hd - 1.4], [hw - 1.1, -hd + 1.1]] });
    d.openings.push({ b: 1, side: 'N', at: -1.2, w: 0.2, z0: 2.6, z1: 3.4, kind: 'slit', arch: false, leaves: 1, open: false }, { b: 1, side: 'N', at: 1.2, w: 0.2, z0: 2.6, z1: 3.4, kind: 'slit', arch: false, leaves: 1, open: false });
  },
  // Terroster Home: a house with a stair up its east side to the roof.
  B09(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2, sw = 1.0;
    d.blocks.push(block('house', -hw, hw - sw, -hd, hd, b.h, { parapet: 0.5, slab: 0.25 }));
    addStair(d, 0, 'E', [hw - sw, hw, -hd, hd]);
    addDoor(d, 0, 'S', -0.4);
    addWindows(b, d, r, {});
  },
  // Workshop: a wide double-doored entrance with a timber lintel and a plank awning; a vent on the roof.
  B11(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('shop', -hw, hw, -hd, hd, b.h, { parapet: 0, eave: true, slab: 0.22 }));
    const side = doorSide(b, d, 'S');
    const door = addDoor(d, 0, side, 0, { w: 2.2, z1: 2.45, leaves: 2 });
    d.extras.push({ kind: 'awning', b: 0, side, at: door.at, len: 3.0, z: 2.75, depth: 1.1, cloth: false });
    d.extras.push({ kind: 'vent', x: -hw + 1.2, y: hd - 1.1, z: b.h + 0.22 });
    addWindows(b, d, r, { w: 0.9, h: 0.6, max: 2 });
  },
  // South Bastion: L-shaped (west and south wings) with a taller corner tower in the south-west and a walled
  // yard in the north-east; thick battered walls, crenellations, slit windows.
  B12(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2, t = 2.8;
    const o = { T: 0.7, parapet: 0.7, crenel: true, slab: 0.3, batter: 0.02 };
    d.blocks.push(block('tower', -hw, -hw + t, -hd, -hd + t, b.h + 1.6, { ...o, parapet: 0.8 }));
    d.blocks.push(block('south', -hw + t, hw, -hd, -hd + t, b.h, o));
    d.blocks.push(block('west', -hw, -hw + 3.4, -hd + t, hd, b.h, o));
    d.blocks.push(block('yard', -hw + 3.4, hw, -hd + t, hd, 2.4, { T: 0.6, open: true, crenel: true, batter: 0.02 }));
    addDoor(d, 1, 'S', 0.3, { w: 1.3, z1: 2.5, arch: true, leaves: 2 });
    addDoor(d, 3, 'E', 0, { w: 1.2, z1: 2.1, kind: 'gate', open: true });
    addWindows(b, d, r, { kind: 'slit', w: 0.2, h: 0.9, spacing: 1.8 });
  },
  // Well House (the blueprint's second BLDG 16): stepped blocks west to east, and a porch with a timber canopy
  // at the east end.
  B16B(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('west', -hw, -hw + 3.6, -hd, hd, b.h, { parapet: 0.45, slab: 0.25 }));
    d.blocks.push(block('middle', -hw + 3.6, hw - 2.2, -hd, hd - 0.8, 3.3, { parapet: 0.35, slab: 0.22 }));
    d.blocks.push(block('store', hw - 2.2, hw, hd - 2.0, hd, 2.6, { parapet: 0, eave: true, slab: 0.18 }));
    d.extras.push({ kind: 'canopy', x0: hw - 2.2, x1: hw, y0: -hd, y1: hd - 2.0, z: 2.55, posts: true });
    addDoor(d, 1, 'E', -0.3);
    addDoor(d, 0, doorSide(b, d, 'S') === 'N' ? 'N' : 'S', 0.2);
    addWindows(b, d, r, {});
  },
  // North-East Fort: a tall main keep, a lower east wing and a taller corner turret in the north-east;
  // crenellated parapets all round and a wooden balcony on the west at the upper floor.
  B19(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2, bal = 1.0, t = 2.6;
    const o = { T: 0.6, parapet: 0.75, crenel: true, slab: 0.3, floors: 2, band: true, batter: 0.015 };
    d.blocks.push(block('keep', -hw + bal, hw - t, -hd, hd, b.h, o));
    d.blocks.push(block('wing', hw - t, hw, -hd, hd - t, 6.0, { ...o, floors: 2 }));
    d.blocks.push(block('turret', hw - t, hw, hd - t, hd, b.h + 1.4, { ...o, parapet: 0.8, floors: 2 }));
    const storey = b.h / 2;
    d.extras.push({ kind: 'balcony', b: 0, side: 'W', at: 0, len: b.d - 1.6, z: storey, depth: bal, roof: true });
    d.openings.push({ b: 0, side: 'W', at: 0, w: 1.0, z0: storey, z1: storey + 2.1, kind: 'door', arch: false, leaves: 1, open: false });
    const ds = doorSide(b, d, 'S');
    addDoor(d, blockOnSide(b, d, ds), ds, 0, { w: 1.4, z1: 2.6, arch: true, leaves: 2 });
    addWindows(b, d, r, { kind: 'slit', w: 0.22, h: 1.0, spacing: 1.7 });
  },
  // Walled Compound: long crenellated walls round a yard (an open gateway) and a house inside.
  U17(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('yard', -hw, hw, -hd, hd, b.h, { open: true, T: 0.45, crenel: true }));
    d.blocks.push(block('house', hw - 4.0, hw - 0.9, hd - 3.6, hd - 0.9, 4.4, { parapet: 0.4, slab: 0.24 }));
    d.inner = [1];
    addDoor(d, 0, doorSide(b, d, 'S'), -0.4, { w: 1.6, z1: 2.3, kind: 'gate', open: true });
    addDoor(d, 1, 'S', -0.2);
    addWindows(b, d, r, { max: 1 });
  },
  // West Lean-to: a small shed with a roof of sloping boards.
  U05(b, r, d) {
    const hw = b.w / 2, hd = b.d / 2;
    d.blocks.push(block('shed', -hw, hw, -hd, hd, b.h, { T: 0.25, parapet: 0, eave: false, slab: 0.08, slope: true }));
    addDoor(d, 0, doorSide(b, d, null), 0, { w: 0.8, z1: 1.8 });
  },
};

// ---- Every other building, from its masterplan entry ---------------------------------------------------------

function generic(b, r, d) {
  const hw = b.w / 2, hd = b.d / 2, f = b.features.join(' ').toLowerCase(), type = b.type.toLowerCase(), roofWords = b.roof.toLowerCase();
  // Open, roofless ones (the town's quarters): a walled yard or granary is one open enclosure with a gate; a ruin
  // is two open shells whose walls have come down to two heights, with a gap for a doorway.
  if (roofWords.startsWith('open')) {
    const crenel = roofWords.includes('crenellated'), T = round2(type === 'ruin' ? 0.42 : crenel ? 0.55 : 0.32);
    if (type === 'ruin') {
      const alongX = b.w >= b.d, k = round2(0.42 + r() * 0.2), low = round2(Math.max(1.1, b.h * (0.45 + r() * 0.15)));
      const o = { open: true, T, batter: 0.012 };
      if (alongX) { const cut = round2(-hw + b.w * k); d.blocks.push(block('shell', -hw, cut, -hd, hd, b.h, o), block('fallen', cut, hw, -hd, hd, low, o)); }
      else { const cut = round2(-hd + b.d * k); d.blocks.push(block('shell', -hw, hw, -hd, cut, b.h, o), block('fallen', -hw, hw, cut, hd, low, o)); }
      const outer = alongX ? [['S', 'N', 'W'], ['S', 'N', 'E']] : [['W', 'E', 'S'], ['W', 'E', 'N']]; // (not the side they share)
      for (let bi = 0; bi < 2; bi++) addDoor(d, bi, doorSide(b, d, null, outer[bi], true), (r() - 0.5) * 0.6, { w: 1.1, z1: Math.min(2.1, d.blocks[bi].h + 0.4), kind: 'gate', open: true });
    } else {
      d.blocks.push(block('yard', -hw, hw, -hd, hd, b.h, { open: true, T, crenel, batter: 0.012 }));
      addDoor(d, 0, doorSide(b, d, 'S', SIDES, true), (r() - 0.5) * 0.6, { w: 1.4, z1: Math.min(2.3, b.h + 0.4), kind: 'gate', open: true });
    }
    return;
  }
  const style = roofStyle(b, r);
  const small = b.w * b.d < 6;
  const T = small ? 0.3 : round2(0.4 + r() * 0.12);
  const two = type.includes('two storeys') || (b.h >= 5.4 && !small);
  const base = { ...style, T, floors: two ? 2 : 1, band: type.includes('two storeys') && r() < 0.6, batter: 0.006 + r() * 0.006 };
  // Strips kept for an outside stair or a balcony (inside the footprint).
  let x0 = -hw, x1 = hw, y0 = -hd, y1 = hd;
  const stair = /outside stair (east|west)/.exec(f)?.[1], balcony = /balcony (south|west|east|north)/.exec(f)?.[1];
  const SW = 1.0;
  if (stair === 'east') x1 -= SW; else if (stair === 'west') x0 += SW;
  if (balcony === 'west') x0 += 0.9; else if (balcony === 'east') x1 -= 0.9; else if (balcony === 'south') y0 += 0.9; else if (balcony === 'north') y1 -= 0.9;

  const annex = /annex (west|east)|(west|east) annex/.exec(f);
  if (annex) {
    // the main block and a lower annex on one side (its south part)
    const side = annex[1] ?? annex[2], aw = clamp(b.w * 0.32, 1.4, 2.2), ad = round2(b.d * (0.5 + r() * 0.15));
    const cut = side === 'west' ? x0 + aw : x1 - aw;
    if (side === 'west') d.blocks.push(block('main', cut, x1, y0, y1, b.h, base), block('annex', x0, cut, y0, y0 + ad, round2(Math.max(2.5, b.h * 0.62)), { ...base, floors: 1, band: false }));
    else d.blocks.push(block('main', x0, cut, y0, y1, b.h, base), block('annex', cut, x1, y0, y0 + ad, round2(Math.max(2.5, b.h * 0.62)), { ...base, floors: 1, band: false }));
  } else if (type.includes('two blocks') || roofWords.includes('stepped') || roofWords.includes('notched')) {
    // two blocks of different heights: across the longer side, the taller at the back (north or east) unless
    // the features say otherwise
    const alongX = x1 - x0 >= y1 - y0, k = round2(0.45 + r() * 0.15), low = round2(Math.max(2.6, b.h * (0.68 + r() * 0.12)));
    if (roofWords.includes('notched')) {
      // a notch out of one corner: a full-height L in two blocks with a low corner block
      const cx = round2(x0 + (x1 - x0) * 0.62), cy = round2(y0 + (y1 - y0) * 0.45);
      d.blocks.push(block('main', x0, x1, cy, y1, b.h, base), block('front', x0, cx, y0, cy, b.h, base), block('notch', cx, x1, y0, cy, low, { ...base, floors: 1, band: false }));
    } else if (alongX) {
      const cut = round2(x0 + (x1 - x0) * k);
      d.blocks.push(block('low', x0, cut, y0, y1, low, { ...base, floors: 1, band: false }), block('high', cut, x1, y0, y1, b.h, base));
    } else {
      const cut = round2(y0 + (y1 - y0) * k);
      d.blocks.push(block('low', x0, x1, y0, cut, low, { ...base, floors: 1, band: false }), block('high', x0, x1, cut, y1, b.h, base));
    }
  } else {
    d.blocks.push(block('main', x0, x1, y0, y1, b.h, base));
  }
  // On the roof: an inner raised block, or now and then a stair hut (houses tall enough to have a roof terrace)
  const main = d.blocks.findIndex((q) => q.id === 'main' || q.id === 'high'), mb = d.blocks[main >= 0 ? main : 0];
  if (f.includes('inner raised block')) {
    d.blocks.push(block('raised', round2(mb.x0 + 1.1), round2(mb.x1 - 1.1), round2(mb.y0 + 1.1), round2(mb.y1 - 1.1), round2(mb.h + 1.3), { zb: mb.h, T: 0.35, parapet: 0.4, crenel: true, slab: 0.2 }));
  } else if (!stair && mb.parapet && b.h >= 4.4 && (mb.x1 - mb.x0) > 3.6 && (mb.y1 - mb.y0) > 3.4 && r() < 0.4) {
    const hx = r() < 0.5 ? mb.x0 + mb.T + 0.1 : mb.x1 - mb.T - 1.7, hy = mb.y1 - mb.T - 1.6;
    d.blocks.push(block('hut', round2(hx), round2(hx + 1.6), round2(hy), round2(hy + 1.5), round2(mb.h + 2.1), { zb: mb.h, T: 0.25, parapet: 0, eave: true, slab: 0.16 }));
    const hut = d.blocks.length - 1;
    addDoor(d, hut, 'S', 0, { w: 0.75, z0: mb.h, z1: mb.h + 1.85 });
  }

  // The door: the side the features give, else the free side nearest a lane.
  const given = /doorway (south|north|east|west)/.exec(f)?.[1];
  const want = given ? given[0].toUpperCase() : null;
  // (a shop front opens under its balcony)
  const side = balcony && f.includes('shop front') ? balcony[0].toUpperCase() : doorSide(b, d, want);
  let bi = blockOnSide(b, d, side);
  if (bi < 0) bi = 0;
  const arched = f.includes('arched door') || f.includes('arched doorway') || (f.includes('arched') && r() < 0.6) || r() < 0.2;
  const door = d.blocks[bi].floors === 1 && d.blocks[bi].h < 3 ? { w: 0.85, z1: 1.95 } : {};
  const theDoor = addDoor(d, bi, side, (r() - 0.5) * 0.8, { arch: arched, ...door, ...(f.includes('shop front') ? { w: 1.8, leaves: 2, z1: 2.4 } : {}) });

  if (stair) addStair(d, 0, stair === 'east' ? 'E' : 'W', stair === 'east' ? [x1, hw, -hd, hd] : [-hw, x0, -hd, hd]);
  if (balcony) {
    const sd = balcony[0].toUpperCase(), bl = d.blocks[0], L = sideLine(bl, sd), storey = round2((bl.h) / 2);
    d.extras.push({ kind: 'balcony', b: 0, side: sd, at: round2((L.a0 + L.a1) / 2), len: round2(Math.min(L.a1 - L.a0 - 0.6, 3.4)), z: storey, depth: 0.9, roof: f.includes('canopy') });
    d.openings.push({ b: 0, side: sd, at: round2((L.a0 + L.a1) / 2), w: 0.95, z0: storey, z1: round2(storey + 2.05), kind: 'door', arch: false, leaves: 1, open: false });
  }
  if (f.includes('awning') || f.includes('door shelter')) {
    d.extras.push({ kind: 'awning', b: theDoor.b, side: theDoor.side, at: theDoor.at, len: round2(f.includes('door shelter') ? 1.8 : 2.6), z: round2(theDoor.z1 + 0.45), depth: 0.9, cloth: f.includes('awning'), color: Math.floor(r() * 3) });
  }
  addWindows(b, d, r, { arch: f.includes('arched windows') || f.includes('arched openings') || r() < 0.3, sides: f.includes('windows west') && small ? ['W'] : undefined });
  if (f.includes('arched openings south')) {
    // a row of arched openings on the south front at ground level (an arcade look)
    const bl = d.blocks[0], L = sideLine(bl, 'S');
    for (const k of [-1, 1]) {
      const at = round2((L.a0 + L.a1) / 2 + k * (L.a1 - L.a0) * 0.3);
      if (!d.openings.some((q) => q.b === 0 && q.side === 'S' && Math.abs(q.at - at) < 1.2 && q.z0 < 2.4)) d.openings.push({ b: 0, side: 'S', at, w: 0.9, z0: 0.6, z1: 2.3, kind: 'window', arch: true, leaves: 1, open: false });
    }
  }
}

// The design of building b (a masterplan entry).
const _designs = new Map();
export function design(b) {
  if (_designs.has(b.id)) return _designs.get(b.id);
  const r = rngFor(b.id);
  const d = { id: b.id, w: b.w, d: b.d, h: b.h, blocks: [], openings: [], extras: [], windowStyle: r() < 0.35 ? 'shutter' : 'void', lintels: r() < 0.5 };
  (RECIPES[b.id] ?? generic)(b, r, d);
  addSpouts(b, d, r);
  if (d.blocks.some((bl) => !bl.open && bl.parapet && !bl.zb) && r() < 0.45) {
    const bl = d.blocks.find((q) => !q.open && q.parapet && !q.zb);
    d.extras.push({ kind: 'jars', z: bl.h, pts: [[round2(bl.x0 + bl.T + 0.4), round2(bl.y1 - bl.T - 0.4)], ...(r() < 0.5 ? [[round2(bl.x0 + bl.T + 0.9), round2(bl.y1 - bl.T - 0.35)]] : [])] });
  }
  // every building gone into and up: open doors, doorways between its blocks, upper floors, stairs and ladders
  interiorise(d);
  _designs.set(b.id, d);
  return d;
}
