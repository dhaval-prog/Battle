// Dessert, Phase 8 (steps 1 and 2): the sky, the light it gives, and the haze.
//
// The sky is three.js's physical sky (Sky.js: Rayleigh and Mie scattering, the Preetham model) for a dusty
// desert day: a deep blue overhead, paler and warmer towards the horizon, brightest round the sun, thin high
// cloud. It is drawn once, when the map is built, into a cube (no cost per frame), which is
//   - the background (scene.background), and
//   - blurred (PMREM), the light every material takes from the sky (scene.environment): shade turns cool blue
//     under the open sky while the sun stays warm.
// The haze (scene.fog, exponential) is one colour, and the sky's horizon band (and everything below it) is that
// same colour, so the distance melts into the sky instead of stopping at an edge.
//
// How the haze meets the sky exactly (phase 8 step 2): the sky is stored as light (a half-float cube, linear),
// graded on screen like everything else (grade.js: the curve and the grade run in the background too). Its
// horizon band is one light, hazeLight: the light the grade turns into the haze's screen colour (haze.color).
// The fog then has to give that same screen colour, which depends on how the game draws:
//   - through post-processing (High: the scene is drawn into a buffer as light, graded in the output pass),
//     the fog is mixed in as light, before the grade: its colour is hazeLight;
//   - straight to the screen, three.js mixes the fog in after the grade, as a screen colour: its colour is
//     haze.color itself.
// Either way the far desert and the horizon band end as the same pixel. The sun is the map's own (look.js
// LIGHT.sun): the disc in the sky, the glow round it and the light on the ground agree.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { GRADE, lightFor } from './grade.js';

export const SKY = {
  // the atmosphere (Sky.js): dusty air (high turbidity, strong forward Mie glow round the sun)
  // late afternoon: a pale, warm, hazy sky (little blue: low Rayleigh, dusty high turbidity)
  turbidity: 9,
  rayleigh: 0.85,
  mieCoefficient: 0.007,
  mieDirectionalG: 0.8,
  exposure: 0.5,      // the sky's brightness, as light (graded on screen with everything else)
  clouds: { coverage: 0.14, density: 0.16, scale: 0.00013, elevation: 0.9 }, // very faint, high, sparse
  // the haze: its colour (a screen colour: the fog and the sky's horizon band), how thick it is, and how far up
  // the sky the band reaches (as the sine of the elevation)
  haze: { color: 0xebe2c4, density: 0.0058, top: 0.85, power: 0.75 }, // (color: the screen colour the far haze ends as)
  // the light from the sky: how strong, and the fill light (look.js LIGHT.sky) turned down to make room for it
  environment: 0.15,
  fill: 0.55,
  cube: 512, // the sky's cube (pixels a side)
};

// The fog's share at a distance (m): the haze between you and a thing that far away (FogExp2).
export const hazeAt = (d, S = SKY) => 1 - Math.exp(-((S.haze.density * d) ** 2));

// The light that the grade turns into the haze's screen colour (linear [r, g, b]).
export function hazeLight(S = SKY, G = GRADE) {
  const c = new THREE.Color(S.haze.color);
  return lightFor([c.r, c.g, c.b], G);
}

// The sky shader: Sky.js's, its light scaled, with the haze band (one light, hazeLight) at the horizon and
// below; no tone mapping of its own (the background is graded on screen).
export function skyMaterial(S = SKY, G = GRADE) {
  const sky = new Sky();
  const m = sky.material;
  sky.geometry.dispose();
  Object.assign(m.uniforms, {
    skyExposure: { value: S.exposure },
    hazeLight: { value: new THREE.Vector3(...hazeLight(S, G)) },
    hazeTop: { value: S.haze.top },
    hazePower: { value: S.haze.power },
  });
  const end = /#include <tonemapping_fragment>\s*#include <colorspace_fragment>/;
  if (!end.test(m.fragmentShader)) throw new Error('Sky.js has changed: its ending was not found');
  m.fragmentShader = m.fragmentShader
    .replace('void main() {', /* glsl */`
      uniform float skyExposure;
      uniform vec3 hazeLight;
      uniform float hazeTop;
      uniform float hazePower;
      void main() {`)
    .replace(end, /* glsl */`
      // the sky as light, then the haze band: hazeLight at the horizon and below, fading out by hazeTop up
      float band = pow( 1.0 - smoothstep( -0.02, hazeTop, direction.y ), hazePower );
      // (the sun's disc is clamped: past this it is white on screen anyway, and a half-float cube, blurred into
      // the light from the sky, would carry an infinity onto every surface)
      vec3 sky = min( gl_FragColor.rgb * skyExposure, vec3( 64.0 ) );
      gl_FragColor = vec4( mix( sky, hazeLight, band ), 1.0 );`);
  m.needsUpdate = true;
  return m;
}

// The Sky.js uniforms for a sun direction (towards the sun, three.js axes).
export function skyUniforms(m, sunDir, S = SKY) {
  const u = m.uniforms;
  u.turbidity.value = S.turbidity; u.rayleigh.value = S.rayleigh;
  u.mieCoefficient.value = S.mieCoefficient; u.mieDirectionalG.value = S.mieDirectionalG;
  u.sunPosition.value.copy(sunDir).normalize();
  u.cloudCoverage.value = S.clouds.coverage; u.cloudDensity.value = S.clouds.density;
  u.cloudScale.value = S.clouds.scale; u.cloudElevation.value = S.clouds.elevation;
  u.time.value = 0;
}

// Draws the sky once and returns { background, environment, fog, dispose() }. renderer: the game's. post:
// whether the game draws through post-processing (the fog's colour: see above).
export function buildSky(renderer, sunDir, { post = false } = {}, S = SKY, G = GRADE) {
  const m = skyMaterial(S, G);
  skyUniforms(m, sunDir, S);
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  dome.scale.setScalar(1000);
  scene.add(dome);
  const target = new THREE.WebGLCubeRenderTarget(S.cube, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(1, 2000, target);
  cam.update(renderer, scene);
  const pm = new THREE.PMREMGenerator(renderer);
  const environment = pm.fromCubemap(target.texture).texture;
  pm.dispose();
  dome.geometry.dispose(); m.dispose();
  const fog = new THREE.FogExp2(S.haze.color, S.haze.density);
  if (post) fog.color.setRGB(...hazeLight(S, G), THREE.LinearSRGBColorSpace);
  return {
    background: target.texture,
    environment,
    fog,
    dispose() { target.dispose(); environment.dispose(); },
  };
}

// Puts the sky, its light and the haze on a scene (the game's or a viewer's). fill: the hemisphere light, if
// any, turned down to make room for the sky's light. { fog: false }: no haze (the orthographic presentation
// views, which look from far off).
// post: the game draws through post-processing (an output pass grades it).
export function applySky(scene, renderer, sunDir, { fill = null, fog = true, post = false } = {}, S = SKY, G = GRADE) {
  scene.userData.sky?.dispose();
  const sky = buildSky(renderer, sunDir, { post }, S, G);
  scene.background = sky.background;
  scene.environment = sky.environment;
  scene.environmentIntensity = S.environment;
  scene.fog = fog ? sky.fog : null;
  if (fill) fill.intensity = S.fill;
  scene.userData.sky = sky;
  return sky;
}
