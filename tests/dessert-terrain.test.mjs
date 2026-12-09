// Dessert, Phase 1: the terrain is the site's size, its edge is rounded and irregular (not a rectangle), it is
// level wherever buildings, lanes, open spaces and wells go, every building stands inside the edge, and the
// game keeps you inside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildTerrain, BASE } from '../src/world/dessert/terrain.js';
import { rectAt, polyArea, insidePoly } from '../tools/dessert/geom.mjs';

const T = buildTerrain();
const scale = P.SCALES[P.SITE.use];

test('the site is 60 x 52.5 m and not a rectangle', () => {
  const xs = T.outline.map((p) => p[0]), ys = T.outline.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(w - scale.w) < 1.2, `width ${w}`);
  assert.ok(Math.abs(d - scale.d) < 1.2, `depth ${d}`);
  const fill = polyArea(T.outline) / (w * d);
  assert.ok(fill < 0.93 && fill > 0.75, `fills ${fill} of its bounding box`);
  assert.equal(BASE, 2.8);
});

test('heights are never below 0 and stay low', () => {
  let max = 0;
  for (let x = -30; x <= 30; x += 0.7) for (let y = -26; y <= 26; y += 0.7) {
    if (!T.inside(x, y)) continue;
    const h = T.heightAt(x, y);
    assert.ok(h >= 0, `${x},${y}`);
    max = Math.max(max, h);
  }
  assert.ok(max < 0.45, `highest ${max}`);
});

test('level under every building, space, lane and well', () => {
  const flatIn = (poly) => {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) if (insidePoly([x, y], poly)) assert.ok(T.heightAt(x, y) < 0.005, `${x.toFixed(1)},${y.toFixed(1)}`);
  };
  for (const b of P.BUILDINGS) flatIn(rectAt(P.placed(b), b.rot, b.w * 0.98, b.d * 0.98));
  for (const s of P.SPACES) flatIn(rectAt(P.placed(s), s.rot, s.w * 0.98, s.d * 0.98));
  for (const l of P.LANES) for (const path of P.lanePaths(l)) for (let k = 0; k + 1 < path.length; k++) {
    for (let t = 0; t <= 1; t += 0.1) { const x = path[k][0] + (path[k + 1][0] - path[k][0]) * t, y = path[k][1] + (path[k + 1][1] - path[k][1]) * t; if (T.inside(x, y)) assert.ok(T.heightAt(x, y) < 0.005, `${l.id} ${x},${y}`); }
  }
  for (const w of P.WELLS) { const [x, y] = P.toWorld(w.px, scale); assert.ok(T.heightAt(x, y) < 0.005, w.id); }
});

test('every building stands inside the edge, with room to walk round', () => {
  for (const b of P.BUILDINGS) for (const [x, y] of rectAt(P.placed(b), b.rot, b.w, b.d)) assert.ok(T.inside(x, y, 0.5), `${b.id} corner ${x.toFixed(1)},${y.toFixed(1)}`);
});

test('north is up: the North Gate is in the north, the South Bastion in the south', () => {
  const by = Object.fromEntries(P.BUILDINGS.map((b) => [b.id, P.placed(b)]));
  assert.ok(by.B01[1] > 15 && by.B12[1] < -15);
  assert.ok(by.B19[0] > 15 && by.B11[0] < -15);
});

test('keepIn moves a position back inside the edge, and leaves one inside alone', () => {
  for (let a = 0; a < Math.PI * 2; a += 0.3) {
    const p = new THREE.Vector3(Math.cos(a) * 60, 0, -Math.sin(a) * 60);
    T.keepIn(p);
    assert.ok(T.inside(p.x, -p.z, -0.01), `angle ${a}`);
  }
  const q = new THREE.Vector3(3, 0, -4);
  T.keepIn(q);
  assert.deepEqual(q.toArray(), [3, 0, -4]);
});
