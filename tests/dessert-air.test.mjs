// Dessert, Phase 8 step 5: the air. A thin ground fog in three.js's own fog code (thickest at the ground,
// thinning with height, capped below the base), dust motes (one seen-only Points object wrapped round the camera)
// and the light shafts pass (marching the sun's shadow map); nothing in the village is added, moved or changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildDessert } from '../src/world/dessert/index.js';
import { AIR, fogDensityAt, installGroundFog, buildDust, LightShaftsPass, groundFogGLSL } from '../src/world/dessert/air.js';

test('ground fog: in three.js fog code, thick at the ground, thinner with height, capped below the base', () => {
  installGroundFog();
  installGroundFog(); // (once only)
  const C = THREE.ShaderChunk;
  assert.equal(C.fog_pars_fragment.split('float dessertGroundFog').length, 2, 'the fog code once');
  assert.match(C.fog_vertex, /vFogWorld = /);
  assert.match(C.fog_fragment, /dessertGroundFog\( cameraPosition, vFogWorld \)/);
  assert.match(C.fog_pars_vertex, /varying vec3 vFogWorld/);
  const hs = [-3, -1, 0, 0.5, 1, 2, 4, 8, 20];
  for (let i = 1; i < hs.length; i++) assert.ok(fogDensityAt(hs[i]) <= fogDensityAt(hs[i - 1]), `thinner at ${hs[i]} m`);
  assert.ok(fogDensityAt(-50) <= AIR.fog.density * AIR.fog.cap + 1e-12, 'capped below the base');
  assert.ok(fogDensityAt(0) / fogDensityAt(AIR.fog.height) > 2.5, 'falls by e over the height');
  assert.ok(fogDensityAt(6) < 0.002, 'clear at roof height');
  assert.match(groundFogGLSL(), /float dessertFogAt\( vec3 q \)/);
});

test('dust motes: one Points object, seen only, wrapped round the camera, no village mesh added', () => {
  const V = buildDessert(new THREE.Scene());
  const d = V.dust;
  assert.ok(d?.isPoints, 'the dust');
  assert.equal(d.name, 'AIR_DUST');
  assert.deepEqual({ ghost: d.userData.ghost, noAO: d.userData.noAO, phase: d.userData.phase }, { ghost: true, noAO: true, phase: 8 });
  assert.equal(d.geometry.getAttribute('seed').count, AIR.dust.count);
  assert.equal(d.frustumCulled, false);
  assert.equal(d.material.blending, THREE.AdditiveBlending);
  assert.equal(d.material.depthWrite, false);
  const hits = []; d.raycast(new THREE.Raycaster(), hits); assert.equal(hits.length, 0, 'not picked');
  assert.match(d.material.vertexShader, /mod\(/, 'wrapped round the camera');
  // light catching the dust: a narrow glint towards the sun, twinkling, with a hot core (the values filled in)
  assert.ok(AIR.dust.glint > 0 && AIR.dust.twinkle > 0 && AIR.dust.twinkle < 1);
  assert.match(d.material.vertexShader, /float glint = [0-9.]+ \* pow\( max\( c, 0\.0 \)/, 'glint towards the sun');
  assert.doesNotMatch(d.material.vertexShader, /GLINT|TWINKLE|SHADE|SUN\b/, 'every value filled in');
  assert.match(d.material.fragmentShader, /vSpark/, 'a hot core on a glinting mote');
  // without the air: no dust, and the same meshes
  const W = buildDessert(new THREE.Scene(), { air: false });
  assert.equal(W.dust, null);
  const meshes = (r) => { let n = 0; r.traverse((o) => { if (o.isMesh && o.name !== 'BIRDS') n++; }); return n; };
  assert.equal(meshes(V.root), meshes(W.root), 'no mesh added (the birds aside)');
  assert.equal(W.root.getObjectByName('AIR_DUST'), undefined);
});

test('light shafts: a pass that marches the sun\'s shadow map along each view ray, dithered', () => {
  const sun = new THREE.DirectionalLight(); sun.castShadow = true;
  const p = new LightShaftsPass(new THREE.PerspectiveCamera(), sun, new THREE.DepthTexture(4, 4));
  const fs = p.material.fragmentShader;
  assert.match(fs, /sampler2DShadow tShadow/);
  assert.match(fs, /shadowMatrix \* vec4\( q, 1\.0 \)/);
  assert.match(fs, /52\.9829189/, 'interleaved gradient noise');
  assert.match(fs, /dessertFogAt\( q \)/, 'denser where the ground fog is');
  assert.equal(p.material.defines.STEPS, AIR.shafts.steps);
  assert.equal(p.material.uniforms.strength.value, AIR.shafts.strength);
  p.dispose();
});

test('wired into the game: fog before the village, shafts after the ambient occlusion and only with it', () => {
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(m, /if \(DESSERT_MAP\) installDessertFog\(\);/);
  assert.ok(m.indexOf('installDessertFog();') < m.indexOf('buildDessert(scene'), 'the fog code is in before anything compiles');
  assert.match(m, /new LightShaftsPass\(camera, field\.sun, aoPass\.depthTexture\)/);
  assert.match(m, /insertPass\(shafts, composer\.passes\.indexOf\(aoPass\) \+ 1\)/);
  assert.match(m, /get: \(\) => aoPass\.enabled/);
});
