// The forest in the room's front corner, between the left sofa's front end and the TV unit (the area marked on
// the map): big maples and pines from the project's models (maple, pine-a, pine-b, tall-pine; their -lite
// versions), young pines between them, and what lies under them: a forest floor of earth, needles and leaves
// fading out over the tiles, fallen maple leaves, clumps of dry grass, rocks, stumps and a fallen trunk, and a
// few soft shafts of the room's low sun through the canopy.
//
//  - The trees and the grass sway in the wind (a shared time in their shaders), and a tree close to the camera
//    dissolves (screen-door), so it never hides you.
//  - What stops you, the shots and the soldiers' sight: each big tree's trunk (a post: shots pass the leaves),
//    the rocks, the stumps and the fallen trunk (low cover, stood on). One collision mesh, in world/solids.js,
//    so the soldiers' walkable grid and the multiplayer server's map (tools/export-map.cjs) have them too.
//  - surfaceAt(p): what a foot comes down on ('grass' in the grass, 'needles' on the forest floor); inGrass(p):
//    how deep in the grass (a crouching player there is hard to make out: ai/enemy.js); presence(p): how far in
//    the forest (its birds and the leaves rustling: fx/audio.js forestSound).
//
// Everything is in the room's metres (x across, z towards the front) and placed with a fixed seed, so every
// game (and the server's map) gets the same forest.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { breathe } from '../breathe.js';

// The marked area (room metres), the rope bridge's line over it (kept clear) and the loot box in its corner.
const AREA = [[-2.22, 2.0], [-2.12, 1.96], [-1.36, 1.96], [-1.10, 1.45], [-0.36, 0.95], [0.56, 0.76], [0.74, 0.55], [1.60, 0.63], [1.63, 1.07], [1.45, 1.47], [1.52, 1.63], [1.22, 1.88], [1.09, 2.38], [-2.36, 2.38]];
const BRIDGE = [[-1.52, 1.75], [1.81, 0.37]];
const KEEP_CLEAR = [[-2.232, 2.217, 0.12]]; // [x, z, r]: the loot box in the corner (main.js BOX_SPOTS)
const SOFA = (x, z) => x < -1.39 && z < 1.93; // the left sofa's front end
export const FOREST = {
  trees: 38, young: 16, // big trees (30% maples) and young pines
  maple: [13, 19], pine: [14, 20], youngH: [3, 6], // heights, game m
  wind: 0.018, grassWind: 0.12, // how far a top sways (in a model's own height)
  fadeNear: 4.5, // m: a tree nearer the camera than this dissolves
  leaves: { high: 3500, medium: 2200, low: 1000 }, grass: { high: 2500, medium: 1600, low: 700 },
  rocks: 16, stumps: [[-0.95, 2.25], [0.85, 1.95], [-1.95, 2.3], [1.3, 1.5]], log: { at: [-0.3, 2.28], yaw: 0.5, len: 9 },
  shafts: { high: 16, medium: 10, low: 0 },
};
const MODELS = ['maple-lite', 'pine-a-lite', 'pine-b-lite', 'tall-pine-lite'];

const inArea = (x, z) => {
  let ins = false;
  for (let i = 0, j = AREA.length - 1; i < AREA.length; j = i++) {
    const [xi, zi] = AREA[i], [xj, zj] = AREA[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
};
const toSeg = (x, z, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const noise = (x, z) => Math.sin(x * 12.9 + Math.sin(z * 7.1) * 2) * 0.5 + Math.sin(z * 9.3 + Math.sin(x * 5.7) * 2) * 0.5;
const clear = (x, z) => !KEEP_CLEAR.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r);

// The shared wind clock, and the shader bits: sway (weight: the model's own height squared, its top swaying
// `amp` of its height), leaf flutter, the maples' colour per tree (iTint: 0 green, 1 gold, 2 orange-red), and
// the near-camera dissolve.
const wind = { uWindT: { value: 0 }, uFadeNear: { value: FOREST.fadeNear } };
function forestMaterial(src, { amp, tint = false, fade = false, flutter = 0 }) {
  const mat = src.clone();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uWindT;
varying vec3 vFWorld;
${tint ? 'attribute float iTint; varying float vTint;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
#ifdef USE_INSTANCING
  vec2 ip = instanceMatrix[3].xz;
#else
  vec2 ip = vec2(0.0);
#endif
  float sw = transformed.y * transformed.y, ph = uWindT * 1.3 + ip.x * 0.11 + ip.y * 0.07;
  float gust = 0.65 + 0.35 * sin(uWindT * 0.37 + ip.x * 0.02);
  transformed.x += (sin(ph) * 0.7 + sin(ph * 2.3 + 1.0) * 0.3) * ${amp.toFixed(4)} * sw * gust;
  transformed.z += sin(ph * 0.8 + 0.6) * 0.5 * ${amp.toFixed(4)} * sw * gust;
  ${flutter ? `transformed += normal * sin(uWindT * 7.0 + position.x * 53.0 + position.z * 41.0) * ${flutter.toFixed(4)} * sw;` : ''}
  vec4 fw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  fw = instanceMatrix * fw;
#endif
  vFWorld = (modelMatrix * fw).xyz;
  ${tint ? 'vTint = iTint;' : ''}
}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uFadeNear;
varying vec3 vFWorld;
${tint ? 'varying float vTint;' : ''}`);
    if (fade) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{
  float cd = distance(vFWorld, cameraPosition);
  if (cd < uFadeNear) {
    vec2 q = mod(floor(gl_FragCoord.xy), 4.0);
    float b = mod(q.x * 2.0 + q.y * 3.0 + q.x * q.y, 4.0) / 4.0 + mod(q.x + q.y * 2.0, 4.0) / 16.0;
    if (b > 0.15 + 0.85 * smoothstep(uFadeNear * 0.45, uFadeNear, cd)) discard;
  }
}`);
    if (tint) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 c = diffuseColor.rgb; float leaf = smoothstep(0.02, 0.08, c.r - c.b); float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 green = vec3(0.3, 0.62, 0.12) * l * 1.25 + c * vec3(0.1, 0.07, 0.0); vec3 red = c * vec3(1.2, 0.5, 0.32);
  vec3 t = vTint < 1.0 ? mix(green, c, vTint) : mix(c, red, vTint - 1.0); diffuseColor.rgb = mix(c, t, leaf); }`);
  };
  mat.customProgramCacheKey = () => `forest-${amp}-${tint}-${fade}-${flutter}`;
  return mat;
}

// A clump of dry grass: 22 curved blades, green at the foot to straw at the tips (one geometry, instanced).
function grassClump(rnd) {
  const P = [], C = [], N = [], c = new THREE.Color(), foot = new THREE.Color(0x4a5626), tip = new THREE.Color(0xc8b46a);
  for (let b = 0; b < 22; b++) {
    const a = rnd() * 6.3, d = 0.12 * Math.sqrt(rnd()), ox = Math.cos(a), oz = Math.sin(a), h = 0.4 + rnd() * 0.5, lean = 0.1 + rnd() * 0.3, w = 0.015;
    const pt = (t) => [ox * d + ox * lean * h * t * t, h * t, oz * d + oz * lean * h * t * t], fx = -oz * w, fz = ox * w;
    for (let k = 0; k < 3; k++) {
      const t0 = k / 3, t1 = (k + 1) / 3, [ax, ay, az] = pt(t0), [bx, by, bz] = pt(t1), w0 = 1 - t0, w1 = 1 - t1;
      const v = [[ax - fx * w0, ay, az - fz * w0, t0], [ax + fx * w0, ay, az + fz * w0, t0], [bx + fx * w1, by, bz + fz * w1, t1], [ax - fx * w0, ay, az - fz * w0, t0], [bx + fx * w1, by, bz + fz * w1, t1], [bx - fx * w1, by, bz - fz * w1, t1]];
      for (const [x, y, z, t] of v) { P.push(x, y, z); N.push(0, 1, 0); c.copy(foot).lerp(tip, t); C.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}

// A rock: a lumpy, flattened ball, darker in its creases and with moss on top (vertex colours).
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, col = [], c = new THREE.Color();
  const stone = new THREE.Color(0x67645a), dark = new THREE.Color(0x3c3a33), moss = new THREE.Color(0x4f5a2a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.18 * Math.sin(x * 5 + z * 3 + seed) + 0.08 * Math.sin(y * 9 + x * 7 + seed * 2);
    p.setXYZ(i, x * k, Math.max(-0.2, y) * 0.55 * k, z * k * 0.9);
    c.copy(stone).lerp(dark, Math.max(0, 0.5 - k * 0.45 + 0.3 * Math.sin(x * 13 + z * 11))).lerp(moss, Math.max(0, y - 0.35) * 1.1);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// A canvas: the forest floor's grain (bits of leaf and needle), and a maple leaf's shape.
function grainTexture(rnd) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = 90 + rnd() * 110; g.fillStyle = `rgba(${v},${v},${v * 0.9},0.5)`;
    g.save(); g.translate(rnd() * 256, rnd() * 256); g.rotate(rnd() * 6.3); g.beginPath(); g.ellipse(0, 0, 2 + rnd() * 5, 1 + rnd() * 2.5, 0, 0, 6.3); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function leafTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.beginPath();
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.55; g.ellipse(32 + Math.cos(a) * 12, 34 + Math.sin(a) * 12, 13, 6, a, 0, 6.3); }
  g.fill(); g.fillRect(31, 34, 2, 28);
  return new THREE.CanvasTexture(cv);
}
function shaftTexture() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const g = cv.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, 'rgba(255,232,170,0)'); v.addColorStop(0.2, 'rgba(255,232,170,0.8)'); v.addColorStop(1, 'rgba(255,232,170,0)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 256);
  const s = g.createLinearGradient(0, 0, 64, 0); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = s; g.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(cv);
}

// scene, solids, loader (a GLTFLoader with KTX2), K: game m per room m, floorAt(x, z) in game m (the ground,
// the mat and the mountain under it), quality 'high' | 'medium' | 'low'.
export async function buildRoomForest({ scene, solids, loader, K, floorAt, quality = 'high' }) {
  const rnd = seeded(12345), rr = seeded(999);
  const floor = (x, z) => floorAt(x * K, z * K); // (x, z in room metres)
  const root = new THREE.Group(); root.name = 'room_forest';

  // ---- the models, each scaled to 1 high, its foot at 0 ----
  const parts = [];
  for (const n of MODELS) {
    const gl = await loader.loadAsync(`/models/${n}.glb`);
    gl.scene.updateMatrixWorld(true);
    const ps = [];
    gl.scene.traverse((o) => { if (o.isMesh) ps.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material }); });
    const b = new THREE.Box3();
    for (const p of ps) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); }
    const k = 1 / (b.max.y - b.min.y), cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    let trunk = 0; // the trunk's radius at the foot (the widest point below 6% of the height, from the middle)
    for (const p of ps) {
      p.geo.translate(0, -b.min.y, 0).scale(k, k, k);
      const a = p.geo.attributes.position;
      for (let i = 0; i < a.count; i++) if (a.getY(i) < 0.06) trunk = Math.max(trunk, Math.hypot(a.getX(i) - cx * k, a.getZ(i) - cz * k));
    }
    parts.push({ ps, trunk: Math.min(trunk, 0.05), off: [cx * k, cz * k] });
  }
  await breathe();

  // ---- where the trees stand: well spread, clear of the bridge, off the mountain ----
  const spots = [];
  for (let t = 0; t < 20000 && spots.length < FOREST.trees; t++) {
    const x = -2.36 + rnd() * 4.0, z = 0.55 + rnd() * 1.83;
    if (!inArea(x, z) || x < -2.3 || z > 2.33 || toSeg(x, z, ...BRIDGE) < 0.1 || floor(x, z) > 0.6 || !clear(x, z)) continue;
    if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < 0.17)) continue;
    const kind = rnd() < 0.3 ? 0 : 1 + Math.floor(rnd() * 3), [h0, h1] = kind === 0 ? FOREST.maple : FOREST.pine;
    spots.push({ x, z, kind, h: h0 + rnd() * (h1 - h0) });
  }
  for (let t = 0; t < 4000 && spots.length < FOREST.trees + FOREST.young; t++) {
    const x = -2.36 + rr() * 4.0, z = 0.55 + rr() * 1.83;
    if (!inArea(x, z) || x < -2.3 || z > 2.33 || toSeg(x, z, ...BRIDGE) < 0.06 || floor(x, z) > 0.6 || !clear(x, z)) continue;
    if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < (q.young ? 0.07 : 0.1))) continue;
    spots.push({ x, z, kind: 1 + Math.floor(rr() * 3), h: FOREST.youngH[0] + rr() * (FOREST.youngH[1] - FOREST.youngH[0]), young: true });
  }
  for (const q of spots) { q.w = 0.9 + rnd() * 0.25; q.yaw = rnd() * 6.28; q.y = floor(q.x, q.z); }
  // (nearest tree: distance in room m, young ones counted as farther, and its kind)
  const nearTree = (x, z) => { let d = 9, k = -1; for (const q of spots) { const e = Math.hypot(q.x - x, q.z - z) / (q.young ? 0.6 : 1); if (e < d) { d = e; k = q.kind; } } return [d, k]; };

  // ---- the trees: one instanced mesh per model part ----
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const treeMeshes = [];
  parts.forEach(({ ps }, k) => {
    const list = spots.filter((q) => q.kind === k);
    if (!list.length) return;
    for (const p of ps) {
      const leafy = !!(p.mat.alphaTest || p.mat.transparent || p.mat.alphaMap);
      const m = new THREE.InstancedMesh(p.geo, forestMaterial(p.mat, { amp: FOREST.wind, tint: k === 0, fade: true, flutter: leafy ? 0.002 : 0 }), list.length);
      if (k === 0) {
        const tv = new Float32Array(list.length);
        list.forEach((q, i) => { const u = (q.x * 917 + q.z * 311) % 1; /* (below 0 too: green) */ tv[i] = u < 0.5 ? 0.1 * u : u < 0.82 ? 0.9 + (u - 0.5) * 0.3 : 1.6 + (u - 0.82); });
        p.geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(tv, 1));
      }
      list.forEach((q, i) => m.setMatrixAt(i, M.compose(P.set(q.x * K, q.y - 0.05, q.z * K), Q.setFromAxisAngle(UP, q.yaw), S.set(q.h * q.w, q.h, q.h * q.w))));
      m.castShadow = quality !== 'low'; m.receiveShadow = true; m.name = 'forest_tree';
      root.add(m); treeMeshes.push(m);
    }
  });
  await breathe();

  // ---- the forest floor: earth, needles and leaves under the trees, fading out over the tiles ----
  {
    const G = quality === 'low' ? 0.02 : 0.012, x0 = -2.4, x1 = 1.7, z0 = 0.5, z1 = 2.4, nx = Math.ceil((x1 - x0) / G) + 1, nz = Math.ceil((z1 - z0) / G) + 1;
    const pos = [], col = [], uv = [], idx = [], ok = [], c = new THREE.Color();
    const earth = new THREE.Color(0x7a6448), gold = new THREE.Color(0xc89a44), rust = new THREE.Color(0x9a6a44), moss = new THREE.Color(0x56602c), dry = new THREE.Color(0x8a7a4a);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * G, z = z0 + j * G, [d, k] = nearTree(x, z), n = noise(x * 3, z * 3), n2 = noise(x * 11 + 3, z * 11), y = floor(x, z);
      const a = 0.85 * Math.max(0, Math.min(1, (0.24 + 0.04 * n - d) / 0.1));
      ok.push(a > 0.01 && y < 0.6 && x > -2.38 && z < 2.38 && !SOFA(x, z));
      c.copy(earth).lerp(k === 0 ? gold : rust, 0.45 + 0.3 * n2).lerp(moss, Math.max(0, n) * 0.5).lerp(dry, Math.max(0, -n2) * 0.4);
      pos.push(x * K, y + 0.05 + 0.04 * n, z * K); col.push(c.r, c.g, c.b, a); uv.push(x * K / 4, z * K / 4);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      if (ok[a] && ok[b] && ok[d]) idx.push(a, d, b);
      if (ok[b] && ok[d] && ok[e]) idx.push(b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: grainTexture(rr), transparent: true, depthWrite: false, roughness: 1 }));
    m.receiveShadow = true; m.renderOrder = -1; m.name = 'forest_floor';
    root.add(m);
  }
  await breathe();

  // ---- fallen maple leaves round the maples ----
  {
    const n = FOREST.leaves[quality], list = [], tones = [0xd99a2a, 0xe0b040, 0xc0602a, 0x9a6a2a, 0xb84a2a].map((c) => new THREE.Color(c));
    for (let t = 0; t < 30000 && list.length < n; t++) {
      const x = -2.36 + rr() * 4, z = 0.55 + rr() * 1.83, [d, k] = nearTree(x, z);
      if (k !== 0 || d > 0.16 * rr() + 0.02 || floor(x, z) > 0.6 || SOFA(x, z)) continue;
      list.push([x, z]);
    }
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.45, 0.45).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }), list.length);
    const E = new THREE.Euler();
    list.forEach(([x, z], i) => {
      m.setMatrixAt(i, M.compose(P.set(x * K, floor(x, z) + 0.07 + rr() * 0.03, z * K), Q.setFromEuler(E.set((rr() - 0.5) * 0.4, rr() * 6.3, (rr() - 0.5) * 0.4)), S.setScalar(0.7 + rr() * 0.6)));
      m.setColorAt(i, tones[Math.floor(rr() * tones.length)]);
    });
    m.receiveShadow = true; m.name = 'forest_leaves';
    root.add(m);
  }

  // ---- dry grass in clumps at the trees' feet: thinner in the open between them (paths to see along) ----
  const grassAt = [];
  {
    const n = FOREST.grass[quality];
    for (let t = 0; t < 60000 && grassAt.length < n; t++) {
      const x = -2.36 + rr() * 4, z = 0.55 + rr() * 1.83, [d] = nearTree(x, z), patch = noise(x * 6 + 1, z * 6 - 2);
      if (d > (0.2 * rr() + 0.03) * (patch > 0 ? 1 : 0.55) || floor(x, z) > 0.6 || SOFA(x, z) || x < -2.37 || z > 2.37) continue;
      grassAt.push([x, z, 0.75 + rr() * 0.95, patch]);
    }
    const geo = grassClump(rr);
    const m = new THREE.InstancedMesh(geo, forestMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }), { amp: FOREST.grassWind }), grassAt.length);
    const tint = new THREE.Color();
    grassAt.forEach(([x, z, sc, patch], i) => {
      m.setMatrixAt(i, M.compose(P.set(x * K, floor(x, z) + 0.05, z * K), Q.setFromAxisAngle(UP, rr() * 6.3), S.set(sc, sc * (0.6 + rr() * 0.6), sc)));
      m.setColorAt(i, tint.setHSL(0.13 + patch * 0.03, 0.25 + rr() * 0.25, 0.42 + rr() * 0.2)); // (some greener, some paler)
    });
    m.receiveShadow = true; m.name = 'forest_grass';
    root.add(m);
  }
  await breathe();

  // ---- rocks, stumps and a fallen trunk (drawn, and solid: low cover) ----
  const hit = [], wood = [], covers = [];
  {
    // (their own seed: what's solid is the same whatever the graphics setting, for the server's map)
    const rk = seeded(4242), rocks = [];
    for (let t = 0; t < 4000 && rocks.length < FOREST.rocks; t++) {
      const x = -2.3 + rk() * 3.9, z = 0.6 + rk() * 1.75, [d] = nearTree(x, z);
      if (!inArea(x, z) || d > 0.15 || d < 0.04 || floor(x, z) > 0.6 || toSeg(x, z, ...BRIDGE) < 0.04 || !clear(x, z)) continue;
      rocks.push([x, z, 0.5 + rk() * 1.4, rk() * 6.3, Math.floor(rk() * 3)]);
    }
    const shapes = [rockGeometry(1), rockGeometry(4), rockGeometry(9)], mat = forestMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { amp: 0, fade: true });
    shapes.forEach((g, s) => {
      const list = rocks.filter((r) => r[4] === s);
      if (!list.length) return;
      const m = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach(([x, z, sc, yaw], i) => {
        M.compose(P.set(x * K, floor(x, z), z * K), Q.setFromAxisAngle(UP, yaw), S.setScalar(sc));
        m.setMatrixAt(i, M);
        const c = g.clone(); c.deleteAttribute('color'); hit.push(c.applyMatrix4(M));
        covers.push(new THREE.Box3().setFromCenterAndSize(P.clone(), new THREE.Vector3(sc * 2, sc * 1.2, sc * 2)));
      });
      m.castShadow = m.receiveShadow = true; m.name = 'forest_rocks';
      root.add(m);
    });
    const bark = forestMaterial(new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.95 }), { amp: 0, fade: true }), cut = forestMaterial(new THREE.MeshStandardMaterial({ color: 0xc8a070, roughness: 0.9 }), { amp: 0, fade: true });
    const place = (geo, pos, rot) => {
      const m = new THREE.Mesh(geo, [bark, cut, cut]);
      m.position.copy(pos); if (rot) m.rotation.copy(rot);
      m.castShadow = m.receiveShadow = true; m.updateMatrix();
      root.add(m);
      const c = geo.clone().applyMatrix4(m.matrix); hit.push(c); wood.push(c);
      c.computeBoundingBox(); covers.push(c.boundingBox.clone());
    };
    for (const [x, z] of FOREST.stumps) if (floor(x, z) < 0.6) place(new THREE.CylinderGeometry(0.45, 0.6, 0.8, 12), new THREE.Vector3(x * K, floor(x, z) + 0.4, z * K));
    const [lx, lz] = FOREST.log.at;
    place(new THREE.CylinderGeometry(0.4, 0.55, FOREST.log.len, 12), new THREE.Vector3(lx * K, floor(lx, lz) + 0.5, lz * K), new THREE.Euler(0, FOREST.log.yaw, Math.PI / 2));
  }

  // ---- soft shafts of the low sun through the canopy ----
  const nShafts = FOREST.shafts[quality];
  if (nShafts) {
    let sun = null;
    scene.traverse((o) => { if (o.isDirectionalLight && (!sun || o.castShadow)) sun = o; });
    const sd = sun ? sun.position.clone().sub(sun.target.position).normalize() : new THREE.Vector3(-0.5, 0.7, -0.4);
    const mat = new THREE.MeshBasicMaterial({ map: shaftTexture(), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const big = spots.filter((q) => !q.young);
    for (let i = 0; i < nShafts; i++) {
      const q = big[Math.floor(rr() * big.length)], L = 34;
      const base = new THREE.Vector3((q.x + (rr() - 0.5) * 0.15) * K, q.y, (q.z + (rr() - 0.5) * 0.15) * K);
      for (const turn of [0, 1.57]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(3 + rr() * 4, L), mat);
        m.position.copy(base).addScaledVector(sd, L / 2); m.quaternion.setFromUnitVectors(UP, sd); m.rotateY(turn + rr());
        m.name = 'forest_shaft'; m.renderOrder = 2;
        root.add(m);
      }
    }
  }

  // ---- what stops you: each big tree's trunk (a post as high as its bare trunk), the rocks, stumps and log ----
  const trunks = [];
  for (const q of spots) {
    if (q.young) continue;
    const { trunk, off } = parts[q.kind], r = Math.max(0.25, trunk * q.h * q.w * 0.85), hh = q.h * 0.35;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), ox = (off[0] * c + off[1] * s) * q.h * q.w, oz = (-off[0] * s + off[1] * c) * q.h * q.w;
    const at = new THREE.Vector3(q.x * K + ox, q.y + hh / 2 - 0.3, q.z * K + oz);
    const g = new THREE.BoxGeometry(r * 2, hh + 0.6, r * 2); g.rotateY(q.yaw); g.translate(at.x, at.y, at.z);
    hit.push(g); wood.push(g); trunks.push({ at, r });
    covers.push(new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(r * 2, hh, r * 2)));
  }
  const bare = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  const woodTris = wood.map((g) => (g.index ? g.index.count : g.attributes.position.count) / 3);
  // (wood first, so its faces are the first of the mesh's: kindOf())
  const solidGeos = [...wood.map(bare), ...hit.filter((g) => !wood.includes(g)).map(bare)];
  const solid = new THREE.Mesh(mergeGeometries(solidGeos, false), new THREE.MeshBasicMaterial());
  solid.name = 'room_forest_collide'; solid.visible = false;
  solid.userData.camThrough = true; // (the camera passes them: a tree near it dissolves instead)
  root.add(solid);
  scene.add(root);
  root.updateMatrixWorld(true);
  solids.add(solid);
  const [f0] = solids.ranges.get(solid) ?? [0, 0], woodEnd = f0 + woodTris.reduce((a, b) => a + b, 0);

  // ---- asking about the forest ----
  const grassCell = 0.06, grassGrid = new Map();
  for (const [x, z, sc] of grassAt) { const key = `${Math.floor(x / grassCell)},${Math.floor(z / grassCell)}`; grassGrid.set(key, (grassGrid.get(key) ?? 0) + sc); }
  // How deep in grass a point (game m) is, 0..1.
  function inGrass(p) {
    const x = p.x / K, z = p.z / K;
    if (x < -2.45 || x > 1.75 || z < 0.45 || z > 2.45 || p.y > floorAt(p.x, p.z) + 1.5) return 0;
    let n = 0;
    const i0 = Math.floor(x / grassCell), j0 = Math.floor(z / grassCell);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) n += grassGrid.get(`${i},${j}`) ?? 0;
    return Math.min(1, n / 8);
  }
  // On the forest floor (its fade counted: the middle of it, not the edge)?
  function onFloor(p) {
    const x = p.x / K, z = p.z / K;
    if (x < -2.4 || x > 1.7 || z < 0.5 || z > 2.4 || SOFA(x, z) || p.y > floorAt(p.x, p.z) + 1) return false;
    return nearTree(x, z)[0] < 0.2;
  }
  // What a foot comes down on here (null: not the forest's).
  const surfaceAt = (p) => (inGrass(p) > 0.5 ? 'grass' : onFloor(p) ? 'needles' : null);
  // How far into the forest a point is, 0 (more than 10 m from the nearest tree) .. 1 (among them).
  function presence(p) {
    let d = Infinity;
    for (const q of spots) if (!q.young) d = Math.min(d, Math.hypot(q.x * K - p.x, q.z * K - p.z));
    return Math.max(0, Math.min(1, 1 - (d - 3) / 10));
  }
  // What a face of the collision is: 'wood' (trunks, stumps, the log) or 'stone' (null: not the forest's).
  const kindOf = (id) => (id >= f0 && id < woodEnd ? 'wood' : solids.ranges.get(solid) && id < solids.ranges.get(solid)[1] && id >= f0 ? 'stone' : null);

  return {
    root, solid, spots, trunks,
    boxes: covers, // (loot and the soldiers' homes keep clear of these: main.js furniture)
    surfaceAt, inGrass, presence, kindOf,
    update(dt) { wind.uWindT.value += dt; },
  };
}
