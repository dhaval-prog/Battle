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

// The foliage material. wind: metres the top of a plant sways; wrap: how far light wraps round (0..1);
// rim: the sunlit edge; map: the leaf picture (null: vertex colours only); flowers: some grass tufts
// show their flower heads (per-instance attribute iFlower); nearFade: metres from the camera inside which
// the plant dissolves (so a branch between the camera and the player doesn't fill the screen).
export function foliageMaterial({ wind = 0.05, wrap = 0.55, rim = 0.3, map = leafTexture(), alphaTest = 0.5, side = THREE.DoubleSide, flowers = false, nearFade = 0, trans = 0, flutter = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, alphaTest: map ? alphaTest : 0, side, roughness: 0.9, metalness: 0 });
  return foliagePatch(m, { wind, wrap, rim, flowers, nearFade, trans, flutter, key: !!map });
}

// Gives any standard material (a model's own) the foliage look: wind, wrap light, tinted shade, rim,
// the near-camera fade. Its geometry needs a `sway` attribute (and `flower`, iFlower with flowers).
// tips: light-green highlights on the leaves of a textured model (0..1, how strong): on the upper, sunlit
// side of each branch, stronger towards the top, in uneven patches, keeping the texture's painted detail;
// only where the texture is leaf green (not on the bark).
// thin: a textured model whose instances carry `iLeaf` (0..1, how much of its foliage it keeps): the leaf-
// green parts are thinned out in clumps (the lower branches first), down to a bare, dry tree at 0.
// nearDark: trees close to the camera are this much darker and deeper (0..1), fading out by 45 m, so the
// near ones stand out clear and dark against the hazy ones behind.
// trans: light through the leaves when the sun is behind them (0..1, how much). flutter: each leaf trembling on its own
// (m: how far), and each part of the plant on its own beat (not the whole mesh as one).
export function foliagePatch(m, { wind = 0.05, wrap = 0.55, rim = 0.3, flowers = false, nearFade = 0, tips = 0, thin = false, nearDark = 0, trans = 0, flutter = 0, key = m.uuid } = {}) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.fTime = foliageTime;
    sh.uniforms.fWind = { value: wind };
    sh.uniforms.fRim = { value: rim };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float fTime;
uniform float fWind;
attribute float sway;
varying float vFSway;
varying vec3 vFLocal;
${thin ? 'attribute float iLeaf;\nvarying float vFLeaf;' : ''}
${flowers ? 'attribute float flower;\nattribute float iFlower;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vFSway = sway;
vFLocal = position;
${thin ? 'vFLeaf = iLeaf;' : ''}
{
  vec3 fBase = vec3(0.0);
  mat3 fRot = mat3(1.0);
  #ifdef USE_INSTANCING
    fBase = instanceMatrix[3].xyz;
    fRot = mat3(instanceMatrix);
  #endif
  fBase = (modelMatrix * vec4(fBase, 1.0)).xyz;
  // Each plant on its own beat, and gusts rolling across the map.
  float ph = fTime * 1.6 + dot(fBase.xz, vec2(0.23, 0.17))${flutter ? ' + dot(position.xz, vec2(2.3, 1.9))' : ''};
  float gust = 0.5 + 0.5 * sin(fTime * 0.5 - fBase.x * 0.06 - fBase.z * 0.035);
  vec3 w = vec3(sin(ph) * 0.75 + sin(ph * 2.7 + 1.3) * 0.25, 0.0, sin(ph * 0.8 + 0.7) * 0.45) * (fWind * sway * (0.35 + 0.65 * gust));
  transformed += transpose(fRot) * w / max(dot(fRot[0], fRot[0]), 1e-6); // world metres into the plant's own space
  ${flutter ? `transformed += normal * sin(fTime * 9.0 + dot(position, vec3(41.0, 37.0, 29.0))) * ${flutter.toFixed(4)} * (0.3 + sway) * (0.5 + 0.5 * gust);` : ''}
  ${flowers ? 'if (flower > 0.5 && iFlower < 0.5) transformed = vec3(0.0); // no flower on this tuft' : ''}
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float fRim;\nvarying float vFSway;\nvarying vec3 vFLocal;\n${thin ? 'varying float vFLeaf;\n' + THIN_GLSL : ''}`)
      .replace('#include <map_fragment>', thin ? `#include <map_fragment>
if (fThinned(diffuseColor.rgb, vFLocal, vFLeaf)) discard;
diffuseColor.rgb = fDry(diffuseColor.rgb, vFLeaf);` : '#include <map_fragment>')
      .replace('#include <emissivemap_fragment>', tips ? `{
  // Light-green highlights: where the texture is leaf green, on faces turned up to the sky, more towards the top.
  vec3 fc = diffuseColor.rgb;
  float leaf = smoothstep(0.004, 0.03, fc.g - max(fc.r, fc.b));
  float up = smoothstep(-0.2, 0.6, inverseTransformDirection(normal, viewMatrix).y);
  float patchy = 0.55 + 0.45 * sin(vFLocal.x * 37.0 + sin(vFLocal.y * 23.0) * 2.0) * sin(vFLocal.z * 41.0 + vFLocal.y * 17.0);
  float k = leaf * up * (0.45 + 0.55 * sqrt(clamp(vFSway, 0.0, 1.0))) * patchy * ${tips.toFixed(2)};
  diffuseColor.rgb = mix(fc, fc * vec3(2.7, 3.4, 1.3) + vec3(0.02, 0.045, 0.0), clamp(k, 0.0, 1.0));
}
#include <emissivemap_fragment>` : '#include <emissivemap_fragment>')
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
${trans ? `#if NUM_DIR_LIGHTS > 0
outgoingLight += diffuseColor.rgb * vec3(1.05, 1.1, 0.6) * directionalLights[0].color * ${trans.toFixed(2)} * pow(saturate(dot(-geometryViewDir, directionalLights[0].direction)), 3.0) * (0.35 + 0.65 * saturate(-dot(normal, directionalLights[0].direction)));
#endif` : ''}
${nearDark ? `{
  // Near trees: clear, darker and a little deeper in colour; far ones are left to the haze.
  float fN = 1.0 - smoothstep(6.0, 45.0, length(vViewPosition));
  float fL = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
  outgoingLight = mix(outgoingLight, mix(vec3(fL), outgoingLight, 1.18) * ${(1 - nearDark).toFixed(2)}, fN);
}` : ''}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `foliage-${wrap}-${flowers}-${key}-${nearFade}-${tips}-${thin}-${nearDark}-${trans}-${flutter}`;
  return m;
}

// Thinning a textured tree (foliagePatch's `thin`): true where a texel is dropped. Whole branches go: the
// noise varies round the trunk and with height, not outwards, so a branch is kept or dropped from trunk to
// tip, the lower ones first; leaf 1 keeps all, 0 (dead) only the trunk itself. p: the tree's own space
// (1 m tall, trunk up the y axis).
const THIN_GLSL = `
float fHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fHash(i), fHash(i + vec3(1, 0, 0)), f.x), mix(fHash(i + vec3(0, 1, 0)), fHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fHash(i + vec3(0, 0, 1)), fHash(i + vec3(1, 0, 1)), f.x), mix(fHash(i + vec3(0, 1, 1)), fHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
bool fThinned(vec3 c, vec3 p, float leaf) {
  if (leaf > 0.995) return false;
  float rr = length(p.xz);
  if (leaf < 0.02) return rr > 0.024 * (1.0 - p.y * 0.65); // dead: the trunk alone
  if (c.g < max(c.r, c.b) * 1.04 && rr < 0.03) return false; // bark by the trunk stays
  float a = atan(p.z, p.x);
  vec3 q = vec3(cos(a) * 1.6, p.y * 11.0, sin(a) * 1.6);
  float n = fNoise(q) * 0.75 + fNoise(q * 2.3) * 0.25;
  return n + (0.5 - p.y) * 0.3 > 0.5 + (leaf - 0.5) * 0.45; // keeps about that share of the branches
}
// Thinned trees are drier: the bark greyer, what's left of the needles duller.
vec3 fDry(vec3 c, float leaf) {
  float d = 1.0 - smoothstep(0.0, 0.7, leaf);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return mix(c, vec3(l) * vec3(1.12, 1.0, 0.88) * 1.1, d * 0.55);
}`;
export const THIN_GLSL_SRC = THIN_GLSL;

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
