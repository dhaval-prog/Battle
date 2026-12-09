// Dessert, Phase 7: the optimisation. The plants and edge details are drawn as one batch per material (each item
// still its own group, its triangles recorded, rebuilt on its own), only what can be seen to cast a shadow goes
// into the shadow map, materials are shared, and the whole village keeps to a draw budget fit for a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildDessert } from '../src/world/dessert/index.js';
import { casts } from '../src/world/dessert/optimise.js';
import { VEGETATION, PERIMETER } from '../src/world/dessert/landscapeplan.js';

const V = buildDessert(new THREE.Scene());
V.root.updateMatrixWorld(true);
const get = (n) => V.root.getObjectByName(n);
const meshes = (o) => { const a = []; o.traverse((m) => m.isMesh && a.push(m)); return a; };

test('plants and edge details: one mesh per material, every item\'s triangles in it and found again', () => {
  for (const [holder, list] of [['VEGETATION', VEGETATION], ['PERIMETER', PERIMETER]]) {
    const batch = get(`${holder}_BATCH`), parts = meshes(batch);
    assert.ok(parts.length <= 6, `${holder}: ${parts.length} meshes`);
    for (const o of list) assert.equal(meshes(get(o.id)).length, 0, `${o.id}: its meshes are in the batch`);
    // every item owns triangles in some batch mesh, and a triangle there is found to be its own
    for (const o of list) {
      const owner = parts.find((m) => m.userData.ranges[o.id]);
      assert.ok(owner, `${o.id} is drawn`);
      const [first] = owner.userData.ranges[o.id];
      assert.equal(V.landscape.itemAt(owner, first / 3), o.id);
    }
    for (const m of parts) {
      const n = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
      const sum = Object.values(m.userData.ranges).reduce((s, [, c]) => s + c, 0);
      assert.equal(sum, n, `${m.name}: the ranges cover it`);
      assert.ok(m.userData.ghost, `${m.name}: seen only`);
    }
  }
});

test('an item in a batch is rebuilt on its own, in place, and the batch with it', () => {
  const before = meshes(get('PERIMETER_BATCH')).reduce((s, m) => s + m.geometry.attributes.position.count, 0);
  const at = get('PE03').position.clone();
  const g = V.landscape.rebuild('PE03');
  assert.equal(g, get('PE03'));
  assert.ok(g.position.distanceTo(at) < 1e-9);
  assert.equal(get('PERIMETER').children.filter((c) => c.name === 'PERIMETER_BATCH').length, 1);
  assert.equal(meshes(get('PERIMETER_BATCH')).reduce((s, m) => s + m.geometry.attributes.position.count, 0), before);
});

test('shadows: everything solid casts; a mark, a rug or a well\'s water does not; a row of sills still does', () => {
  for (const m of meshes(V.root)) {
    if (!m.userData.ghost && m.castShadow === false) assert.ok(/^(LANE|PERIM|WELLPATH|TERRAIN_GROUND)/.test(m.name) || m.name.startsWith('WELL0') && m.name.endsWith('_LID'), `${m.name} is solid and casts no shadow`);
    if (/_mark(_trim)?$|_(water|lining)_trim$/.test(m.name)) assert.equal(m.castShadow, false, m.name);
  }
  // the trunks, walls and roofs cast
  for (const n of ['T01_TRUNK_bark', 'B05_WALLS_plaster', 'B05_ROOF_roof']) assert.ok(get(n).castShadow, n);
  // a building's window sills: flat, but up the wall, so they cast
  const sills = meshes(V.root).filter((m) => /_WINDOWS_\w+_trim$/.test(m.name));
  assert.ok(sills.length > 10 && sills.every((m) => m.castShadow), 'window trims cast');
  assert.ok(V.shadows.dropped > 30 && V.shadows.dropped < 80, JSON.stringify(V.shadows));
  // the rule itself
  const flat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.02, 1)); flat.userData.ghost = true; flat.updateMatrixWorld();
  assert.equal(casts(flat), false);
  flat.position.y = 1.2; flat.updateMatrixWorld();
  assert.equal(casts(flat), true, 'flat but off the ground');
});

test('a draw budget: few meshes, shared materials, small textures', () => {
  const all = meshes(V.root), mats = new Set(all.map((m) => m.material));
  assert.ok(all.length <= 660, `${all.length} meshes`);
  assert.ok(all.filter((m) => m.castShadow).length <= 580, 'shadow casters');
  // (phase 8 step 6: what moves in the wind draws with a moving copy of its material, a program variant of the
  // same material, counted apart; the sand streaks and the birds are one shader each)
  const base = new Set(all.map((m) => m.material.userData.windOf ?? m.material).filter((m) => !m.isShaderMaterial));
  assert.ok(base.size <= 32, `${base.size} materials`);
  assert.ok(mats.size - base.size <= 12, `${mats.size - base.size} wind copies and shaders`);
  // the triangles of one plain frame (no shadow pass): under 320 k for the whole village
  const tris = all.reduce((s, m) => s + ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : 1), 0);
  assert.ok(tris < 320000, `${Math.round(tris)} triangles`);
  for (const m of mats) for (const k of ['map', 'bumpMap']) if (m[k]?.image?.width) assert.ok(m[k].image.width <= 512, `${k} ${m[k].image.width}`);
});
