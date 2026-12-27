import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// (no canvas in node: the textures drawn on one become blank)
const noop = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), apply: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => noop }) };

const { streetLayout, STREET } = await import('../src/world/street/layout.js');
const { zoneAt, streetZones, createStreetMarks, GROUND } = await import('../src/world/street/ground.js');
const { Fabric, FABRIC } = await import('../src/world/street/fabric.js');
const { KIT_FINISH, setKitFinishes } = await import('../src/world/kit/materials.js');
const { FINISHES } = await import('../src/world/street/fronts.js');

// a yard of containers on the pad, and one lost in the forest (not the yard)
const box = (x, z) => new THREE.Box3(new THREE.Vector3(x - 1.2, 0, z - 3), new THREE.Vector3(x + 1.2, 2.6, z + 3));
const town = { yard: { boxes: [box(10, 18), box(14, 20), box(8, 26), box(60, 60)] } };

test('street zones: the yard round the containers, the main road the longest, the market another', () => {
  const L = streetLayout({});
  const Z = streetZones(L, town);
  assert.ok(Z.yard, 'a yard');
  assert.ok(Z.yard[2] < 50, 'the far-off container is not part of it');
  assert.ok(Z.yard[0] <= 10 - 1.2 - 3 + 1e-6 && Z.yard[3] >= 26 + 3 + 3 - 1e-6);
  assert.ok(Z.main, 'a main road');
  const len = (r) => r[2] - r[0] + r[3] - r[1];
  for (const R of Z.roads) assert.ok(R.u1 - R.u0 <= Z.mainRoad.u1 - Z.mainRoad.u0 + 1e-6);
  if (Z.market) assert.ok(!(Z.market[0] < Z.main[2] && Z.market[2] > Z.main[0] && Z.market[1] < Z.main[3] && Z.market[3] > Z.main[1]), 'the market is not on the main road');
  assert.ok(len(Z.main) > 0);
  // the zones are what zoneAt says
  const c = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  L.zones = null;
  assert.equal(zoneAt(L, town, ...c(Z.yard)), 'yard');
  if (!(Z.main[0] < Z.yard[2] && Z.main[2] > Z.yard[0] && Z.main[1] < Z.yard[3] && Z.main[3] > Z.yard[1])) assert.equal(zoneAt(L, town, ...c(Z.main)), 'main');
  for (let x = -30; x < 44; x += 3) for (let z = -24; z < 30; z += 3) assert.ok(['market', 'yard', 'main', 'alley', 'street'].includes(zoneAt(L, town, x, z)));
});

test('street marks: a ring of quads that wraps round, never draws more than it has', () => {
  const scene = new THREE.Scene(), m = createStreetMarks(scene, { lite: true });
  const N = GROUND.marks.max / 3, up = new THREE.Vector3(0, 1, 0);
  assert.equal(m.mesh.geometry.drawRange.count, 0);
  m.add(new THREE.Vector3(1, STREET.pad, 2), up);
  assert.equal(m.mesh.geometry.drawRange.count, 6);
  const p = m.mesh.geometry.attributes.position;
  for (let k = 0; k < 4; k++) assert.ok(p.getY(k) > STREET.pad && p.getY(k) < STREET.pad + 0.01, 'just above the ground');
  m.add(new THREE.Vector3(0, 1, 0), null); // (no surface: nothing)
  assert.equal(m.mesh.geometry.drawRange.count, 6);
  for (let i = 0; i < N + 20; i++) m.add(new THREE.Vector3(i * 0.1, 1.5, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(m.mesh.geometry.drawRange.count, N * 6);
  m.scorch(new THREE.Vector3(0, 0.4, 0));
  m.reset();
  assert.equal(m.mesh.geometry.drawRange.count, 0);
});

test('fabric: a shot tears what it passes through, and nothing else', () => {
  const F = new Fabric({ lite: true }), scene = new THREE.Scene();
  F.sheet(new THREE.Matrix4().setPosition(0, 3, 0), 2, 1, { seed: 1 });
  F.sheet(new THREE.Matrix4().setPosition(10, 3, 0), 2, 1, { seed: 2 });
  F.finish(scene);
  assert.equal(F.pieces.length, 2);
  assert.ok(F.mesh, 'one mesh for the lot');
  const hit = F.shot(new THREE.Vector3(0, 3, -5), new THREE.Vector3(0, 0, 1), 20);
  assert.ok(hit, 'it hit the first');
  assert.ok(F.pieces[0].tear > 0 && F.pieces[1].tear === 0);
  for (let i = 0; i < 20; i++) F.shot(new THREE.Vector3(0, 3, -5), new THREE.Vector3(0, 0, 1), 20);
  assert.ok(F.pieces[0].tear <= 1);
  F.blast(new THREE.Vector3(10, 3, 0));
  assert.ok(F.pieces[1].tear > 0);
  F.update(0.1);
  F.reset();
  assert.ok(F.pieces.every((p) => p.tear === (p.tear0 ?? 0)));
  assert.ok(FABRIC.tear.shot > 0);
});

test('wall finishes: each kit building one, from the table, at most eight', () => {
  const names = Object.keys(FINISHES);
  setKitFinishes(names.map((n, i) => ({ x0: i, z0: i, x1: i + 1, z1: i + 1, kind: FINISHES[n] })));
  names.forEach((n, i) => { assert.equal(KIT_FINISH.kinds.value[i], FINISHES[n]); assert.equal(KIT_FINISH.rects.value[i].x, i); });
  assert.equal(KIT_FINISH.kinds.value.length, 8);
  assert.ok(names.length <= 8);
});
