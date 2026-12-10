// Dessert, Phase 8 (step 1): the sky, its light and the haze (sky.js). What can be checked without a GPU: the
// sky shader is three.js's physical sky with its ending replaced (its own tone mapping, the haze band); its sun is
// the map's sun; the haze band and the fog are one colour; the haze leaves the village clear and hides the
// floor's far edge; the game puts it on the Dessert only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SKY, skyMaterial, skyUniforms, hazeAt, hazeLight } from '../src/world/dessert/sky.js';
import { gradeColor } from '../src/world/dessert/grade.js';
import { sunDirection, LIGHT } from '../src/world/dessert/look.js';

test('the sky shader: the physical sky as light, with the haze band; graded on screen like everything else', () => {
  const m = skyMaterial();
  assert.ok(/hazeLight/.test(m.fragmentShader) && /skyExposure/.test(m.fragmentShader), 'its own ending');
  assert.ok(!/#include <tonemapping_fragment>/.test(m.fragmentShader), 'no tone mapping of its own');
  assert.ok(/min\( gl_FragColor\.rgb \* skyExposure, vec3\( 64\.0 \) \)/.test(m.fragmentShader), 'the sun disc clamped (no infinity in a half-float cube)');
  for (const u of ['turbidity', 'rayleigh', 'mieCoefficient', 'sunPosition', 'cloudCoverage', 'skyExposure', 'hazeTop']) assert.ok(m.uniforms[u], u);
  // the band's light is graded to exactly the haze's screen colour: the far fog's colour
  const L = m.uniforms.hazeLight.value.toArray(), shown = gradeColor(L), hz = new THREE.Color(SKY.haze.color);
  assert.ok(Math.abs(shown[0] - hz.r) + Math.abs(shown[1] - hz.g) + Math.abs(shown[2] - hz.b) < 1e-4, `${shown} for ${hz.toArray()}`);
  assert.deepEqual(hazeLight().map((v) => +v.toFixed(6)), L.map((v) => +v.toFixed(6)));
});

test('the sky\'s sun is the map\'s sun', () => {
  const m = skyMaterial();
  skyUniforms(m, sunDirection());
  assert.ok(m.uniforms.sunPosition.value.distanceTo(sunDirection().normalize()) < 1e-9);
  assert.ok(sunDirection().y > 0.3 && sunDirection().y < 0.6, `the sun is ${LIGHT.sun.elevation} degrees up (late afternoon)`);
});

test('the haze: the village stays clear, the far desert melts into the sky', () => {
  assert.ok(hazeAt(30) < 0.05, `across the village (30 m): ${hazeAt(30).toFixed(3)}`);
  assert.ok(hazeAt(90) < 0.25, `from the plane over the village (90 m): ${hazeAt(90).toFixed(3)}`);
  assert.ok(hazeAt(400) > 0.99, `the desert floor 400 m out: ${hazeAt(400).toFixed(4)}`);
  assert.ok(hazeAt(1500) > 0.9999, 'the floor\'s edge (1.5 km) is gone');
  assert.ok(SKY.haze.top > 0.5 && SKY.haze.top < 1, 'a pale, hazy afternoon sky: the band reaches most of the way up');
  assert.ok(SKY.rayleigh < 1.2, 'little blue (no dark blue sky)');
  assert.ok(SKY.fill < LIGHT.sky.intensity && SKY.environment > 0, 'the fill makes room for the light from the sky');
});

test('the game puts the sky on the Dessert only, after its daylight', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const light = src.indexOf('if (DESSERT_MAP) applyDessertLight('), sky = src.indexOf('if (DESSERT_MAP) applyDessertSky(');
  assert.ok(light > 0 && sky > light, 'applied after the daylight preset');
  assert.ok(/applyDessertSky\(scene, renderer, sunDirection\(\), \{ fill: field\.hemi, post: !!composer \}\)/.test(src));
});
