// Fits the Dessert masterplan: every building, open space and lane point starts where the blueprint draws it
// and is pushed only as far as it must for the buildings to stand clear of each other, of each lane at the
// lane's full (narrowest given) width, of the wells, and inside the site's edge. A spring pulls each back
// towards its drawn place, so nothing moves more than it needs; lanes give way less than buildings (a fifth
// of each push), and lanes that meet keep meeting (a point drawn in two lanes is one point). Writes
// src/world/dessert/placement.js for every scale and prints the moves.  Usage: node tools/dessert/plan-fit.mjs
import { writeFileSync } from 'node:fs';
import * as P from '../../src/world/dessert/masterplan.js';
import { rectAt, mtv, closestOnSeg, insidePoly, centroid, dist } from './geom.mjs';

const GAP = 0.1; // between buildings (m): joined buildings still read as two
const EDGE = 0.8; // kept inside the site's edge (m)
const LANE_GIVE = 0.2; // a lane's share of a push between it and a building
const LANE_ROOM = 0.25; // lanes kept this much further from buildings than half their width (their curves
// through the points and their uneven edges, phase 2, need it)
const LANE_EDGE = 1.4; // a lane's middle points kept half its width plus this inside the site's edge: walkable
// to its full width inside the game's limit (0.6 m) and the edge's erosion (up to about 0.7 m). Its two ends
// may run to the edge.

function fit(scaleName) {
  const scale = P.SCALES[scaleName];
  const W = (px) => P.toWorld(px, scale);
  const outline = P.SITE_OUTLINE_PX.map(W);
  // Lane points: one per drawn pixel point, shared by the lanes that list it.
  const pool = new Map();
  const vtx = (px) => { const k = px.join(','); if (!pool.has(k)) { const h = W(px); pool.set(k, { home: h, at: [...h] }); } return pool.get(k); };
  const lanes = P.LANES.flatMap((l) => l.paths.map((p, n) => ({ id: l.id, n, pts: p.map(vtx), half: l.width[0] / 2 })));
  const wells = P.WELLS.map((w) => ({ at: W(w.px), r: w.dia / 2 + 0.5 }));
  const bodies = [
    ...P.BUILDINGS.map((b) => ({ id: b.id, kind: 'building', rot: b.rot, w: b.w, d: b.d, home: W(b.px) })),
    ...P.SPACES.filter((s) => s.id !== 'COURT_B05').map((s) => ({ id: s.id, kind: 'space', rot: s.rot, w: s.w, d: s.d, home: W(s.px) })),
  ];
  for (const b of bodies) b.at = [...b.home];
  const poly = (b, grow = 0) => rectAt(b.at, b.rot, b.w + grow, b.d + grow);
  const push = (p, dx, dy) => { p.at[0] += dx; p.at[1] += dy; };

  const N = 12000;
  for (let it = 0; it < N; it++) {
    const k = it < N * 0.75 ? 0.006 : 0; // the spring home (off at the end, so what's left is only clearing)
    for (const b of bodies) push(b, (b.home[0] - b.at[0]) * k, (b.home[1] - b.at[1]) * k);
    for (const v of pool.values()) push(v, (v.home[0] - v.at[0]) * k * 2, (v.home[1] - v.at[1]) * k * 2);
    // Lanes' middle points well inside the edge (the nearest point on the outline, pushed away from it).
    for (const L of lanes) for (let i = 1; i + 1 < L.pts.length; i++) {
      const v = L.pts[i];
      let best = { d: Infinity };
      for (let e = 0; e < outline.length; e++) { const q = closestOnSeg(v.at, outline[e], outline[(e + 1) % outline.length]), d = dist(v.at, q); if (d < best.d) best = { d, q }; }
      const want = L.half + LANE_EDGE, inside = insidePoly(v.at, outline), gap = inside ? best.d : -best.d;
      if (gap < want) { const c = Math.hypot(...v.at) || 1; push(v, (-v.at[0] / c) * (want - gap) * 0.5, (-v.at[1] / c) * (want - gap) * 0.5); }
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const A = bodies[i], B = bodies[j];
      if (A.kind === 'space' && B.kind === 'space') continue;
      const m = mtv(poly(A, GAP), poly(B, GAP));
      if (!m) continue;
      push(A, m[0] * 0.5, m[1] * 0.5); push(B, -m[0] * 0.5, -m[1] * 0.5);
    }
    for (const b of bodies) {
      if (b.kind !== 'building') continue;
      for (const L of lanes) for (let s = 0; s + 1 < L.pts.length; s++) {
        const a = L.pts[s].at, e = L.pts[s + 1].at, R = poly(b);
        // The footprint's nearest point to this segment (corners, and the segment's ends against the edges).
        let best = { d: Infinity };
        for (const c of R) { const q = closestOnSeg(c, a, e), d = dist(c, q); if (d < best.d) best = { d, on: c, at: q }; }
        for (const p of [a, e]) for (let i = 0; i < 4; i++) { const q = closestOnSeg(p, R[i], R[(i + 1) % 4]), d = dist(p, q); if (d < best.d) best = { d, on: q, at: p }; }
        const c = centroid(R), inside = insidePoly(best.at, R) || insidePoly(closestOnSeg(c, a, e), R);
        let need = L.half + LANE_ROOM - (inside ? -best.d : best.d);
        if (need <= 0) continue;
        // Push the building away from the line (across it, on the side its middle is on) and the line back.
        const q = closestOnSeg(c, a, e);
        let dx = c[0] - q[0], dy = c[1] - q[1], l = Math.hypot(dx, dy);
        if (l < 1e-6) { dx = -(e[1] - a[1]); dy = e[0] - a[0]; l = Math.hypot(dx, dy) || 1; }
        dx /= l; dy /= l; need = Math.min(need, 0.5);
        push(b, dx * need * (1 - LANE_GIVE), dy * need * (1 - LANE_GIVE));
        push(L.pts[s], -dx * need * LANE_GIVE, -dy * need * LANE_GIVE); push(L.pts[s + 1], -dx * need * LANE_GIVE, -dy * need * LANE_GIVE);
      }
      for (const w of wells) {
        const R = poly(b), c = centroid(R);
        let near = Infinity;
        for (let i = 0; i < 4; i++) near = Math.min(near, dist(w.at, closestOnSeg(w.at, R[i], R[(i + 1) % 4])));
        if (insidePoly(w.at, R)) near = -near;
        if (near < w.r) { const dx = c[0] - w.at[0], dy = c[1] - w.at[1], l = Math.hypot(dx, dy) || 1, n = Math.min(0.3, w.r - near); push(b, (dx / l) * n, (dy / l) * n); }
      }
      for (const p of poly(b, EDGE * 2)) if (!insidePoly(p, outline)) { const c = centroid(poly(b)), l = Math.hypot(...c) || 1; push(b, (-c[0] / l) * 0.05, (-c[1] / l) * 0.05); }
    }
  }
  const out = { lanes: {} }, moves = [];
  for (const b of bodies) {
    out[b.id] = [+b.at[0].toFixed(2), +b.at[1].toFixed(2)];
    const m = dist(b.at, b.home);
    if (m >= 0.05) moves.push([b.id, +m.toFixed(2)]);
  }
  let laneMove = 0;
  for (const v of pool.values()) laneMove = Math.max(laneMove, dist(v.at, v.home));
  for (const L of lanes) (out.lanes[L.id] ??= [])[L.n] = L.pts.map((v) => [+v.at[0].toFixed(2), +v.at[1].toFixed(2)]);
  moves.sort((a, b) => b[1] - a[1]);
  return { out, moves, laneMove };
}

const placement = {};
for (const name of Object.keys(P.SCALES)) {
  const { out, moves, laneMove } = fit(name);
  placement[name] = out;
  console.log(`${name}: ${moves.length} moved; largest ${moves.slice(0, 8).map(([id, m]) => `${id} ${m} m`).join(', ')}; lane points at most ${laneMove.toFixed(2)} m`);
}
const body = Object.entries(placement).map(([name, o]) => {
  const { lanes, ...items } = o;
  const it = Object.entries(items).map(([id, p]) => `    ${id}: [${p.join(', ')}],`).join('\n');
  const ln = Object.entries(lanes).map(([id, ps]) => `      ${id}: ${JSON.stringify(ps)},`).join('\n');
  return `  ${name}: {\n${it}\n    lanes: {\n${ln}\n    },\n  },`;
}).join('\n');
writeFileSync(new URL('../../src/world/dessert/placement.js', import.meta.url),
  `// Written by tools/dessert/plan-fit.mjs (node tools/dessert/plan-fit.mjs): do not edit by hand; change masterplan.js\n// and run it again. For each site scale: each building's and open space's fitted middle in metres (X east,\n// Y north), and each lane's fitted centre lines.\nexport const PLACEMENT = {\n${body}\n};\n`);
