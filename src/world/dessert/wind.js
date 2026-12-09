// Dessert, Phase 8 step 6: wind and life. Nothing is moved, added to what is solid, or changed in shape at
// rest; this makes the village move:
//   - the wind: one wind for the whole village (step 3's, from the NNE), steady with gusts that roll across it
//     downwind. The palms bend from the foot and their fronds thrash; the broad trees sway, their leaves
//     shiver; the bushes, agaves and grass tremble; the stalls' cloths billow and their valances flap; the cloth
//     awnings lift at their free edge; the wires swing. All on the graphics card: each of those meshes carries
//     how far each of its corners moves (windA: bend, flutter, phase, scale), and its material (a copy of the
//     one it had, with everything earlier steps put in it) moves it, and its shadow moves with it;
//   - blowing sand: on the open ground, streaks of sand running downwind in the gusts (SAND_STREAKS, a sheet
//     draped on the ground round you), and grains hopping along it (SAND_GRAINS);
//   - birds: a few kites circling high over the village, flapping and gliding (BIRDS);
//   - and a dust-storm mode (WEATHER.storm, Settings > Dessert weather): the same, stronger, in a brown haze
//     (the sky, the fog, the light and the dust of earlier steps, thickened: weatherFor()).
// The values are design choices (estimated, not measured from the drawings).
import * as THREE from 'three';
import { windTo } from './sand.js';
import { AIR } from './air.js';
import { SKY } from './sky.js';
import { LIGHT } from './look.js';

export const WIND = {
  strength: 1,                    // x every amplitude below (the storm raises it)
  trees: { palm: 0.22, leafy: 0.1, frond: 0.1, leaf: 0.025, dates: 0.012 }, // bend at the crown, flutter at a frond tip / leaf (m)
  plants: { bend: 0.04, flutter: 0.035, reach: 0.5 },                         // a bush's top, per reach m of height
  cloth: { billow: 0.035, valance: 0.08, awning: 0.06 },
  wires: { swing: 0.07 },
  streaks: { size: 36, cells: 36, alpha: 0.18, speed: 3.2, width: 1.6, length: 0.22, lift: 0.06, color: [1.15, 0.95, 0.7] },
  grains: { count: 2200, box: 22, hop: 0.22, size: 0.012, speed: 3.2, alpha: 0.6 },
  birds: { count: 6, radius: [9, 24], height: [17, 30], speed: 6.5, span: 0.95, color: [0.07, 0.06, 0.05] },
};

// ---- Weather ------------------------------------------------------------------------------------------------------

// A copy of `base` with `over` laid on it (objects merged, everything else replaced).
function merge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(over ?? {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) && base?.[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
  return out;
}

// What a dust storm changes (everything else as the clear day): a brown haze that swallows the far end of a
// lane, a sky that is mostly haze, a dim, warm, soft sun, thick dust driven fast, sand blowing off the ground
// in sheets, the trees and cloth thrashing, no birds.
export const WEATHER = {
  clear: {},
  storm: {
    wind: { strength: 2.6, streaks: { alpha: 0.5, speed: 6.5, length: 0.15, lift: 0.1 }, grains: { count: 6500, hop: 0.9, speed: 7, alpha: 0.75 }, birds: { count: 0 } },
    air: { fog: { density: 0.045, height: 2.6, cap: 3, patch: 0.6 }, dust: { count: 9000, box: [24, 9, 24], size: 0.008, speed: 5.5, shade: 0.25, sun: 0.25, opacity: 0.3, color: [0.85, 0.66, 0.42] }, shafts: { strength: 0.05 } },
    sky: { turbidity: 10, rayleigh: 1.2, clouds: { coverage: 0 }, haze: { color: 0xc4a47a, density: 0.03, top: 1.3, power: 0.45 }, environment: 0.16, fill: 0.9 },
    light: { sun: { color: 0xffd3a0, intensity: 1.0 }, sky: { color: 0xf2d8b0, ground: 0xa88a60 }, shadow: { radius: 8 } },
  },
};

// The settings for a weather ('clear' or 'storm'): { wind, air, sky, light }, each the clear day's with the
// weather's changes on it.
export function weatherFor(name = 'clear') {
  const w = WEATHER[name] ?? WEATHER.clear;
  return { name: WEATHER[name] ? name : 'clear', wind: merge(WIND, w.wind), air: merge(AIR, w.air), sky: merge(SKY, w.sky), light: merge(LIGHT, w.light) };
}

// ---- The wind in the materials ----------------------------------------------------------------------------------

// One clock and one wind for every moving thing (shared uniforms).
export const windUniforms = {
  uWindT: { value: 0 },
  uWindK: { value: WIND.strength },
  uWindDir: { value: (() => { const [x, y] = windTo(); return new THREE.Vector3(x, 0, -y).normalize(); })() },
};
let clock = () => performance.now() / 1000;
const tick = () => { windUniforms.uWindT.value = clock(); };
// The wind's clock (seconds): the page's time by default; a viewer can fix it (to compare frames).
export function setWindClock(f) { clock = f; tick(); }

// GLSL: how far a corner at world position p moves (world metres), from its windA (bend, flutter, phase, scale):
// bend leans it downwind (a steady lean, a slow swing and a quicker one, and a little across), flutter shakes
// it quickly about (scale: how large its waves are: small for leaves, large for cloth); both in the gusts.
export const WIND_GLSL = /* glsl */ `
uniform float uWindT, uWindK;
uniform vec3 uWindDir;
attribute vec4 windA;
vec3 dessertWind( vec3 p, vec4 a ) {
  float t = uWindT, ph = a.z;
  float gust = 0.72 + 0.28 * sin( t * 0.55 - dot( p.xz, uWindDir.xz ) * 0.09 ) * ( 0.65 + 0.35 * sin( t * 0.21 + 1.7 ) );
  float k = uWindK * gust;
  vec3 side = vec3( - uWindDir.z, 0.0, uWindDir.x );
  float sway = 0.62 + 0.38 * sin( t * 1.3 + ph ) + 0.14 * sin( t * 3.1 + ph * 2.3 );
  vec3 d = ( uWindDir * sway + side * 0.3 * sin( t * 0.9 + ph * 1.4 ) ) * a.x * k;
  vec3 q = p * a.w;
  d += a.y * k * vec3( sin( t * 7.3 * ( 0.6 + 0.4 * a.w ) + q.x * 2.9 + q.y * 1.7 + ph ), 0.7 * sin( t * 9.1 * ( 0.6 + 0.4 * a.w ) + q.z * 3.3 + q.x * 1.1 ), cos( t * 6.4 + q.z * 2.7 + q.y * 2.1 ) );
  return d;
}
`;
const MOVE = /* glsl */ `#include <begin_vertex>
{
  vec3 wP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  transformed += transpose( mat3( modelMatrix ) ) * dessertWind( wP, windA );
}`;

function patch(sh) {
  Object.assign(sh.uniforms, windUniforms);
  sh.vertexShader = sh.vertexShader.replace('void main() {', `${WIND_GLSL}\nvoid main() {`).replace('#include <begin_vertex>', MOVE);
}

// A copy of a material that moves in the wind, with what earlier steps put in it (their shader changes run
// first). One copy per material.
const _moving = new WeakMap();
export function windMaterial(m) {
  if (m.userData.wind) return m;
  if (_moving.has(m)) return _moving.get(m);
  const ud = m.userData;
  m.userData = {};
  const w = new m.constructor().copy(m);
  m.userData = ud;
  w.userData = { ...ud, wind: true, windOf: m };
  w.name = `${m.name || m.type}-wind`;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  w.onBeforeCompile = (sh, r) => { before.call(m, sh, r); patch(sh); };
  w.customProgramCacheKey = () => `${key}-wind`;
  _moving.set(m, w);
  return w;
}
// Their shadows: one depth material that moves the same way.
let _depth = null;
export function windDepthMaterial() {
  if (_depth) return _depth;
  _depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  _depth.onBeforeCompile = patch;
  _depth.customProgramCacheKey = () => 'dessert-wind-depth';
  return _depth;
}

// Sets a mesh moving: per corner (world position, index) => [bend, flutter, phase, scale] (m).
export function setWind(mesh, f) {
  const g = mesh.geometry, P = g.attributes.position, a = new Float32Array(P.count * 4), v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); a.set(f(v, i), i * 4); }
  g.setAttribute('windA', new THREE.BufferAttribute(a, 4));
  mesh.material = windMaterial(mesh.material);
  mesh.customDepthMaterial = windDepthMaterial();
  mesh.onBeforeRender = tick;
  mesh.userData.wind = true;
  return mesh;
}

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) / 4294967296) * Math.PI * 2; };
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const meshesOf = (o) => { const l = []; o?.traverse((m) => { if (m.isMesh) l.push(m); }); return l; };
const part = (m) => m.parent?.userData.component ?? '';

// The trees: a palm bends from its foot (the more the higher), its crown with its trunk's top, its fronds
// thrash (the more towards their tips); a broad tree sways less, its leaves shiver.
function windTree(g, W) {
  const T = W.trees, foot = g.getWorldPosition(new THREE.Vector3()), ph = hash(g.name), palm = g.userData.kind === 'palm';
  const meshes = meshesOf(g);
  // the top of the trunk (where the crown sits)
  const trunk = meshes.find((m) => /_TRUNK_/.test(m.name));
  const top = new THREE.Vector3(foot.x, foot.y + g.userData.h, foot.z);
  if (trunk) {
    const P = trunk.geometry.attributes.position, v = new THREE.Vector3(); let best = -1e9; const acc = new THREE.Vector3(); let n = 0;
    trunk.updateWorldMatrix(true, false);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(trunk.matrixWorld); if (v.y > best) best = v.y; }
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(trunk.matrixWorld); if (v.y > best - 0.15) { acc.add(v); n++; } }
    top.copy(acc.divideScalar(n));
  }
  const H = Math.max(1, palm ? top.y - foot.y : g.userData.h), B = palm ? T.palm : T.leafy;
  const bend = (y) => B * clamp01((y - foot.y) / H) ** 3; // (stiff at the foot, bending at the top)
  for (const m of meshes) {
    const k = part(m);
    if (/GROUND/.test(k) || m.material.transparent) continue;
    if (k === 'TUFTS') { setWind(m, (v) => [0, W.plants.flutter * clamp01((v.y - foot.y) / W.plants.reach), ph, 1]); continue; }
    if (palm && /CROWN|FRONDS|DATES/.test(k)) {
      const f = k === 'FRONDS' ? T.frond : k === 'DEAD_FRONDS' ? T.frond * 0.35 : k === 'DATES' ? T.dates : 0;
      setWind(m, (v) => [B, f * clamp01(v.distanceTo(top) / 2.6) ** 1.4, ph, 1]);
      continue;
    }
    setWind(m, (v) => [bend(v.y), k === 'CANOPY' ? T.leaf : 0, ph, 1]);
  }
}

// The small plants (in a batch: each item's own corners, from the item's own foot): leaves tremble and bend,
// stems bend with them; rocks and marks stay.
function windPlants(m, W, phaseOf = () => 0) {
  const P = W.plants, ranges = m.userData.ranges, G = m.geometry.attributes.position, wood = /wood/.test(m.name);
  const foot = new Float32Array(G.count), phase = new Float32Array(G.count), v = new THREE.Vector3();
  m.updateWorldMatrix(true, false);
  const spans = ranges ? Object.entries(ranges) : [[m.name, [0, G.count]]];
  for (const [id, [a, n]] of spans) {
    let lo = 1e9;
    for (let i = a; i < a + n; i++) lo = Math.min(lo, v.fromBufferAttribute(G, i).applyMatrix4(m.matrixWorld).y);
    const p = phaseOf(id) || hash(id);
    for (let i = a; i < a + n; i++) { foot[i] = lo; phase[i] = p; }
  }
  setWind(m, (q, i) => { const h = clamp01((q.y - foot[i]) / P.reach); return [P.bend * h * h, wood ? 0 : P.flutter * h, phase[i], 1]; });
}

// A stall's cloth: it billows most in its middle (nothing at the frame), the valance's lower edge flaps; in
// big, slow waves. (Its corners in the stall's own frame: across, up, along.)
function windStall(m, W) {
  const C = W.cloth, G = m.geometry.attributes.position, N = m.geometry.attributes.normal;
  m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox, ph = hash(m.name), amp = new Float32Array(G.count);
  for (let i = 0; i < G.count; i += 3) {
    const horizontal = Math.abs(N.getY(i)) < 0.5, top = Math.max(G.getY(i), G.getY(i + 1), G.getY(i + 2));
    for (let j = i; j < i + 3; j++) {
      if (horizontal) amp[j] = G.getY(j) < top - 0.1 ? C.valance : 0;
      else amp[j] = C.billow * Math.sin(Math.PI * clamp01((G.getX(j) - b.min.x) / (b.max.x - b.min.x))) * Math.sin(Math.PI * clamp01((G.getZ(j) - b.min.z) / (b.max.z - b.min.z)));
    }
  }
  setWind(m, (v, i) => [0, amp[i], ph, 0.35]);
}
// A cloth awning: its free edge (the lower one, out from the wall) lifts and flaps.
function windAwning(m, W) {
  const G = m.geometry.attributes.position, ph = hash(m.name);
  m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox, H = Math.max(0.05, b.max.y - b.min.y - 0.04);
  setWind(m, (v, i) => [0, W.cloth.awning * clamp01((b.max.y - G.getY(i)) / H), ph, 0.35]);
}
// A wire span: it swings most at its middle.
function windWire(m, W) {
  const G = m.geometry.attributes.position, v = new THREE.Vector3(), ph = hash(m.parent?.name ?? m.name);
  m.updateWorldMatrix(true, false);
  const pts = []; for (let i = 0; i < G.count; i++) pts.push(v.fromBufferAttribute(G, i).applyMatrix4(m.matrixWorld).clone());
  const far = (a) => pts.reduce((b, p) => (p.distanceToSquared(a) > b.distanceToSquared(a) ? p : b), a);
  const A = far(pts[0]), B = far(A), d = B.clone().sub(A), L2 = Math.max(1e-6, d.lengthSq());
  setWind(m, (q) => { const t = clamp01(q.clone().sub(A).dot(d) / L2); return [W.wires.swing * 4 * t * (1 - t), 0, ph, 1]; });
}

// Sets everything that moves in the wind moving. Returns the meshes it moved.
export function windVillage(root, W = WIND) {
  windUniforms.uWindK.value = W.strength;
  const moved = [];
  const mark = (m) => moved.push(m);
  for (const g of root.getObjectByName('TREES')?.children ?? []) { windTree(g, W); meshesOf(g).filter((m) => m.userData.wind).forEach(mark); }
  for (const name of ['VEGETATION_BATCH', 'PERIMETER_BATCH']) for (const m of meshesOf(root.getObjectByName(name))) if (/_(leaf|wood)/.test(m.name)) { windPlants(m, W); mark(m); }
  // the plants in the courts (each its own item: the leaves and their stems)
  for (const m of meshesOf(root.getObjectByName('COURTYARDS'))) if (/_(SHRUB|PLANT|TUFTS)_(leaf|wood)/.test(m.name)) { windPlants(m, W, () => hash(m.parent?.parent?.name)); mark(m); }
  for (const m of meshesOf(root.getObjectByName('MARKET'))) if (/_CANOPY_cloth/.test(m.name)) { windStall(m, W); mark(m); }
  for (const m of meshesOf(root.getObjectByName('BUILDINGS'))) if (/_DETAILS_cloth/.test(m.name)) { windAwning(m, W); mark(m); }
  for (const m of meshesOf(root.getObjectByName('WIRES'))) { windWire(m, W); mark(m); }
  return moved;
}

// ---- Blowing sand -------------------------------------------------------------------------------------------------

// The open ground round the village, for what blows along it: R the ground's height (from -1 to 2 m), G open
// (inside the edge, off the buildings). Plan metres in, a square texture on the site.
export function groundTexture(terrain, buildings, size = 128) {
  const R = Math.ceil(Math.max(...terrain.outline.map(([x, y]) => Math.hypot(x, y)))) + 1, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = -R + ((i + 0.5) / size) * 2 * R, z = -R + ((j + 0.5) / size) * 2 * R, y = -z, k = (j * size + i) * 4;
    const open = terrain.inside(x, y, 0.4) && !buildings.inFootprint(x, y, 0.1);
    data[k] = Math.round(clamp01((terrain.heightAt(x, y) + 1) / 3) * 255);
    data[k + 1] = open ? 255 : 0;
    data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.userData.box = [-R, -R, 1 / (2 * R)];
  return t;
}

const GROUND_GLSL = /* glsl */ `
uniform sampler2D uGround;
uniform vec3 uGroundBox;
vec2 groundAt( vec2 xz ) { vec4 g = texture2D( uGround, ( xz - uGroundBox.xy ) * uGroundBox.z ); return vec2( g.r * 3.0 - 1.0, g.g ); }
float windHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float windNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( windHash( i ), windHash( i + vec2( 1, 0 ) ), f.x ), mix( windHash( i + vec2( 0, 1 ) ), windHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
// the streams the sand runs in: long streaks along the wind, running downwind, in the gusts
float sandStream( vec2 xz, float t, float speed, float width, float len ) {
  vec2 dir = uWindDir.xz, side = vec2( - dir.y, dir.x );
  float u = dot( xz, dir ), v = dot( xz, side );
  float w = windNoise( vec2( v * 0.35, u * 0.05 - t * 0.2 ) ) * 2.0;
  float n = windNoise( vec2( v * width + w, ( u - t * speed ) * len ) ) * 0.65 + windNoise( vec2( v * width * 2.3 + w, ( u - t * speed * 1.2 ) * len * 2.1 ) ) * 0.35;
  float gust = 0.55 + 0.45 * sin( t * 0.55 - u * 0.09 );
  return smoothstep( 0.52, 0.85, n ) * gust;
}
`;

function groundUniforms(ground) {
  return { uGround: { value: ground }, uGroundBox: { value: new THREE.Vector3(...ground.userData.box) } };
}
const withFog = (u) => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...u });

// Streaks of sand running along the ground downwind (a sheet draped on the ground round the camera, seen only).
export function buildStreaks(ground, W = WIND) {
  const S = W.streaks, geo = new THREE.PlaneGeometry(S.size, S.size, S.cells, S.cells).rotateX(-Math.PI / 2);
  const u = withFog({ ...groundUniforms(ground), uAlpha: { value: S.alpha }, uSpeed: { value: S.speed }, uWidth: { value: S.width }, uLen: { value: S.length }, uLift: { value: S.lift }, uColor: { value: new THREE.Vector3(...S.color) }, uStep: { value: S.size / S.cells } });
  const m = new THREE.ShaderMaterial({
    uniforms: { ...u, ...windUniforms },
    vertexShader: /* glsl */ `
      ${WIND_GLSL.replace('attribute vec4 windA;', '')}
      ${GROUND_GLSL}
      uniform float uLift, uStep;
      varying vec3 vW; varying float vOpen, vFade;
      #include <fog_pars_vertex>
      void main() {
        // (the sheet follows the camera in whole cells, so its corners stay put on the ground)
        vec3 c = vec3( floor( cameraPosition.x / uStep ) * uStep, 0.0, floor( cameraPosition.z / uStep ) * uStep );
        vec3 p = position + c;
        vec2 g = groundAt( p.xz );
        p.y = g.x + uLift;
        vW = p; vOpen = g.y;
        vFade = 1.0 - smoothstep( ${(W.streaks.size * 0.28).toFixed(1)}, ${(W.streaks.size * 0.48).toFixed(1)}, length( p.xz - cameraPosition.xz ) );
        vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${WIND_GLSL.replace('attribute vec4 windA;', '').replace(/vec3 dessertWind[\s\S]*$/, '')}
      ${GROUND_GLSL.replace('uniform sampler2D uGround;', 'uniform sampler2D uGround;')}
      uniform float uAlpha, uSpeed, uWidth, uLen;
      uniform vec3 uColor;
      varying vec3 vW; varying float vOpen, vFade;
      #include <fog_pars_fragment>
      void main() {
        float s = sandStream( vW.xz, uWindT, uSpeed, uWidth, uLen ) * smoothstep( 0.6, 0.95, vOpen ) * vFade;
        if ( s < 0.01 ) discard;
        gl_FragColor = vec4( uColor, s * uAlpha * uWindK / max( uWindK, 1.0 ) );
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'SAND_STREAKS';
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.raycast = () => {};
  mesh.userData = { ghost: true, noAO: true, phase: 8, step: 'wind' };
  mesh.onBeforeRender = tick;
  return mesh;
}

// Grains of sand hopping along the ground in the same streams (points round the camera, seen only).
export function buildGrains(ground, W = WIND) {
  const S = W.grains, n = S.count, seed = new Float32Array(n * 4);
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * 4; i++) seed[i] = rnd();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const u = withFog({ ...groundUniforms(ground), uBox: { value: S.box }, uHop: { value: S.hop }, uSize: { value: S.size }, uSpeed: { value: S.speed }, uAlpha: { value: S.alpha }, uRes: { value: 1080 }, uColor: { value: new THREE.Vector3(...W.streaks.color) } });
  const m = new THREE.ShaderMaterial({
    uniforms: { ...u, ...windUniforms },
    vertexShader: /* glsl */ `
      ${WIND_GLSL.replace('attribute vec4 windA;', '').replace(/vec3 dessertWind[\s\S]*$/, '')}
      ${GROUND_GLSL}
      uniform float uBox, uHop, uSize, uSpeed, uRes;
      attribute vec4 seed;
      varying float vA;
      #include <fog_pars_vertex>
      void main() {
        // each grain runs downwind, hopping (a hop every 0.4-0.9 s), wrapped round the camera
        float t = uWindT, sp = uSpeed * ( 0.7 + 0.6 * seed.w );
        vec2 xz = seed.xy * uBox + uWindDir.xz * t * sp;
        xz = mod( xz - cameraPosition.xz + uBox * 0.5, uBox ) + cameraPosition.xz - uBox * 0.5;
        float f = fract( t / ( 0.4 + 0.5 * seed.z ) + seed.w * 7.0 );
        vec2 g = groundAt( xz );
        vec3 p = vec3( xz.x, g.x + 0.02 + uHop * ( 0.4 + 0.6 * seed.z ) * 4.0 * f * ( 1.0 - f ), xz.y );
        vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = max( 1.0, uSize * projectionMatrix[ 1 ][ 1 ] * 0.5 * uRes / - mvPosition.z );
        float d = length( p.xz - cameraPosition.xz );
        vA = smoothstep( 0.6, 0.95, g.y ) * ( 0.25 + 0.75 * sandStream( xz, t, uSpeed, 1.6, 0.22 ) ) * smoothstep( 0.3, 1.0, - mvPosition.z ) * ( 1.0 - smoothstep( uBox * 0.3, uBox * 0.5, d ) );
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying float vA;
      #include <fog_pars_fragment>
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        if ( dot( q, q ) > 1.0 || vA < 0.01 ) discard;
        gl_FragColor = vec4( uColor * 0.8, vA * uAlpha );
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
  });
  const p = new THREE.Points(g, m);
  p.name = 'SAND_GRAINS';
  p.frustumCulled = false; p.renderOrder = 3; p.raycast = () => {};
  p.userData = { ghost: true, noAO: true, phase: 8, step: 'wind' };
  const size = new THREE.Vector2();
  p.onBeforeRender = (r) => { tick(); m.uniforms.uRes.value = r.getDrawingBufferSize(size).y; };
  return p;
}

// ---- Birds ----------------------------------------------------------------------------------------------------------

// A few kites circling high over the village: each its own circle, height and speed, some clockwise, flapping
// and gliding by turns (one mesh of simple bird shapes, moved on the graphics card; seen only).
export function buildBirds(W = WIND) {
  const B = W.birds;
  if (!B.count) return null;
  const pos = [], bird = [];
  let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // one bird, flying along +z: body, tail, two wings (x out), as triangles; wing: how far out along the wing
  const shape = [
    [[0, 0, 0.32], [0.05, 0, -0.1], [-0.05, 0, -0.1], 0], [[0.05, 0, -0.1], [0, 0, -0.42], [-0.05, 0, -0.1], 0],
    [[0, 0, -0.32], [0.12, 0, -0.5], [-0.12, 0, -0.5], 0],
  ];
  for (const sd of [-1, 1]) {
    // (inner wing a quad, outer a point; they share their edge, so the wing bends in one piece)
    const a = [0.04 * sd, 0, 0.12], b = [0.5 * sd, 0, 0.06], c = [0.5 * sd, 0, -0.12], d = [0.04 * sd, 0, -0.14];
    shape.push([a, b, c, 1], [a, c, d, 1], [b, [1 * sd, 0, -0.18], c, 1]);
  }
  for (let b = 0; b < B.count; b++) {
    const r = B.radius[0] + rnd() * (B.radius[1] - B.radius[0]), h = B.height[0] + rnd() * (B.height[1] - B.height[0]), ph = rnd() * Math.PI * 2, dir = rnd() > 0.4 ? 1 : -1;
    for (const [a, c, d, wing] of shape) for (const v of [a, c, d]) {
      pos.push(v[0] * B.span, v[1], v[2] * B.span);
      bird.push(r * dir, h, ph, wing ? Math.abs(v[0]) : 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bird', new THREE.Float32BufferAttribute(bird, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: withFog({ ...windUniforms, uSpeed: { value: B.speed }, uColor: { value: new THREE.Vector3(...B.color) } }),
    vertexShader: /* glsl */ `
      uniform float uWindT, uSpeed;
      attribute vec4 bird;
      #include <fog_pars_vertex>
      void main() {
        float r = abs( bird.x ), dir = sign( bird.x ), t = uWindT, a = bird.z + dir * t * uSpeed / r;
        // where it is on its circle (drifting slowly downwind and back), and which way it faces
        vec3 c = vec3( sin( t * 0.03 + bird.z ) * 6.0, bird.y + sin( t * 0.4 + bird.z * 3.0 ) * 0.8, cos( t * 0.025 + bird.z ) * 6.0 );
        vec3 at = c + vec3( cos( a ), 0.0, sin( a ) ) * r;
        vec3 fwd = dir * vec3( - sin( a ), 0.0, cos( a ) ), up = vec3( 0, 1, 0 ), rt = normalize( cross( up, fwd ) );
        // flapping, then gliding a while; banked into the turn
        float flap = smoothstep( -0.2, 0.4, sin( t * 0.35 + bird.z * 5.0 ) );
        float wing = bird.w;
        float lift = wing * wing * ( flap * 0.42 * sin( t * 9.0 + bird.z * 11.0 ) + ( 1.0 - flap ) * 0.08 );
        vec3 loc = position + vec3( 0.0, lift, 0.0 );
        float bank = -0.35 * dir;
        vec3 rt2 = rt * cos( bank ) + up * sin( bank ), up2 = cross( fwd, rt2 );
        vec3 p = at + rt2 * loc.x + up2 * loc.y + fwd * loc.z;
        vec4 mvPosition = viewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4( uColor, 1.0 );
        #include <fog_fragment>
      }`,
    side: THREE.DoubleSide, fog: true,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'BIRDS';
  mesh.frustumCulled = false; mesh.raycast = () => {};
  mesh.userData = { ghost: true, noAO: true, phase: 8, step: 'wind' };
  mesh.onBeforeRender = tick;
  return mesh;
}
