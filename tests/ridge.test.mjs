// Verdant Ridge's plan (src/world/ridge/plan.js): the terrain joins the forest, the districts are level,
// buildings don't overlap and stand on level pads, roads are drivable, trees keep off roads and buildings.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/world/ridge/plan.js';

test('ground is exactly 0 where it meets the forest and its houses', () => {
  for (const [x, z] of [[-62, -60], [33, -30], [0, 10], [10, -120], [-70, -56], [50, -56], [4.25, 0], [10.55, -109.7]]) assert.equal(+P.heightAt(x, z).toFixed(3), 0, `${x},${z}`);
});

test('each district is level at its height in its middle', () => {
  for (const d of P.DISTRICTS) {
    if (d.flat === false || d.id === 'quarry' || d.id === 'riverside') continue;
    for (const [dx, dz] of [[0.3, 0.3], [-0.3, 0.2], [0.2, -0.35]]) {
      const x = d.cx + dx * d.hx, z = d.cz + dz * d.hz;
      if (P.roadAt(x, z)?.d < 6) continue; // (roads ease the ground to their own line)
      assert.ok(Math.abs(P.heightAt(x, z) - d.h) < 0.05, `${d.id} at ${x},${z}: ${P.heightAt(x, z)}`);
    }
  }
});

test('quarry pit steps down to its floor; the ridge is the highest hill inside the map', () => {
  const q = P.districtById.quarry;
  assert.equal(P.heightAt(P.PIT.cx, P.PIT.cz), q.h - P.PIT.step * P.PIT.levels);
  assert.ok(P.heightAt(-12, -214) > 15);
});

test('every building stands on a level pad, inside the map, and no two overlap', () => {
  for (const b of P.BUILDINGS) {
    const f = P.footprint(b);
    assert.ok(P.insidePlay(f.x0, f.z0, 10) && P.insidePlay(f.x1, f.z1, 10), `${b.type} at ${b.x},${b.z} near the edge`);
    if (b.type !== 'shelter') for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1], [b.x, b.z]]) {
      if (b.type === 'watchtower' && P.districtAt(b.x, b.z)?.id === 'quarry') continue;
      assert.ok(Math.abs(P.heightAt(x, z) - b.y) < 0.15, `${b.type} at ${b.x},${b.z}: ground ${P.heightAt(x, z).toFixed(2)} vs pad ${b.y}`);
    }
  }
  const fp = P.BUILDINGS.map((b) => P.footprint(b));
  for (let i = 0; i < fp.length; i++) for (let j = i + 1; j < fp.length; j++) {
    const a = fp[i], c = fp[j];
    const overlap = a.x0 < c.x1 && c.x0 < a.x1 && a.z0 < c.z1 && c.z0 < a.z1;
    assert.ok(!overlap, `${P.BUILDINGS[i].type}@${P.BUILDINGS[i].x},${P.BUILDINGS[i].z} overlaps ${P.BUILDINGS[j].type}@${P.BUILDINGS[j].x},${P.BUILDINGS[j].z}`);
  }
});

test('no building stands on a road', () => {
  for (const b of P.BUILDINGS) {
    const f = P.footprint(b);
    for (let x = f.x0; x <= f.x1; x += 1) for (let z = f.z0; z <= f.z1; z += 1) {
      const r = P.roadAt(x, z);
      assert.ok(!r || r.d > 0, `${b.type}@${b.x},${b.z} on road ${r?.road} at ${x},${z}`);
    }
  }
});

test('roads are no steeper than 1 in 4 along their length', () => {
  for (const r of P.ROADS) for (let i = 1; i < r.samples.length; i++) {
    const a = r.samples[i - 1], b = r.samples[i];
    assert.ok(Math.abs(b[2] - a[2]) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.26, `${r.id} at ${a[0].toFixed(0)},${a[1].toFixed(0)}`);
  }
});

test('the river is wadeable water and its ford shallow', () => {
  const z = -10, x = P.riverX(z);
  assert.equal(P.surfaceAt(x, z, P.RIVER.level - 0.5), 'water');
  const deep = P.RIVER.level - P.heightAt(x, z), ford = P.RIVER.level - P.heightAt(P.riverX(P.RIVER.ford.z), P.RIVER.ford.z);
  assert.ok(deep > 0.9 && deep < 1.6, `depth ${deep}`);
  assert.ok(ford > 0.2 && ford < 0.6, `ford ${ford}`);
});

test('trees and bushes keep off roads, buildings and the river', () => {
  const trees = P.treeSpots(), bushes = P.bushSpots();
  assert.ok(trees.length > 300 && bushes.length > 200);
  for (const t of [...trees, ...bushes]) assert.ok(!P.clearAt(t.x, t.z), `${t.x},${t.z}`);
});

test('surfaces for footsteps', () => {
  assert.equal(P.surfaceAt(135, -50), 'asphalt');
  assert.equal(P.surfaceAt(P.PIT.cx, P.PIT.cz), 'gravel');
  assert.equal(P.surfaceAt(-100, 140), 'grass');
});
