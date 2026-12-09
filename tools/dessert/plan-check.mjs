// Checks the Dessert masterplan (src/world/dessert/masterplan.js, at its fitted places) at a site scale and
// writes what the overlay draws. Usage: node tools/dessert/plan-check.mjs [sheet02|labelled] [out.json] [--drawn]
// (--drawn: check the drawn places, before fitting). Reports buildings that overlap, lanes running through
// buildings (at their full width), buildings outside the site's edge, buildings in the open spaces, wells under
// buildings, each item's move from where it is drawn, and the site's size and area. Exits 1 on a failure.
import { writeFileSync } from 'node:fs';
import * as P from '../../src/world/dessert/masterplan.js';
import { rectAt, overlapDepth, lineToPoly, insidePoly, polyArea, dist } from './geom.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const drawn = process.argv.includes('--drawn');
const scaleName = args[0] || P.SITE.use;
const scale = P.SCALES[scaleName];
const out = args[1];
const W = (px) => P.toWorld(px, scale);
const at = (o) => (drawn ? W(o.px) : P.placed(o, scaleName));
const mpp = P.metresPerPixel(scale);
const toPx = ([x, y]) => { const { x0, x1, y0, y1 } = P.SITE.px; return [(x0 + x1) / 2 + x / mpp.x, (y0 + y1) / 2 - y / mpp.y]; };
const rect = (o) => rectAt(at(o), o.rot ?? 0, o.w, o.d);

const outline = P.SITE_OUTLINE_PX.map(W);
const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
const report = {
  scale: scaleName, places: drawn ? 'drawn' : 'fitted',
  site: { w: +(Math.max(...xs) - Math.min(...xs)).toFixed(1), d: +(Math.max(...ys) - Math.min(...ys)).toFixed(1), area: Math.round(polyArea(outline)) },
  counts: { buildings: P.BUILDINGS.length, labelled: P.BUILDINGS.filter((b) => b.measured).length, lanes: P.LANES.length, wells: P.WELLS.length, trees: P.TREES.length, poles: P.POLES.length },
  overlaps: [], lanes: [], outside: [], spaces: [], wells: [], moved: [],
};
const B = P.BUILDINGS.map((b) => ({ b, R: rect(b) }));
for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
  const o = overlapDepth(B[i].R, B[j].R);
  if (o > 0.05) report.overlaps.push(`${B[i].b.id} x ${B[j].b.id}: ${o.toFixed(2)} m`);
}
const paths = (L) => (drawn ? L.paths.map((p) => p.map(W)) : P.lanePaths(L, scaleName));
for (const L of P.LANES) for (const pts of paths(L)) for (const { b, R } of B) {
  const d = lineToPoly(pts, R).d, half = L.width[0] / 2;
  if (d < half - 0.05) report.lanes.push(`${L.id} into ${b.id}: ${(half - d).toFixed(2)} m of its ${L.width[0]} m`);
}
for (const { b, R } of B) if (R.some((p) => !insidePoly(p, outline))) report.outside.push(b.id);
for (const s of P.SPACES) for (const { b, R } of B) {
  if (s.id === 'COURT_B05') continue;
  const o = overlapDepth(rect(s), R);
  if (o > 0.05) report.spaces.push(`${s.id} x ${b.id}: ${o.toFixed(2)} m`);
}
for (const w of P.WELLS) for (const { b, R } of B) if (insidePoly(W(w.px), R) || R.some((p) => dist(p, W(w.px)) < w.dia / 2)) report.wells.push(`${w.id} x ${b.id}`);
if (!drawn) for (const o of [...P.BUILDINGS, ...P.SPACES]) {
  const m = dist(at(o), W(o.px));
  if (m >= 0.05) report.moved.push([o.id, +m.toFixed(2)]);
}
report.moved.sort((a, b) => b[1] - a[1]);

if (out) {
  const toPxRect = (o) => rect(o).map(toPx);
  writeFileSync(out, JSON.stringify({
    scale: scaleName,
    outline: P.SITE_OUTLINE_PX,
    buildings: P.BUILDINGS.map((b) => ({ id: b.id, measured: b.measured, poly: toPxRect(b) })),
    spaces: P.SPACES.map((s) => ({ id: s.id, poly: toPxRect(s) })),
    lanes: P.LANES.flatMap((l) => paths(l).map((p) => ({ id: l.id, px: p.map(toPx), width: l.width[0] / ((mpp.x + mpp.y) / 2) }))),
    wells: P.WELLS.map((w) => ({ id: w.id, px: w.px, r: w.dia / 2 / mpp.x })),
    trees: P.TREES, poles: P.POLES,
  }));
}
console.log(JSON.stringify(report, null, 1));
const bad = report.overlaps.length + report.lanes.length + report.outside.length + report.spaces.length + report.wells.length;
process.exitCode = bad ? 1 : 0;
