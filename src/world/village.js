// The village: walled family compounds round a square, on dirt streets.
//
//   - Ten compounds, each a yard about 26 x 26 m behind a 2.2 m wall (render over block, a
//     concrete cap), with a steel double gate onto the street (left open, half open or with one
//     leaf shut: they swing like the doors). Most walls have been blown through somewhere (a gap
//     with a heap of rubble and bent rebar you can walk over) or have a stretch knocked down to
//     about 1.2 m that you can vault.
//   - In each yard a house (see buildings.js): one storey with a ladder or outside stairs to the
//     flat roof, or two storeys with a balcony; and the things of a lived-in yard: a car wreck,
//     a well, a washing line, firewood, a vegetable bed, water drums, a cart, a shed, trees.
//   - The square in the middle (where you start): a well, market stalls, olive trees and palms;
//     concrete poles carry wires along the streets.
// Surfaces are photo textures from Poly Haven (CC0; tools/textures.mjs), lightly tinted per house.
// Everything is in one collision mesh with a BVH: walls keep the player out, floors carry them,
// and they stop bullets, the camera and grenades; the yard walls and the inside walls of the
// houses are thin enough to shoot through (see `thin` in raycast).
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Kit, HOUSES, rng } from './buildings.js';
import { Doors } from './doors.js';
import { placeClutter, clutterMaterials } from './clutter.js';

// Standing on things: steps up to 0.45 m are walked up (base slabs, rubble, a stair); a floor up
// to 0.4 m lower is walked down onto; further down, the player falls.
export const STEP_UP = 0.45, STEP_DOWN = 0.4;
export const RUNG = 0.3; // ladder rungs every 30 cm

const P = 36; // from one compound to the next
const HALF = 13; // half the size of a compound
const WALL_H = 2.2, WALL_T = 0.3;
const SQUARE = P - HALF; // the square: within ±23 m of the middle
const SEED = 21;

// x, z, house, colour of the house, colour of the wall.
const PLAN = [
  [-P, -P, 'double', 0xf1e7d4, 0xe2d6c0],
  [0, -P, 'single', 0xe8d4b0, 0xddd0b8],
  [P, -P, 'singleStairs', 0xf3eee4, 0xd8cdb6],
  [-P, 0, 'singleStairs', 0xe3c9a3, 0xe6dccb],
  [P, 0, 'double', 0xdfe3df, 0xd5c9b0],
  [-P, P, 'single', 0xf0e0c4, 0xe0d3bb],
  [0, P, 'double', 0xe9dcc6, 0xd9ccb4],
  [P, P, 'single', 0xd8cbb5, 0xe4d8c2],
  [-2 * P, 0, 'singleStairs', 0xeee4d2, 0xd6cab3],
  [2 * P, 0, 'single', 0xe6d2b2, 0xdfd4bf],
];

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const _ray = new THREE.Ray(), _v = new THREE.Vector3(), _box = new THREE.Box3();
const _seg = new THREE.Line3(), _tp = new THREE.Vector3(), _cp = new THREE.Vector3(), _n = new THREE.Vector3();

// ---- materials ---------------------------------------------------------------------------------
// Which material each kind of piece uses; pieces that don't collide; walls bullets go through.
const MAT_OF = { stair: 'roof', cap: 'trim', shut: 'wood', tank: 'metal', ladderm: 'rail', dishm: 'tin', pole: 'roof', linen: 'cloth', rug: 'cloth', clothes: 'clothes' };
const DECO = new Set(['deco', 'leaves', 'fronds', 'rebar', 'clothes', 'dirt', 'road', 'ladderm']);
const THIN = new Set(['inner', 'cwall']);
const TINT = { cap: 0xc2bdb3 }; // colours unless a house says otherwise

let MATS = null;
function materials(hd) {
  if (MATS) return MATS;
  const tl = new THREE.TextureLoader();
  const tex = (name, color = true) => {
    const t = tl.load(`/tex/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = hd ? 8 : 4;
    return t;
  };
  const photo = (name, opts = {}, normal = 1) => new THREE.MeshStandardMaterial({
    map: tex(name), normalMap: tex(name + '_n', false), normalScale: new THREE.Vector2(normal, normal), vertexColors: true, roughness: 0.95, metalness: 0, ...opts,
  });
  const plain = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.9, metalness: 0, ...opts });
  MATS = {
    plaster: grime(photo('plaster')), plaster2: grime(photo('plaster2')), inner: photo('inner', {}, 0.6),
    cwall: grime(photo('plaster', {}, 1.4)), blocks: grime(photo('blocks')), rubble: photo('rubble'),
    trim: grime(photo('plaster', {}, 0.7)), tiles: photo('tiles', { roughness: 0.6 }), tiles2: photo('tiles2', { roughness: 0.7 }), roof: grime(photo('concrete')),
    wood: photo('doorwood', { roughness: 0.8 }), furn: photo('furniture', { roughness: 0.7 }), planks: photo('planks'),
    metal: photo('metal', { roughness: 0.7, metalness: 0.35 }), sheet: photo('sheet', { roughness: 0.6, metalness: 0.45, side: THREE.DoubleSide }),
    road: photo('road', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    dirt: photo('dirt', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    dirtbed: photo('dirt'),
    cloth: plain(0xffffff, { roughness: 1 }), clothes: plain(0xffffff, { roughness: 1, side: THREE.DoubleSide }),
    black: plain(0x18191b, { roughness: 0.35 }), tin: plain(0xc9cbc8, { roughness: 0.45, metalness: 0.6 }),
    rail: plain(0x3b3d40, { roughness: 0.6, metalness: 0.6 }), rebar: plain(0x5a3a26, { roughness: 0.8, metalness: 0.5 }),
    deco: plain(0x8a8d8f, { roughness: 0.6, metalness: 0.3 }), bark: plain(0x6b5a48, { roughness: 1 }),
    leaves: plain(0x6c7a48, { roughness: 1, flatShading: true }), fronds: plain(0x5f7d3a, { roughness: 1, side: THREE.DoubleSide }),
  };
  return MATS;
}

// Dirt splashed up the bottom of a wall, and rain-washed streaks below the top.
function grime(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vGrimeY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vGrimeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGrimeY;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 0.75, vGrimeY));');
  };
  m.customProgramCacheKey = () => 'grime';
  return m;
}

// ---- pieces of the yards and streets (each in its own frame, built into a kit) ----------------
function car(k, rand) {
  // A burnt-out saloon on its rims: body, a cabin with no glass, wheels.
  k.paint = [0x5b5047, 0x3e3a36, 0x6b4e3a, 0x4c5158][Math.floor(rand() * 4)];
  k.box('metal', -2.1, 0.3, -0.86, 2.1, 0.95, 0.86);
  k.box('metal', -0.9, 0.95, -0.78, 1.0, 1.02, 0.78);
  for (const [x0, x1] of [[-0.95, -0.85], [0.95, 1.05]]) for (const z of [-0.74, 0.74]) k.box('metal', x0, 1.0, z - 0.04, x1, 1.45, z + 0.04); // pillars
  k.box('metal', -0.95, 1.45, -0.78, 1.05, 1.5, 0.78); // roof
  k.paint = null;
  k.box('black', -0.8, 0.95, -0.7, 0.9, 1.1, 0.7); // the burnt seats
  for (const x of [-1.35, 1.35]) for (const z of [-0.8, 0.8]) {
    const w = k.cyl('black', 0, 0, -0.1, 0.2, 0.32, 10);
    w.rotateX(Math.PI / 2); w.translate(x, 0.3, z);
  }
  return { half: [2.2, 0.95] };
}
function well(k) {
  k.cyl('blocks', 0, 0, 0, 0.75, 0.85, 14);
  k.cyl('black', 0, 0, 0.75, 0.01, 0.7, 14);
  for (const s of [-1, 1]) k.box('planks', s * 0.95 - 0.06, 0, -0.06, s * 0.95 + 0.06, 1.9, 0.06);
  k.box('planks', -1.05, 1.85, -0.06, 1.05, 1.95, 0.06);
  k.cyl('planks', 0, 0, 1.2, 0.3, 0.12, 8); // the bucket
  return { half: [1.1, 0.9] };
}
function washing(k, rand) {
  const L = 3.5 + rand() * 1.5;
  for (const s of [-1, 1]) k.cyl('deco', s * L / 2, 0, 0, 1.95, 0.035, 6);
  k.rod('deco', new THREE.Vector3(-L / 2, 1.9, 0), new THREE.Vector3(L / 2, 1.9, 0), 0.006, 4);
  const colours = [0xd9d2c4, 0x8a2f2f, 0x3c5a8a, 0xe0c060, 0x4a6a48, 0xf2f2ee];
  for (let x = -L / 2 + 0.4; x < L / 2 - 0.5; x += 0.55 + rand() * 0.4) {
    const w = 0.35 + rand() * 0.4, h = 0.4 + rand() * 0.5;
    k.paint = colours[Math.floor(rand() * colours.length)];
    let g = new THREE.PlaneGeometry(w, h, 2, 2);
    if (g.index) g = g.toNonIndexed();
    g.translate(x + w / 2, 1.9 - h / 2, 0);
    g.rotateY((rand() - 0.5) * 0.1);
    k.add('clothes', g);
  }
  k.paint = null;
  return { half: [L / 2 + 0.2, 0.5] };
}
function firewood(k, rand) {
  for (let row = 0; row < 4; row++) for (let i = 0; i < 6 - row; i++) {
    const g = k.cyl('bark', 0, 0, -0.55 - rand() * 0.1, 1.1 + rand() * 0.2, 0.08, 6);
    g.rotateX(Math.PI / 2);
    g.translate(-0.42 + i * 0.17 + row * 0.085, 0.08 + row * 0.15, 0);
  }
  return { half: [0.6, 0.7] };
}
function garden(k, rand) {
  const w = 2.5 + rand() * 1.5, d = 1.4;
  k.box('planks', -w / 2, 0, -d / 2, w / 2, 0.25, -d / 2 + 0.05); k.box('planks', -w / 2, 0, d / 2 - 0.05, w / 2, 0.25, d / 2);
  k.box('planks', -w / 2, 0, -d / 2, -w / 2 + 0.05, 0.25, d / 2); k.box('planks', w / 2 - 0.05, 0, -d / 2, w / 2, 0.25, d / 2);
  k.box('dirtbed', -w / 2 + 0.05, 0, -d / 2 + 0.05, w / 2 - 0.05, 0.2, d / 2 - 0.05);
  for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.4) for (const z of [-0.35, 0.35]) {
    let g = new THREE.IcosahedronGeometry(0.12 + rand() * 0.1, 0);
    if (g.index) g = g.toNonIndexed();
    g.scale(1, 0.8, 1); g.translate(x, 0.28, z);
    k.add('leaves', g);
  }
  return { half: [w / 2, d / 2] };
}
function drums(k, rand) {
  const n = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    k.paint = [0x2f4a6e, 0x8a3a2a, 0x3f5a3a, 0x9a9a92][Math.floor(rand() * 4)];
    k.cyl('metal', (i % 2) * 0.62 - 0.3, Math.floor(i / 2) * 0.62 - 0.3, 0, 0.88, 0.29, 14);
  }
  k.paint = null;
  return { half: [0.65, 0.65] };
}
function cart(k) {
  k.box('planks', -0.9, 0.55, -0.6, 0.9, 0.62, 0.6);
  for (const s of [-1, 1]) k.box('planks', -0.9, 0.62, s * 0.6 - 0.03, 0.9, 0.9, s * 0.6 + 0.03);
  for (const s of [-1, 1]) { const w = k.cyl('bark', 0, 0, -0.04, 0.08, 0.42, 12); w.rotateX(Math.PI / 2); w.translate(0, 0.42, s * 0.68); }
  for (const s of [-1, 1]) k.box('planks', 0.9, 0.5, s * 0.4 - 0.03, 2.2, 0.56, s * 0.4 + 0.03);
  return { half: [1.6, 0.8] };
}
function shed(k) {
  // Posts, a sloping roof of corrugated iron, a back wall of block.
  for (const [x, z, h] of [[-1.4, -1.0, 2.3], [1.4, -1.0, 2.3], [-1.4, 1.0, 2.0], [1.4, 1.0, 2.0]]) k.box('planks', x - 0.06, 0, z - 0.06, x + 0.06, h, z + 0.06);
  k.box('blocks', -1.5, 0, -1.15, 1.5, 2.2, -0.95);
  k.rock('sheet', 0, 2.2, 0, 3.3, 0.03, 2.5, 0, 0.13);
  k.crate(-0.7, -0.3, 0, 0.7); k.crate(0.2, -0.4, 0, 0.6); k.crate(-0.7, -0.3, 0.7, 0.55);
  return { half: [1.7, 1.4] };
}
// An olive tree: a twisted trunk and a crown of grey-green clumps.
function olive(k, rand) {
  const lean = (rand() - 0.5) * 0.3, h = 1.5 + rand() * 0.5;
  const top = new THREE.Vector3(lean, h, lean * 0.5);
  k.rod('bark', new THREE.Vector3(0, 0, 0), top, 0.14, 7);
  const crown = [];
  for (let i = 0; i < 3; i++) {
    const a = rand() * 6.28, end = top.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0.7 + rand() * 0.4, Math.sin(a) * 0.9));
    k.rod('bark', top, end, 0.07, 5);
    crown.push(end);
  }
  crown.push(top.clone().add(new THREE.Vector3(0, 1.3, 0)));
  for (const c of crown) {
    let g = new THREE.IcosahedronGeometry(0.9 + rand() * 0.5, 1);
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { // lumpy, the same for every corner at a point
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + 0.18 * Math.sin(x * 7.1 + y * 3.3) * Math.cos(z * 5.7 - y * 2.1);
      p.setXYZ(i, x * f, y * f * 0.75, z * f);
    }
    g.translate(c.x, c.y, c.z);
    k.add('leaves', g);
  }
  return { half: [0.4, 0.4] };
}
// A date palm: a tall, slightly bent trunk and a head of drooping fronds.
function palm(k, rand) {
  const h = 5.5 + rand() * 2, bend = new THREE.Vector3((rand() - 0.5) * 1.2, 0, (rand() - 0.5) * 1.2);
  let prev = new THREE.Vector3();
  for (let i = 1; i <= 5; i++) {
    const t = i / 5, p = new THREE.Vector3(bend.x * t * t, h * t, bend.z * t * t);
    k.rod('bark', prev, p, 0.2 - t * 0.05, 7);
    prev = p;
  }
  for (let i = 0; i < 11; i++) {
    let g = new THREE.PlaneGeometry(0.55, 3.2, 1, 6);
    if (g.index) g = g.toNonIndexed();
    const q = g.attributes.position;
    for (let j = 0; j < q.count; j++) { // lay it out along +x, drooping
      const v = q.getY(j) + 1.6, w = q.getX(j);
      q.setXYZ(j, v, 0.5 * v - 0.28 * v * v + Math.abs(w) * 0.3, w * (1 - v / 3.6));
    }
    g.computeVertexNormals();
    g.rotateZ((rand() - 0.5) * 0.3);
    g.rotateY((i / 11) * Math.PI * 2 + rand() * 0.3);
    g.translate(prev.x, prev.y, prev.z);
    k.add('fronds', g);
  }
  return { half: [0.35, 0.35] };
}
function stall(k, rand) {
  for (const [x, z] of [[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]]) k.box('planks', x - 0.05, 0, z - 0.05, x + 0.05, z < 0 ? 2.45 : 2.2, z + 0.05);
  k.paint = [0xb0452f, 0x2f6a8a, 0xd0a040, 0x6a8a4a, 0xe8e0d0][Math.floor(rand() * 5)];
  k.rock('cloth', 0, 2.35, 0, 2.9, 0.03, 2.1, 0, 0.12);
  k.paint = null;
  k.box('planks', -1.25, 0, 0.55, 1.25, 0.85, 0.95);
  k.crate(-0.8, -0.4, 0, 0.6); k.crate(0.6, -0.3, 0, 0.5);
  return { half: [1.45, 1.1] };
}

// Puts a piece built by `make` into kit k at (x, z), turned by yaw.
function place(k, make, rand, x, z, yaw = 0) {
  const sub = new Kit(rand);
  const info = make(sub, rand);
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  for (const [cat, list] of Object.entries(sub.parts)) for (const g of list) {
    g.applyMatrix4(m);
    k.add(cat, g);
  }
  return info;
}

// ---- a compound (its own frame: the middle of the yard, the gate in the +z wall) ------------------
function compound(rand, houseKind) {
  const k = new Kit(rand), gates = [];
  const H = HALF, L = 2 * H;
  // The four walls (from a to b, measured along from a), and what is cut out of each.
  const sides = [
    { a: [-H, H], b: [H, H], holes: [] }, // front, with the gate
    { a: [-H, -H], b: [H, -H], holes: [] },
    { a: [-H, -H], b: [-H, H], holes: [] },
    { a: [H, -H], b: [H, H], holes: [] },
  ];
  const gx = Math.round((rand() - 0.5) * 10);
  sides[0].holes.push({ c: gx + H, w: 4.2, y: 0, h: WALL_H + 1, gate: true });
  // Blown-through gaps (on one or two sides), and a stretch knocked down low.
  const breaches = [];
  const freeAt = (s, c, w) => c - w / 2 > 1.5 && c + w / 2 < L - 1.5 && !s.holes.some((o) => Math.abs(o.c - c) < (o.w + w) / 2 + 1.5);
  const order = [1, 2, 3, 0].sort(() => rand() - 0.5);
  const nBreach = rand() < 0.2 ? 0 : rand() < 0.6 ? 1 : 2;
  for (let i = 0; i < nBreach; i++) {
    const s = sides[order[i]], w = 1.8 + rand() * 0.9;
    for (let tries = 0; tries < 20; tries++) {
      const c = 3 + rand() * (L - 6);
      if (!freeAt(s, c, w + 2)) continue;
      const s1 = 0.4 + rand() * 0.4, s2 = 0.4 + rand() * 0.4, s3 = 0.3 + rand() * 0.4;
      const b1 = 0.5 + rand() * 0.8, b2 = 0.4 + rand() * 1.0, b3 = 1.5 + rand() * 0.4;
      s.holes.push({ c, w, y: 0, h: WALL_H + 1 }, { c: c - w / 2 - s1 / 2, w: s1, y: b1, h: WALL_H }, { c: c + w / 2 + s2 / 2, w: s2, y: b2, h: WALL_H }, { c: c - w / 2 - s1 - s3 / 2, w: s3, y: b3, h: WALL_H });
      breaches.push({ s, c, w, edges: [[c - w / 2 - s1, b1], [c - w / 2, 0.15], [c + w / 2, 0.15], [c + w / 2 + s2, b2]] });
      break;
    }
  }
  if (rand() < 0.6) {
    const s = sides[order[nBreach] ?? 1], w = 3 + rand() * 2.5;
    for (let tries = 0; tries < 20; tries++) {
      const c = 3 + rand() * (L - 6);
      if (!freeAt(s, c, w)) continue;
      s.holes.push({ c, w, y: 1.15 + rand() * 0.1, h: WALL_H, low: true });
      break;
    }
  }
  for (const s of sides) {
    const [ax, az] = s.a, [bx, bz] = s.b;
    k.wall(ax, az, bx, bz, 0, WALL_H, s.holes, 'cwall', WALL_T);
    // The cap: along the top where the wall stands to its full height, and on the low stretches.
    const dir = new THREE.Vector3(bx - ax, 0, bz - az).normalize();
    const cap = (s0, s1, y) => {
      const p0 = new THREE.Vector3(ax, 0, az).addScaledVector(dir, s0), p1 = new THREE.Vector3(ax, 0, az).addScaledVector(dir, s1);
      const hw = (WALL_T + 0.08) / 2;
      k.box('roof', Math.min(p0.x, p1.x) - (dir.x ? 0 : hw), y, Math.min(p0.z, p1.z) - (dir.z ? 0 : hw), Math.max(p0.x, p1.x) + (dir.x ? 0 : hw), y + 0.07, Math.max(p0.z, p1.z) + (dir.z ? 0 : hw));
    };
    const cuts = s.holes.map((o) => [o.c - o.w / 2, o.c + o.w / 2]).sort((p, q) => p[0] - q[0]);
    let at = -WALL_T / 2;
    for (const [c0, c1] of cuts) { if (c0 > at) cap(at, c0, WALL_H); at = Math.max(at, c1); }
    if (at < L + WALL_T / 2) cap(at, L + WALL_T / 2, WALL_H);
    for (const o of s.holes) if (o.low) cap(o.c - o.w / 2, o.c + o.w / 2, o.y);
  }
  // The gate: two plastered pillars and two steel leaves.
  for (const sx of [-1, 1]) {
    const x = gx + sx * 1.85;
    k.box('cwall', x - 0.25, 0, H - 0.25, x + 0.25, 2.6, H + 0.25);
    k.box('roof', x - 0.3, 2.6, H - 0.3, x + 0.3, 2.68, H + 0.3);
  }
  gates.push({ hinge: new THREE.Vector3(gx - 1.6, 0.02, H), along: new THREE.Vector3(1, 0, 0), w: 1.6, h: 2.1 });
  gates.push({ hinge: new THREE.Vector3(gx + 1.6, 0.02, H), along: new THREE.Vector3(-1, 0, 0), w: 1.6, h: 2.1 });
  // The rubble from each gap, both sides of the wall, and the rebar sticking out of its edges.
  for (const b of breaches) {
    const [ax, az] = b.s.a, [bx, bz] = b.s.b;
    const dir = new THREE.Vector3(bx - ax, 0, bz - az).normalize(), across = new THREE.Vector3(-dir.z, 0, dir.x);
    const at = (along, off) => new THREE.Vector3(ax, 0, az).addScaledVector(dir, along).addScaledVector(across, off);
    for (let i = 0; i < 26; i++) {
      const along = b.c + (rand() - 0.5) * (b.w + 1.4), off = (rand() - 0.5) * 2 * (0.2 + rand() * 1.6);
      const hmax = Math.max(0.08, 0.42 - Math.abs(off) * 0.22 - Math.abs(along - b.c) * 0.08);
      const p = at(along, off), big = rand() < 0.4;
      const sy = Math.min(hmax, big ? 0.2 : 0.1 + rand() * 0.2);
      if (big) k.rock('blocks', p.x, sy / 2 + Math.max(0, hmax - sy) * rand(), p.z, 0.4, 0.2, 0.2, rand() * 6.28, (rand() - 0.5) * 0.5);
      else k.rock('rubble', p.x, sy / 2, p.z, 0.3 + rand() * 0.5, sy, 0.3 + rand() * 0.4, rand() * 6.28, (rand() - 0.5) * 0.3);
    }
    for (const [along, y] of b.edges) {
      for (let i = 0; i < 2; i++) {
        const p = at(along, (rand() - 0.5) * 0.2).setY(y + 0.2 + rand() * Math.max(0.2, WALL_H - y - 0.4));
        const q = p.clone().addScaledVector(dir, (along < b.c ? 1 : -1) * (0.2 + rand() * 0.35)).add(new THREE.Vector3((rand() - 0.5) * 0.3, (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.3));
        if (p.y < WALL_H - 0.05) k.rod('rebar', p, q, 0.008, 4);
      }
    }
  }
  // The yard floor: packed dirt.
  let g = new THREE.PlaneGeometry(L - WALL_T, L - WALL_T);
  if (g.index) g = g.toNonIndexed();
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (L / 4), uv.getY(i) * (L / 4));
  g.translate(0, 0.004, 0);
  k.add('dirt', g);

  // The house at the back, its front to the gate.
  const hk = new Kit(rand);
  hk.wallCat = rand() < 0.35 ? 'plaster2' : 'plaster';
  const info = HOUSES[houseKind](hk);
  const hx = Math.round((rand() - 0.5) * 4 * 2) / 2 + (houseKind === 'singleStairs' ? 0.8 : 0);
  const hz = -H + 2.3 + (houseKind === 'double' ? 4.5 : 3.75);
  const house = { kit: hk, x: hx, z: hz, size: info.size };
  // What is in the yard (kept off the house, the way from the gate to the door, and the walls).
  const taken = [[hx - info.size[0] / 2 - 1.2, hz - info.size[2] / 2 - 1.2, hx + info.size[0] / 2 + 1.2, hz + info.size[2] / 2 + 1.5]];
  if (houseKind === 'single') taken.push([hx + 5, hz - 2, hx + 7, hz + 1.5]); // the ladder
  const door = new THREE.Vector2(hx + info.door[0], hz + info.door[1]), gate = new THREE.Vector2(gx, H);
  const onPath = (x, z, r) => {
    const t = THREE.MathUtils.clamp(((x - door.x) * (gate.x - door.x) + (z - door.y) * (gate.y - door.y)) / door.distanceToSquared(gate), 0, 1);
    return Math.hypot(x - (door.x + (gate.x - door.x) * t), z - (door.y + (gate.y - door.y) * t)) < r + 1.8;
  };
  const nearGap = (x, z, r) => breaches.some((b) => {
    const [ax, az] = b.s.a, [bx, bz] = b.s.b, d = new THREE.Vector2(bx - ax, bz - az).normalize();
    return Math.hypot(x - (ax + d.x * b.c), z - (az + d.y * b.c)) < r + b.w / 2 + 2.5;
  });
  const put = (make, x, z, yaw) => {
    const sub = new Kit(rand), info2 = make(sub, rand);
    const r = Math.hypot(info2.half[0], info2.half[1]);
    if (Math.abs(x) > H - 0.6 - r || Math.abs(z) > H - 0.6 - r) return false;
    if (taken.some(([x0, z0, x1, z1]) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1)) return false;
    if (onPath(x, z, r) || nearGap(x, z, r) || Math.hypot(x - gx, z - H) < r + 3.5) return false;
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    for (const [cat, list] of Object.entries(sub.parts)) for (const q of list) k.add(cat, q.applyMatrix4(m));
    taken.push([x - r, z - r, x + r, z + r]);
    return true;
  };
  const tryPut = (make, n = 30, yaw) => {
    for (let i = 0; i < n; i++) if (put(make, (rand() * 2 - 1) * (H - 1.5), (rand() * 2 - 1) * (H - 1.5), yaw ?? rand() * 6.28)) return true;
    return false;
  };
  if (rand() < 0.55) tryPut(car, 40, (rand() < 0.5 ? 0 : Math.PI) + (rand() - 0.5) * 0.4);
  if (rand() < 0.45) tryPut(well);
  tryPut(washing, 30, Math.floor(rand() * 2) * Math.PI / 2);
  if (rand() < 0.7) tryPut(firewood);
  if (rand() < 0.7) tryPut(garden, 30, Math.floor(rand() * 2) * Math.PI / 2);
  tryPut(drums);
  if (rand() < 0.5) tryPut(cart);
  if (rand() < 0.5) tryPut(shed, 30, Math.floor(rand() * 4) * Math.PI / 2);
  for (let i = 0, n = 1 + Math.floor(rand() * 2); i < n; i++) tryPut(rand() < 0.65 ? olive : palm);
  return { kit: k, gates, house, gateX: gx, gaps: breaches.map((b) => { const [ax, az] = b.s.a, [bx, bz] = b.s.b, d = new THREE.Vector3(bx - ax, 0, bz - az).normalize(); return { at: new THREE.Vector3(ax, 0, az).addScaledVector(d, b.c), across: new THREE.Vector3(-d.z, 0, d.x) }; }) };
}

// The streets and the square, and the poles along them.
function square(rand) {
  const k = new Kit(rand);
  place(k, well, rand, 6, -7);
  for (const [x, z, yaw] of [[-16, -9, Math.PI / 2], [-16, -2.5, Math.PI / 2], [-16, 4, Math.PI / 2], [16, 10, -Math.PI / 2]]) place(k, stall, rand, x, z, yaw);
  for (const [x, z] of [[-9, 15], [12, -15], [17, 3], [-18, -18], [9, 16]]) place(k, olive, rand, x, z, rand() * 6.28);
  for (const [x, z] of [[4, 18], [-5, -17], [18, -8], [-19, 16]]) place(k, palm, rand, x, z, rand() * 6.28);
  for (const [x, z, yaw] of [[11, 11, 0.6], [18.5, 32, Math.PI / 2 + 0.08], [-33, -18.2, 0.1], [-60, 1.5, 0.05]]) place(k, car, rand, x, z, yaw);
  place(k, cart, rand, -11, 9, 0.4);
  place(k, drums, rand, 14, -18, 0);
  place(k, firewood, rand, -12, -17, 1.2);
  // Concrete poles at the corners of the square and along every street, and the wires between them.
  const poles = [], wires = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const corner = new THREE.Vector3(sx * 21.5, 0, sz * 21.5);
    poles.push(corner);
    for (const along of ['x', 'z']) {
      let prev = corner;
      for (const d of [31, 40.5, 50]) {
        const p = along === 'x' ? new THREE.Vector3(sx * d, 0, sz * 21.5) : new THREE.Vector3(sx * 21.5, 0, sz * d);
        poles.push(p);
        wires.push([prev, p]);
        prev = p;
      }
    }
  }
  for (const s of [-1, 1]) { // out to the two outlying compounds
    let prev = new THREE.Vector3(s * 50, 0, 21.5);
    for (const p of [new THREE.Vector3(s * 52, 0, 4.5), new THREE.Vector3(s * 58.5, 0, 4.5)]) { poles.push(p); wires.push([prev, p]); prev = p; }
  }
  for (const p of poles) {
    k.cyl('pole', p.x, p.z, 0, 7.4, 0.14, 8, 0.09);
    k.box('planks', p.x - 0.6, 6.9, p.z - 0.05, p.x + 0.6, 7.0, p.z + 0.05);
  }
  // The wires: two on each span, sagging.
  const pts = [];
  for (const [a, b] of wires) for (const off of [-0.5, 0.5]) {
    const w = new THREE.Vector3(off, 0, 0); // from the ends of the crossbars (which run along x)
    for (let i = 0; i < 10; i++) for (const t of [i / 10, (i + 1) / 10]) {
      const q = a.clone().lerp(b, t).add(w);
      q.y = 6.98 - Math.sin(t * Math.PI) * 0.6;
      pts.push(q);
    }
  }
  return { kit: k, wires: new THREE.BufferGeometry().setFromPoints(pts) };
}

// The ground of the streets and the square: gravel road, over the grass.
function roads() {
  const parts = [];
  const quad = (x0, z0, x1, z1) => {
    let g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    if (g.index) g = g.toNonIndexed();
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0.002, (z0 + z1) / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3.5, p.getZ(i) / 3.5);
    parts.push(g);
  };
  const E = P + HALF + 4; // past the outer compounds
  quad(-E, -E, E, E);
  quad(E, -6, 2 * P - HALF + 0.5, 6);
  quad(-2 * P + HALF - 0.5, -6, -E, 6);
  return parts;
}

// ---- the world ---------------------------------------------------------------------------------
export class Village {
  constructor(scene, { hd = true } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'village';
    scene.add(this.group);
    const mats = materials(hd);
    const rand = rng(SEED);
    this.doors = new Doors();
    this.ladders = []; // { foot (at the wall), dir (into the wall), y0, top (floor), over (parapet) }
    this.footprints = []; // { x, z, r } of every house
    this.compounds = [];
    const lists = {}, solid = [], thin = [];
    // Moves a kit's pieces into the world by matrix m (with their tints) and onto the lists.
    const collect = (kit, m, tints = {}) => {
      for (const [cat, list] of Object.entries(kit.parts)) {
        for (const g of list) {
          for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          g.applyMatrix4(m);
          const c = new THREE.Color(g.userData.tint ?? tints[cat] ?? TINT[cat] ?? 0xffffff);
          const col = new Float32Array(g.attributes.position.count * 3);
          for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          (lists[MAT_OF[cat] ?? cat] ??= []).push(g);
          if (DECO.has(cat)) continue;
          const pos = new THREE.BufferGeometry();
          pos.setAttribute('position', g.attributes.position);
          solid.push(pos);
          if (THIN.has(cat)) thin.push(pos);
        }
      }
    };
    // The leaves of doors and gates hang on a holder at the house or compound.
    const doorMat = mats.wood.clone();
    doorMat.vertexColors = false;
    doorMat.color.set(0x8a6a50);
    const woodMats = { door: doorMat, handle: new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.35, metalness: 0.8 }) };
    const ladderKit = (l) => { // a steel ladder against a wall
      const lk = new Kit(rand), [dx, dz] = DIRS[l.dir], px = dz, pz = dx;
      const top = l.y1 + l.over + 1.0, bx = l.x - dx * 0.07, bz = l.z - dz * 0.07;
      for (const s of [-0.225, 0.225]) lk.box('ladderm', bx + px * s - 0.025, l.y0, bz + pz * s - 0.025, bx + px * s + 0.025, top, bz + pz * s + 0.025);
      for (let y = l.y0 + RUNG; y < top - 0.05; y += RUNG) lk.rod('ladderm', new THREE.Vector3(bx - px * 0.225, y, bz - pz * 0.225), new THREE.Vector3(bx + px * 0.225, y, bz + pz * 0.225), 0.016);
      return lk;
    };
    PLAN.forEach(([cx, cz, kind, houseTint, wallTint], i) => {
      const c = compound(rng(SEED * 31 + i * 7), kind);
      // The gate faces the street towards the middle (corner compounds: either street).
      let gdx, gdz;
      if (Math.abs(cx) === Math.abs(cz)) [gdx, gdz] = rand() < 0.5 ? [-Math.sign(cx), 0] : [0, -Math.sign(cz)];
      else if (Math.abs(cx) > Math.abs(cz)) [gdx, gdz] = [-Math.sign(cx), 0];
      else [gdx, gdz] = [0, -Math.sign(cz)];
      const yaw = Math.atan2(gdx, gdz);
      const holder = new THREE.Group();
      holder.position.set(cx, 0, cz);
      holder.rotation.y = yaw;
      holder.name = `compound_${i + 1}`;
      this.group.add(holder);
      holder.updateMatrixWorld(true);
      const outside = new THREE.Vector3(c.gateX, 0, HALF + 4).applyMatrix4(holder.matrixWorld);
      collect(c.kit, holder.matrixWorld, { cwall: wallTint, shut: houseTint });
      // The gate leaves: open, half open, or one shut.
      const gateMat = mats.metal.clone();
      gateMat.color.set([0x3f6a5a, 0x2f4f7a, 0x7a3a2f, 0x55585a][i % 4]);
      gateMat.vertexColors = false;
      const how = [[0.95, 0.9], [1, 0], [0.4, 0.95], [0.85, 0.3]][Math.floor(rand() * 4)];
      c.gates.forEach((d, j) => {
        const leaf = this.doors.add(holder, d, { door: gateMat, handle: woodMats.handle });
        leaf.gate = true;
        this.doors.preset(leaf, outside, how[j]);
      });
      // The house.
      const h = c.house, hh = new THREE.Group();
      hh.position.set(h.x, 0, h.z);
      hh.name = `${kind}_${i + 1}`;
      holder.add(hh);
      hh.updateMatrixWorld(true);
      const shutters = [0x3f6a5a, 0x2f5f8a, 0x6a4a32, 0x8a8a7a][i % 4];
      collect(h.kit, hh.matrixWorld, { plaster: houseTint, plaster2: 0xffffff, shut: shutters, cloth: [0x6a5a4a, 0x4a5a6a, 0x7a4a3a][i % 3], rug: [0x8a2f2a, 0x2f3f6a, 0x6a4a2a][i % 3], linen: 0xd8d0c0, tank: 0x8a8f94 });
      for (const d of h.kit.doors) this.doors.add(hh, d, woodMats);
      for (const l of h.kit.ladders) {
        collect(ladderKit(l), hh.matrixWorld);
        const [dx, dz] = DIRS[l.dir];
        const foot = new THREE.Vector3(l.x, l.y0, l.z).applyMatrix4(hh.matrixWorld);
        const dir = new THREE.Vector3(dx, 0, dz).transformDirection(hh.matrixWorld).setY(0).normalize();
        this.ladders.push({ foot, dir, y0: l.y0, top: l.y1, over: l.over });
      }
      const w = new THREE.Vector3(0, 0, 0).applyMatrix4(hh.matrixWorld);
      this.footprints.push({ x: w.x, z: w.z, r: Math.hypot(h.size[0], h.size[2]) / 2 });
      // The gaps in the walls (where, and across them), in the world.
      const gaps = c.gaps.map((q) => ({ at: q.at.applyMatrix4(holder.matrixWorld), across: q.across.transformDirection(holder.matrixWorld) }));
      this.compounds.push({ x: cx, z: cz, half: HALF, gaps });
    });
    const sq = square(rand);
    collect(sq.kit, new THREE.Matrix4(), {});
    for (const g of roads()) collect({ parts: { road: [g] } }, new THREE.Matrix4(), { road: 0xc9c0b4 });
    // One mesh per material.
    for (const [key, list] of Object.entries(lists)) {
      const g = mergeGeometries(list);
      if (!g) { console.warn('village: could not merge', key); continue; }
      const mesh = new THREE.Mesh(g, mats[key]);
      mesh.name = key;
      mesh.receiveShadow = true;
      mesh.castShadow = !['road', 'dirt'].includes(key);
      this.group.add(mesh);
    }
    // Wires.
    this.group.add(new THREE.LineSegments(sq.wires, new THREE.LineBasicMaterial({ color: 0x222222 })));
    this.group.updateMatrixWorld(true);

    const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    // Sandbags, drums and crates for cover: by the houses and out in the streets, clear of the
    // walls, ladders, doors and the start.
    const houseBvh = new MeshBVH(merge(solid));
    const taken = [];
    const free = (box, x, z) => {
      if (Math.hypot(x, z) < 8 || houseBvh.intersectsBox(box, new THREE.Matrix4())) return false;
      if (this.ladders.some((l) => Math.hypot(l.foot.x - x, l.foot.z - z) < 2.5)) return false;
      if (this.doors.list.some((d) => Math.hypot(d.hinge.x - x, d.hinge.z - z) < 3.5)) return false;
      if (taken.some((b) => b.intersectsBox(box))) return false;
      taken.push(box);
      return true;
    };
    const clutter = placeClutter(rng(SEED + 1), this.footprints, P + HALF, free);
    const cmats = clutterMaterials(mats.planks);
    for (const [kind, g] of Object.entries(clutter)) {
      if (kind === 'crate') { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      const m = new THREE.Mesh(g, cmats[kind]);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      const c = new THREE.BufferGeometry();
      c.setAttribute('position', g.attributes.position);
      solid.push(c);
    }
    // One collision mesh for everything.
    this.geometry = merge(solid);
    this.geometry.computeBoundingBox();
    this.bvh = new MeshBVH(this.geometry);
    this.thinBvh = thin.length ? new MeshBVH(merge(thin)) : null;
  }

  // What the ground is like at (x, z) where there's no floor: 'rubble' (gravel) in the streets,
  // 'grass' (soft earth) in the yards and out on the field.
  surfaceAt(x, z) {
    for (const c of this.compounds) if (Math.abs(x - c.x) < c.half && Math.abs(z - c.z) < c.half) return 'grass';
    const E = P + HALF + 4;
    if (Math.abs(x) < E && Math.abs(z) < E) return 'rubble';
    if (Math.abs(z) < 6 && Math.abs(x) < 2 * P) return 'rubble';
    return 'grass';
  }

  // The first wall or floor along a ray (dir normalised), within `far` metres:
  // { point, normal, distance, thin } (normal facing the ray), or null. `thin`: a bullet goes
  // through (a door, a gate, an inside wall, a yard wall).
  raycast(origin, dir, far = Infinity) {
    _ray.set(origin, dir);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
    const door = this.doors.list.length ? this.doors.raycast(origin, dir, hit ? hit.distance : far) : null;
    if (door) return { ...door, thin: true, metal: !!door.door.gate };
    if (!hit) return null;
    const normal = hit.face.normal.clone();
    if (normal.dot(dir) > 0) normal.negate();
    const thin = !!this.thinBvh?.raycastFirst(_ray, THREE.DoubleSide, Math.max(0, hit.distance - 0.02), hit.distance + 0.02);
    return { point: hit.point.clone(), normal, distance: hit.distance, thin };
  }

  // The top of the highest floor (or the field, 0) under (x, z) that is no higher than `top`.
  groundAt(x, z, top) {
    const hit = this.raycast(_v.set(x, top, z), DOWN, top + 1);
    return hit ? Math.max(0, hit.point.y) : 0;
  }

  // The lowest ceiling over (x, z) above `from`, or Infinity.
  ceilingAt(x, z, from) {
    const hit = this.raycast(_v.set(x, from, z), UP, 50);
    return hit ? hit.point.y : Infinity;
  }

  // Pushes an upright body (feet at `pos`, a vertical capsule of `radius`, standing `height` tall,
  // its lowest STEP_UP left out so it walks up steps) out of walls, sideways only. Floors and
  // ceilings (faces within 45° of flat) don't push. Doors push too (and with `opener`, walking
  // into a shut one opens it). Returns true if it touched a wall.
  pushOut(pos, radius, height, opener = false) {
    let touched = this.doors.pushOut(pos, radius, height, opener);
    for (let pass = 0; pass < 3; pass++) {
      _seg.start.set(pos.x, pos.y + STEP_UP + radius, pos.z);
      _seg.end.set(pos.x, pos.y + Math.max(STEP_UP + radius, height - radius), pos.z);
      _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end).expandByScalar(radius);
      let moved = false;
      this.bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(_box),
        intersectsTriangle: (tri) => {
          tri.getNormal(_n);
          if (Math.abs(_n.y) > 0.7) return false;
          tri.closestPointToSegment(_seg, _tp, _cp);
          const d = _tp.distanceTo(_cp);
          if (d >= radius) return false;
          _v.subVectors(_cp, _tp).setY(0);
          if (_v.lengthSq() < 1e-10) _v.set(_n.x, 0, _n.z);
          if (_v.lengthSq() < 1e-10) return false;
          _v.normalize().multiplyScalar(radius - d + 1e-4);
          pos.x += _v.x; pos.z += _v.z;
          _seg.start.x += _v.x; _seg.start.z += _v.z; _seg.end.x += _v.x; _seg.end.z += _v.z;
          moved = touched = true;
          return false;
        },
      });
      if (!moved) break;
    }
    if (touched) this.doors.pushOut(pos, radius, height, false); // the wall may have pushed it into a leaf
    return touched;
  }

  // Is the line from a to b clear of walls?
  clear(a, b) {
    _v.subVectors(b, a);
    const len = _v.length();
    if (len < 1e-6) return true;
    return !this.raycast(a, _v.divideScalar(len).clone(), len);
  }
}
