// The forest over the room's front half, from the left sofa's front end round to the TV unit and the front right corner (the area marked on
// the map): big maples and pines from the project's models (maple, pine-a, pine-b, tall-pine; their -lite
// versions), young pines between them, and what lies under them: a forest floor of earth, needles and leaves
// fading out over the tiles, fallen maple leaves, beech ferns, rocks, stumps and a fallen trunk, and a
// the room's low sun falling in through gaps in the canopy (world/forestSun.js).
//
//  - The trees and the ferns sway in the wind (a shared time in their shaders), and a tree close to the camera
//    dissolves (screen-door), so it never hides you.
//  - What stops you, the shots and the soldiers' sight: each big tree's trunk (a post: shots pass the leaves),
//    the rocks, the stumps and the fallen trunk (low cover, stood on). One collision mesh, in world/solids.js,
//    so the soldiers' walkable grid and the multiplayer server's map (tools/export-map.cjs) have them too.
//  - surfaceAt(p): what a foot comes down on ('grass' in the ferns, 'needles' on the forest floor); inGrass(p):
//    how deep in the ferns (a crouching player there is hard to make out: ai/enemy.js); presence(p): how far in
//    the forest (its birds and the leaves rustling: fx/audio.js forestSound).
//
// Everything is in the room's metres (x across, z towards the front) and placed with a fixed seed, so every
// game (and the server's map) gets the same forest.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { breathe } from '../breathe.js';
import { LOD_VERT, LOD_VERT_SET, LOD_FRAG, LOD_CUT } from './cull.js';
import { buildForestSun, FOREST_SUN } from './forestSun.js';
import { FOREST_BREAK } from './forestBreak.js';
import { onPad, keepOut, inKeepOut } from './town.js';

// The marked area (room metres): the room's whole front half, from the left sofa's front end round to the TV
// unit's and the front right corner, and in towards the middle round the mountain (twice the first forest).
// The rope bridge's line over it (kept clear), the loot boxes in its corners and the containers (kept clear).
// Since the town (world/town.js) went into the middle and the room was made 0.8 longer at the front (main.js
// ROOM.ext): the strip in front of the left sofa's end, the whole front of the room past the town's pad, and the
// strip down the TV unit's side and past its end; never on the pad, and kept clear of the town's buildings
// (TOWN_CLEAR: their walls, the bridge, the deck and stairs, the courtyard and the tank; game m).
const AREA = [[-2.22, 2.0], [-2.12, 1.96], [-1.36, 1.96], [-1.36, 1.1], [1.45, 1.1], [1.45, -0.3], [1.88, -0.3], [1.88, 0.72], [2.36, 0.75], [2.36, 3.18], [-2.36, 3.18]];
const SPAN = { x: [-2.36, 2.36], z: [-0.3, 3.18] }; // (its bounds: where things are tried)
const FRONT = 3.13; // (nothing grows closer to the front wall than this)
export const TOWN_CLEAR = { tree: 6.5, young: 3.5, low: 1 }; // m from the town's walls: big trees (their crowns), young ones, ferns and rocks
let townK = 0; const kos = new Map();
// In the town (on its pad, or within m of its buildings)? x, z in room metres.
const inTown = (x, z, m = TOWN_CLEAR.low) => {
  if (!townK) return false;
  if (!kos.has(m)) kos.set(m, keepOut(m));
  return onPad(x * townK, z * townK) || inKeepOut(x * townK, z * townK, kos.get(m));
};
const sx = (r) => SPAN.x[0] + r * (SPAN.x[1] - SPAN.x[0]), sz = (r) => SPAN.z[0] + r * (SPAN.z[1] - SPAN.z[0]);
const BRIDGE = [[-1.52, 1.75], [1.81, 0.37]];
const KEEP_CLEAR = [[-2.232, 3.017, 0.12], [2.232, 3.017, 0.12]]; // [x, z, r]: the loot boxes in the corners (main.js BOX_SPOTS)
// The shipping containers (world/container.js; room metres, their middle and turn): the one in the front right
// corner and three more in among the trees. Built by main.js; nothing grows in or right round them.
export const FOREST_CONTAINERS = [[1.9084, 2.6857, 0], [-0.95, 2.55, 0.4], [2.06, 1.15, 0], [0.32, 1.72, 2.2]];
const BOX_HALF = [0.051 + 0.05, 0.124 + 0.05]; // (a container's half width and length in room m, and a margin)
const inBox = (x, z) => FOREST_CONTAINERS.some(([cx, cz, yaw]) => {
  const dx = x - cx, dz = z - cz, c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.abs(dx * c - dz * s) < BOX_HALF[0] && Math.abs(dx * s + dz * c) < BOX_HALF[1];
});
const SOFA = (x, z) => x < -1.39 && z < 1.93; // the left sofa's front end
export const FOREST = {
  trees: 60, young: 20, // big trees (30% maples) and young pines
  maple: [13, 19], pine: [14, 20], youngH: [3, 6], // heights, game m
  wind: 0.018, grassWind: 0.12, // how far a top sways (in a model's own height)
  fadeNear: 4.5, // m: a tree nearer the camera than this dissolves
  leaves: { high: 7000, medium: 4400, low: 2000 },
  ferns: { high: 1600, medium: 1000, low: 440 }, fernH: [0.9, 1.7], // beech ferns (game m tall)
  gap: 0.3, youngGap: [0.18, 0.14], // room m between big trees; between a young one and a big / young one
  rocks: 32, stumps: [[-0.55, 2.95], [0.85, 2.75], [-1.95, 3.1], [1.3, 2.3], [1.62, 0.2], [-1.0, 1.55], [2.2, 0.95], [-1.9, 2.3], [0.1, 2.25]], log: { at: [-0.3, 3.0], yaw: 0.5, len: 9 },
  mist: 40,
  // m from the camera where each kind starts handing over to its impostor (world/impostor.js), and where it's
  // all impostor (cross-faded between)
  lod: { tree: [55, 70], fern: [16, 24], rock: [30, 40] },
};
// The ground's grass slabs: the green under them, how many, their size (game m across), the base mesh's square (room m).
export const GROUND = { base: 0x40441a, slabs: 900, size: [4.5, 7.5], cell: 0.05 };
const MODELS = ['maple-lite', 'pine-a-lite', 'pine-b-lite', 'tall-pine-lite'];

const inArea = (x, z) => {
  let ins = false;
  for (let i = 0, j = AREA.length - 1; i < AREA.length; j = i++) {
    const [xi, zi] = AREA[i], [xj, zj] = AREA[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins && !inTown(x, z);
};
const toSeg = (x, z, [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const noise = (x, z) => Math.sin(x * 12.9 + Math.sin(z * 7.1) * 2) * 0.5 + Math.sin(z * 9.3 + Math.sin(x * 5.7) * 2) * 0.5;
const clear = (x, z) => !KEEP_CLEAR.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r) && !inBox(x, z);

// The colours (the palette the forest is painted in): redwood orange, peach light, lime and deep greens, teal
// shadow and sky blue.
export const PALETTE = { orange: 0xde5f1d, peach: 0xfcba6a, lime: 0x9dc044, deep: 0x20512e, teal: 0x3d828a, sky: 0x79bcf0 };
const vec3 = (h) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const [ORANGE, PEACH, LIME, DEEP, TEAL, SKY] = ['orange', 'peach', 'lime', 'deep', 'teal', 'sky'].map((k) => vec3(PALETTE[k]));

// The shared wind clock, and the shader bits: sway (weight: the model's own height squared, its top swaying
// `amp` of its height), leaf flutter, the near-camera dissolve, and the palette:
//  - paint (the trees): each pixel leaf or bark (leaf: 'needles', bark: 'bark'; 'atlas', the maple's and the
//    tall pine's one texture of both: by its colour, and anything well off the trunk's axis is leaf). Leaves
//    are a fresh green, deeper low down and in shade, lime up top; on the maples tinted orange-red (iTint over
//    1.5, about one in five) orange and peach. Bark is redwood orange, its texture's light and dark kept.
//  - grade (the trees, rocks and wood): the darkest parts lean teal, the far parts fade into a peach haze
//    (more so higher up), and leaves catch a sky-blue rim at their edges.
const wind = { uWindT: { value: 0 }, uFadeNear: { value: FOREST.fadeNear } };
// The grade (rim: the surface direction in view space for the sky-blue rim on leaves, or none).
const gradeChunk = (rim) => `{
  float L = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, ${TEAL} * (L * 1.6 + 0.04), 0.45 * (1.0 - smoothstep(0.05, 0.32, L)));
  float haze = smoothstep(4.0, 30.0, distance(vFWorld, cameraPosition)) * 0.28;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, ${PEACH}, haze * (0.6 + 0.4 * smoothstep(0.0, 18.0, vFWorld.y)));
  ${rim ? `float rim = pow(1.0 - abs(dot(normalize(${rim}), normalize(vViewPosition))), 3.0); gl_FragColor.rgb += ${SKY} * rim * 0.18;` : ''}
}
#include <dithering_fragment>`;
// The same grade on an impostor (world/impostor.js: its world position is impWorld).
function gradeImpostor(rim) {
  return (sh) => {
    sh.vertexShader = 'varying vec3 vFWorld;\n' + sh.vertexShader.replace('worldPosition = impWorld;', 'worldPosition = impWorld; vFWorld = impWorld.xyz;');
    sh.fragmentShader = 'varying vec3 vFWorld;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', gradeChunk(rim ? 'normal' : null));
  };
}
// lod: cross-faded with its impostor (iLod per copy: world/cull.js).
function forestMaterial(src, { amp, fade = false, flutter = 0, paint = null, grade = false, lod = false }) {
  const mat = src.clone();
  const maple = paint?.maple;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uWindT;
varying vec3 vFWorld;
${paint ? 'varying float vAxisR; varying float vLocalY;' : ''}
${maple ? 'attribute float iTint; varying float vTint;' : ''}
${lod ? LOD_VERT : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
#ifdef USE_INSTANCING
  vec2 ip = instanceMatrix[3].xz;
#else
  vec2 ip = vec2(0.0);
#endif
  ${paint ? `vAxisR = ${paint.axis.map(([x, z]) => `length(position.xz - vec2(${x.toFixed(4)}, ${z.toFixed(4)}))`).reduce((u, v) => `min(${u}, ${v})`)}; vLocalY = position.y;` : ''}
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
  ${maple ? 'vTint = iTint;' : ''}
  ${lod ? LOD_VERT_SET : ''}
}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uFadeNear;
varying vec3 vFWorld;
${paint ? 'varying float vAxisR; varying float vLocalY;' : ''}
${maple ? 'varying float vTint;' : ''}
${lod ? LOD_FRAG : ''}`);
    if (lod) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${LOD_CUT}`);
    if (fade) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{
  float cd = distance(vFWorld, cameraPosition);
  if (cd < uFadeNear) {
    vec2 q = mod(floor(gl_FragCoord.xy), 4.0);
    float b = mod(q.x * 2.0 + q.y * 3.0 + q.x * q.y, 4.0) / 4.0 + mod(q.x + q.y * 2.0, 4.0) / 16.0;
    if (b > 0.15 + 0.85 * smoothstep(uFadeNear * 0.45, uFadeNear, cd)) discard;
  }
}`);
    if (paint) {
      const leaf = paint.leaf === 'needles' ? '1.0' : paint.leaf === 'bark' ? '0.0'
        : 'max(max(smoothstep(-0.02, 0.04, c.g - c.r), smoothstep(0.25, 0.35, c.r - c.b) * smoothstep(0.3, 0.4, l)), smoothstep(0.035, 0.06, vAxisR))';
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', `{
  vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.299, 0.587, 0.114));
  float leaf = ${leaf}, up = smoothstep(2.0, 16.0, vFWorld.y);
  ${paint.leaf === 'atlas' ? `leaf *= smoothstep(1.3, 1.7, vAxisR / (${paint.trunk.toFixed(4)} * (1.0 - 0.3 * vLocalY)));` : ''} // (on the trunk: bark)
  vec3 g = mix(mix(${DEEP}, ${LIME}, 0.45) * 1.15, ${LIME} * 1.08, clamp(0.25 + up * 0.6 + (l - 0.3) * 1.4, 0.0, 1.0));
  ${maple ? `g = mix(g, mix(${ORANGE}, ${PEACH}, clamp(l * 1.6, 0.0, 1.0)), step(1.5, vTint));` : ''}
  vec3 bark = mix(${ORANGE} * 0.32, ${ORANGE} * 1.1, smoothstep(0.06, 0.5, l));
  diffuseColor.rgb = mix(bark, g, leaf);
}
#include <alphamap_fragment>`);
    }
    if (grade) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', gradeChunk(paint && paint.leaf !== 'bark' ? 'vNormal' : null));
  };
  mat.customProgramCacheKey = () => `forest-${amp}-${fade}-${flutter}-${paint ? paint.leaf + (maple ? 'M' : '') + paint.axis.flat().map((v) => v.toFixed(3)).join() + paint.trunk : ''}-${grade}-${lod}`;
  return mat;
}

// A soft round dot (the mist).
function softDot() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

// A rock: a lumpy, flattened ball, darker in its creases and with moss on top (vertex colours).
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, col = [], c = new THREE.Color();
  const stone = new THREE.Color(0x748c88), dark = new THREE.Color(0x3e4f4d), moss = new THREE.Color(0x5a7a32);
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
// scene, solids, loader (a GLTFLoader with KTX2), K: game m per room m, floorAt(x, z) in game m (the ground,
// the mat and the mountain under it), quality 'high' | 'medium' | 'low'.
export async function buildRoomForest({ scene, solids, loader, K, floorAt, quality = 'high', scenery = null }) {
  const rnd = seeded(12345), rr = seeded(999);
  townK = K; // (the town's keep-out is in game m)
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
    // (its trunks' feet: the points at the very bottom, in clumps (pine-a is two pines), each its middle and radius)
    const low = [];
    for (const p of ps) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < 0.04) low.push([a.getX(i), a.getZ(i)]); }
    const grp = low.map((_, i) => i), top = (i) => (grp[i] === i ? i : (grp[i] = top(grp[i])));
    for (let i = 0; i < low.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(low[i][0] - low[j][0], low[i][1] - low[j][1]) < 0.1) grp[top(i)] = top(j);
    const clumps = new Map(); low.forEach((q, i) => { const g = top(i); if (!clumps.has(g)) clumps.set(g, []); clumps.get(g).push(q); });
    const foot = [...clumps.values()].filter((c) => c.length >= 3).map((c) => {
      const x = c.reduce((t, q) => t + q[0], 0) / c.length, z = c.reduce((t, q) => t + q[1], 0) / c.length;
      return { x, z, r: Math.max(...c.map(([u, v]) => Math.hypot(u - x, v - z))) };
    });
    parts.push({ ps, trunk: Math.min(trunk, 0.05), off: [cx * k, cz * k], feet: foot });
  }
  await breathe();

  // ---- where the trees stand: well spread, clear of the bridge, off the mountain ----
  const spots = [];
  for (let t = 0; t < 40000 && spots.length < FOREST.trees; t++) {
    const x = sx(rnd()), z = sz(rnd());
    if (!inArea(x, z) || x < -2.3 || z > FRONT || toSeg(x, z, ...BRIDGE) < 0.1 || floor(x, z) > 0.6 || !clear(x, z) || inTown(x, z, TOWN_CLEAR.tree)) continue;
    if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < FOREST.gap)) continue;
    const kind = rnd() < 0.3 ? 0 : 1 + Math.floor(rnd() * 3), [h0, h1] = kind === 0 ? FOREST.maple : FOREST.pine;
    spots.push({ x, z, kind, h: h0 + rnd() * (h1 - h0) });
  }
  for (let t = 0; t < 8000 && spots.length < FOREST.trees + FOREST.young; t++) {
    const x = sx(rr()), z = sz(rr());
    if (!inArea(x, z) || x < -2.3 || z > FRONT || toSeg(x, z, ...BRIDGE) < 0.06 || floor(x, z) > 0.6 || !clear(x, z) || inTown(x, z, TOWN_CLEAR.young)) continue;
    if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < FOREST.youngGap[q.young ? 1 : 0])) continue;
    spots.push({ x, z, kind: 1 + Math.floor(rr() * 3), h: FOREST.youngH[0] + rr() * (FOREST.youngH[1] - FOREST.youngH[0]), young: true });
  }
  for (const q of spots) { q.w = 0.9 + rnd() * 0.25; q.yaw = rnd() * 6.28; q.y = floor(q.x, q.z); }
  // (nearest tree: distance in room m, young ones counted as farther, and its kind)
  const nearTree = (x, z) => { let d = 9, k = -1; for (const q of spots) { const e = Math.hypot(q.x - x, q.z - z) / (q.young ? 0.6 : 1); if (e < d) { d = e; k = q.kind; } } return [d, k]; };

  // ---- the trees: one instanced mesh per model part ----
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let leafMesh = null;
  const treeMeshes = [], kinds = []; // (kinds[k]: its meshes, its copies and its parts as baked for the impostor)
  parts.forEach(({ ps }, k) => {
    const list = spots.filter((q) => q.kind === k);
    if (!list.length) return;
    kinds[k] = { meshes: [], list, bake: [] };
    for (const p of ps) {
      const leafy = !!(p.mat.alphaTest || p.mat.transparent || p.mat.alphaMap);
      // (the trunks' axes in the model, for telling leaf from bark: the middles of their feet, and the widest)
      const feet = parts[k].feet.slice(0, 2), core = Math.min(0.05, Math.max(0.012, ...feet.map((f) => f.r)));
      const name = p.mat.name ?? '', ownBark = ps.some((o) => o.mat.name === 'bark'), paint = { leaf: name === 'needles' && ownBark ? 'needles' : name === 'bark' ? 'bark' : 'atlas', maple: k === 0, axis: feet.length ? feet.map((f) => [f.x, f.z]) : [[0, 0]], trunk: core };
      const m = new THREE.InstancedMesh(p.geo, forestMaterial(p.mat, { amp: FOREST.wind, fade: true, flutter: leafy ? 0.002 : 0, paint, grade: true, lod: true }), list.length);
      kinds[k].bake.push({ geo: p.geo, mat: forestMaterial(p.mat, { amp: 0, paint }) });
      if (k === 0) {
        const tv = new Float32Array(list.length);
        list.forEach((q, i) => { const u = (q.x * 917 + q.z * 311) % 1; /* (below 0 too: green) */ tv[i] = u < 0.5 ? 0.1 * u : u < 0.82 ? 0.9 + (u - 0.5) * 0.3 : 1.6 + (u - 0.82); });
        p.geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(tv, 1));
      }
      list.forEach((q, i) => m.setMatrixAt(i, M.compose(P.set(q.x * K, q.y - 0.05, q.z * K), Q.setFromAxisAngle(UP, q.yaw), S.set(q.h * q.w, q.h, q.h * q.w))));
      m.castShadow = quality !== 'low'; m.receiveShadow = true; m.name = 'forest_tree';
      root.add(m); treeMeshes.push(m); kinds[k].meshes.push(m);
    }
  });
  await breathe();

  // ---- the forest floor: earth, needles and leaves under the trees, fading out over the tiles ----
  {
    const G = quality === 'low' ? 0.02 : 0.012, x0 = -2.4, x1 = 2.4, z0 = -0.35, z1 = 3.2, nx = Math.ceil((x1 - x0) / G) + 1, nz = Math.ceil((z1 - z0) / G) + 1;
    const pos = [], col = [], uv = [], idx = [], ok = [], c = new THREE.Color();
    const earth = new THREE.Color(0x5a2c14), gold = new THREE.Color(0xa8562a), rust = new THREE.Color(0x8a4220), moss = new THREE.Color(0x2c5a2a), dry = new THREE.Color(0x7a3a1a); // (rusty redwood needles, moss)
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * G, z = z0 + j * G, [d, k] = nearTree(x, z), n = noise(x * 3, z * 3), n2 = noise(x * 11 + 3, z * 11), y = floor(x, z);
      const a = 0.85 * Math.max(0, Math.min(1, (0.24 + 0.04 * n - d) / 0.1));
      ok.push(a > 0.01 && y < 0.6 && x > -2.38 && x < 2.38 && z < 3.18 && !SOFA(x, z) && !inBox(x, z) && !inTown(x, z, 0));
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

  // ---- the ground: grass slabs over the tiles (public/models/ground/grassslab_top.webp: the top of a scanned
  // mossy slab, rendered straight down once, for the slab's look without its million faces). A low mesh in the
  // slab's own earthy green over the whole forest (GROUND.cell room m a square), and on it GROUND.slabs copies of
  // the slab, each a flat square of two triangles (its ragged edges cut out by alpha), at random turns and sizes,
  // overlapping so no tile shows. Only seen (nothing stops at them); flat ground only (not up the mountain).
  {
    const inGround = (x, z) => {
      let ins = false;
      for (let i = 0, j = AREA.length - 1; i < AREA.length; j = i++) {
        const [xi, zi] = AREA[i], [xj, zj] = AREA[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins;
      }
      return ins && !inTown(x, z, 0) && !SOFA(x, z) && floor(x, z) < 0.05;
    };
    const G = GROUND.cell, x0 = SPAN.x[0] - G, z0 = SPAN.z[0] - G, nx = Math.ceil((SPAN.x[1] - x0) / G) + 2, nz = Math.ceil((SPAN.z[1] - z0) / G) + 2;
    const pos = [], idx = [], ok = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * G, z = z0 + j * G;
      ok.push(inGround(x, z)); pos.push(x * K, floor(x, z) + 0.02, z * K);
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      if (ok[a] || ok[b] || ok[d] || ok[e]) idx.push(a, d, b, b, d, e); // (a square touching the forest: covers its edge)
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const base = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: GROUND.base, roughness: 1 }));
    base.name = 'forest_ground'; base.receiveShadow = true; base.userData.ghost = true;
    root.add(base);
    const tex = await new THREE.TextureLoader().loadAsync('/models/ground/grassslab_top.webp').catch(() => null);
    if (tex) {
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const quad = new THREE.PlaneGeometry(1, 1); quad.rotateX(-Math.PI / 2);
      const n = quality === 'low' ? Math.round(GROUND.slabs * 0.6) : GROUND.slabs, gr = seeded(91), at = [];
      for (let t = 0; t < n * 6 && at.length < n; t++) {
        const x = SPAN.x[0] + gr() * (SPAN.x[1] - SPAN.x[0]), z = SPAN.z[0] + gr() * (SPAN.z[1] - SPAN.z[0]);
        if (inGround(x, z)) at.push([x, z]);
      }
      const m = new THREE.InstancedMesh(quad, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 1 }), at.length);
      at.forEach(([x, z], i) => {
        const w = GROUND.size[0] + gr() * (GROUND.size[1] - GROUND.size[0]);
        m.setMatrixAt(i, M.compose(P.set(x * K, floor(x, z) + 0.03 + i * 0.00004, z * K), Q.setFromAxisAngle(UP, gr() * 6.3), S.set(w, 1, w * (0.9 + gr() * 0.2))));
      });
      m.name = 'forest_slabs'; m.receiveShadow = true; m.userData.ghost = true;
      m.computeBoundingSphere();
      root.add(m);
    }
  }
  await breathe();

  // ---- fallen maple leaves round the maples ----
  {
    const n = FOREST.leaves[quality], list = [], tones = [PALETTE.orange, PALETTE.peach, 0xc8501a, 0xe8873a].map((c) => new THREE.Color(c));
    for (let t = 0; t < 60000 && list.length < n; t++) {
      const x = sx(rr()), z = sz(rr()), [d, k] = nearTree(x, z);
      if (k !== 0 || d > 0.16 * rr() + 0.02 || floor(x, z) > 0.6 || SOFA(x, z) || inBox(x, z)) continue;
      list.push([x, z]);
    }
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.45, 0.45).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }), list.length);
    const E = new THREE.Euler();
    list.forEach(([x, z], i) => {
      m.setMatrixAt(i, M.compose(P.set(x * K, floor(x, z) + 0.07 + rr() * 0.03, z * K), Q.setFromEuler(E.set((rr() - 0.5) * 0.4, rr() * 6.3, (rr() - 0.5) * 0.4)), S.setScalar(0.7 + rr() * 0.6)));
      m.setColorAt(i, tones[Math.floor(rr() * tones.length)]);
    });
    m.receiveShadow = true; m.name = 'forest_leaves'; leafMesh = m;
    root.add(m);
  }

  // ---- beech ferns (models/fern.glb) in clumps at the trees' feet: thinner in the open between them (paths to see along) ----
  const grassAt = []; // [x, z, how much it hides]
  let fernMesh = null, fernBake = null;
  {
    const fern = (await loader.loadAsync('/models/fern.glb')).scene.getObjectByProperty('isMesh', true);
    const n = FOREST.ferns[quality], [f0, f1] = FOREST.fernH, fr = seeded(5150), at = [];
    for (let t = 0; t < 120000 && at.length < n; t++) {
      const x = sx(fr()), z = sz(fr()), [d] = nearTree(x, z), patch = noise(x * 6 + 1, z * 6 - 2);
      if (d > (0.2 * fr() + 0.035) * (patch > 0 ? 1 : 0.55) || d < 0.02 || floor(x, z) > 0.6 || SOFA(x, z) || !clear(x, z) || x < -2.37 || x > 2.37 || z > 3.17 || inTown(x, z, 0.5)) continue;
      const h = f0 + fr() * (f1 - f0);
      at.push([x, z, h, patch]); grassAt.push([x, z, h * 2.4]);
    }
    const mat = fern.material.clone();
    Object.assign(mat, { alphaTest: 0.45, transparent: false, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    const m = new THREE.InstancedMesh(fern.geometry, forestMaterial(mat, { amp: FOREST.grassWind * 0.6, grade: true, lod: true }), at.length);
    fernMesh = m; fernBake = [{ geo: fern.geometry, mat: forestMaterial(mat, { amp: 0 }) }];
    const tint = new THREE.Color();
    at.forEach(([x, z, h, patch], i) => {
      const w = h * (0.85 + fr() * 0.35);
      m.setMatrixAt(i, M.compose(P.set(x * K, floor(x, z) + 0.03, z * K), Q.setFromAxisAngle(UP, fr() * 6.3), S.set(w, h, w)));
      const v = fr(); m.setColorAt(i, tint.setRGB(0.88 + v * 0.18 + patch * 0.04, 0.95 + v * 0.08, 0.82 + v * 0.14)); // (some fresher, some deeper)
    });
    m.receiveShadow = true; m.name = 'forest_ferns';
    root.add(m);
  }
  await breathe();

  // ---- rocks, stumps and a fallen trunk (drawn, and solid: low cover) ----
  const hit = [], wood = [], covers = [], rockSets = [];
  const breakables = []; // (what can break: world/forestBreak.js; each with its collision's geometries, `geos`)
  let barkMat = null, cutMat = null;
  {
    // (their own seed: what's solid is the same whatever the graphics setting, for the server's map)
    const rk = seeded(4242), rocks = [];
    for (let t = 0; t < 8000 && rocks.length < FOREST.rocks; t++) {
      const x = sx(rk()), z = sz(rk()), [d] = nearTree(x, z);
      if (!inArea(x, z) || d > 0.15 || d < 0.04 || floor(x, z) > 0.6 || toSeg(x, z, ...BRIDGE) < 0.04 || !clear(x, z)) continue;
      rocks.push([x, z, 0.5 + rk() * 1.4, rk() * 6.3, Math.floor(rk() * 3)]);
    }
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const shapes = [rockGeometry(1), rockGeometry(4), rockGeometry(9)], mat = forestMaterial(rockMat, { amp: 0, fade: true, grade: true, lod: true });
    shapes.forEach((g, s) => {
      const list = rocks.filter((r) => r[4] === s);
      if (!list.length) return;
      const m = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach(([x, z, sc, yaw], i) => {
        M.compose(P.set(x * K, floor(x, z), z * K), Q.setFromAxisAngle(UP, yaw), S.setScalar(sc));
        m.setMatrixAt(i, M);
        const c = g.clone(); c.deleteAttribute('color'); hit.push(c.applyMatrix4(M));
        breakables.push({ kind: 'rock', pos: P.clone(), size: sc, r: sc * 0.8, hp: 0, meshes: [m], idx: i, mat: M.toArray(), geos: [c] });
        covers.push(new THREE.Box3().setFromCenterAndSize(P.clone(), new THREE.Vector3(sc * 2, sc * 1.2, sc * 2)));
      });
      m.castShadow = m.receiveShadow = true; m.name = 'forest_rocks';
      root.add(m); rockSets.push({ m, bake: [{ geo: g, mat: rockMat }], s });
    });
    const bark = forestMaterial(new THREE.MeshStandardMaterial({ color: 0x9a4418, roughness: 0.95 }), { amp: 0, fade: true, grade: true }), cut = forestMaterial(new THREE.MeshStandardMaterial({ color: 0xe8a060, roughness: 0.9 }), { amp: 0, fade: true, grade: true });
    barkMat = bark; cutMat = cut;
    const place = (geo, pos, rot) => {
      const m = new THREE.Mesh(geo, [bark, cut, cut]);
      m.position.copy(pos); if (rot) m.rotation.copy(rot);
      m.castShadow = m.receiveShadow = true; m.updateMatrix();
      root.add(m);
      const c = geo.clone().applyMatrix4(m.matrix); hit.push(c); wood.push(c);
      c.computeBoundingBox(); covers.push(c.boundingBox.clone());
      return { m, c };
    };
    for (const [x, z] of FOREST.stumps) if (floor(x, z) < 0.6 && clear(x, z)) {
      const { m, c } = place(new THREE.CylinderGeometry(0.45, 0.6, 0.8, 12), new THREE.Vector3(x * K, floor(x, z) + 0.4, z * K));
      breakables.push({ kind: 'stump', pos: new THREE.Vector3(x * K, floor(x, z), z * K), r: 0.6, hp: 0, mesh: m, geos: [c] });
    }
    const [lx, lz] = FOREST.log.at;
    { const rot = new THREE.Euler(0, FOREST.log.yaw, Math.PI / 2), { m, c } = place(new THREE.CylinderGeometry(0.4, 0.55, FOREST.log.len, 12), new THREE.Vector3(lx * K, floor(lx, lz) + 0.5, lz * K), rot);
      breakables.push({ kind: 'log', pos: m.position.clone(), axis: new THREE.Vector3(0, 1, 0).applyEuler(rot).normalize(), len: FOREST.log.len, r: 0.48, hp: 0, mesh: m, geos: [c] }); }
  }

  // ---- sunlight through gaps in the canopy: beams, pools of sun on the ground, dust (world/forestSun.js) ----
  let sunlight = null;
  {
    let sun = null;
    scene.traverse((o) => { if (o.isDirectionalLight && (!sun || o.castShadow)) sun = o; });
    const sd = sun ? sun.position.clone().sub(sun.target.position).normalize() : new THREE.Vector3(-0.5, 0.7, -0.4);
    const big = spots.filter((q) => !q.young), G = FOREST_SUN.gap;
    const gaps = (r) => {
      const x = sx(r()), z = sz(r());
      if (!inArea(x, z) || SOFA(x, z) || !clear(x, z) || toSeg(x, z, ...BRIDGE) < 0.1 || floor(x, z) > 0.6) return null;
      let d = 9; for (const q of big) d = Math.min(d, Math.hypot(q.x - x, q.z - z));
      return d >= G[0] && d <= G[1] ? { x: x * K, y: floor(x, z), z: z * K } : null;
    };
    sunlight = buildForestSun({ root, sunDir: sd, gaps, rnd: seeded(4242), time: wind.uWindT, quality });
  }

  // ---- soft mist in the trees: peach and pink in the canopy, teal near the ground ----
  if (quality !== 'low') {
    const ms = seeded(77), tex = softDot(), big = spots.filter((q) => !q.young);
    const mist = (c, op) => new THREE.SpriteMaterial({ map: tex, color: c, transparent: true, opacity: op, depthWrite: false, fog: false });
    const mats = [mist(PALETTE.teal, 0.14), mist(PALETTE.peach, 0.22), mist(0xf0a08a, 0.16)];
    for (let i = 0; i < FOREST.mist; i++) {
      const q = big[Math.floor(ms() * big.length)], low = i % 3 === 0, sp = new THREE.Sprite(mats[i % 3]);
      const sz = low ? 10 + ms() * 6 : 14 + ms() * 10;
      sp.scale.set(sz * 1.6, sz * (low ? 0.5 : 0.9), 1);
      sp.position.set(q.x * K + (ms() - 0.5) * 6, q.y + (low ? 1.5 + ms() * 1.5 : 9 + ms() * 9), q.z * K + (ms() - 0.5) * 6);
      sp.renderOrder = 3; sp.name = 'forest_mist';
      root.add(sp);
    }
  }

  // ---- what stops you: each big tree's trunk (a post as high as its bare trunk), the rocks, stumps and log ----
  const trunks = [];
  for (const q of spots) {
    if (q.young) continue;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), hh = q.h * 0.35, sc = q.h * q.w;
    for (const f of parts[q.kind].feet) { // (a post on each of its trunks)
      const r = Math.max(0.25, Math.min(f.r, 0.05) * sc * 0.85), ox = (f.x * c + f.z * s) * sc, oz = (-f.x * s + f.z * c) * sc;
      const at = new THREE.Vector3(q.x * K + ox, q.y + hh / 2 - 0.3, q.z * K + oz);
      const g = new THREE.BoxGeometry(r * 2, hh + 0.6, r * 2); g.rotateY(q.yaw); g.translate(at.x, at.y, at.z);
      hit.push(g); wood.push(g); trunks.push({ at, r });
      (q.posts ??= []).push(g); q.r = Math.max(q.r ?? 0, r);
      covers.push(new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(r * 2, hh, r * 2)));
    }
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
  // (each piece of the collision's faces, in the order merged: wood, then the rest)
  {
    const order = [...wood, ...hit.filter((g) => !wood.includes(g))], faces = new Map();
    let at = f0;
    order.forEach((g, i) => { const n = solidGeos[i].attributes.position.count / 3; faces.set(g, [at, at + n]); at += n; });
    // The trees: each copy, its posts' faces, and a model of it to fall in its place (forestBreak's proxy).
    const tintOf = (q) => { const u = (q.x * 917 + q.z * 311) % 1; return u < 0.5 ? 0.1 * u : u < 0.82 ? 0.9 + (u - 0.5) * 0.3 : 1.6 + (u - 0.82); };
    kinds.forEach((kd, k) => {
      if (!kd) return;
      kd.list.forEach((q, i) => {
        const mat = new THREE.Matrix4(); kd.meshes[0].getMatrixAt(i, mat);
        const tint = k === 0 ? tintOf(q) : 0;
        const proxy = () => {
          const g = new THREE.Group();
          for (const mesh of kd.meshes) {
            const src = mesh.geometry, geo = new THREE.BufferGeometry();
            for (const [n, a] of Object.entries(src.attributes)) if (!a.isInstancedBufferAttribute) geo.setAttribute(n, a);
            geo.index = src.index;
            geo.setAttribute('iLod', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
            if (src.attributes.iTint) geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Float32Array([tint]), 1));
            const m = new THREE.InstancedMesh(geo, mesh.material, 1);
            m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = mesh.castShadow; m.receiveShadow = true;
            g.add(m);
          }
          return g;
        };
        const leafColor = new THREE.Color(k === 0 ? (tint > 1.5 ? PALETTE.orange : tint > 0.8 ? PALETTE.peach : PALETTE.lime) : 0x2f5a2a);
        breakables.push({ kind: 'tree', young: !!q.young, pos: new THREE.Vector3(q.x * K, q.y, q.z * K), h: q.h, r: q.young ? 0.25 : q.r ?? 0.4, hp: 0, meshes: kd.meshes, idx: i, mat: mat.toArray(), proxy, leafColor, faces: (q.posts ?? []).map((g) => faces.get(g)) });
      });
    });
    for (const it of breakables) { if (it.geos) it.faces = it.geos.map((g) => faces.get(g)).filter(Boolean); delete it.geos; it.hp = FOREST_BREAK.hp[it.kind === 'tree' && it.young ? 'young' : it.kind] * (it.kind === 'rock' ? it.size : 1); }
  }

  // ---- far away: impostors (every tree, fern and rock drawn from every side into one texture); what can't be
  // seen (off the view, behind the ground) not drawn at all (world/impostor.js, world/cull.js) ----
  if (scenery) {
    const pine = (FOREST.pine[0] + FOREST.pine[1]) / 2, maple = (FOREST.maple[0] + FOREST.maple[1]) / 2;
    // (the maples baked twice, their leaves green and orange: iTint as a plain attribute for the bake)
    const tint = (geo, v) => { const g = geo.clone(); g.deleteAttribute('iTint'); g.setAttribute('iTint', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };
    kinds.forEach((kd, k) => {
      if (!kd) return;
      const tv = k === 0 && Float32Array.from(kd.meshes[0].geometry.attributes.iTint.array); // (orange maples: the orange impostor)
      scenery.addKind({
        name: MODELS[k], meshes: kd.meshes, root, post: gradeImpostor(true), near: FOREST.lod.tree[0], far: FOREST.lod.tree[1],
        bake: k === 0 ? [0.1, 1.7].map((v) => ({ parts: kd.bake.map((b) => ({ geo: tint(b.geo, v), mat: b.mat })), scale: maple, name: `maple${v > 1.5 ? '-orange' : ''}` })) : [{ parts: kd.bake, scale: pine, name: MODELS[k] }],
        pick: tv ? (i) => (tv[i] > 1.5 ? 1 : 0) : null, per: k === 0 ? ['iTint'] : [],
      });
    });
    if (fernMesh) scenery.addKind({ name: 'ferns', meshes: [fernMesh], root, post: gradeImpostor(true), near: FOREST.lod.fern[0], far: FOREST.lod.fern[1], bake: [{ parts: fernBake, scale: (FOREST.fernH[0] + FOREST.fernH[1]) / 2, small: true, name: 'fern' }] });
    if (leafMesh) scenery.addKind({ name: 'leaves', meshes: [leafMesh], root });
    for (const r of rockSets) scenery.addKind({ name: `rocks${r.s}`, meshes: [r.m], root, post: gradeImpostor(false), near: FOREST.lod.rock[0], far: FOREST.lod.rock[1], bake: [{ parts: r.bake, small: true, name: `rock${r.s}` }] });
  }

  // ---- asking about the forest ----
  const grassCell = 0.06, grassGrid = new Map();
  for (const [x, z, sc] of grassAt) { const key = `${Math.floor(x / grassCell)},${Math.floor(z / grassCell)}`; grassGrid.set(key, (grassGrid.get(key) ?? 0) + sc); }
  // How deep in the ferns a point (game m) is, 0..1.
  function inGrass(p) {
    const x = p.x / K, z = p.z / K;
    if (x < -2.45 || x > 2.45 || z < -0.4 || z > 2.45 || p.y > floorAt(p.x, p.z) + 1.5) return 0;
    let n = 0;
    const i0 = Math.floor(x / grassCell), j0 = Math.floor(z / grassCell);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) n += grassGrid.get(`${i},${j}`) ?? 0;
    return Math.min(1, n / 8);
  }
  // On the forest floor (its fade counted: the middle of it, not the edge)?
  function onFloor(p) {
    const x = p.x / K, z = p.z / K;
    if (x < -2.4 || x > 2.4 || z < -0.35 || z > 2.4 || SOFA(x, z) || inBox(x, z) || p.y > floorAt(p.x, p.z) + 1) return false;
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
    root, solid, spots, trunks, sunlight,
    breakables, breakMats: { bark: barkMat, cut: cutMat }, leafMap: leafTexture(), // (world/forestBreak.js)
    boxes: covers, // (loot and the soldiers' homes keep clear of these: main.js furniture)
    surfaceAt, inGrass, presence, kindOf,
    update(dt) { wind.uWindT.value += dt; },
  };
}
