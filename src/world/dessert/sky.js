// Dessert, Phase 8 (step 1): the sky, the light it gives, and the haze.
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
// Why the sky is drawn "finished": three.js mixes fog in after tone mapping, as a plain screen colour, while a
// background would be tone mapped. So the sky shader does its own tone mapping (the game's: ACES filmic) and its
// haze band in screen colours, and the cube is stored as sRGB (shown as it is, not tone mapped again). The haze
// band then matches the fog exactly. The sun is the map's own (look.js LIGHT.sun): the disc in the sky, the
// glow round it and the light on the ground agree.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export const SKY = {
  // the atmosphere (Sky.js): dusty air (high turbidity, strong forward Mie glow round the sun)
  turbidity: 4.2,
  rayleigh: 2.4,
  mieCoefficient: 0.005,
  mieDirectionalG: 0.84,
  exposure: 0.3,      // the sky's own exposure (its tone mapping is its own: see above)
  clouds: { coverage: 0.3, density: 0.32, scale: 0.00013, elevation: 0.9 }, // thin, high, sparse
  // the haze: its colour (a screen colour: the fog and the sky's horizon band), how thick it is, and how far up
  // the sky the band reaches (as the sine of the elevation)
  haze: { color: 0xe3d4ba, density: 0.0055, top: 0.16, power: 1.6 },
  // the light from the sky: how strong, and the fill light (look.js LIGHT.sky) turned down to make room for it
  environment: 0.45,
  fill: 0.45,
  cube: 512, // the sky's cube (pixels a side)
};

// The fog's share at a distance (m): the haze between you and a thing that far away (FogExp2).
export const hazeAt = (d, S = SKY) => 1 - Math.exp(-((S.haze.density * d) ** 2));

// The sky shader: Sky.js's, ending in finished screen colours with the haze band (see above).
export function skyMaterial(S = SKY) {
  const sky = new Sky();
  const m = sky.material;
  sky.geometry.dispose();
  const hz = new THREE.Color(S.haze.color); // (a screen colour, held linear: the shader turns it back)
  Object.assign(m.uniforms, {
    skyExposure: { value: S.exposure },
    hazeColor: { value: new THREE.Vector3(hz.r, hz.g, hz.b) },
    hazeTop: { value: S.haze.top },
    hazePower: { value: S.haze.power },
  });
  const end = /#include <tonemapping_fragment>\s*#include <colorspace_fragment>/;
  if (!end.test(m.fragmentShader)) throw new Error('Sky.js has changed: its ending was not found');
  m.fragmentShader = m.fragmentShader
    .replace('void main() {', /* glsl */`
      uniform float skyExposure;
      uniform vec3 hazeColor; // (linear; turned to a screen colour below)
      uniform float hazeTop;
      uniform float hazePower;
      vec3 rrtOdt( vec3 v ) {
        vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
        vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
        return a / b;
      }
      vec3 acesFilmic( vec3 c ) { // (three.js's ACES filmic, as the game's renderer applies it)
        const mat3 inM = mat3( vec3( 0.59719, 0.07600, 0.02840 ), vec3( 0.35458, 0.90834, 0.13383 ), vec3( 0.04823, 0.01566, 0.83777 ) );
        const mat3 outM = mat3( vec3( 1.60475, -0.10208, -0.00327 ), vec3( -0.53108, 1.10813, -0.07276 ), vec3( -0.07367, -0.00605, 1.07602 ) );
        c *= skyExposure / 0.6;
        return clamp( outM * rrtOdt( inM * c ), 0.0, 1.0 );
      }
      vec3 toScreen( vec3 c ) { return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) ); }
      vec3 fromScreen( vec3 c ) { return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) ); }
      void main() {`)
    .replace(end, /* glsl */`
      // finished screen colour, then the haze band: the fog's own colour at the horizon and below, fading out
      // by hazeTop up the sky
      vec3 shown = toScreen( acesFilmic( gl_FragColor.rgb ) );
      float band = pow( 1.0 - smoothstep( -0.02, hazeTop, direction.y ), hazePower );
      shown = mix( shown, toScreen( hazeColor ), band );
      // (stored in an sRGB cube: written linear, the GPU encodes it, and it is shown as it is)
      gl_FragColor = vec4( fromScreen( shown ), 1.0 );`);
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

// Draws the sky once and returns { background, environment, fog, dispose() }. renderer: the game's.
export function buildSky(renderer, sunDir, S = SKY) {
  const m = skyMaterial(S);
  skyUniforms(m, sunDir, S);
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
  dome.scale.setScalar(1000);
  scene.add(dome);
  const target = new THREE.WebGLCubeRenderTarget(S.cube, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(1, 2000, target);
  cam.update(renderer, scene);
  const pm = new THREE.PMREMGenerator(renderer);
  const environment = pm.fromCubemap(target.texture).texture;
  pm.dispose();
  dome.geometry.dispose(); m.dispose();
  const fog = new THREE.FogExp2(S.haze.color, S.haze.density);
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
export function applySky(scene, renderer, sunDir, { fill = null, fog = true } = {}, S = SKY) {
  scene.userData.sky?.dispose();
  const sky = buildSky(renderer, sunDir, S);
  scene.background = sky.background;
  scene.environment = sky.environment;
  scene.environmentIntensity = S.environment;
  scene.fog = fog ? sky.fog : null;
  if (fill) fill.intensity = S.fill;
  scene.userData.sky = sky;
  return sky;
}
