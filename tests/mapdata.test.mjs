import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { packMap, unpackMap, mapHash, liveIds } from '../src/net/mapdata.js';
import { Solids } from '../src/world/solids.js';

const tri = (...v) => v;
const TRIS = [tri(0, 0, 0, 1, 0, 0, 0, 1, 0), tri(2.004, 0, 0, 3, 0, 0, 2, 1, 0.5), tri(-5, 0, 5, -4, 0, 5, -5, 2, 5)];

test('mapdata: packs to centimetres, the same bytes whatever the order, and back', () => {
  const a = packMap({ pos: TRIS.flat(), see: [0, 1, 7] });
  const b = packMap({ pos: [TRIS[2], TRIS[0], TRIS[1]].flat(), see: [7, 0, 1] });
  assert.deepEqual(a, b);
  assert.equal(mapHash(a), mapHash(b));
  const u = unpackMap(a);
  assert.equal(u.see.length, 3);
  // (In the fixed order: the triangle at x -5 first.)
  assert.deepEqual([...u.see], [2, 0, 1]); // (a pane of glass: 2)
  assert.ok(Math.abs(u.pos[9] - 0) < 1e-6 && Math.abs(u.pos[18] - 2) < 1e-6); // 2.004 -> 2.00
  assert.notEqual(mapHash(packMap({ pos: TRIS.flat(), see: [0, 0, 7] })), mapHash(a));
  assert.throws(() => packMap({ pos: [400, 0, 0, 0, 0, 0, 0, 1, 0], see: [0] }), /out of range/);
});

test('mapdata: ladders as paths, and only the triangles a Solids still uses', () => {
  const ladders = [{ y0: 0, top: 2.5, over: 0, stand: { x: 1, z: 2 }, via: [{ x: 1, y: 3, z: 2.5 }], exit: { x: 1, y: 2.5, z: 3 } }];
  const u = unpackMap(packMap({ pos: TRIS.flat(), see: [0, 0, 0], ladders }));
  assert.deepEqual(u.ladders, [[[1, 0, 2], [1, 2.5, 2], [1, 3, 2.5], [1, 2.5, 3]]]);
  const s = new Solids();
  const mesh = (i) => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(TRIS[i], 3)));
  const m1 = mesh(1);
  s.add(mesh(0)); s.add(m1); s.add(mesh(2));
  s.remove(m1);
  assert.deepEqual(liveIds(s), [0, 2]);
});

test('mapdata: Solids.addTriangles gives the same collision as Solids.add', () => {
  // A small house: a box with a floor and a roof, and a step.
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 5)); box.position.set(0, 1.5, -10); g.add(box);
  const step = new THREE.Mesh(new THREE.BoxGeometry(2, 0.3, 1)); step.position.set(4, 0.15, 0); g.add(step);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)); glass.userData.glass = true; glass.position.set(0, 1.5, -5); g.add(glass);
  const A = new Solids(); A.add(g);
  const B = new Solids(); B.addTriangles(A.pos, A.see.map((v) => (v >= 2 ? 2 : v)));
  let seed = 1;
  const R = (lo, hi) => { seed = (seed * 16807) % 2147483647; return lo + (hi - lo) * (seed / 2147483647); };
  for (let i = 0; i < 2000; i++) {
    const o = new THREE.Vector3(R(-8, 8), R(0, 4), R(-15, 3)), d = new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize();
    for (const mode of ['solid', 'shot', 'body', 'wall']) assert.equal(A.ray(o, d, 30, mode), B.ray(o, d, 30, mode));
    assert.equal(A.ground(o.x, o.z, o.y), B.ground(o.x, o.z, o.y));
  }
});
