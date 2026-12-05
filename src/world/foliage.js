// The forest's plants in one stylized, hand-painted look (the game's own, made in code):
//  - one foliage shader for the grass, bushes and trees: soft "wrap" light (light reaches round the leaves,
//    no hard black side), shadows tinted cool blue-green instead of grey, a warm sunlit rim on the edges
//    seen against the light, and wind (each plant sways by its own `sway` weight, 0 at the foot, 1 at the
//    top, in slow gusts that roll across the map);
//  - the shared colour palette (one green scale from cool shadow to warm sunlit tips);
//  - helpers the plant builders share: a leaf picture, a lumpy leaf mass (a squashed, dented ball whose
//    normals point out from the whole plant's centre, so the bush or canopy shades like one soft cloud),
//    leaf cards fringing it, and a mesh builder;
//  - floating pollen motes drifting in the light round the camera.
import * as THREE from 'three';

export const foliageTime = { value: 0 }; // seconds, shared by every plant's wind (and the ground's dapples)
export function updateFoliage(dt) { foliageTime.value += dt; }

// The palette (sRGB): grass, bushes, pines, broadleaf trees, bark, blossoms.
const hex = (h) => new THREE.Color().setHex(h);
export const PAL = {
  grassRoot: hex(0x3d7a24), grassMid: hex(0x5c9e2e), grassTip: hex(0xa6d64e), grassDry: hex(0xc9c35a),
  bushDeep: hex(0x173d22), bushMid: hex(0x3f8a2e), bushLight: hex(0x92cf46), bushRim: hex(0xc4e46a),
  pineDeep: hex(0x10301f), pineMid: hex(0x2c6b38), pineLight: hex(0x5ea442), pineTop: hex(0x7fbf4c),
  frondDeep: hex(0x121e0b), frondMid: hex(0x3a5218), frondLight: hex(0x74892a), frondTip: hex(0x97a83c),
  leafDeep: hex(0x23501d), leafMid: hex(0x5a9a2a), leafLight: hex(0xb2d84a),
  barkDark: hex(0x3a2416), barkLight: hex(0x7a5236), moss: hex(0x4f7d2a),
  petals: [hex(0xf6f1e4), hex(0xf7d34a), hex(0xf29ab8), hex(0xb89af2)],
};

export function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

// A smooth 3D noise (value noise), -1..1: dents in the leaf masses.
function hash3(x, y, z) { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

// A leaf: a pointed, rounded leaf shape, white with a soft darker middle vein (the vertex colour paints it).
// Its middle (uv 0.5, 0.5) is solid leaf: the leaf masses use that spot, so one material draws both.
let _leaf = null;
export function leafTexture() {
  if (_leaf) return _leaf;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 128);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-58, -30, -52, -96, 0, -126);
  g.bezierCurveTo(52, -96, 58, -30, 0, 0);
  const grd = g.createLinearGradient(-50, 0, 50, 0);
  grd.addColorStop(0, '#c8c8c8'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#dedede');
  g.fillStyle = grd;
  g.fill();
  g.strokeStyle = 'rgba(150,150,150,0.8)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -110); g.stroke();
  _leaf = new THREE.CanvasTexture(c);
  _leaf.colorSpace = THREE.SRGBColorSpace;
  _leaf.anisotropy = 4;
  return _leaf;
}

// A fir frond: a feathery branch, base at the bottom (v 0) and tip at the top (v 1), stem down the middle
// (u 0.5) with needles combed forward to both sides, widest a third of the way out. Painted in greys
// (darker round the stem, light at the needle tips) for the vertex colour to tint; a solid core keeps
// its outline when it's small and far away. Its middle (0.5, 0.5) is solid, for the trunk.
let _frond = null;
export function frondTexture() {
  if (_frond) return _frond;
  const W = 128, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), r = rng(913), mx = W / 2;
  const env = (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.04)), 0.65) * (1 - 0.3 * t);
  // The solid core.
  g.fillStyle = '#686868';
  g.beginPath();
  for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(mx - env(t) * W * 0.24, H * (1 - t)); }
  for (let i = 40; i >= 0; i--) { const t = i / 40; g.lineTo(mx + env(t) * W * 0.24, H * (1 - t)); }
  g.fill();
  // Needles, in clumps, combed towards the tip.
  g.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const t = 0.02 + (i / 110) * 0.96, y = H * (1 - t);
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      const len = env(t) * W * 0.44 * (0.55 + r() * 0.45), ang = 0.55 + r() * 0.4 + k * 0.12;
      const x0 = mx + side * 2, y0 = y + r() * 3, x1 = mx + side * len * Math.cos(ang), y1 = y0 - len * Math.sin(ang) * 0.9;
      const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
      g.lineWidth = 2.4 - k * 0.5;
      g.strokeStyle = `rgb(${100 + r() * 30 | 0},${100 + r() * 30 | 0},${100 + r() * 30 | 0})`;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(xm, ym); g.stroke();
      const v = 180 + r() * 75 | 0;
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.beginPath(); g.moveTo(xm, ym); g.lineTo(x1, y1); g.stroke();
    }
  }
  // The stem.
  g.strokeStyle = '#a8a8a8'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(mx, H); g.lineTo(mx, H * 0.03); g.stroke();
  _frond = new THREE.CanvasTexture(c);
  _frond.colorSpace = THREE.SRGBColorSpace;
  _frond.anisotropy = 4;
  return _frond;
}

// The foliage material. wind: metres the top of a plant sways; wrap: how far light wraps round (0..1);
// rim: the sunlit edge; map: the leaf picture (null: vertex colours only); flowers: some grass tufts
// show their flower heads (per-instance attribute iFlower); nearFade: metres from the camera inside which
// the plant dissolves (so a branch between the camera and the player doesn't fill the screen).
export function foliageMaterial({ wind = 0.05, wrap = 0.55, rim = 0.3, map = leafTexture(), alphaTest = 0.5, side = THREE.DoubleSide, flowers = false, nearFade = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, alphaTest: map ? alphaTest : 0, side, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.fTime = foliageTime;
    sh.uniforms.fWind = { value: wind };
    sh.uniforms.fRim = { value: rim };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float fTime;
uniform float fWind;
attribute float sway;
${flowers ? 'attribute float flower;\nattribute float iFlower;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 fBase = vec3(0.0);
  mat3 fRot = mat3(1.0);
  #ifdef USE_INSTANCING
    fBase = instanceMatrix[3].xyz;
    fRot = mat3(instanceMatrix);
  #endif
  fBase = (modelMatrix * vec4(fBase, 1.0)).xyz;
  // Each plant on its own beat, and gusts rolling across the map.
  float ph = fTime * 1.6 + dot(fBase.xz, vec2(0.23, 0.17));
  float gust = 0.5 + 0.5 * sin(fTime * 0.5 - fBase.x * 0.06 - fBase.z * 0.035);
  vec3 w = vec3(sin(ph) * 0.75 + sin(ph * 2.7 + 1.3) * 0.25, 0.0, sin(ph * 0.8 + 0.7) * 0.45) * (fWind * sway * (0.35 + 0.65 * gust));
  transformed += transpose(fRot) * w / max(dot(fRot[0], fRot[0]), 1e-6); // world metres into the plant's own space
  ${flowers ? 'if (flower > 0.5 && iFlower < 0.5) transformed = vec3(0.0); // no flower on this tuft' : ''}
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float fRim;')
      .replace('#include <clipping_planes_fragment>', nearFade ? `#include <clipping_planes_fragment>
{
  float fNear = smoothstep(${(nearFade * 0.45).toFixed(2)}, ${nearFade.toFixed(2)}, length(vViewPosition));
  if (fNear < 1.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > fNear) discard;
}` : '#include <clipping_planes_fragment>')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;',
        // (only the diffuse light wraps: the shine keeps the normal falloff, or it blows up past the edge)
        `vec3 irradiance = dotNL * directLight.color;\n\treflectedLight.directDiffuse += (saturate((dot(geometryNormal, directLight.direction) + ${wrap.toFixed(2)}) / ${(1 + wrap).toFixed(2)}) * directLight.color - irradiance) * BRDF_Lambert(material.diffuseColor);`))
      // Shade is cool blue-green, not grey.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vec3(0.8, 0.97, 1.2);')
      // A warm rim where the plant's edge turns away from the eye.
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(1.0, 0.93, 0.55) * fRim * pow(1.0 - saturate(abs(dot(normal, geometryViewDir))), 3.0);
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `foliage-${wrap}-${flowers}-${!!map}-${nearFade}`;
  return m;
}

// ---- building plant meshes ------------------------------------------------------------------------
export class PlantBuilder {
  constructor() { this.P = []; this.N = []; this.C = []; this.U = []; this.S = []; this.F = []; }
  // One corner: position, normal, colour, uv, sway weight, flower flag.
  v(p, n, c, u = [0.5, 0.5], s = 0, f = 0) {
    this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.C.push(c.r, c.g, c.b); this.U.push(u[0], u[1]); this.S.push(s); this.F.push(f);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.S, 1));
    g.setAttribute('flower', new THREE.Float32BufferAttribute(this.F, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const _ico = new Map();
const ico = (detail) => _ico.get(detail) ?? _ico.set(detail, new THREE.IcosahedronGeometry(1, detail).attributes.position.array).get(detail);

// A lumpy leaf mass: a dented ball at `at` (radius r, squashed by `squash` in height) whose normals lean
// out from the whole plant's centre `centre` (so all the masses shade as one cloud). colour(p, n) paints
// each corner; sway(p) its wind weight.
export function leafMass(b, at, r, centre, { detail = 1, squash = 0.85, seed = 0, colour, sway }) {
  const a = ico(detail), d = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < a.length; i += 3) {
    d.set(a[i], a[i + 1], a[i + 2]).normalize();
    const k = 1 + 0.16 * noise3(d.x * 1.8 + seed, d.y * 1.8, d.z * 1.8 - seed);
    p.set(d.x * r * k, d.y * r * k * squash, d.z * r * k).add(at);
    o.subVectors(p, centre).normalize();
    n.copy(d).lerp(o, 0.75).normalize();
    b.v(p, n, colour(p, n), [0.5, 0.5], sway(p));
  }
}

// A leaf card on a mass's surface: its foot at `foot`, pointing out along `out`, `size` long; normal `n`.
export function leafCard(b, foot, out, size, n, col, sway, rnd, flower = 0) {
  const L = out.clone().normalize();
  const side = new THREE.Vector3().crossVectors(L, new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize().multiplyScalar(size * 0.32);
  const tip = foot.clone().addScaledVector(L, size);
  const q = [foot.clone().sub(side), foot.clone().add(side), tip.clone().add(side), tip.clone().sub(side)];
  const uv = [[0.15, 0], [0.85, 0], [0.85, 1], [0.15, 1]];
  for (const k of [0, 1, 2, 0, 2, 3]) b.v(q[k], n, col, uv[k], sway, flower);
}

// ---- pollen in the light ----------------------------------------------------------------------------
export class Motes {
  constructor(scene, count = 220, box = 26) {
    this.box = box;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,250,215,1)'); grd.addColorStop(0.35, 'rgba(255,240,180,0.55)'); grd.addColorStop(1, 'rgba(255,240,180,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    const pos = new Float32Array(count * 3);
    const r = rng(77);
    for (let i = 0; i < count; i++) { pos[i * 3] = (r() - 0.5) * box; pos[i * 3 + 1] = -100; pos[i * 3 + 2] = (r() - 0.5) * box; }
    this.seed = Float32Array.from({ length: count }, () => r() * 100);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c), size: 3, sizeAttenuation: false, color: 0x8a8670, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
      // (a fixed few pixels: one drifting past the eye stays a speck, not a glowing blob)
    }));
    this.points.frustumCulled = false;
    this.points.name = 'pollen';
    scene.add(this.points);
  }
  // Drift on the breeze; motes that leave the box round the camera come back in on the other side.
  // (Height: kept from 2.5 m under the camera to 3.5 m over it.)
  update(dt, camera) {
    const A = this.points.geometry.attributes.position, p = A.array, t = foliageTime.value, B = this.box, c = camera.position;
    for (let i = 0; i < p.length / 3; i++) {
      const s = this.seed[i];
      p[i * 3] += (0.25 + Math.sin(t * 0.3 + s) * 0.15) * dt;
      p[i * 3 + 1] += Math.sin(t * 0.7 + s * 1.7) * 0.08 * dt;
      p[i * 3 + 2] += Math.cos(t * 0.4 + s) * 0.12 * dt;
      for (const k of [0, 2]) {
        const d = p[i * 3 + k] - c.getComponent(k);
        if (d > B / 2) p[i * 3 + k] -= B; else if (d < -B / 2) p[i * 3 + k] += B;
      }
      const dy = p[i * 3 + 1] - c.y;
      if (dy < -2.5 || dy > 3.5) p[i * 3 + 1] = c.y - 2.3 + ((s * 7.3 + t * 0.1) % 1) * 5.6;
    }
    A.needsUpdate = true;
  }
}
