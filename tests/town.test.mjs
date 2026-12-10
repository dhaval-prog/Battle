// The town (Settings > Dessert size: Town; world/dessert/town.js, docs/dessert/CHANGES-3.md). Its own file: node
// --test runs each file in its own process, and useTown adds to the masterplan's lists for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/world/dessert/masterplan.js';
import { townPlan, useTown, townOn, TOWN } from '../src/world/dessert/town.js';
import { design } from '../src/world/dessert/architecture.js';

const rect = ([cx, cy], rot, w, d) => {
  const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
};
function overlap(A, B) {
  for (const poly of [A, B]) for (let i = 0; i < 4; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % 4], nx = y0 - y1, ny = x1 - x0;
    const pa = A.map(([x, y]) => x * nx + y * ny), pb = B.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
  }
  return true;
}
const inside = ([x, y], poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };

test('the town is off by default and the village is as drawn', () => {
  assert.equal(townOn(), false);
  assert.equal(P.BUILDINGS.filter((b) => b.town).length, 0);
});

test('the town plan: four quarters, no new market, the same every time', () => {
  const plan = townPlan();
  const by = (q) => plan.buildings.filter((b) => b.quarter === q).length;
  for (const q of ['N', 'E', 'S', 'W']) assert.ok(by(q) >= 8, `${q}: ${by(q)} buildings`);
  assert.ok(plan.buildings.length <= TOWN.max);
  assert.ok(!plan.spaces.some((s) => /market/i.test(s.name)), 'no new market');
  assert.ok(plan.wells.length === 1 && plan.spaces.some((s) => s.id === 'CEMETERY'));
  assert.ok(plan.buildings.every((b) => b.measured === false), 'all marked estimated');
  // the outline: twice as wide and deep
  const xs = plan.outlinePx.map((p) => p[0]), vx = P.SITE_OUTLINE_PX.map((p) => p[0]);
  assert.ok(Math.abs((Math.max(...xs) - Math.min(...xs)) / (Math.max(...vx) - Math.min(...vx)) - 2) < 0.01);
});

test('town buildings: inside the new edge, overlapping nothing, every one designable', () => {
  const villageIds = new Set(P.BUILDINGS.map((b) => b.id));
  const villageAt = Object.fromEntries(P.BUILDINGS.map((b) => [b.id, P.placed(b)]));
  useTown();
  assert.equal(townOn(), true);
  const outline = P.SITE_OUTLINE_PX.map((p) => P.toWorld(p));
  const all = P.BUILDINGS.map((b) => ({ b, R: rect(P.placed(b), b.rot, b.w, b.d) }));
  for (const { b, R } of all.filter((q) => q.b.town)) {
    assert.ok(R.every((p) => inside(p, outline)), `${b.id} inside the edge`);
    for (const o of all) if (o.b !== b) assert.ok(!overlap(R, o.R), `${b.id} overlaps ${o.b.id}`);
    const d = design(b);
    assert.ok(d.blocks.length > 0 && d.openings.some((o) => o.kind === 'door' || o.kind === 'gate'), `${b.id} has a way in`);
  }
  // the village didn't move
  for (const id of villageIds) assert.deepEqual(P.placed(P.BUILDINGS.find((b) => b.id === id)), villageAt[id]);
});
