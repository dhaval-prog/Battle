// Dessert: the town (Settings > Dessert size: Town; docs/dessert/CHANGES-3.md). The village from the drawings stays
// exactly as it is, in the middle; the site doubles in width and depth (the drawn outline scaled 2x about its
// middle: about 120 x 105 m) and four new quarters are laid out round it from the village's own building types,
// so nothing is stretched. No new market: the village's market stays the only one.
//   - a ring road just outside the village's old edge, the village's lanes carried out to it, two roads out from
//     it in each quarter across a second, outer ring street;
//   - North: a dense residential quarter, two-storey houses in terraces with narrow alleys between them;
//   - East: a fort quarter, forts, bastions and a walled granary, crenellated, and a wall along the outer edge
//     with a gate (two bastions either side of the road);
//   - South: farmsteads, low houses each with a walled yard, palm groves, a third well and a threshing floor;
//   - West: a ruined edge, roofless shells with their walls broken down to two heights, rubble and low walls,
//     and a walled cemetery.
// It is all worked out (seeded: the same every time) and added to the masterplan's lists before anything is
// built (useTown, called once, first). The values are design choices (estimated), not from the drawings.
import * as P from './masterplan.js';
import { PERIMETER, DECOR } from './landscapeplan.js';

export const TOWN = {
  k: 2, // the site this many times as wide and as deep
  seed: 20261210,
  ring: { off: 3.6, width: [3.0, 3.4] }, // m outside the village's edge; its width
  road: { width: [2.6, 3.0] }, // the roads out and the outer ring street
  edge: 2.8, // m: buildings at least this far inside the new edge
  clear: { lane: 0.35, building: 0.1, tree: 1.0, well: 2.0, space: 0.8 }, // m kept clear round each
  max: 74, // new buildings at most (the phones' budget)
  quarters: {
    N: { a: 90, name: 'North quarter' },
    E: { a: 0, name: 'Fort quarter' },
    S: { a: 270, name: 'Farmsteads' },
    W: { a: 180, name: 'Ruined edge' },
  },
};

let on = false;
export const townOn = () => on;

// ---- small 2D helpers (plan metres, x east, y north) ------------------------------------------------------------
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t;
const fromWorld = ([x, y]) => {
  const { x0, x1, y0, y1 } = P.SITE.px, s = P.SCALES[P.SITE.use];
  return [+((x0 + x1) / 2 + (x * (x1 - x0)) / s.w).toFixed(2), +((y0 + y1) / 2 - (y * (y1 - y0)) / s.d).toFixed(2)];
};
function rectAt([cx, cy], rot, w, d) {
  const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
}
// Overlap depth of two convex polygons (0: apart), by separating axes.
function overlap(A, B) {
  let min = Infinity;
  for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    let nx = y0 - y1, ny = x1 - x0; const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of A) { const p = x * nx + y * ny; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const [x, y] of B) { const p = x * nx + y * ny; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return 0;
    min = Math.min(min, o);
  }
  return min;
}
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function insidePoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Distance between two polygons (0 if they overlap).
function polyDist(A, B) {
  if (overlap(A, B) > 0) return 0;
  let m = Infinity;
  for (const [P1, P2] of [[A, B], [B, A]]) for (const p of P1) for (let i = 0; i < P2.length; i++) m = Math.min(m, segDist(p, P2[i], P2[(i + 1) % P2.length]));
  return m;
}
// Distance from a polyline to a polygon.
function lineToPoly(pts, poly) {
  let m = Infinity;
  for (let i = 1; i < pts.length; i++) {
    for (const p of poly) m = Math.min(m, segDist(p, pts[i - 1], pts[i]));
    for (let j = 0; j < poly.length; j++) { m = Math.min(m, segDist(pts[i], poly[j], poly[(j + 1) % poly.length])); }
    // (crossing)
    if (insidePoly(pts[i], poly)) return 0;
  }
  return m;
}
// The radius of a closed outline along the direction at angle a (radians) from the middle.
function radiusOf(poly, a) {
  const dx = Math.cos(a), dy = Math.sin(a);
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (p[0] * ey - p[1] * ex) / den, u = (p[0] * dy - p[1] * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return best;
}
const quarterOf = (a) => { const d = (((a * 180) / Math.PI) % 360 + 360) % 360; return d >= 45 && d < 135 ? 'N' : d >= 135 && d < 225 ? 'W' : d >= 225 && d < 315 ? 'S' : 'E'; };

// ---- the plan ------------------------------------------------------------------------------------------------
// Worked out once; returns what useTown adds (also for the tools and tests, without changing anything).
let _plan = null;
export function townPlan() {
  if (_plan) return _plan;
  const r = rng(TOWN.seed), pick = (a) => a[Math.floor(r() * a.length)], range = ([a, b]) => lerp(a, b, r());
  const W = (p) => P.toWorld(p);
  const village = P.SITE_OUTLINE_PX.map(W);
  const cx = (P.SITE.px.x0 + P.SITE.px.x1) / 2, cy = (P.SITE.px.y0 + P.SITE.px.y1) / 2;
  const outlinePx = P.SITE_OUTLINE_PX.map(([x, y]) => [+(cx + (x - cx) * TOWN.k).toFixed(1), +(cy + (y - cy) * TOWN.k).toFixed(1)]);
  const town = outlinePx.map(W);
  // The village's reach at each angle: its edge, or past it where a building bulges the edge out.
  const SP = 120, reach = new Float32Array(SP);
  for (let s = 0; s < SP; s++) reach[s] = radiusOf(village, (s / SP) * Math.PI * 2);
  for (const b of P.BUILDINGS) for (const [x, y] of rectAt(P.placed(b), b.rot, b.w, b.d)) {
    const s = Math.round((((Math.atan2(y, x) / (Math.PI * 2)) % 1 + 1) % 1) * SP) % SP;
    reach[s] = Math.max(reach[s], Math.hypot(x, y) + 1.4);
  }
  const reachAt = (a) => { const f = (((a / (Math.PI * 2)) % 1 + 1) % 1) * SP, i = Math.floor(f); let m = 0; for (let o = -3; o <= 4; o++) m = Math.max(m, reach[(i + o + SP) % SP]); return m; };
  const townR = (a) => radiusOf(town, a);
  const ringR = (a) => reachAt(a) + TOWN.ring.off + TOWN.ring.width[1] / 2;

  const lanes = [], buildings = [], trees = [], wells = [], spaces = [], objects = [], decor = [];
  // The ring road (closed), smoothed.
  const ring = [];
  for (let s = 0; s < 72; s++) { const a = (s / 72) * Math.PI * 2; let rr = 0; for (let o = -1; o <= 1; o++) rr += ringR(a + (o * Math.PI) / 72) / 3; ring.push([+(Math.cos(a) * rr).toFixed(2), +(Math.sin(a) * rr).toFixed(2)]); }
  ring.push(ring[0]);
  lanes.push({ id: 'RING', name: 'Ring Road', width: TOWN.ring.width, measured: false, town: true, paths: [], m: [ring] });
  // The village's lanes carried out to the ring where they end at its edge.
  let nc = 0;
  for (const L of P.LANES) for (const pts of P.lanePaths(L)) for (const end of [pts[0], pts.at(-1)]) {
    const a = Math.atan2(end[1], end[0]), rr = Math.hypot(...end);
    if (rr < radiusOf(village, a) - 4.5) continue;
    const to = [Math.cos(a) * ringR(a), Math.sin(a) * ringR(a)];
    if (Math.hypot(to[0] - end[0], to[1] - end[1]) < 1) continue;
    lanes.push({ id: `LINK${++nc}`, name: `${L.name} (out to the ring)`, width: [L.width[0], L.width[1]], measured: false, town: true, paths: [], m: [[end, to].map((p) => p.map((v) => +v.toFixed(2)))] });
  }
  const linkAngles = lanes.filter((l) => l.id.startsWith('LINK')).map((l) => Math.atan2(l.m[0][1][1], l.m[0][1][0]));
  // A second ring street half way out, and two roads out in each quarter (from the ring to the edge, across it).
  const midR = (a) => lerp(ringR(a), townR(a) - TOWN.edge, 0.5) + 0.6;
  const mid = [];
  for (let s = 0; s < 96; s++) { const a = (s / 96) * Math.PI * 2; mid.push([+(Math.cos(a) * midR(a)).toFixed(2), +(Math.sin(a) * midR(a)).toFixed(2)]); }
  mid.push(mid[0]);
  lanes.push({ id: 'MIDRING', name: 'Outer Ring Street', width: TOWN.road.width, measured: false, town: true, paths: [], m: [mid] });
  const roadsOut = {};
  for (const [q, Q] of Object.entries(TOWN.quarters)) {
    roadsOut[q] = [];
    for (const off of [-19, 19]) {
      let a = ((Q.a + off) * Math.PI) / 180;
      // (not on top of a lane carried out: moved round a little)
      for (const la of linkAngles) { const d = Math.atan2(Math.sin(a - la), Math.cos(a - la)); if (Math.abs(d) < 0.12) a = la + Math.sign(d || 1) * 0.12; }
      a = (Q.a * Math.PI) / 180 + Math.atan2(Math.sin(a - (Q.a * Math.PI) / 180), Math.cos(a - (Q.a * Math.PI) / 180)); // (kept within the quarter's turn)
      const r0 = ringR(a), r1 = townR(a) - 2.5;
      const pts = [];
      for (let k = 0; k <= 4; k++) { const rr = lerp(r0, r1, k / 4); pts.push([+(Math.cos(a) * rr).toFixed(2), +(Math.sin(a) * rr).toFixed(2)]); }
      const id = `${q}${off < 0 ? 'A' : 'B'}`;
      lanes.push({ id: `ROAD_${id}`, name: `${Q.name} road ${off < 0 ? 1 : 2}`, width: TOWN.road.width, measured: false, town: true, paths: [], m: [pts] });
      roadsOut[q].push({ a, r0, r1, pts });
    }
  }
  const allLanes = [...P.LANES, ...lanes].flatMap((l) => P.lanePaths(l).map((pts) => ({ pts, half: l.width[1] / 2 })));

  // Open ground kept clear first (so the buildings go round it): a threshing floor in the south, a cemetery in
  // the west, a third well in the south.
  const spaceFeet = [];
  const freeFor = (poly, pad) => poly.every((p) => { const a = Math.atan2(p[1], p[0]); return Math.hypot(...p) < townR(a) - TOWN.edge && Math.hypot(...p) > ringR(a) + 1; })
    && allLanes.every((L) => lineToPoly(L.pts, poly) > L.half + pad)
    && [...P.BUILDINGS.map((b) => rectAt(P.placed(b), b.rot, b.w, b.d)), ...buildings.map((b) => b.R), ...spaceFeet].every((R) => polyDist(R, poly) > pad);
  const findSpot = (q, w, d, pad, tries = 400) => {
    const Q = TOWN.quarters[q];
    for (let k = 0; k < tries; k++) {
      const a = ((Q.a + (r() - 0.5) * 70) * Math.PI) / 180, rr = lerp(ringR(a) + 4, townR(a) - TOWN.edge - 3, r());
      const at = [Math.cos(a) * rr, Math.sin(a) * rr], rot = (a * 180) / Math.PI + 90, R = rectAt(at, rot, w, d);
      if (freeFor(R, pad)) return { at: at.map((v) => +v.toFixed(2)), rot: +rot.toFixed(1), R, w, d };
    }
    return null;
  };
  const thresh = findSpot('S', 7, 7, 1.2, 1500) ?? findSpot('S', 6, 6, 1.0, 1500) ?? findSpot('E', 6, 6, 1.0, 1500);
  if (thresh) { spaces.push({ id: 'THRESH', name: 'Threshing floor', px: fromWorld(thresh.at), rot: thresh.rot, w: thresh.w, d: thresh.d, measured: false, town: true, note: 'packed earth, kept open' }); spaceFeet.push(thresh.R);
    // its edge: a ring of stones round the packed earth (the floor itself is the levelled ground)
    // (a kerb of low stone blocks, 14 round the ring, a gap left for the way in)
    for (let k = 0; k < 14; k++) {
      if (k === 10) continue;
      const a = (k / 14) * Math.PI * 2, rr = thresh.w / 2 - 0.5, seg = 2 * rr * Math.sin(Math.PI / 14);
      objects.push({ id: `TK${k + 1}`, kind: 'low wall', px: fromWorld([thresh.at[0] + Math.cos(a) * rr, thresh.at[1] + Math.sin(a) * rr]), rot: +((a * 180) / Math.PI + 90).toFixed(1), w: +seg.toFixed(2), d: 0.3, h: 0.3, town: true });
    }
  }
  const cem = findSpot('W', 10.6, 8.6, 0.6, 1500) ?? findSpot('W', 10.2, 8.2, 0.4, 2500); // (levelled 0.8 m past its 9 x 7 m wall all round, so the wall stands on flat ground)
  if (cem) {
    spaces.push({ id: 'CEMETERY', name: 'Cemetery', px: fromWorld(cem.at), rot: cem.rot, w: cem.w, d: cem.d, measured: false, town: true, note: 'a walled cemetery' });
    spaceFeet.push(cem.R);
    // its low wall (four sides, a gap in the south one)
    const a = (cem.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [cem.at[0] + u * c - v * s, cem.at[1] + u * s + v * c];
    const side = (id, u, v, w, rot, d = w < 1 ? 0.16 : 0.4, h = w < 1 ? 0.7 : 1.0) => objects.push({ id, kind: 'low wall', px: fromWorld(at(u, v)), rot: +(cem.rot + rot).toFixed(1), w, d, h, town: true });
    side('CW1', 0, 3.5, 9, 0); side('CW2', -4.5, 0, 7, 90); side('CW3', 4.5, 0, 7, 90); side('CW4', -2.85, -3.5, 3.3, 0); side('CW5', 2.85, -3.5, 3.3, 0);
    // headstones: two rows of small upright slabs, facing the gap
    for (let k = 0; k < 10; k++) side(`CS${k + 1}`, -3.2 + (k % 5) * 1.6 + (r() - 0.5) * 0.3, (k < 5 ? 1.6 : -0.6) + (r() - 0.5) * 0.3, 0.55, (r() - 0.5) * 12);
  }
  const wellSpot = findSpot('S', 3.6, 3.6, 1.6);
  if (wellSpot) { wells.push({ id: 'WELL03', name: 'South Well (farmsteads)', px: fromWorld(wellSpot.at), dia: 1.8, measured: false, town: true }); spaceFeet.push(rectAt(wellSpot.at, 0, 5.4, 5.4)); }

  // The buildings, along both sides of each road (the ring's outer side only).
  const KINDS = {
    N: () => ({ type: 'house, two storeys', h: range([6.0, 8.8]), w: range([4.4, 6.4]), d: range([4.6, 6.4]), roof: pick(['flat, parapet', 'flat, parapet', 'flat']), features: [pick(['arched windows', 'windows', 'small windows']), ...(r() < 0.25 ? ['wooden balcony (south)'] : [])], terrace: 0.6, alley: [1.4, 1.9] }),
    E: () => pick([
      () => ({ type: 'fort', h: range([6.2, 7.4]), w: range([7.5, 9.2]), d: range([6.2, 7.4]), roof: 'flat, crenellated parapet', features: ['crenellations', 'thick walls'], terrace: 0.2, alley: [1.6, 2.4] }),
      () => ({ type: 'bastion', h: range([4.6, 5.6]), w: range([6.5, 8.2]), d: range([5.6, 6.6]), roof: 'flat, crenellated parapet', features: ['thick walls', 'fortified look'], terrace: 0.2, alley: [1.6, 2.4] }),
      () => ({ type: 'granary (walled yard)', h: range([2.8, 3.3]), w: range([5.5, 6.5]), d: range([4.2, 5.0]), roof: 'open walled enclosure, crenellated', features: ['thick perimeter walls'], terrace: 0.3, alley: [1.6, 2.4] }),
      () => ({ type: 'house', h: range([4.2, 5.2]), w: range([5.0, 6.5]), d: range([4.6, 5.8]), roof: 'flat, crenellated parapet', features: ['small windows'], terrace: 0.5, alley: [1.5, 2.0] }),
    ])(),
    S: () => ({ type: 'house', h: range([3.4, 4.4]), w: range([5.0, 7.2]), d: range([4.4, 5.8]), roof: pick(['flat', 'flat, parapet']), features: [pick(['doorway south', 'wide doorway', 'small annex west']), 'farmstead'], terrace: 0, alley: [3.0, 6.0], yard: true }),
    W: () => ({ type: 'ruin', h: range([1.8, 3.4]), w: range([4.2, 6.6]), d: range([4.0, 5.8]), roof: 'open (ruined, roofless)', features: ['half-fallen walls'], terrace: 0.15, alley: [1.6, 3.2] }),
  };
  const count = { N: 0, E: 0, S: 0, W: 0 }, NAMES = { N: 'House', E: 'Fort quarter', S: 'Farmstead', W: 'Ruin' };
  const place = (q, k, at, rot) => {
    const R = rectAt(at, rot, k.w, k.d);
    const ok = R.every((p) => { const a = Math.atan2(p[1], p[0]); return Math.hypot(...p) < townR(a) - TOWN.edge && Math.hypot(...p) > reachAt(a) + 0.5; })
      && allLanes.every((L) => lineToPoly(L.pts, R) > L.half + TOWN.clear.lane)
      && [...P.BUILDINGS.map((b) => rectAt(P.placed(b), b.rot, b.w, b.d)), ...buildings.map((b) => b.R)].every((Q) => polyDist(Q, R) >= TOWN.clear.building)
      && spaceFeet.every((Q) => polyDist(Q, R) > TOWN.clear.space)
      && [...P.TREES.map((t) => P.placed(t)), ...trees.map((t) => t.at)].every((t) => !insidePoly(t, R) && R.every((p, i) => segDist(t, p, R[(i + 1) % 4]) > TOWN.clear.tree));
    if (!ok) return null;
    const id = `T${q}${String(++count[q]).padStart(2, '0')}`;
    const b = { id, name: `${NAMES[q]} ${count[q]}`, px: fromWorld(at), rot: +rot.toFixed(1), w: +k.w.toFixed(2), d: +k.d.toFixed(2), h: +k.h.toFixed(2), measured: false, type: k.type, roof: k.roof, features: k.features, quarter: q, town: true, R };
    buildings.push(b);
    return b;
  };
  // Walk a road: buildings set back from its edge, square to it, one after another with a terrace wall or an
  // alley between.
  const along = (pts, half, side, q, from = 0) => {
    const seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push({ a: pts[i - 1], b: pts[i], l, s: total }); total += l; }
    const at = (s) => { const g = seg.find((x) => s <= x.s + x.l) ?? seg.at(-1), t = (s - g.s) / g.l; return { p: [lerp(g.a[0], g.b[0], t), lerp(g.a[1], g.b[1], t)], t: [(g.b[0] - g.a[0]) / g.l, (g.b[1] - g.a[1]) / g.l] }; };
    let s = from;
    while (s < total - 3 && buildings.length < TOWN.max) {
      const k = KINDS[q](), mid = at(Math.min(total, s + k.w / 2)), n = [-mid.t[1] * side, mid.t[0] * side];
      const back = half + TOWN.clear.lane + 0.15 + k.d / 2, c = [mid.p[0] + n[0] * back, mid.p[1] + n[1] * back];
      const rot = (Math.atan2(mid.t[1], mid.t[0]) * 180) / Math.PI;
      const b = quarterOf(Math.atan2(c[1], c[0])) === q ? place(q, k, c, rot) : null;
      if (!b) { s += 1.2; continue; }
      // a farmstead's walled yard beside it
      if (k.yard) {
        const yw = range([3.6, 5.2]), yc = [c[0] + mid.t[0] * (k.w / 2 + yw / 2 + 0.12), c[1] + mid.t[1] * (k.w / 2 + yw / 2 + 0.12)];
        const y = place(q, { type: 'walled yard', h: range([1.5, 1.9]), w: yw, d: k.d * range([0.8, 1.0]), roof: 'open walled enclosure', features: ['yard wall', 'gate'] }, yc, rot);
        if (y) { y.name = `${b.name} yard`; s += yw + 0.12; }
      }
      s += k.w + (r() < k.terrace ? 0.12 : range(k.alley));
    }
  };
  // Rows: along the ring's outer side and both sides of the outer ring street, quarter by quarter; then whatever
  // fits along the roads out.
  const inQ = (q, pts) => { const out = []; let cur = []; for (const p of pts) { if (quarterOf(Math.atan2(p[1], p[0])) === q) cur.push(p); else if (cur.length) { out.push(cur); cur = []; } } if (cur.length) out.push(cur); return out.filter((c) => c.length > 2); };
  for (const q of ['N', 'E', 'S', 'W']) {
    for (const piece of inQ(q, ring)) along(piece, TOWN.ring.width[1] / 2, -1, q, 0.5);
    for (const piece of inQ(q, mid)) { along(piece, TOWN.road.width[1] / 2, -1, q, 0.5); along(piece, TOWN.road.width[1] / 2, 1, q, 0.5); }
  }
  for (const q of ['N', 'E', 'S', 'W']) for (const ro of roadsOut[q]) for (const side of [1, -1]) along(ro.pts, TOWN.road.width[1] / 2, side, q, 1.5);

  // The fort quarter's wall: low walls along the outer edge where nothing stands, a gap at each road (the gate:
  // two bastions either side of the road if they fit).
  let nw = 0;
  for (let deg = -40; deg <= 40; deg += 4.2) {
    const a = (deg * Math.PI) / 180, rr = townR(a) - 2.2, at = [Math.cos(a) * rr, Math.sin(a) * rr], rot = deg + 90, w = 3.8;
    const R = rectAt(at, rot, w, 0.6);
    if (allLanes.some((L) => lineToPoly(L.pts, R) < L.half + 1.2)) continue;
    if (buildings.some((b) => polyDist(b.R, R) < 0.3) || P.BUILDINGS.some((b) => polyDist(rectAt(P.placed(b), b.rot, b.w, b.d), R) < 0.3)) continue;
    objects.push({ id: `FW${++nw}`, kind: 'low wall', px: fromWorld(at), rot: +rot.toFixed(1), w, d: 0.6, h: 2.2, town: true });
  }
  for (const ro of roadsOut.E) {
    const end = ro.pts.at(-1), prev = ro.pts.at(-2), l = Math.hypot(end[0] - prev[0], end[1] - prev[1]), t = [(end[0] - prev[0]) / l, (end[1] - prev[1]) / l];
    for (const side of [1, -1]) {
      const n = [-t[1] * side, t[0] * side], k = { type: 'bastion', h: 5.4, w: 3.6, d: 3.6, roof: 'flat, crenellated parapet', features: ['thick walls', 'gate tower'] };
      const c = [end[0] - t[0] * 2.4 + n[0] * (TOWN.road.width[1] / 2 + 0.5 + 1.8), end[1] - t[1] * 2.4 + n[1] * (TOWN.road.width[1] / 2 + 0.5 + 1.8)];
      const b = place('E', k, c, (Math.atan2(t[1], t[0]) * 180) / Math.PI);
      if (b) b.name = 'Gate tower';
    }
  }
  // Palm groves in the south and a few trees elsewhere, on open ground.
  let nt = 0;
  for (const [q, n, kind] of [['S', 14, 'palm'], ['N', 3, 'leafy'], ['E', 3, 'palm'], ['W', 4, 'leafy']]) {
    for (let k = 0, got = 0; k < 300 && got < n; k++) {
      const Q = TOWN.quarters[q], a = ((Q.a + (r() - 0.5) * 80) * Math.PI) / 180, rr = lerp(ringR(a) + 2.5, townR(a) - TOWN.edge, r()), at = [Math.cos(a) * rr, Math.sin(a) * rr];
      const pt = [at, at, at, at];
      if (allLanes.some((L) => lineToPoly(L.pts, pt) < L.half + 0.7)) continue;
      if ([...P.BUILDINGS.map((b) => rectAt(P.placed(b), b.rot, b.w, b.d)), ...buildings.map((b) => b.R), ...spaceFeet].some((R) => insidePoly(at, R) || polyDist(R, pt) < 1.2)) continue;
      if ([...P.TREES.map((t) => P.placed(t)), ...trees.map((t) => t.at)].some((t) => Math.hypot(t[0] - at[0], t[1] - at[1]) < 3)) continue;
      trees.push({ id: `TT${String(++nt).padStart(2, '0')}`, kind, px: fromWorld(at), h: +(kind === 'palm' ? range([8, 11.5]) : range([5.5, 6.5])).toFixed(1), town: true, at });
      got++;
    }
  }
  // Rubble by the ruins.
  for (const b of buildings.filter((q) => q.quarter === 'W' && q.type === 'ruin')) {
    if (r() < 0.45) continue;
    const a = (b.rot * Math.PI) / 180, u = (r() < 0.5 ? -1 : 1) * (b.w / 2 + 0.9), at = P.toWorld(b.px);
    const p = [at[0] + Math.cos(a) * u, at[1] + Math.sin(a) * u];
    if (allLanes.some((L) => lineToPoly(L.pts, [p, p, p, p]) < L.half + 0.4)) continue;
    if ([...P.BUILDINGS.map((q) => rectAt(P.placed(q), q.rot, q.w, q.d)), ...buildings.map((q) => q.R)].some((R) => insidePoly(p, R) || polyDist(R, [p, p, p, p]) < 0.4)) continue;
    decor.push({ id: `RB${decor.length + 1}`, kind: 'stones', px: [0, 0], at: p.map((v) => +v.toFixed(2)), town: true });
  }
  _plan = { outlinePx, lanes, buildings, trees, wells, spaces, objects, decor, ringR, townR, reachAt };
  return _plan;
}

// Turns the town on: everything above added to the masterplan's lists (and the edge's details moved out to
// the new edge). Call once, before the Dessert is built.
export function useTown() {
  if (on) return townPlan();
  const plan = townPlan();
  on = true;
  P.SITE_OUTLINE_PX.splice(0, P.SITE_OUTLINE_PX.length, ...plan.outlinePx);
  P.LANES.push(...plan.lanes);
  P.BUILDINGS.push(...plan.buildings.map(({ R, quarter, ...b }) => ({ ...b, quarter })));
  P.TREES.push(...plan.trees.map(({ at, ...t }) => t));
  P.WELLS.push(...plan.wells);
  P.SPACES.push(...plan.spaces);
  P.OBJECTS.push(...plan.objects);
  DECOR.push(...plan.decor);
  // the details along the edge: out to the new edge, the same way out
  for (const o of PERIMETER) {
    const a = Math.atan2(o.at[1], o.at[0]), k = (plan.townR(a) - 0.4) / Math.max(1, Math.hypot(...o.at));
    o.at = [+(o.at[0] * k).toFixed(2), +(o.at[1] * k).toFixed(2)];
  }
  return plan;
}
