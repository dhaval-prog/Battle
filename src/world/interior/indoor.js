// The kit buildings' insides brought to life (main.js, once the town's kit buildings are made):
//  - Every loose thing the rooms hold (world/interior/dress.js), one instanced mesh per kind, moved by the indoor
//    physics (world/interior/physics.js): shot, it jumps and spins away; a grenade throws the room about; walked
//    into, it's shoved; glass and china shatter into shards (a bottle leaves a spreading puddle), a sack spills its
//    rice, a book's pages flutter, a chair splits into its seat, back and legs. Each thing knocks and scrapes as
//    what it's made of (fx/audio.js prop_*), louder the harder it lands.
//  - The furniture that breaks (world/townBreak.js 'furniture': tables, overturned tables, crates, boxes, shelving,
//    the store room's locked door): its pieces (breakFurniture) fall as planks and boards, what stood on it falls.
//  - The ceiling lamps: each on its cord, swinging when shot or blasted, its warm (or, in a kitchen or workshop,
//    cold) glow and the pool of light it throws on the floor or table under it swinging with it; one in each
//    building flickers. One real light follows the lamp nearest the camera (not on phones).
//  - A ceiling fan turning in each main room (it wobbles after a blast).
//  - The partitions' doors swing open away from whoever comes through and fall shut again; a kitchen's doorway is
//    hung with plastic strips that part round you and sway after.
//  - Room sound: a fridge's hum, a tap dripping by the kitchen counter, the wall clock ticking (until it's shot down).
// All seen only (nothing here collides: the furniture's collision is world/town.js's hidden boxes). Offline and
// online alike, each player's own (the furniture breaking is the server's, through world/townBreak.js).
//   createIndoor({ scene, town, kits, layouts, ground, sound, effects, lite }) -> { update(dt, camera, soldiers),
//     shot(from, dir, maxT), blast(at, power), knock(at, r), breakFurniture(f, from), settleFurniture(f),
//     floorKind(p), reset(), physics, group }
import * as THREE from 'three';
import { Builder } from '../street/build.js';
import { structMaterials } from '../structures/mats.js';
import { Pieces } from '../forestBreak.js';
import { createPropPhysics } from './physics.js';
import { dressKit, PROP_TYPES } from './dress.js';
import { propBox } from '../kit/metrics.js';

export const INDOOR = {
  show: 30, // (m: things further from the camera aren't drawn)
  planks: 140, shards: 160, puddles: 14,
  lamp: { g: 9.8, damp: 0.6, kickShot: 2.2, kickBlast: 3.5, reach: 7, pool: 1.35, warm: [1.0, 0.78, 0.48], cold: [0.82, 0.92, 1.0] },
  light: { intensity: 2.2, distance: 7, decay: 1.6, near: 9 },
  fan: { speed: 3.2, r: 0.62 },
  door: { near: 1.25, open: 1.55, speed: 5, close: 1.2 },
  strips: { n: 7, k: 18, damp: 2.2 },
  tones: { near: 7, fridge: 1.6, clock: 1.0, drip: [1.4, 3.6] },
  spray: { reach: 0.7, time: 5, rate: 150, puddle: 0.7 }, // (a sink's pipe shot: m from the sink it counts, s it sprays, drops a second, the puddle's size)
  stuffing: { bits: 16 }, // (tufts out of a booth's padding a hit)
};

const _hp = new THREE.Vector3(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const rand = (a, b) => a + Math.random() * (b - a);

// Each kind's model, about its middle, in grey and white (its instance colour tints it).
function typeGeo(type) {
  const B = new Builder(), [hx, hy, hz] = PROP_TYPES[type].half, w = (v) => B.colour(v, v, v);
  switch (type) {
    case 'cup': w(1); B.cyl(0, 0, hx, -hy, hy, 10); w(0.9); B.box(hx - 0.005, -hy * 0.5, -0.008, hx + 0.03, hy * 0.6, 0.008); break;
    case 'plate': w(1); B.cyl(0, 0, hx, -hy, hy, 14); w(0.85); B.cyl(0, 0, hx * 0.6, hy, hy + 0.002, 14); break;
    case 'bowl': w(1); B.cyl(0, 0, hx * 0.65, -hy, -hy * 0.3, 10); B.cyl(0, 0, hx, -hy * 0.3, hy, 12); break;
    case 'bottle': w(1); B.cyl(0, 0, hx, -hy, hy * 0.3, 10); B.cyl(0, 0, hx * 0.4, hy * 0.3, hy, 8); B.colour(1.2, 1.2, 1.15); B.cyl(0, 0, hx + 0.002, -hy * 0.5, -hy * 0.05, 10); break;
    case 'sauce': w(1); B.cyl(0, 0, hx, -hy, hy * 0.6, 8); w(0.95); B.cyl(0, 0, hx * 0.55, hy * 0.6, hy, 8); break;
    case 'can': w(1); B.cyl(0, 0, hx, -hy, hy, 10); B.colour(1.25, 1.25, 1.25); B.cyl(0, 0, hx * 0.9, hy, hy + 0.003, 10); B.cyl(0, 0, hx + 0.002, -hy * 0.25, hy * 0.15, 10); break;
    case 'napkin': w(1); B.box(-hx, -hy, -hz, hx, hy * 0.2, hz); B.colour(1.3, 1.3, 1.3); B.box(-hx * 0.8, hy * 0.2, -hz * 0.15, hx * 0.8, hy, hz * 0.15); break;
    case 'book': w(1); B.box(-hx, -hy, -hz, hx, hy, hz); B.colour(1.35, 1.32, 1.2); B.box(-hx + 0.01, -hy + 0.004, -hz + 0.004, hx + 0.002, hy - 0.004, hz - 0.004); break;
    case 'box': w(1); B.box(-hx, -hy, -hz, hx, hy, hz); w(0.7); B.box(-0.03, hy, -hz - 0.002, 0.03, hy + 0.002, hz + 0.002); break;
    case 'pan': w(1); B.cyl(0, 0, hx, -hy, hy, 12); w(0.6); B.box(hx - 0.01, 0, -0.015, hx + 0.17, 0.02, 0.015); break;
    case 'pot': w(1); B.cyl(0, 0, hx, -hy, hy, 12); w(0.5); for (const s of [-1, 1]) B.box(s > 0 ? hx - 0.01 : -hx - 0.04, hy * 0.4, -0.02, s > 0 ? hx + 0.04 : -hx + 0.01, hy * 0.6, 0.02); w(0.8); B.cyl(0, 0, hx * 0.95, hy, hy + 0.01, 12); break;
    case 'sack': w(1); B.box(-hx, -hy, -hz, hx, hy * 0.7, hz); w(0.95); B.box(-hx * 0.7, hy * 0.7, -hz * 0.7, hx * 0.7, hy, hz * 0.7); w(0.6); B.box(-hx * 0.9, hy * 0.1, -hz - 0.002, hx * 0.9, hy * 0.35, -hz); break;
    case 'bucket': w(1); B.cyl(0, 0, hx * 0.8, -hy, -hy * 0.5, 10); B.cyl(0, 0, hx, -hy * 0.5, hy, 12); w(0.5); B.tube([new THREE.Vector3(-hx, hy, 0), new THREE.Vector3(0, hy + 0.12, 0), new THREE.Vector3(hx, hy, 0)], 0.006); break;
    case 'bin': w(1); B.cyl(0, 0, hx, -hy, hy * 0.85, 12); w(0.8); B.cyl(0, 0, hx + 0.01, hy * 0.85, hy, 12); w(0.6); B.box(-0.05, hy, -0.015, 0.05, hy + 0.03, 0.015); break;
    case 'stool': w(1); B.cyl(0, 0, hx, hy - 0.04, hy, 12); w(0.8); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.box(x * hx * 0.6 - 0.017, -hy, z * hz * 0.6 - 0.017, x * hx * 0.6 + 0.017, hy - 0.04, z * hz * 0.6 + 0.017); w(0.75); B.box(-hx * 0.6, -hy + 0.2, -0.012, hx * 0.6, -hy + 0.23, 0.012); break;
    case 'chair': {
      const y0 = -hy, s = 0.42 + y0; w(1); B.box(-0.21, s, -0.21, 0.21, s + 0.045, 0.21); B.box(-0.21, s + 0.045, -0.21, 0.21, hy, -0.17);
      w(0.85); B.box(-0.16, s + 0.2, -0.205, 0.16, s + 0.26, -0.175);
      w(0.7); for (const [x, z] of [[-0.2, -0.2], [0.165, -0.2], [-0.2, 0.165], [0.165, 0.165]]) B.box(x, y0, z, x + 0.035, s, z + 0.035);
      B.box(-0.2, y0 + 0.14, -0.19, 0.2, y0 + 0.16, -0.17); B.box(-0.2, y0 + 0.14, 0.17, 0.2, y0 + 0.16, 0.19); break;
    }
    case 'clock': B.at(new THREE.Matrix4().makeRotationX(Math.PI / 2)); w(0.35); B.cyl(0, 0, hx, -hz, hz, 16); w(1); B.cyl(0, 0, hx * 0.86, -hz - 0.003, hz * 0.5, 16);
      B.at(new THREE.Matrix4()); w(0.1); B.box(-0.006, -0.01, hz + 0.004, 0.006, hx * 0.6, hz + 0.008); B.box(-0.01, -0.006, hz + 0.004, hx * 0.45, 0.006, hz + 0.008); break;
    case 'picture': w(0.35); B.box(-hx, -hy, -hz, hx, hy, hz); w(1); B.box(-hx + 0.04, -hy + 0.04, hz, hx - 0.04, hy - 0.04, hz + 0.004);
      w(0.75); B.box(-hx * 0.5, -hy * 0.3, hz + 0.004, hx * 0.2, hy * 0.35, hz + 0.007); w(1.2); B.box(hx * 0.1, -hy * 0.6, hz + 0.004, hx * 0.8, -hy * 0.1, hz + 0.007); break;
    case 'plank': default: w(1); B.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5);
  }
  return B.geometry();
}

// A soft round pool of light (the lamps' on the floor).
function poolTex() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createIndoor({ scene, town, kits, layouts, ground, sound = () => {}, effects = null, lite = false }) {
  const I = INDOOR, group = new THREE.Group(); group.name = 'indoor';
  scene.add(group);
  const SM = structMaterials();
  // ---- the buildings: their rooms' floors (for footsteps), their walls for the physics ----
  const walls = [], houses = [];
  const lootOf = (L) => { const sx = (L.stairStrip?.[0] ?? 0) < 0 ? -1 : 1; return [[-sx * (L.hx - L.wall - 1.2), L.hz - L.wall - 1.2]]; }; // (the loot spot: world/town.js; kept clear)
  const dressed = kits.map((k) => {
    const L = layouts[k.name], out = k.out, W = (b) => [k.x + b[0], k.y + b[1], k.z + b[2], k.x + b[3], k.y + b[4], k.z + b[5]];
    for (const b of out.collide) walls.push({ box: W(b) });
    for (const [i, f] of (out.furn ?? []).entries()) walls.push({ box: W(f.box), key: `${k.name}_${i}` });
    // the outside walls (less their doorways) and each storey's ceiling
    const hx = L.hx, hz = L.hz, T = L.wall, top = L.roof;
    const doorsU = (out.openings ?? []).filter((o) => o.h > 2);
    for (const [f, ns, c] of [['n', true, -hz], ['s', true, hz], ['w', false, -hx], ['e', false, hx]]) {
      const holes = doorsU.filter((o) => (ns ? Math.abs(o.c.z - (c - Math.sign(c) * T)) < 0.05 : Math.abs(o.c.x - (c - Math.sign(c) * T)) < 0.05)).map((o) => [(ns ? o.c.x : o.c.z) - o.w / 2, (ns ? o.c.x : o.c.z) + o.w / 2, o.c.y - o.h / 2, o.c.y + o.h / 2]).sort((a, b) => a[0] - b[0]);
      let u = ns ? -hx : -hz; const end = -u, lo = Math.min(c, c - Math.sign(c) * T) - 0.05, hi = Math.max(c, c - Math.sign(c) * T) + 0.05;
      const put = (u0, u1, y0, y1) => walls.push({ box: W(ns ? [u0, y0, lo, u1, y1, hi] : [lo, y0, u0, hi, y1, u1]) });
      for (const [a, b, y0, y1] of holes) { if (a > u) put(u, a, 0, top); put(a, b, y1, top); if (y0 > 0.2) put(a, b, 0, y0); u = Math.max(u, b); }
      if (u < end) put(u, end, 0, top);
    }
    for (const fl of out.floors) walls.push({ box: W([-hx, fl.ceil, -hz, hx, fl.ceil + 0.3, hz]) });
    houses.push({ k, L, box: [k.x - hx, k.z - hz, k.x + hx, k.z + hz] });
    return dressKit(k, L, { loot: lootOf(L) });
  });

  // ---- the loose things and their physics ----
  const meshes = new Map(), slots = new Map(); // type -> InstancedMesh; type -> bodies drawn in it
  const shards = new Pieces(group, new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.1 }), I.shards);
  shards.mesh.name = 'indoor_shards'; shards.mesh.castShadow = false;
  const grains = new Pieces(group, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 1 }), I.shards);
  grains.mesh.name = 'indoor_grains'; grains.mesh.castShadow = false;
  const paper = new Pieces(group, new THREE.PlaneGeometry(1, 1.3), new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), 60, { leaf: true });
  paper.mesh.name = 'indoor_paper';
  // puddles: dark glossy discs that spread where a bottle broke
  const puddleMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), I.puddles);
  puddleMesh.name = 'indoor_puddles'; puddleMesh.count = 0; puddleMesh.frustumCulled = false; group.add(puddleMesh);
  const puddles = [];
  const puddle = (at, size, colour) => {
    const g = ground(at.x, at.z, at.y + 0.3);
    if (puddles.length >= I.puddles) puddles.shift();
    puddles.push({ x: at.x, y: g + 0.004, z: at.z, r: 0.02, R: size, t: 0, c: colour });
  };
  const hitSound = (b, speed) => sound('prop_' + b.mat, b.pos, Math.min(1, 0.15 + speed / 6) * (b.mass > 2 ? 0.9 : 0.6));
  const physics = createPropPhysics({
    ground, walls, lite,
    onHit: hitSound,
    onBreak: (b, why) => broke(b, why),
    onRelease: (b) => sound('prop_' + b.mat, b.pos, 0.4),
    onSettle: (b) => { if (b.id >= 0) settled.set(b.id, b); }, // (online: what this player moved, at rest, for the others: takeSettled)
  });
  const settled = new Map();
  for (const d of dressed) for (const s of d.items) physics.add({ ...s, data: { ...s.data } });
  const PLANK_MAX = I.planks;
  for (const type of Object.keys(PROP_TYPES)) {
    const list = physics.bodies.filter((b) => b.type === type), n = type === 'plank' ? PLANK_MAX : list.length;
    if (!n) continue;
    const mesh = new THREE.InstancedMesh(typeGeo(type), SM.plain, n);
    mesh.name = 'indoor_' + type; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
    mesh.castShadow = type === 'chair' || type === 'bin' || type === 'stool'; mesh.receiveShadow = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, ZERO);
    group.add(mesh); meshes.set(type, mesh); slots.set(type, type === 'plank' ? new Array(PLANK_MAX).fill(null) : list);
    list.forEach((b, i) => { b.slot = i; if (b.colour) mesh.setColorAt(i, _c.setRGB(...b.colour)); });
    mesh.instanceColor.needsUpdate = true;
  }
  // a plank: a temporary body in the plank mesh (the oldest goes when it's full)
  let plankNext = 0;
  function plank(pos, half, colour, v, w, mat = 'wood', q = null) {
    const S = slots.get('plank'), mesh = meshes.get('plank');
    const i = plankNext; plankNext = (plankNext + 1) % PLANK_MAX;
    if (S[i]) drop(S[i]);
    const vol = 8 * half[0] * half[1] * half[2];
    const b = physics.add({ type: 'plank', half, mass: Math.max(0.3, vol * 600), mat, pos: [pos.x, pos.y, pos.z], q: q ?? new THREE.Quaternion(), v: v ?? new THREE.Vector3(), w: w ?? new THREE.Vector3(), temp: true });
    b.slot = i; b.scale = half; S[i] = b; mesh.setColorAt(i, _c.setRGB(...colour)); mesh.instanceColor.needsUpdate = true;
    return b;
  }
  function drop(b) { b.gone = true; const k = physics.bodies.indexOf(b); if (k >= 0) physics.bodies.splice(k, 1); } // (the oldest piece, its slot wanted)
  const kickV = (from, at, k = 1) => (from ? _v.copy(at).sub(from).setY(0).normalize().multiplyScalar(rand(1, 3) * k).setY(rand(0.5, 2) * k).clone() : new THREE.Vector3(rand(-0.6, 0.6), rand(0, 0.8), rand(-0.6, 0.6)));
  const spin = (k = 6) => new THREE.Vector3(rand(-k, k), rand(-k, k), rand(-k, k));

  // A loose thing broken: glass and china to shards, a bottle's drink spreading, a chair into its pieces.
  function broke(b, why) {
    const at = b.pos, col = b.colour ?? [0.8, 0.8, 0.8];
    if (b.breaks) {
      for (let i = 0; i < 9; i++) shards.add(at, _v.set(rand(-1.5, 1.5), rand(0.5, 2.5), rand(-1.5, 1.5)), rand(0.012, 0.03), _c.setRGB(...col), rand(2, 4));
      sound(b.mat === 'glass' ? 'glassBreak' : 'chinaBreak', at, 0.75);
      if (b.data?.liquid) puddle(at, rand(0.3, 0.5), col);
      return;
    }
    if (b.type === 'chair' || b.type === 'stool') {
      const q = b.q, P = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(at);
      sound('prop_wood', at, 0.9);
      if (b.type === 'chair') {
        plank(P(0, -0.02, 0), [0.21, 0.022, 0.21], col, kickV(null, at), spin(), 'wood', q.clone());
        plank(P(0, 0.22, -0.19), [0.21, 0.2, 0.02], col, kickV(null, at), spin(), 'wood', q.clone());
        for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) plank(P(x, -0.24, z), [0.018, 0.2, 0.018], col.map((v) => v * 0.7), kickV(null, at, 1.3), spin(9), 'wood', q.clone());
      } else {
        plank(P(0, 0.31, 0), [0.17, 0.02, 0.17], col, kickV(null, at), spin(), 'wood', q.clone());
        for (const [x, z] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) plank(P(x, 0, z), [0.017, 0.3, 0.017], col.map((v) => v * 0.8), kickV(null, at, 1.3), spin(9), 'wood', q.clone());
      }
      for (let i = 0; i < 6; i++) shards.add(at, _v.set(rand(-1, 1), rand(0.5, 2), rand(-1, 1)), rand(0.01, 0.025), _c.setRGB(...col), rand(1.5, 3));
    }
  }

  // ---- the furniture that breaks (world/townBreak.js 'furniture') ----
  const furnKey = (f) => `${f.name}_${f.i}`;
  const furnColour = { table: [0.55, 0.37, 0.22], flip: [0.55, 0.37, 0.22], crates: [0.6, 0.45, 0.28], boxes: [0.72, 0.56, 0.38], shelf: [0.55, 0.57, 0.6], door: [0.45, 0.32, 0.22] };
  function breakFurniture(f, from = null, mine = false) {
    physics.cause(mine);
    physics.setWall(furnKey(f), false);
    const [x0, y0, z0, x1, y1, z1] = f.box, o = new THREE.Vector3(f.x, f.y, f.z), c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).add(o);
    const col = furnColour[f.kind] ?? [0.55, 0.4, 0.25], w = (x1 - x0) / 2, h = (y1 - y0) / 2, d = (z1 - z0) / 2;
    const at = (x, y, z) => new THREE.Vector3(x, y, z).add(o);
    const V = (k = 1) => kickV(from, c, k), Wn = (k = 5) => spin(k);
    switch (f.kind) {
      case 'table': {
        const top = plank(at((x0 + x1) / 2, y1 - 0.025, (z0 + z1) / 2), [w, 0.022, d], col, V(0.8), Wn(3));
        top.w.add(new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2)));
        for (const [lx, lz] of [[x0 + 0.08, z0 + 0.08], [x1 - 0.08, z0 + 0.08], [x0 + 0.08, z1 - 0.08], [x1 - 0.08, z1 - 0.08]]) plank(at(lx, (y0 + y1) / 2 - 0.03, lz), [0.025, h - 0.04, 0.025], col.map((v) => v * 0.6), V(1.4), Wn(8));
        break;
      }
      case 'flip': {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.wide ? 0 : Math.PI / 2);
        plank(c, [Math.max(w, d), h, 0.025], col, V(1.2), Wn(3), 'wood', q);
        for (let k = 0; k < 4; k++) plank(c.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.3, 0.3), rand(-0.3, 0.3))), [0.025, 0.025, 0.32], col.map((v) => v * 0.6), V(1.5), Wn(8));
        break;
      }
      case 'crates': for (let k = 0; k < 9; k++) plank(c.clone().add(new THREE.Vector3(rand(-w, w), rand(-h, h), rand(-d, d))), [rand(0.2, 0.32), 0.012, rand(0.05, 0.07)], col.map((v) => v * rand(0.85, 1.1)), V(1.6), Wn(9)); break;
      case 'boxes': for (let k = 0; k < 3; k++) { const b = physics.add({ type: 'plank', half: [rand(0.18, 0.24), rand(0.14, 0.18), rand(0.16, 0.2)], mass: 1.2, mat: 'paper', pos: [c.x + rand(-w, w) * 0.6, c.y + k * 0.15, c.z + rand(-d, d) * 0.6], v: V(1.5), w: Wn(4), temp: true }); adopt(b, col); } break;
      case 'shelf': {
        const wide = x1 - x0 >= z1 - z0, L2 = wide ? w : d, D2 = wide ? d : w;
        for (let k = 0; k < 5; k++) { const y = y0 + 0.12 + k * ((y1 - y0 - 0.15) / 4); plank(at((x0 + x1) / 2, y, (z0 + z1) / 2), wide ? [L2, 0.012, D2] : [D2, 0.012, L2], col, V(0.9 + k * 0.15), Wn(3 + k)); }
        for (const [px, pz] of [[x0 + 0.02, z0 + 0.02], [x1 - 0.02, z0 + 0.02], [x0 + 0.02, z1 - 0.02], [x1 - 0.02, z1 - 0.02]]) plank(at(px, (y0 + y1) / 2, pz), [0.02, h, 0.02], [0.45, 0.47, 0.5], V(0.7), Wn(2), 'metal');
        for (let k = 0; k < 6; k++) { const b = physics.add({ type: 'plank', half: [rand(0.1, 0.14), rand(0.08, 0.14), rand(0.1, 0.16)], mass: 0.8, mat: 'paper', pos: [c.x + rand(-w, w) * 0.8, y0 + 0.3 + rand(0, 2 * h - 0.4), c.z + rand(-d, d) * 0.8], v: V(1.5), w: Wn(5), temp: true }); adopt(b, [0.72, 0.56, 0.38]); }
        break;
      }
      case 'door': {
        const along = x1 - x0 > z1 - z0, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), along ? 0 : Math.PI / 2), L2 = Math.max(w, d);
        for (const s of [-1, 1]) plank(c.clone().add(along ? new THREE.Vector3(s * L2 / 2, 0, 0) : new THREE.Vector3(0, 0, s * L2 / 2)), [L2 / 2 - 0.01, h, 0.025], col, V(2), Wn(3), 'wood', q.clone());
        break;
      }
    }
    for (let k = 0; k < 10; k++) shards.add(c, _v.set(rand(-2, 2), rand(0.5, 2.5), rand(-2, 2)), rand(0.015, 0.04), _c.setRGB(...col), rand(1.5, 3));
    sound(f.kind === 'shelf' ? 'prop_metal' : f.kind === 'boxes' ? 'prop_paper' : 'prop_wood', c, 1);
  }
  function adopt(b, col) { // (a temporary body drawn in the plank mesh)
    const S = slots.get('plank'), mesh = meshes.get('plank'), i = plankNext; plankNext = (plankNext + 1) % PLANK_MAX;
    if (S[i]) drop(S[i]);
    b.slot = i; b.scale = [b.half.x, b.half.y, b.half.z]; S[i] = b; mesh.setColorAt(i, _c.setRGB(...col)); mesh.instanceColor.needsUpdate = true;
  }
  function settleFurniture(f) { physics.cause(false); physics.setWall(furnKey(f), false); }

  // ---- the lamps ----
  const lamps = dressed.flatMap((d) => d.lamps).map((l) => ({ ...l, L: l.ceil - l.pos[1], ax: 0, az: 0, vx: 0, vz: 0, seed: Math.random() * 100, glow: 1, floor: null }));
  const NL = Math.max(1, lamps.length);
  const cordM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 1, 0.012).translate(0, -0.5, 0), new THREE.MeshToonMaterial({ color: 0x222222 }), NL);
  const shadeM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.21, 0.22, 14, 1, true).translate(0, -0.11, 0), new THREE.MeshToonMaterial({ color: 0xe8e0cc, side: THREE.DoubleSide }), NL);
  const glowM = new THREE.InstancedMesh(new THREE.CircleGeometry(0.17, 16).rotateX(Math.PI / 2).translate(0, -0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), NL);
  const pt = poolTex();
  const poolM = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pt, color: 0xffffff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), NL);
  for (const [m, n] of [[cordM, 'cords'], [shadeM, 'shades'], [glowM, 'glow'], [poolM, 'pools']]) { m.name = 'indoor_lamp_' + n; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  glowM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NL * 3).fill(1), 3);
  poolM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NL * 3).fill(1), 3);
  cordM.count = shadeM.count = glowM.count = poolM.count = lamps.length;
  const light = lite ? null : new THREE.PointLight(0xffd9a0, 0, I.light.distance, I.light.decay);
  if (light) { light.name = 'indoor_lamp_light'; group.add(light); }
  const shadePos = (l, out) => out.set(l.pos[0] + Math.sin(l.az) * l.L, l.ceil - Math.cos(l.ax) * Math.cos(l.az) * l.L, l.pos[2] + Math.sin(l.ax) * l.L); // (the shade at the cord's end, swung ax about x, az about z)
  function drawLamps(t, cam) {
    let best = null, bd = I.light.near;
    lamps.forEach((l, i) => {
      _q.setFromEuler(_e.set(-l.ax, 0, l.az));
      _m.compose(_p.set(l.pos[0], l.ceil, l.pos[2]), _q, _s.set(1, l.L, 1)); cordM.setMatrixAt(i, _m);
      shadePos(l, _p); _m.compose(_p, _q, _s.set(1, 1, 1)); shadeM.setMatrixAt(i, _m); glowM.setMatrixAt(i, _m);
      // flicker: now and then dimming, a short blackout
      let k = 1;
      if (l.flicker) { const n = Math.sin(t * 13 + l.seed) * Math.sin(t * 7.3 + l.seed * 2); k = n > 0.82 ? 0.15 : n > 0.6 ? 0.6 : 1; }
      l.glow = k;
      const C = l.warm ? I.lamp.warm : I.lamp.cold;
      glowM.setColorAt(i, _c.setRGB(C[0] * k * 1.1, C[1] * k * 1.1, C[2] * k * 1.1));
      if (l.floor === null || Math.abs(l.ax) + Math.abs(l.az) > 0.01) l.floor = ground(_p.x, _p.z, _p.y - 0.25);
      const ph = Math.max(0.3, _p.y - l.floor), R = Math.min(1.8, I.lamp.pool * (0.6 + ph * 0.25));
      _m.compose(_v.set(_p.x, l.floor + 0.012, _p.z), _q.identity(), _s.set(R, 1, R)); poolM.setMatrixAt(i, _m);
      const pk = k * Math.min(1, 1.6 / ph);
      poolM.setColorAt(i, _c.setRGB(C[0] * pk, C[1] * pk * 0.95, C[2] * pk * 0.9));
      const d = cam.position.distanceTo(_p); if (d < bd) { bd = d; best = { l, p: _p.clone(), k }; }
    });
    for (const m of [cordM, shadeM, glowM, poolM]) m.instanceMatrix.needsUpdate = true;
    glowM.instanceColor.needsUpdate = true; poolM.instanceColor.needsUpdate = true;
    if (light) {
      if (best && insideAny(cam.position)) { light.position.copy(best.p).y -= 0.3; light.color.setRGB(...(best.l.warm ? I.lamp.warm : I.lamp.cold)); light.intensity = I.light.intensity * best.k; }
      else light.intensity = 0;
    }
  }
  function swingLamps(dt) {
    for (const l of lamps) {
      const w2 = I.lamp.g / Math.max(0.3, l.L);
      l.vx += (-w2 * Math.sin(l.ax) - I.lamp.damp * l.vx) * dt; l.vz += (-w2 * Math.sin(l.az) - I.lamp.damp * l.vz) * dt;
      l.ax = Math.max(-1.2, Math.min(1.2, l.ax + l.vx * dt)); l.az = Math.max(-1.2, Math.min(1.2, l.az + l.vz * dt));
    }
  }
  const kickLamp = (l, dir, k) => { l.vx += dir.z * k; l.vz += dir.x * k; };

  // ---- the fans ----
  const fans = dressed.flatMap((d) => d.fans).map((f) => ({ ...f, a: Math.random() * 6, wob: 0 }));
  const NF = Math.max(1, fans.length);
  const fanBody = (() => { const B = new Builder(); B.colour(0.85, 0.85, 0.82); B.cyl(0, 0, 0.012, 0, 0.32, 6); B.colour(0.75, 0.74, 0.7); B.cyl(0, 0, 0.09, -0.08, 0.02, 12); return B.geometry(); })();
  const fanBlades = (() => { const B = new Builder(); B.colour(0.55, 0.38, 0.24); for (let k = 0; k < 4; k++) { B.at(new THREE.Matrix4().makeRotationY(k * Math.PI / 2)); B.box(0.08, -0.06, -0.06, I.fan.r, -0.048, 0.06); } return B.geometry(); })();
  const fanM = new THREE.InstancedMesh(fanBody, SM.plain, NF), bladeM = new THREE.InstancedMesh(fanBlades, SM.plain, NF);
  for (const [m, n] of [[fanM, 'fans'], [bladeM, 'blades']]) { m.name = 'indoor_' + n; m.frustumCulled = false; m.count = fans.length; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  fans.forEach((f, i) => { _m.makeTranslation(f.pos[0], f.pos[1], f.pos[2]); fanM.setMatrixAt(i, _m); });

  // ---- the doors and the kitchen's strips ----
  const doors = dressed.flatMap((d) => d.doors).map((d) => ({ ...d, a: 0, va: 0, strips: d.kind === 'strips' ? Array.from({ length: I.strips.n }, () => ({ a: 0, v: 0 })) : null }));
  const leaves = doors.filter((d) => d.kind === 'leaf'), stripDoors = doors.filter((d) => d.kind === 'strips');
  const leafM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0), new THREE.MeshToonMaterial({ color: 0x9a6a44 }), Math.max(1, leaves.length));
  const stripM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.004).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0xd8e4e6, transparent: true, opacity: 0.55, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false }), Math.max(1, stripDoors.length * I.strips.n));
  for (const [m, n, c] of [[leafM, 'doors', leaves.length], [stripM, 'strips', stripDoors.length * I.strips.n]]) { m.name = 'indoor_' + n; m.frustumCulled = false; m.count = c; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  const doorMid = (d) => [d.hinge[0] + d.along[0] * d.w / 2, d.hinge[1] + d.along[1] * d.w / 2];
  function moveDoors(dt, soldiers) {
    for (const d of leaves) {
      const [mx, mz] = doorMid(d);
      let want = 0;
      for (const s of soldiers) {
        const dx = s.pos.x - mx, dz = s.pos.z - mz;
        if (Math.hypot(dx, dz) > I.door.near || Math.abs(s.pos.y - d.y) > 1.5) continue;
        const side = dx * d.nrm[0] + dz * d.nrm[1]; // (which side they're on: it swings away from them)
        want = side > 0 ? -I.door.open : I.door.open;
      }
      const k = want ? I.door.speed : I.door.close;
      d.a += (want - d.a) * Math.min(1, k * dt);
    }
    for (const d of stripDoors) {
      d.strips.forEach((st, j) => {
        const u = (j + 0.5) / I.strips.n * d.w, sx = d.hinge[0] + d.along[0] * u, sz = d.hinge[1] + d.along[1] * u;
        for (const s of soldiers) {
          const dx = s.pos.x - sx, dz = s.pos.z - sz;
          if (Math.hypot(dx, dz) > 0.45 || Math.abs(s.pos.y - d.y) > 1.5) continue;
          const side = dx * d.nrm[0] + dz * d.nrm[1], vn = s.vel ? s.vel.x * d.nrm[0] + s.vel.z * d.nrm[1] : 0;
          const want = -Math.sign(side || 1) * Math.min(1.3, 0.7 + Math.abs(vn) * 0.15);
          if (Math.abs(want) > Math.abs(st.a)) st.a += (want - st.a) * Math.min(1, 10 * dt);
        }
        st.v += (-I.strips.k * st.a - I.strips.damp * st.v) * dt; st.a += st.v * dt;
      });
    }
  }
  function drawDoors() {
    leaves.forEach((d, i) => {
      const yaw = Math.atan2(-d.along[1], d.along[0]) + d.a;
      _q.setFromAxisAngle(_v.set(0, 1, 0), yaw);
      _m.compose(_p.set(d.hinge[0], d.y, d.hinge[1]), _q, _s.set(d.w - 0.02, d.h - 0.02, 0.04)); leafM.setMatrixAt(i, _m);
    });
    let n = 0;
    for (const d of stripDoors) d.strips.forEach((st, j) => {
      const u = (j + 0.5) / I.strips.n * d.w, yaw = Math.atan2(-d.along[1], d.along[0]);
      _q.setFromEuler(_e.set(0, yaw, 0, 'YXZ')); const tilt = new THREE.Quaternion().setFromAxisAngle(_v.set(1, 0, 0), st.a);
      _q.multiply(tilt);
      _m.compose(_p.set(d.hinge[0] + d.along[0] * u, d.y + d.h, d.hinge[1] + d.along[1] * u), _q, _s.set(d.w / I.strips.n - 0.015, d.h - 0.04, 1)); stripM.setMatrixAt(n++, _m);
    });
    leafM.instanceMatrix.needsUpdate = true; stripM.instanceMatrix.needsUpdate = true;
  }

  // ---- room sound ----
  const tones = dressed.flatMap((d) => d.tones.map((t) => ({ ...t, next: Math.random() * 2 })));
  // (each clock's body: found by where it hangs)
  for (const t of tones) if (t.kind === 'clock') t.bodyRef = physics.bodies.find((b) => b.type === 'clock' && Math.hypot(b.pos.x - t.pos[0], b.pos.z - t.pos[2]) < 0.05);
  function playTones(dt, cam) {
    for (const t of tones) {
      t.next -= dt;
      if (t.next > 0) continue;
      const p = _v.set(...t.pos);
      if (t.kind === 'clock' && t.bodyRef) { if (t.bodyRef.gone || t.bodyRef.hung?.state === 'free') { t.next = 9; continue; } p.copy(t.bodyRef.pos); }
      const d = cam.position.distanceTo(p);
      if (t.kind === 'fridge') t.next = I.tones.fridge; else if (t.kind === 'clock') t.next = I.tones.clock; else t.next = rand(...I.tones.drip);
      if (d > I.tones.near) continue;
      sound(t.kind === 'fridge' ? 'fridgeHum' : t.kind === 'clock' ? 'clockTick' : 'drip', p.clone(), t.kind === 'fridge' ? 0.22 : 0.3);
    }
  }

  // ---- what's drawn of the loose things ----
  let cull = 0;
  const camLast = new THREE.Vector3(1e9, 0, 0);
  function drawBodies(dt, cam, all) {
    const shown = new Map();
    for (const [type, mesh] of meshes) {
      const S = slots.get(type); let any = false, changed = false;
      for (let i = 0; i < S.length; i++) {
        const b = S[i]; if (!b) continue;
        if (!all && !b.dirty) { any ||= b.shown; continue; }
        const near = !b.gone && cam.position.distanceToSquared(b.pos) < I.show * I.show;
        if (near) { _m.compose(b.pos, b.q, b.scale ? _s.set(b.scale[0] * 2, b.scale[1] * 2, b.scale[2] * 2) : _s.set(1, 1, 1)); mesh.setMatrixAt(i, _m); }
        else mesh.setMatrixAt(i, ZERO);
        b.shown = near; b.dirty = false; changed = true; any ||= near;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = any; shown.set(type, any);
    }
    return shown;
  }
  function insideAny(p) { return houses.some((h) => p.x > h.box[0] && p.x < h.box[2] && p.z > h.box[1] && p.z < h.box[3] && p.y < h.k.y + h.L.roof); }
  function floorKind(p) {
    const h = houses.find((q) => p.x > q.box[0] && p.x < q.box[2] && p.z > q.box[1] && p.z < q.box[3] && p.y < q.k.y + q.L.roof - 0.2);
    if (!h) return null;
    const x = p.x - h.k.x, z = p.z - h.k.z, L = h.L, levels = L.levels ?? [0], storeys = L.storeys ?? [L];
    let si = 0; for (let i = 0; i < levels.length; i++) if (p.y - h.k.y >= levels[i] - 0.2) si = i;
    const S = storeys[si] ?? L, r = (S.rooms ?? []).find((q) => x >= q.box[0] && x <= q.box[2] && z >= q.box[1] && z <= q.box[3]) ?? S.rest ?? {};
    return r.floor ?? 'wood';
  }

  let time = 0;
  function update(dt, camera, soldiers = []) {
    time += dt;
    for (const s of soldiers) { physics.cause(s.mine); physics.push(s.pos, s.vel ?? _v.set(0, 0, 0)); }
    sprayTick(dt);
    physics.step(dt);
    swingLamps(dt); moveDoors(dt, soldiers);
    for (const f of fans) { f.wob = Math.max(0, f.wob - dt * 0.4); f.a += I.fan.speed * dt; }
    fans.forEach((f, i) => { _q.setFromEuler(_e.set(Math.sin(time * 9) * f.wob * 0.15, f.a, Math.cos(time * 9) * f.wob * 0.15)); _m.compose(_p.set(f.pos[0], f.pos[1], f.pos[2]), _q, _s.set(1, 1, 1)); bladeM.setMatrixAt(i, _m); });
    bladeM.instanceMatrix.needsUpdate = true;
    cull -= dt; const jumped = camLast.distanceToSquared(camera.position) > 9, all = cull <= 0 || jumped; // (and at once when the camera jumps: respawn, spectating)
    if (all) { cull = 0.3; camLast.copy(camera.position); }
    drawBodies(dt, camera, all);
    drawLamps(time, camera); drawDoors(); playTones(dt, camera);
    const g = (x, z, y) => ground(x, z, y);
    shards.update(dt, g); grains.update(dt, g); paper.update(dt, g);
    puddles.forEach((q, i) => { q.t += dt; q.r += (q.R - q.r) * Math.min(1, dt * 0.9); _m.compose(_p.set(q.x, q.y, q.z), _q.identity(), _s.set(q.r, 1, q.r * 0.85)); puddleMesh.setMatrixAt(i, _m); });
    puddleMesh.count = puddles.length; puddleMesh.instanceMatrix.needsUpdate = true;
  }
  // A bullet (from, unit dir, as far as maxT: a wall): the things it meets jump or break, a lamp swings, strips part.
  function shot(from, dir, maxT, mine = true) {
    physics.cause(mine);
    if (Number.isFinite(maxT) && maxT < 200) hitFixtures(_hp.copy(from).addScaledVector(dir, maxT), dir);
    const h = physics.shot(from, dir, maxT);
    if (h) {
      const b = h.body;
      if (!b.gone) {
        sound('prop_' + b.mat, h.at, 0.7);
        if (b.mat === 'paper') for (let i = 0; i < 4; i++) paper.add(h.at, _v.set(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)), rand(0.04, 0.07), _c.setRGB(0.95, 0.94, 0.9), rand(2, 4));
        if (b.data?.spill) { for (let i = 0; i < 24; i++) grains.add(h.at, _v.set(rand(-0.4, 0.4) + dir.x * 0.6, rand(-0.5, 0.6), rand(-0.4, 0.4) + dir.z * 0.6), rand(0.006, 0.012), _c.setRGB(0.95, 0.93, 0.86), rand(4, 7)); sound('prop_fabric', h.at, 0.5); }
        if (b.mat === 'fabric' || b.type === 'chair') for (let i = 0; i < 3; i++) effects?.smoke?.spawn?.({ pos: h.at.clone(), vel: new THREE.Vector3(rand(-0.3, 0.3), rand(0.1, 0.4), rand(-0.3, 0.3)), size: 0.08, size1: 0.3, life: 0.8, color: [0.9, 0.88, 0.82], alpha: 0.4, drag: 2 });
      }
    }
    for (const l of lamps) {
      shadePos(l, _p); _v.copy(_p).sub(from); const t = _v.dot(dir);
      if (t < 0 || t > maxT) continue;
      if (_v.lengthSq() - t * t < 0.06) { kickLamp(l, dir, I.lamp.kickShot); sound('prop_metal', _p.clone(), 0.5); }
    }
    for (const d of stripDoors) {
      const [mx, mz] = doorMid(d); _v.set(mx - from.x, d.y + 1.2 - from.y, mz - from.z); const t = _v.dot(dir);
      if (t > 0 && t < maxT && _v.lengthSq() - t * t < 1) d.strips.forEach((st) => { st.v += (dir.x * d.nrm[0] + dir.z * d.nrm[1]) * rand(2, 5); });
    }
  }
  function blast(at, power = 1, mine = true) {
    physics.cause(mine);
    physics.blast(at, power);
    for (const B of booths) { const [x0, y0, z0, x1, y1, z1] = B.box; const d = Math.hypot(Math.max(x0 - at.x, 0, at.x - x1), Math.max(y0 - at.y, 0, at.y - y1), Math.max(z0 - at.z, 0, at.z - z1)); if (d < 2.5) stuffing(_hp.set(THREE.MathUtils.clamp(at.x, x0, x1), y1 - 0.3, THREE.MathUtils.clamp(at.z, z0, z1)), _v.set(0, 1, 0), 2.5 - d); }
    for (const S of sinks) if (_v.set(...S.pos).distanceTo(at) < 2.2 && !S.t) startSpray(S);
    for (const l of lamps) { shadePos(l, _p); const d = _p.distanceTo(at); if (d < I.lamp.reach) kickLamp(l, _v.copy(_p).sub(at).normalize(), I.lamp.kickBlast * (1 - d / I.lamp.reach) * power); }
    for (const f of fans) { const d = _v.set(...f.pos).distanceTo(at); if (d < 8) f.wob = Math.max(f.wob, (1 - d / 8) * 2); }
    for (const d of doors) {
      const [mx, mz] = doorMid(d), dist = Math.hypot(mx - at.x, mz - at.z); if (dist > 6) continue;
      const side = (mx - at.x) * d.nrm[0] + (mz - at.z) * d.nrm[1], k = (1 - dist / 6) * power;
      if (d.strips) d.strips.forEach((st) => { st.v += Math.sign(side) * rand(4, 9) * k; }); else d.a = Math.sign(side) * -I.door.open * Math.min(1, k * 2);
    }
  }
  // Someone dropped (a body falling): what's round them knocked about a little.
  function knock(at, r = 0.9, mine = true) {
    physics.cause(mine);
    for (const b of physics.bodies) if (!b.gone && !b.hung && b.pos.distanceTo(at) < r) physics.impulse(b, b.pos, _v.copy(b.pos).sub(at).setY(0.6).normalize().multiplyScalar(Math.min(2, b.mass * 1.5)));
  }
  // ---- the fixtures shot: a kitchen sink's pipe bursting (water spraying out under the counter a few seconds, a
  // puddle spreading), a booth's padding torn (stuffing bursting out in tufts and dust) ----
  const sinks = dressed.flatMap((d) => d.sinks ?? []).map((q) => ({ ...q, t: 0 })), booths = dressed.flatMap((d) => d.booths ?? []);
  const sprays = [];
  function hitFixtures(at, dir) {
    for (const S of sinks) {
      const [x0, y0, z0, x1, y1, z1] = S.box;
      if (at.x < x0 - 0.06 || at.x > x1 + 0.06 || at.z < z0 - 0.06 || at.z > z1 + 0.06 || at.y < y0 || at.y > y1 + 0.3) continue;
      if (Math.hypot(at.x - S.pos[0], at.z - S.pos[2]) < I.spray.reach) { startSpray(S); return; }
    }
    for (const B of booths) {
      const [x0, y0, z0, x1, y1, z1] = B.box;
      if (at.x < x0 - 0.05 || at.x > x1 + 0.05 || at.z < z0 - 0.05 || at.z > z1 + 0.05 || at.y < y0 + 0.3 || at.y > y1 + 0.05) continue;
      stuffing(at, _v.copy(dir).negate(), 1); B.hits++; return;
    }
  }
  function startSpray(S) {
    if (S.t > 0) { S.t = Math.max(S.t, I.spray.time * 0.6); return; }
    S.t = I.spray.time; sprays.push(S);
    sound('spray', new THREE.Vector3(...S.pos), 0.6);
    puddle(new THREE.Vector3(S.pos[0] + S.out[0] * 0.5, S.pos[1], S.pos[2] + S.out[1] * 0.5), I.spray.puddle, [0.55, 0.62, 0.68]);
  }
  function sprayTick(dt) {
    for (let i = sprays.length - 1; i >= 0; i--) {
      const S = sprays[i]; S.t -= dt;
      if (S.t <= 0) { S.t = 0; sprays.splice(i, 1); continue; }
      const k = Math.min(1, S.t / 1.5), n = Math.ceil(I.spray.rate * dt * k); // (the pressure dying away at the end)
      for (let j = 0; j < n; j++) {
        const o = _hp.set(S.pos[0] + S.out[0] * 0.3, S.pos[1] - 0.15, S.pos[2] + S.out[1] * 0.3);
        grains.add(o, _v.set(S.out[0] * rand(1.2, 2.6) * k + rand(-0.4, 0.4), rand(0.4, 1.6) * k, S.out[1] * rand(1.2, 2.6) * k + rand(-0.4, 0.4)), rand(0.01, 0.02), _c.setRGB(0.75, 0.85, 0.95), rand(0.5, 0.9));
      }
      if (Math.random() < dt * 3) effects?.smoke?.spawn?.({ pos: new THREE.Vector3(S.pos[0] + S.out[0] * 0.5, S.pos[1] - 0.1, S.pos[2] + S.out[1] * 0.5), vel: new THREE.Vector3(S.out[0] * 0.4, 0.2, S.out[1] * 0.4), size: 0.1, size1: 0.45, life: 0.8, color: [0.85, 0.9, 0.95], alpha: 0.25, drag: 2 });
    }
  }
  function stuffing(at, n, k = 1) {
    const N = Math.round(I.stuffing.bits * Math.min(2, k));
    for (let i = 0; i < N; i++) paper.add(at, _v.set(n.x * rand(0.3, 1.2) + rand(-0.6, 0.6), rand(0.4, 1.5), n.z * rand(0.3, 1.2) + rand(-0.6, 0.6)), rand(0.04, 0.08), _c.setRGB(0.95, 0.92, 0.82), rand(2.5, 4.5));
    for (let i = 0; i < 2; i++) effects?.smoke?.spawn?.({ pos: at.clone(), vel: new THREE.Vector3(n.x * 0.5 + rand(-0.2, 0.2), rand(0.1, 0.4), n.z * 0.5 + rand(-0.2, 0.2)), size: 0.1, size1: 0.4, life: 0.9, color: [0.92, 0.9, 0.84], alpha: 0.4, drag: 2 });
    sound('prop_fabric', at, 0.6);
  }
  // Online: what this player moved, at rest now ([[id, x, y, z, qx, qy, qz, qw, s], ...], net 'props'), and what
  // another's game says of them.
  function takeSettled() { const out = [...settled.values()].map((b) => physics.packState(b)); settled.clear(); return out; }
  function netProps(list) { for (const e of list ?? []) { if (!Array.isArray(e) || e.length < 9 || !e.every(Number.isFinite)) continue; physics.netState(...e); } }

  function reset() {
    settled.clear(); for (const S of sinks) S.t = 0; sprays.length = 0; for (const B of booths) B.hits = 0;
    physics.reset();
    const S = slots.get('plank'); if (S) S.fill(null);
    plankNext = 0;
    for (const l of lamps) { l.ax = l.az = l.vx = l.vz = 0; l.floor = null; }
    for (const d of doors) { d.a = 0; if (d.strips) for (const st of d.strips) st.a = st.v = 0; }
    puddles.length = 0; shards.list.length = 0; grains.list.length = 0; paper.list.length = 0;
    for (const b of physics.bodies) b.dirty = true;
    cull = 0;
  }
  return { update, shot, blast, knock, breakFurniture, settleFurniture, floorKind, insideAny, reset, takeSettled, netProps, physics, group, lamps, fans, doors, sinks, booths };
}
