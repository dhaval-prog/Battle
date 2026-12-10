// Finds the alleys between the Dessert's buildings: where two buildings face each other along at least
// MIN_RUN m of wall with a gap too narrow to walk (under WALK m), one of them is moved away until the gap is
// WIDE m (the smaller first, else the other, else both half way), as long as the move keeps it clear of every
// other building (CLEAR m), the lanes (their full width), the open spaces, the wells, the trees' trunks and
// inside the site's edge. Gaps already wide enough to walk (up to KEEP m) become alleys as they are. Each alley
// is a centre line down the middle of its gap, past both ends.
// Usage: node tools/dessert/alleys.mjs [--json]  (prints the moves and alleys; --json: as masterplan data)
import * as P from '../../src/world/dessert/masterplan.js';
import { rectAt, overlapDepth, lineToPoly, insidePoly, dist } from './geom.mjs';

// (worked out from the places before any alley moved a building: the alley moves in masterplan.js are set aside)
for (const [id, f] of Object.entries(P.PLACEMENT_FIXES[P.SITE.use])) if (f.phase === 'alleys') delete P.PLACEMENT_FIXES[P.SITE.use][id];
const MIN_RUN = 2.4, WALK = 1.3, WIDE = 1.5, KEEP = 4.0, CLEAR = 0.1, TOUCH = 0.13, PAST = 0.8;
const SKIP = new Set(['B02|B19']); // (the fort's north block: drawn as one complex, kept joined)

const outline = P.SITE_OUTLINE_PX.map((p) => P.toWorld(p));
const lanes = P.LANES.flatMap((l) => P.lanePaths(l).map((pts) => ({ id: l.id, pts, half: l.width[0] / 2 })));
const trees = P.TREES.map((t) => ({ id: t.id, at: P.placed(t), r: t.kind === 'palm' ? 0.8 : 1.0 }));
const wells = P.WELLS.map((w) => ({ at: P.placed(w), r: w.dia / 2 + 0.3 }));
const spaces = P.SPACES.filter((s) => s.id !== 'COURT_B05').map((s) => rectAt(P.placed(s), s.rot ?? 0, s.w, s.d));
const B = P.BUILDINGS.map((b) => ({ b, at: [...P.placed(b)], area: b.w * b.d }));
const rect = (o, at = o.at) => rectAt(at, o.b.rot ?? 0, o.b.w, o.b.d);

const segPt = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return [a[0] + t * dx, a[1] + t * dy]; };
// The gap between two rectangles and the direction across it (from A to B).
function gap(A, Bq) {
  let best = { d: Infinity };
  for (const [P1, P2, s] of [[A, Bq, 1], [Bq, A, -1]]) for (const p of P1) for (let i = 0; i < 4; i++) {
    const q = segPt(p, P2[i], P2[(i + 1) % 4]), d = dist(p, q);
    if (d < best.d) best = { d, n: d > 1e-6 ? [((q[0] - p[0]) / d) * s, ((q[1] - p[1]) / d) * s] : null };
  }
  // (across the gap square to the walls: the nearest of the two buildings' own axes, not corner to corner)
  if (best.n) {
    const ax = [A, Bq].flatMap((Q) => { const e = [Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]], l = Math.hypot(...e); return [[e[0] / l, e[1] / l], [-e[1] / l, e[0] / l]]; })
      .flatMap((v) => [v, [-v[0], -v[1]]]);
    best.n = ax.reduce((m, v) => (v[0] * best.n[0] + v[1] * best.n[1] > m[0] * best.n[0] + m[1] * best.n[1] ? v : m));
  }
  return best;
}
// Facing sides: how far the two run side by side across n, and where the middle of the gap is.
function facing(A, Bq, n) {
  const t = [-n[1], n[0]], pr = (Q, v) => Q.map(([x, y]) => x * v[0] + y * v[1]);
  const at = pr(A, t), bt = pr(Bq, t), an = pr(A, n), bn = pr(Bq, n);
  const t0 = Math.max(Math.min(...at), Math.min(...bt)), t1 = Math.min(Math.max(...at), Math.max(...bt));
  const mid = (Math.max(...an) + Math.min(...bn)) / 2;
  return { run: t1 - t0, line: [[t0 - PAST, mid], [t1 + PAST, mid]].map(([u, v]) => [u * t[0] + v * n[0], u * t[1] + v * n[1]]) };
}
// Is a building at `at` clear of everything but `except`?
function clear(o, at, except) {
  const R = rect(o, at);
  if (R.some((p) => !insidePoly(p, outline))) return 'the edge';
  for (const q of B) if (q !== o && overlapDepth(R, rect(q)) > 0.02 && overlapDepth(R, rect(q)) > overlapDepth(rect(o), rect(q)) + 1e-3) return q.b.id;
  for (const q of B) if (q !== o && !except.includes(q) && gap(R, rect(q)).d < CLEAR - 1e-3 && gap(rect(o), rect(q)).d > gap(R, rect(q)).d + 1e-3) return q.b.id;
  for (const L of lanes) if (lineToPoly(L.pts, R).d < L.half - 0.05 && lineToPoly(L.pts, rect(o)).d >= L.half - 0.05) return L.id;
  for (const s of spaces) if (overlapDepth(s, R) > 0.05 && overlapDepth(s, rect(o)) <= 0.05) return 'an open space';
  for (const w of wells) if (R.some((p) => dist(p, w.at) < w.r) || insidePoly(w.at, R)) return 'a well';
  // (and no alley already opened narrowed again)
  for (const al of alleys) if (al.ids.includes(o)) { const q = al.ids[0] === o ? al.ids[1] : al.ids[0]; if (!except.includes(q) && gap(R, rect(q)).d < Math.min(al.gap, WIDE) - 0.05) return `the alley to ${q.b.id}`; }
  for (const t of trees) { const d = gap(R, [t.at, t.at, t.at, t.at]).d; if ((d < t.r || insidePoly(t.at, R)) && !(gap(rect(o), [t.at, t.at, t.at, t.at]).d < t.r)) return t.id; }
  return null;
}

const moves = [], alleys = [], refused = [];
for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
  const a = B[i], b = B[j];
  if (SKIP.has(`${a.b.id}|${b.b.id}`) || SKIP.has(`${b.b.id}|${a.b.id}`)) continue;
  const g = gap(rect(a), rect(b));
  if (g.d > KEEP || !g.n) continue;
  const f = facing(rect(a), rect(b), g.n);
  if (f.run < MIN_RUN) continue; // (only a corner apart: no passage)
  if (g.d >= WALK) { alleys.push({ ids: [a, b], between: [a.b.id, b.b.id], gap: +g.d.toFixed(2), run: +f.run.toFixed(1), line: f.line, moved: null }); continue; }
  if (g.d < TOUCH && f.run < 4) continue; // (joined along a short wall: a terrace, kept)
  // Too narrow (or joined): move one apart.
  const need = WIDE - g.d, tries = [];
  const [small, big] = a.area <= b.area ? [a, b] : [b, a];
  const away = (o) => (o === a ? [-g.n[0], -g.n[1]] : g.n);
  for (const o of [small, big]) tries.push([[o, need]]);
  tries.push([[small, need / 2], [big, need / 2]]);
  let done = null, why = [];
  for (const t of tries) {
    const ok = t.every(([o, k]) => { const to = [o.at[0] + away(o)[0] * k, o.at[1] + away(o)[1] * k], r = clear(o, to, [a, b]); if (r) why.push(`${o.b.id}: ${r}`); return !r; });
    if (ok) { done = t; break; }
  }
  if (!done) { refused.push({ between: [a.b.id, b.b.id], gap: +g.d.toFixed(2), why: [...new Set(why)] }); continue; }
  const was = done.map(([o]) => [...o.at]);
  for (const [o, k] of done) { o.at[0] += away(o)[0] * k; o.at[1] += away(o)[1] * k; }
  const g2 = gap(rect(a), rect(b)), f2 = facing(rect(a), rect(b), g2.n);
  if (g2.d < WIDE - 0.05 || f2.run < MIN_RUN) { // (the move didn't open it: put back)
    done.forEach(([o], n) => { o.at[0] = was[n][0]; o.at[1] = was[n][1]; });
    refused.push({ between: [a.b.id, b.b.id], gap: +g.d.toFixed(2), why: ['moving either one apart does not open a straight passage'] });
    continue;
  }
  done.forEach(([o, k], n) => moves.push({ id: o.b.id, by: +k.toFixed(2), from: was[n].map((v) => +v.toFixed(2)), to: o.at.map((v) => +v.toFixed(2)), why: `an alley to ${o === a ? b.b.id : a.b.id} (the gap was ${g.d.toFixed(2)} m)` }));
  alleys.push({ ids: [a, b], between: [a.b.id, b.b.id], gap: +g2.d.toFixed(2), run: +f2.run.toFixed(1), line: f2.line, moved: done.map(([o]) => o.b.id) });
}
// Every alley again from where the buildings ended up; a building moved twice is one move.
for (const al of alleys) {
  const [a, b] = al.ids, g = gap(rect(a), rect(b)), f = facing(rect(a), rect(b), g.n);
  al.gap = +g.d.toFixed(2); al.run = +f.run.toFixed(1); al.line = f.line;
  // (each end brought in until it's clear of the other buildings by its half width)
  const others = B.filter((q) => q !== a && q !== b).map((q) => rect(q)), half = 0.62; // (the narrow width's half: roads.js narrows it to fit)
  for (const e of [0, 1]) {
    const [p, q] = e ? [al.line[1], al.line[0]] : al.line, L = dist(p, q);
    let k = 0;
    const at = (k) => [p[0] + (q[0] - p[0]) * k / L, p[1] + (q[1] - p[1]) * k / L];
    while (k < L / 2 && others.some((R) => insidePoly(at(k), R) || lineToPoly([at(k), at(k)], R).d < half)) k += 0.1;
    const np = [p[0] + (q[0] - p[0]) * k / L, p[1] + (q[1] - p[1]) * k / L];
    if (e) al.line[1] = np; else al.line[0] = np;
  }
  al.run = +dist(...al.line).toFixed(1);
  al.blocked = others.some((R) => lineToPoly(al.line, R).d < half - 0.02); // (another building juts into it on the way)
  delete al.ids;
}
const merged = new Map();
for (const m of moves) { const o = merged.get(m.id); if (o) { o.to = m.to; o.by = +dist(o.from, m.to).toFixed(2); o.why += '; ' + m.why; } else merged.set(m.id, { ...m }); }
moves.length = 0; moves.push(...merged.values());
// Alleys a lane already runs down are left as the lane.
const kept = alleys.filter((al) => al.gap >= WALK - 0.1 && al.run >= 2 && !al.blocked).filter((al) => { const m = [(al.line[0][0] + al.line[1][0]) / 2, (al.line[0][1] + al.line[1][1]) / 2]; return !lanes.some((L) => lineToPoly(L.pts, [m, m, m, m]).d < L.half + 0.6); });
const r2 = (v) => Math.round(v * 100) / 100;
if (process.argv.includes('--json')) console.log(JSON.stringify({ moves, alleys: kept.map((al) => ({ ...al, line: al.line.map((p) => p.map(r2)) })) }, null, 1));
else {
  console.log(`${moves.length} moves:`); for (const m of moves) console.log(`  ${m.id} ${m.by} m: ${m.why}`);
  console.log(`${kept.length} alleys (${alleys.length - kept.length} already lanes):`); for (const a of kept) console.log(`  ${a.between.join(' | ')}  gap ${a.gap} m, ${a.run} m long${a.moved ? ' (moved: ' + a.moved.join(', ') + ')' : ''}`);
  console.log(`${refused.length} left as they are:`); for (const r of refused) console.log(`  ${r.between.join(' | ')} gap ${r.gap}: ${r.why.join('; ')}`);
}
