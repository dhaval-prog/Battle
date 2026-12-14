// The laser machine gun: the energy cannon (public/models/energy-cannon.glb, packed by tools/pack-cannon.mjs).
// A heavy two-handed gun: a fat worn yellow tank (scratches, chips, rust streaks) with dark bands and rivets and
// three radiation stickers, a glass dome up on a neck with a red crystal inside and a red lamp on an angled
// bracket, a sprung carry handle, canisters with blue lenses and straps on its sides, a rear frame of V-braced bars
// with the wrapped grip, and at the front a bolted clamp, a cage round glowing blue coils and a muzzle ring with
// a red window and a red-hot tip. About 1 m long.
// Its frame is the held frame of the other guns (player/character.js): the right hand's grip (the carry handle on top) at
// the origin, the barrel along +Z, the top +Y; marks: muzzle (where the bolts leave), gripL (the left hand, on the
// red lamp's bracket), eye (behind and above it).
// Its cartoon look, its own (whatever the characters' style): banded (cel) shading with a dark outline, a red
// and a blue rim light on its body, and, on each copy (updateCannons, each frame): a soft glow round the muzzle,
// the crystal, the lamp, the lenses and the coils; the glowing parts slowly brightening and dimming; the tip
// heating as it fires and cooling after; a shimmer of hot air in front of the muzzle; puffs of steam from the
// side vents, the dome's collar and the muzzle; now and then a burst of sparks from the muzzle (more as it
// fires). laserGlow(gun, k): how hot it is from firing (0 idle .. 1 just fired; weapons/laserfx.js).
// loadLaserGun(loader) loads it once (main.js, while loading); makeLaserGun() gives a copy (an empty frame,
// filled in as soon as it has loaded, if asked for before).
import * as THREE from 'three';
import { cartoon } from '../player/cartoon.js';

export const LASER_LOOK = {
  bolt: new THREE.Color(0xff3020), // the bolts' red
  coil: new THREE.Color(0x3aa8ff), // the coil's blue
};

const RED = new THREE.Color(1, 0.16, 0.06), BLUE = new THREE.Color(0.3, 0.66, 1), STEAM = new THREE.Color(0.8, 0.85, 0.93);
const SPARK = new THREE.Color(1, 0.55, 0.15), HAZE = new THREE.Color(1, 0.86, 0.74);
// The barrel heating as you hold fire (C.tip 0..1): its tip ring and the glows at the muzzle go from their idle
// red to the beam's green, then on to white-hot; cooling back the same way once you let go.
export const BARREL_HEAT = { green: new THREE.Color(0.25, 1, 0.35), white: new THREE.Color(1, 1, 0.95), toGreen: 0.3, bright: 2.2, halos: 2 };
const _hc = new THREE.Color();
function heatColor(base, tip, out) {
  const H = BARREL_HEAT;
  out.copy(base).lerp(H.green, Math.min(1, tip / H.toGreen));
  if (tip > H.toGreen) out.lerp(H.white, (tip - H.toGreen) / (1 - H.toGreen));
  return out;
}

let template = null, loading = null;
const waiting = [];
export function loadLaserGun(loader) {
  loading ??= loader.loadAsync('/models/energy-cannon.glb').then((g) => {
    template = g.scene.getObjectByName('laser-model');
    template.traverse((o) => { if (o.isMesh) { o.castShadow = !/^glow/.test(o.name); o.receiveShadow = true; } });
    for (const g of waiting.splice(0)) fill(g);
    return template;
  });
  return loading;
}

// ---- the glowing parts -------------------------------------------------------------------------------------
// Each: its colour, its brightness idle, how far it swells and dims (the pulse), how much brighter it gets
// firing. They're drawn flat (unlit, not tone mapped), so a red stays red instead of washing out to white.
const GLOWS = {
  'glow-red': { base: 1, pulse: 0.18, add: 1.1, speed: 1.6 },
  'glow-blue': { base: 1, pulse: 0.16, add: 0.9, speed: 2.1 },
  'glow-heat': { base: 0.8, pulse: 0.08, add: 0.7, speed: 1.3, tip: true }, // (the tip: brighter with the heat built up)
};
// The soft glows round them (in the source's own frame: barrel +X, metres): where, how big, which colour, how
// strong idle and firing.
const HALOS = [
  { p: [0.565, 0.24, 0], size: 0.34, c: RED, a: 0.55, add: 0.7 }, // the muzzle's mouth
  { p: [0.48, 0.24, 0], size: 0.3, c: RED, a: 0.3, add: 0.5 }, // the window ring
  { p: [0.31, 0.24, 0], size: 0.32, c: BLUE, a: 0.35, add: 0.4 }, // the coils
  { p: [0.39, 0.24, 0], size: 0.3, c: BLUE, a: 0.3, add: 0.4 },
  { p: [-0.11, 0.54, 0], size: 0.24, c: RED, a: 0.55, add: 0.4 }, // the crystal
  { p: [0.108, 0.54, 0], size: 0.09, c: RED, a: 0.7, add: 0.3 }, // the lamp
  ...[[0.32, 0.19], [0.17, 0.19], [0.32, -0.19], [0.17, -0.19]].map(([y, z]) => ({ p: [0.17, y, z], size: 0.1, c: BLUE, a: 0.6, add: 0.3 })), // the lenses
];
const HAZE_AT = [0.68, 0.27, 0], HAZE_SIZE = 0.34;
// Where the steam comes out: each a place, the way it goes (m/s), and a spread.
const VENTS = [
  { p: [-0.16, 0.21, 0.175], v: [0, 0.07, 0.16], r: 0.025 }, // the side vents
  { p: [-0.16, 0.21, -0.175], v: [0, 0.07, -0.16], r: 0.025 },
  { collar: true, p: [-0.11, 0.47, 0], v: [0, 0.14, 0], r: 0.1 }, // round the dome's collar
  { p: [0.585, 0.26, 0], v: [0.12, 0.1, 0], r: 0.06 }, // the muzzle
];
const N_STEAM = 48, N_SPARK = 28;
const N = HALOS.length + 1 + N_STEAM + N_SPARK;

// One draw for all of a gun's glows, haze, steam and sparks: points, each a type (0 glow, 1 steam, 2 spark,
// 3 haze), a size in metres and a colour with its strength. The glows and sparks add light and tint what's
// behind them (so they show in a white room too); the steam (a light blue-grey) covers.
const fxUniforms = { uTime: { value: 0 }, uH: { value: 800 } };
const FX_VERT = /* glsl */`
attribute float aSize; attribute vec4 aCol; attribute float aType; attribute float aSeed;
uniform float uH;
varying vec4 vCol; varying float vType; varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float scale = length(modelViewMatrix[0].xyz);
  // (a glow is brought forward by its size, so the part it's round - a lens, the crystal in its dome, the coils
  // in their cage - doesn't hide it)
  if (aType < 0.5) mv.xyz += normalize(-mv.xyz) * min(aSize * scale * 0.5, -mv.z * 0.5);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.05);
  gl_PointSize = min(aSize * scale * projectionMatrix[1][1] * 0.5 * uH / d, 700.0);
  vCol = aCol; vType = aType; vSeed = aSeed;
  // (glows and haze fade right up close: looking over the gun, they don't fill the view)
  if (aType < 0.5 || aType > 2.5) vCol.a *= smoothstep(0.3, 0.8, d);
}`;
const FX_FRAG = /* glsl */`
uniform float uTime;
varying vec4 vCol; varying float vType; varying float vSeed;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  vec4 o;
  if (vType < 0.5) { // a glow: a hot middle in a soft halo
    float a = pow(1.0 - r, 1.4) + (1.0 - smoothstep(0.0, 0.3, r)) * 0.6;
    o = vec4(vCol.rgb * a * vCol.a, a * vCol.a * 0.45); // (adds its light, and tints what's behind: it shows on white too)
  } else if (vType < 1.5) { // steam: a soft lumpy puff
    float n = sin(p.x * 5.0 + vSeed * 6.3) * sin(p.y * 4.0 + vSeed * 3.1) * 0.22;
    float a = (1.0 - smoothstep(0.35, 1.0, r + n)) * vCol.a;
    vec3 c = vCol.rgb * mix(0.72, 1.08, 1.0 - smoothstep(0.0, 0.85, r)); // (a grey edge: it shows on white too)
    o = vec4(c * a, a);
  } else if (vType < 2.5) { // a spark: a white-hot dot
    float a = (1.0 - smoothstep(0.0, 1.0, r));
    vec3 c = mix(vCol.rgb, vec3(1.0, 0.95, 0.8), (1.0 - smoothstep(0.0, 0.5, r)));
    o = vec4(c * a * vCol.a * 1.6, a * vCol.a * 0.5);
  } else { // hot air: faint wavy bands, drifting up
    float w = sin(p.y * 11.0 + uTime * 7.0 + sin(p.x * 6.0 + uTime * 3.3) * 1.7);
    float a = (1.0 - smoothstep(0.15, 1.0, r)) * (0.5 + 0.5 * w) * vCol.a;
    o = vec4(vCol.rgb * a, a * 0.3);
  }
  gl_FragColor = o;
}`;
let fxMat = null;
const fxMaterial = () => (fxMat ??= new THREE.ShaderMaterial({
  uniforms: fxUniforms, vertexShader: FX_VERT, fragmentShader: FX_FRAG,
  transparent: true, depthWrite: false, toneMapped: false,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
}));

// The body's cel shading, with a red rim light on one side and a blue one on the other (as if from its own
// glowing parts), and the paint's scratches and rust kept (cartoon() smooths fine detail away elsewhere).
const rimUniform = { value: 1 };
function cannonCel(mat) {
  mat.defines = { ...mat.defines, CEL_SMOOTH: '0.0' };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uRim = rimUniform;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform float uRim;\nvoid main() {')
      .replace('base = clamp(mix(vec3(l), base, 1.25) * 1.1, 0.0, 1.0);', 'base = clamp(base * 1.08, 0.0, 1.0);') // (its own yellow, not pushed to orange)
      .replace('outgoingLight = clamp(c, 0.0, 1.0);', `{
      float rr = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      vec3 rc = mix(vec3(0.22, 0.5, 1.0), vec3(1.0, 0.22, 0.1), smoothstep(-0.3, 0.3, normal.x));
      c = c * 0.92 + rc * smoothstep(0.5, 0.78, rr) * 0.55 * uRim;
    }
    outgoingLight = clamp(c, 0.0, 1.0);`);
  };
  mat.customProgramCacheKey = () => 'cel-cannon';
}

const live = new Set(); // the copies made (updateCannons)

function fill(g) {
  const m = template.clone(true);
  // Its own glowing materials (each gun heats up on its own), drawn flat.
  const glow = [];
  m.traverse((o) => {
    if (!o.isMesh) return;
    const d = GLOWS[o.name];
    if (d) {
      const old = o.material;
      const col = d.tip ? RED.clone() : old.emissive.clone(); // (the tip: a flat colour, so it can heat to green and white)
      const mat = new THREE.MeshBasicMaterial({ color: col.clone(), toneMapped: false });
      mat.name = old.name;
      o.material = mat;
      glow.push({ mat, col, ...d, phase: Math.random() * 6.3 });
    } else if (o.name === 'glow-decal') { // (the stickers: printed black, unlit, so the light doesn't grey them)
      const old = o.material;
      o.material = new THREE.MeshBasicMaterial({ map: old.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide, color: 0xd8d8d8 });
    } else if (o.name === 'glow-dome') {
      o.material = o.material.clone();
      glow.push({ mat: o.material, dome: true, base: o.material.emissiveIntensity, pulse: 0.25, add: 0.5, speed: 1.6, phase: 0 });
    }
  });
  cartoon(m, { cel: true, keep: /^glow/ });
  m.traverse((o) => { if (o.isMesh && o.userData.cartoon && !o.userData.outline) cannonCel(o.material); });
  // The glows, haze, steam and sparks.
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 4), type = new Float32Array(N), seed = new Float32Array(N);
  HALOS.forEach((h, i) => { pos.set(h.p, i * 3); size[i] = h.size; });
  pos.set(HAZE_AT, HALOS.length * 3); size[HALOS.length] = HAZE_SIZE; type[HALOS.length] = 3;
  for (let i = HALOS.length + 1; i < N; i++) { type[i] = i < HALOS.length + 1 + N_STEAM ? 1 : 2; seed[i] = Math.random(); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aType', new THREE.BufferAttribute(type, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const fx = new THREE.Points(geo, fxMaterial());
  fx.name = 'cannon-fx';
  fx.frustumCulled = false;
  fx.renderOrder = 4;
  m.add(fx);
  const parts = (n) => Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 0, s: 0 }));
  g.userData.cannon = { glow, fx, steam: parts(N_STEAM), sparks: parts(N_SPARK), heat: 0, tip: 0, puff: 1 + Math.random() * 2, spark: 2 + Math.random() * 3 };
  g.userData.glow = glow;
  g.add(m);
  live.add(g);
  g.userData.onReady?.(g);
}

// The marks, in the held frame (tools/pack-cannon.mjs prints them).
const MARKS = { muzzle: [0.085, -0.28, 0.726], gripL: [0.09, 0, 0.231], eye: [-0.05, 0.6, -0.301] }; // (the eye: over the right shoulder - the gun is carried at the hips)

export function makeLaserGun() {
  const g = new THREE.Group();
  g.name = 'laser';
  for (const [name, p] of Object.entries(MARKS)) { const o = new THREE.Object3D(); o.name = name; o.position.fromArray(p); g.add(o); }
  g.userData.glow = [];
  if (template) fill(g);
  else waiting.push(g);
  return g;
}

// How hot it is from firing: k 0 (idle) .. 1 (just fired) (weapons/laserfx.js, each frame while it cools).
export function laserGlow(gun, k) {
  if (gun.userData.cannon) { gun.userData.cannon.heat = k; live.add(gun); }
}

// ---- each frame ---------------------------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const _w = new THREE.Vector3();
// In the world and showing (not hidden, not in a removed loot box).
function shown(o) {
  for (; o; o = o.parent) { if (!o.visible) return false; if (o.isScene) return true; }
  return false;
}
function puff(C, heat) {
  const free = C.steam.filter((s) => s.t >= s.life);
  // (firing: mostly from the muzzle)
  const v = heat > 0.2 && Math.random() < 0.6 ? VENTS[3] : VENTS[(Math.random() * VENTS.length) | 0];
  const n = Math.min(free.length, 5 + ((Math.random() * 4) | 0));
  for (let i = 0; i < n; i++) {
    const s = free[i];
    if (v.collar) {
      const a = Math.random() * Math.PI * 2;
      s.p.set(v.p[0] + Math.cos(a) * 0.11, v.p[1], v.p[2] + Math.sin(a) * 0.11);
      s.v.set(Math.cos(a) * 0.05, rnd(0.1, 0.18), Math.sin(a) * 0.05);
    } else {
      s.p.set(v.p[0] + rnd(-v.r, v.r) * 0.4, v.p[1] + rnd(-v.r, v.r), v.p[2] + rnd(-v.r, v.r) * 0.4);
      s.v.set(v.v[0] + rnd(-0.03, 0.03), v.v[1] + rnd(0, 0.06), v.v[2] + rnd(-0.03, 0.03));
    }
    s.t = -i * 0.045; // (one after another)
    s.life = rnd(1.1, 1.9);
    s.s = rnd(0.7, 1.2);
  }
}
// A gush of steam out of the right side's cooling vent (its flap opened for a reload: weapons/gunAnim.js).
export function laserSteam(gun, n = 12) {
  const C = gun?.userData.cannon;
  if (!C) return;
  const free = C.steam.filter((s) => s.t >= s.life), v = VENTS[0];
  for (let i = 0; i < Math.min(n, free.length); i++) {
    const s = free[i];
    s.p.set(v.p[0] + rnd(-0.04, 0.04), v.p[1] + rnd(-0.03, 0.03), v.p[2] + 0.03);
    s.v.set(rnd(-0.06, 0.06), rnd(0.05, 0.16), rnd(0.14, 0.32));
    s.t = -i * 0.035; s.life = rnd(1.2, 2); s.s = rnd(1.1, 1.7);
  }
}
function sparks(C, heat) {
  const free = C.sparks.filter((s) => s.t >= s.life);
  const n = Math.min(free.length, 5 + ((Math.random() * 5) | 0) + (heat > 0.5 ? 3 : 0));
  for (let i = 0; i < n; i++) {
    const s = free[i], a = Math.random() * Math.PI * 2, r = rnd(0.02, 0.09);
    s.p.set(0.575, 0.24 + Math.cos(a) * r, Math.sin(a) * r);
    s.v.set(rnd(0.6, 1.8), rnd(-0.3, 1.1), rnd(-0.8, 0.8));
    s.t = 0;
    s.life = rnd(0.18, 0.45);
    s.s = rnd(0.012, 0.022);
  }
}

// Steps every copy in view: the glows' pulse and heat, the haze, the steam and the sparks.
export function updateCannons(dt, camera, renderer) {
  fxUniforms.uTime.value += dt;
  const T = fxUniforms.uTime.value;
  if (renderer) fxUniforms.uH.value = renderer.getDrawingBufferSize(_buf).y;
  rimUniform.value = 0.85 + 0.15 * Math.sin(T * 1.7);
  for (const g of live) {
    const C = g.userData.cannon;
    // (one taken away for good, e.g. a loot box's that was picked up: forgotten after a while)
    if (!g.parent) { if ((C.gone = (C.gone ?? 0) + dt) > 60) live.delete(g); continue; }
    C.gone = 0;
    if (!shown(g)) continue;
    const far = g.getWorldPosition(_w).distanceTo(camera.position) > 40;
    C.fx.visible = !far;
    if (far) continue;
    const heat = C.heat;
    // The tip: heats up while it keeps firing, cools slowly after.
    C.tip = heat > 0.4 ? Math.min(1, C.tip + dt * 0.45) : Math.max(0, C.tip - dt * 0.3);
    for (const x of C.glow) {
      const k = x.base * (1 + x.pulse * Math.sin(T * x.speed + x.phase)) + x.add * (x.tip ? Math.max(heat * 0.5, C.tip) : heat);
      if (x.dome) x.mat.emissiveIntensity = k;
      else if (x.tip) x.mat.color.copy(heatColor(x.col, C.tip, _hc)).multiplyScalar(k * (1 + (BARREL_HEAT.bright - 1) * C.tip));
      else x.mat.color.copy(x.col).multiplyScalar(k);
    }
    // Puffs of steam and bursts of sparks: often as it fires, now and then while it cools after.
    // (only once it has fired and while it cools: an unfired gun, in the hands or on the ground, doesn't smoke)
    const warm = heat > 0.05 || C.tip > 0.02;
    if ((C.puff -= dt) <= 0) { if (warm) puff(C, heat); C.puff = heat > 0.2 ? rnd(0.25, 0.6) : rnd(1.6, 3.6); }
    if ((C.spark -= dt) <= 0) { if (warm) sparks(C, heat); C.spark = heat > 0.5 ? rnd(0.12, 0.3) : rnd(2.5, 5.5); }
    const geo = C.fx.geometry, P = geo.attributes.position.array, S = geo.attributes.aSize.array, A = geo.attributes.aCol.array;
    let i = 0;
    for (const h of HALOS) {
      const hot = i < BARREL_HEAT.halos ? C.tip : 0; // (the muzzle's glows heat with the tip)
      const a = (h.a + h.add * heat + 0.5 * hot) * (1 + 0.2 * Math.sin(T * 1.9 + i));
      const c = hot > 0 ? heatColor(h.c, hot, _hc) : h.c;
      A[i * 4] = c.r; A[i * 4 + 1] = c.g; A[i * 4 + 2] = c.b; A[i * 4 + 3] = a;
      S[i] = h.size * (1 + 0.25 * heat + 0.35 * hot);
      i++;
    }
    // (the hot air: faint idle, strong as it fires and while the tip is hot)
    A[i * 4] = HAZE.r; A[i * 4 + 1] = HAZE.g; A[i * 4 + 2] = HAZE.b; A[i * 4 + 3] = 0.1 + 0.35 * Math.max(heat, C.tip);
    i++;
    for (const s of C.steam) {
      s.t += dt;
      if (s.t < 0 || s.t >= s.life) { A[i * 4 + 3] = 0; S[i] = 0; i++; continue; }
      s.v.y += 0.04 * dt; s.v.multiplyScalar(1 - 0.6 * dt);
      s.p.addScaledVector(s.v, dt);
      const f = s.t / s.life;
      P[i * 3] = s.p.x; P[i * 3 + 1] = s.p.y; P[i * 3 + 2] = s.p.z;
      S[i] = (0.07 + 0.18 * f) * s.s;
      A[i * 4] = STEAM.r; A[i * 4 + 1] = STEAM.g; A[i * 4 + 2] = STEAM.b; A[i * 4 + 3] = 0.8 * Math.min(1, f * 6) * Math.pow(1 - f, 0.7);
      i++;
    }
    for (const s of C.sparks) {
      s.t += dt;
      if (s.t >= s.life) { A[i * 4 + 3] = 0; S[i] = 0; i++; continue; }
      s.v.y -= 3.5 * dt;
      s.p.addScaledVector(s.v, dt);
      const f = s.t / s.life;
      P[i * 3] = s.p.x; P[i * 3 + 1] = s.p.y; P[i * 3 + 2] = s.p.z;
      S[i] = s.s * (1 - 0.5 * f);
      A[i * 4] = SPARK.r; A[i * 4 + 1] = SPARK.g * (1 - 0.4 * f); A[i * 4 + 2] = SPARK.b; A[i * 4 + 3] = 1 - f;
      i++;
    }
    geo.attributes.position.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aCol.needsUpdate = true;
  }
}
const _buf = new THREE.Vector2();
