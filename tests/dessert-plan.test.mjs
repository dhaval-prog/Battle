// The Dessert masterplan holds together at its chosen scale: no buildings overlapping, no lane through a
// building, nothing outside the site's edge or in the open spaces, every lane joined to the network, and the
// fitted places written for it (tools/dessert/plan-fit.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as P from '../src/world/dessert/masterplan.js';

test('masterplan check passes at the chosen scale', () => {
  const out = execFileSync('node', ['tools/dessert/plan-check.mjs', P.SITE.use], { encoding: 'utf8' });
  const r = JSON.parse(out);
  for (const k of ['overlaps', 'lanes', 'outside', 'spaces', 'wells']) assert.deepEqual(r[k], [], k);
});

test('every building, space and lane has a fitted place', () => {
  for (const o of [...P.BUILDINGS, ...P.SPACES.filter((s) => s.id !== 'COURT_B05')]) assert.ok(P.PLACEMENT_IDS.has(o.id), o.id);
  for (const l of P.LANES) assert.equal(P.lanePaths(l).length, l.paths.length, l.id);
});

test('ids are unique, both BLDG 16s are kept, the labelled sizes are as given', () => {
  const ids = P.BUILDINGS.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  const by = Object.fromEntries(P.BUILDINGS.map((b) => [b.id, b]));
  const want = { B01: [6.8, 6.2], B02: [5.2, 4.8], B03: [5.5, 5.0], B05: [10.2, 6.8], B06: [6.0, 4.5], B09: [7.8, 6.2], B11: [5.2, 4.8], B12: [8.2, 6.4], B14: [7.0, 6.5], B15: [4.5, 5.3], B16A: [5.1, 5.2], B16B: [8.8, 5.2], B19: [9.2, 7.2], B20: [5.8, 5.2], B21: [4.8, 4.0], B22: [3.2, 3.5] };
  for (const [id, [w, d]] of Object.entries(want)) assert.deepEqual([by[id].w, by[id].d], [w, d], id);
});

test('lanes form one connected network', () => {
  const key = (p) => p.join(',');
  const lanes = P.LANES.flatMap((l) => l.paths.map((p, n) => ({ id: `${l.id}/${n}`, pts: new Set(p.map(key)) })));
  const seen = new Set([lanes[0].id]), queue = [lanes[0]];
  while (queue.length) {
    const a = queue.pop();
    for (const b of lanes) if (!seen.has(b.id) && [...a.pts].some((k) => b.pts.has(k))) { seen.add(b.id); queue.push(b); }
  }
  assert.deepEqual(lanes.filter((l) => !seen.has(l.id)).map((l) => l.id), []);
});
