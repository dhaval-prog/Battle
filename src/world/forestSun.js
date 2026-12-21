// Sunlight falling into the forest (world/roomForest.js): the room's low sun (LOOK.sun) breaking through gaps in
// the canopy.
//  - Beams: a soft shaft of light from the canopy to the ground along the sun's line, through each gap (an open
//    tube drawn additively: brightest through its middle, where the light is thickest, fading out at its edges,
//    up in the leaves and just above the ground; faint streaks along it drift and shimmer as the leaves move).
//    A beam fades as the camera comes into it, so walking through one is a warm glow, not a wall.
//  - Pools: where each beam lands, and in smaller gaps without one, a dappled patch of sun on the forest floor
//    (stretched along the sun's line, as a low sun's light falls), flickering softly with the leaves overhead.
//  - Dust: motes drifting slowly in the beams, lit warm.
// Seen only (no collision, not shot). All in one draw per kind. Placed with a fixed seed, so it's the same in
// every game.
import * as THREE from 'three';

export const FOREST_SUN = {
  beams: { high: 16, medium: 10, low: 0 },
  pools: { high: 30, medium: 22, low: 14 },
  dust: { high: 900, medium: 450, low: 0 },
  canopy: 17, // m: where a beam comes out of the leaves
  width: [2.2, 4.2], // m: a beam's radius
  strength: 0.3, // a beam's brightness
  pool: 0.55, // a pool's brightness
  color: 0xffcf8a,
  gap: [0.11, 0.26], // room m from the nearest big tree: a gap in the canopy
  near: [2, 7], // m: a beam faded out within the first, fully there past the second
};

const BEAM_VERT = `
varying vec3 vW; varying vec3 vN; varying float vH; varying float vA;
void main() {
  vH = uv.y; vA = uv.x;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const BEAM_FRAG = `
uniform vec3 uColor; uniform float uK; uniform float uT; uniform vec2 uNear; uniform float uSeed;
varying vec3 vW; varying vec3 vN; varying float vH; varying float vA;
void main() {
  vec3 v = normalize(cameraPosition - vW);
  float thick = pow(abs(dot(normalize(vN), v)), 1.6); // (through the middle: the most light)
  float ends = smoothstep(0.0, 0.16, vH) * smoothstep(1.0, 0.62, vH); // (out of the leaves at the top, fading at the ground)
  float a = vA * 6.2832 + (vW.x + vW.z) * 0.05;
  float streak = 0.62 + 0.38 * sin(a * 3.0 + uSeed + sin(a * 5.0 + uT * 0.35) * 0.8) * sin(a * 7.0 - uT * 0.22 + uSeed * 2.0);
  float flick = 0.85 + 0.15 * sin(uT * 0.9 + uSeed * 3.1) * sin(uT * 1.7 + uSeed);
  float near = smoothstep(uNear.x, uNear.y, distance(cameraPosition, vW));
  gl_FragColor = vec4(uColor * (uK * thick * ends * streak * flick * near), 1.0);
}`;
const POOL_FRAG = `
uniform vec3 uColor; uniform float uK; uniform float uT;
varying vec2 vUv; varying float vSeed;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  float soft = smoothstep(1.0, 0.25, r);
  // (the leaves' gaps: sun in spots and flecks, drifting a little as the canopy sways)
  vec2 s = vUv * 7.0 + vSeed * 13.0 + vec2(sin(uT * 0.4 + vSeed), cos(uT * 0.3 + vSeed * 2.0)) * 0.25;
  float d = smoothstep(0.42, 0.78, n(s) * 0.65 + n(s * 2.3 + 4.0) * 0.35);
  float flick = 0.8 + 0.2 * sin(uT * 1.3 + vSeed * 7.0);
  gl_FragColor = vec4(uColor * (uK * soft * (0.35 + 0.65 * d) * flick), 1.0);
}`;
const POOL_VERT = `
attribute float aSeed; varying vec2 vUv; varying float vSeed;
void main() { vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const DUST_VERT = `
uniform float uT; uniform float uPx; attribute float aSeed; varying float vA;
void main() {
  vec3 p = position + vec3(sin(uT * 0.21 + aSeed * 6.0), sin(uT * 0.13 + aSeed * 9.0) * 0.6, cos(uT * 0.17 + aSeed * 4.0)) * 0.6;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (0.6 + aSeed * 0.8) / max(1.0, -mv.z);
  vA = (0.55 + 0.45 * sin(uT * 1.1 + aSeed * 20.0)) * smoothstep(1.5, 5.0, -mv.z);
}`;
const DUST_FRAG = `
uniform vec3 uColor; varying float vA;
void main() { vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard; gl_FragColor = vec4(uColor * vA * smoothstep(0.5, 0.0, r) * 0.55, 1.0); }`;

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

// root: the forest's group; sunDir: towards the sun (unit); gaps(rnd): a spot in a gap in the canopy ({ x, y, z }
// in game m) or null; time: the forest's shared time uniform.
export function buildForestSun({ root, sunDir, gaps, rnd, time, quality = 'high' }) {
  const F = FOREST_SUN, color = new THREE.Color(F.color), sd = sunDir.clone().normalize();
  const nb = F.beams[quality] ?? 0, np = F.pools[quality] ?? 0, nd = F.dust[quality] ?? 0;
  const spots = [];
  for (let i = 0; i < 400 && spots.length < Math.max(nb, np); i++) {
    const g = gaps(rnd);
    if (g && spots.every((s) => Math.hypot(s.x - g.x, s.z - g.z) > 7)) spots.push(g);
  }
  const out = { beams: null, pools: null, dust: null, spots };
  const len = F.canopy / Math.max(0.3, sd.y);

  // ---- beams: open tubes, one geometry for all ----
  if (nb) {
    const geos = [];
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sd);
    for (let i = 0; i < Math.min(nb, spots.length); i++) {
      const s = spots[i], r = F.width[0] + rnd() * (F.width[1] - F.width[0]);
      const g = new THREE.CylinderGeometry(r * 1.15, r, len, 20, 1, true); // (a little wider up in the leaves)
      g.translate(0, len / 2, 0);
      g.applyQuaternion(q); g.translate(s.x, s.y - 0.4, s.z);
      geos.push(g);
    }
    if (geos.length) {
      const geo = mergeTubes(geos);
      const mat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, ...additive, side: THREE.DoubleSide,
        uniforms: { uColor: { value: color }, uK: { value: F.strength }, uT: time, uNear: { value: new THREE.Vector2(...F.near) }, uSeed: { value: 1.7 } },
      });
      const m = out.beams = new THREE.Mesh(geo, mat);
      m.name = 'forest_sun_beams'; m.renderOrder = 4; m.frustumCulled = false; m.userData.ghost = true;
      root.add(m);
    }
  }

  // ---- pools of sun on the ground (instanced flat quads, stretched along the sun's line) ----
  if (np) {
    const n = Math.min(np, spots.length);
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const seeds = new Float32Array(n);
    const mat = new THREE.ShaderMaterial({
      vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, ...additive,
      uniforms: { uColor: { value: color }, uK: { value: F.pool }, uT: time },
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const m = out.pools = new THREE.InstancedMesh(geo, mat, n);
    const yaw = Math.atan2(sd.x, sd.z), stretch = 1 / Math.max(0.35, sd.y); // (a low sun lays its light out long)
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const s = spots[i], r = (i < nb ? F.width[1] * 1.3 : 2.2 + rnd() * 2.6) * (0.85 + rnd() * 0.3);
      M.compose(P.set(s.x, s.y + 0.06, s.z), Q, S.set(r * 2, 1, r * 2 * stretch));
      m.setMatrixAt(i, M); seeds[i] = rnd();
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    m.name = 'forest_sun_pools'; m.renderOrder = 1; m.frustumCulled = false; m.userData.ghost = true;
    root.add(m);
  }

  // ---- dust in the beams ----
  if (nd && nb && spots.length) {
    const pos = new Float32Array(nd * 3), seed = new Float32Array(nd);
    const nbeams = Math.min(nb, spots.length);
    for (let i = 0; i < nd; i++) {
      const s = spots[i % nbeams], t = 0.3 + rnd() * 6, a = rnd() * 6.2832, r = Math.sqrt(rnd()) * F.width[0];
      pos[i * 3] = s.x + sd.x * t + Math.cos(a) * r; pos[i * 3 + 1] = s.y + sd.y * t + 0.3; pos[i * 3 + 2] = s.z + sd.z * t + Math.sin(a) * r;
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, ...additive, uniforms: { uColor: { value: color }, uT: time, uPx: { value: 70 } } });
    const p = out.dust = new THREE.Points(geo, mat);
    p.name = 'forest_sun_dust'; p.renderOrder = 4; p.frustumCulled = false; p.userData.ghost = true;
    root.add(p);
  }
  return out;
}

// The tubes into one geometry (position, normal, uv: x round the tube, y up it).
function mergeTubes(geos) {
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, v * 3); nor.set(g.attributes.normal.array, v * 3); uv.set(g.attributes.uv.array, v * 2);
    for (let k = 0; k < g.index.count; k++) idx[i + k] = g.index.array[k] + v;
    v += g.attributes.position.count; i += g.index.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
