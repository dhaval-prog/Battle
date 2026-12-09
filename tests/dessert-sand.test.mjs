// Dessert, Phase 8 step 3: the sand. Ripples only on open ground, the texture's repeat broken (ground and lanes),
// glints; drifts against the windward walls only, seen only, off the doors and out of the other buildings;
// sand at the foot of things and on what faces up (less on the roofs); nothing moved (the phase 5 fingerprint in
// dessert-look.test.mjs and the audit cover that).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../src/world/dessert/masterplan.js';
import { buildDessert } from '../src/world/dessert/index.js';
import { SAND, windTo } from '../src/world/dessert/sand.js';
import { doorsOf } from '../src/world/dessert/look.js';
import { materials as buildingMaterials } from '../src/world/dessert/buildings.js';

const V = buildDessert(new THREE.Scene());
V.root.updateMatrixWorld(true);

// Runs a material's onBeforeCompile on the stock physical shader: every hook it looks for must be there.
function compiled(mat) {
  const L = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(L.uniforms), vertexShader: L.vertexShader, fragmentShader: L.fragmentShader };
  const before = { v: sh.vertexShader, f: sh.fragmentShader };
  mat.onBeforeCompile(sh);
  return { sh, before };
}

test('the ground: ripples on open ground only, no repeat, glints; the lanes: no repeat', () => {
  const g = V.terrain.ground, open = g.geometry.attributes.sandOpen, pos = g.geometry.attributes.position;
  assert.ok(open && open.count === pos.count, 'every ground point says how open it is');
  let walls = 0, far = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = -pos.getZ(i);
    if (V.buildings.inFootprint(x, y, 0.5)) { walls++; assert.equal(open.getX(i), 0, 'no ripples against a wall'); }
    if (!V.buildings.inFootprint(x, y, SAND.open[1] + 0.1) && !V.publicSpaces.blocks(x, y, SAND.open[1] + 0.1)) { far++; assert.equal(open.getX(i), 1); }
  }
  assert.ok(walls > 100 && far > 1000, `${walls} by walls, ${far} open`);
  const { sh, before } = compiled(g.material);
  assert.ok(g.material.customProgramCacheKey().startsWith('dessert-sand'));
  for (const k of ['rippleH', 'sandOpen', 'reflectedLight.directSpecular +=', 'dMean']) assert.ok((sh.vertexShader + sh.fragmentShader).includes(k), k);
  assert.ok(!sh.fragmentShader.includes('#include <map_fragment>') && before.f.includes('#include <map_fragment>'), 'the texture lookup is replaced');
  for (const k of ['uWind', 'uRipple', 'uGlint', 'uSun']) assert.ok(sh.uniforms[k], k);
  // the ripples' crests run across the wind
  const [wx, wy] = windTo();
  assert.ok(Math.abs(sh.uniforms.uWind.value.x - wx) < 1e-9 && Math.abs(sh.uniforms.uWind.value.y + wy) < 1e-9);
  // the lanes: the repeat broken, no ripples or glints (and no sandOpen attribute needed)
  const lane = Object.values(V.roads.meshes).flat()[0].material, L = compiled(lane).sh;
  assert.ok(lane.customProgramCacheKey().startsWith('dessert-lane'));
  assert.ok(L.fragmentShader.includes('dMean') && !L.fragmentShader.includes('rippleH( rp )') && !L.vertexShader.includes('attribute float sandOpen'));
});

test('drifts: against the windward walls, seen only, clear of the doors and the other buildings', () => {
  const d = V.root.getObjectByName('TERRAIN_DRIFTS');
  assert.ok(d && d.parent.name === 'TERRAIN' && d.userData.ghost && !d.castShadow && d.receiveShadow, 'one ghost mesh in TERRAIN');
  assert.equal(d.material, V.terrain.ground.material, 'the same sand');
  const p = d.geometry.attributes.position, n = d.geometry.attributes.normal, [wx, wy] = windTo();
  const rects = P.BUILDINGS.map((b) => { const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180; return { b, cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2, doors: doorsOf(b) }; });
  let top = 0, windward = 0, piled = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = -p.getZ(i), h = p.getY(i) - V.terrain.heightAt(x, y);
    assert.ok(h > -0.03 && h < SAND.drift.height * SAND.drift.corner * 1.3, `pile height ${h.toFixed(2)}`);
    top = Math.max(top, h);
    assert.ok(n.getY(i) > 0, 'faces up');
    // the nearest wall: the pile lies just outside it (3 cm into it at most) and that wall faces into the wind
    let best = null;
    for (const r of rects) {
      const dx = x - r.cx, dy = y - r.cy, u = dx * r.c + dy * r.s, v = -dx * r.s + dy * r.c, du = Math.abs(u) - r.hw, dv = Math.abs(v) - r.hd;
      const dist = Math.hypot(Math.max(du, 0), Math.max(dv, 0)) || Math.max(du, dv);
      if (!best || dist < best.dist) best = { r, u, v, du, dv, dist };
    }
    assert.ok(best.dist > -0.035, `inside ${best.r.b.id} by ${(-best.dist).toFixed(3)} m`);
    if (h > 0.05) {
      piled++;
      const { r, u, v, du, dv } = best, nu = du > dv ? Math.sign(u) : 0, nv = du > dv ? 0 : Math.sign(v);
      const nx = nu * r.c - nv * r.s, ny = nu * r.s + nv * r.c;
      if (nx * -wx + ny * -wy > 0) windward++;
      // never across a doorway
      for (const dr of r.doors) if (dr.n[0] === nu && dr.n[1] === nv) assert.ok(Math.hypot(u - dr.x, v - dr.y) > dr.w / 2 + 0.05, `${r.b.id}: sand in its doorway`);
    }
  }
  assert.ok(piled > 300 && windward / piled > 0.9, `${windward}/${piled} on windward walls`);
  assert.ok(top > SAND.drift.height, `heaped higher in the corners (${top.toFixed(2)} m)`);
});

test('sand at the foot of things and on what faces up: the walls, roofs, wood, wells, trees; not water or glass', () => {
  const B = buildingMaterials(), dusted = new Set(V.sand.dusted);
  for (const k of ['roof', 'wood']) assert.ok(dusted.has(B[k].mat), k);
  for (const k of ['glass', 'cloth0', 'cloth1']) assert.ok(!dusted.has(B[k].mat), k);
  const finishes = new Set();
  V.root.getObjectByName('BUILDINGS').traverse((m) => { if (m.isMesh && /_WALLS_/.test(m.name) && !m.userData.ghost) finishes.add(m.material); });
  for (const m of finishes) assert.ok(dusted.has(m), 'every wall finish');
  let water = 0;
  V.root.getObjectByName('WELLS').traverse((m) => { if (m.isMesh && m.material.roughness < 0.5) { water++; assert.ok(!dusted.has(m.material)); } });
  assert.ok(water > 0);
  assert.ok(B.roof.mat.userData.dust.uDust.value.z < B.wood.mat.userData.dust.uDust.value.z, 'less on the roofs');
  const { sh } = compiled(B.wood.mat);
  assert.ok(B.wood.mat.customProgramCacheKey().startsWith('dessert-dust'));
  assert.ok(sh.fragmentShader.includes('uDustHeight') && sh.vertexShader.includes('vDustN') && sh.uniforms.uDustHeight.value.isDataTexture);
  // the height texture is the ground's
  const t = V.sand.heights, [x0, z0, inv, hmax] = t.userData.box, S = t.image.width;
  for (const [x, y] of [[0, 0], [10, -6], [-14, 9], [3, 20]]) {
    const i = Math.floor((x - x0) * inv * S), j = Math.floor((-y - z0) * inv * S);
    assert.ok(Math.abs((t.image.data[j * S + i] / 255) * hmax - V.terrain.heightAt(x, y)) < 0.03, `height at ${x}, ${y}`);
  }
  // a rebuilt building keeps the sand (its materials are the shared, dusted ones)
  V.buildings.rebuild('B05');
  V.buildings.groups.B05.traverse((m) => { if (m.isMesh && /_WALLS_/.test(m.name) && !m.userData.ghost) assert.ok(dusted.has(m.material)); });
});

test('without the sand (for comparison) the village is as phase 7 left it', () => {
  const plain = buildDessert(new THREE.Scene(), { sand: false });
  assert.equal(plain.sand, null);
  assert.ok(!plain.root.getObjectByName('TERRAIN_DRIFTS') && !plain.terrain.ground.geometry.attributes.sandOpen);
});
