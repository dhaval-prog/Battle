// The shipping containers standing about the map: one of four models (public/models/containers/, packed from
// the scans by tools/pack-scans.mjs: a site office with windows and an aerial, a grey container, a blue
// shipping-line one and a small blue one), each fitted to a container's footprint, picked by where it stands (the
// same for everyone: a hash of its place). Closed: solid boxes to take cover behind and climb onto.
//   await loadContainerModels(loader)  once, before any is built (main.js)
//   buildContainer(scene, solids, { x, z, w, l, h, yaw, y })  (x, z required) -> THREE.Box3 (its footprint, for roomFree)
// x, z: the middle of its footprint; w: across (x), l: along (z), before the turn yaw; its doors at the +z end.
// l over CONTAINER.l * 1.5: two containers end to end (the town's long ones). h is not used: each model is as tall
// as its own shape makes it (CONTAINER_MODELS).
// Its collision: one invisible box (metal: sparks and a ping), its footprint by its model's height.
// buildOpenContainer: one standing open, built in code, to walk into (below).
import * as THREE from 'three';

// room: its middle in the room's own metres (main.js scales it with the room, so it stays in its corner when the
// room grows round smaller characters); w, l, h in game metres, the characters' own, so it keeps to their size.
export const CONTAINER = { room: [1.9084, 1.8857], w: 2.5, l: 6.1, h: 3.2 };

// Each model's body in its own units (lying along x, doors at +x, y up): its length (x), width (z) and bottom
// and roof (y; the office's aerial and roof vents stand above its roof). Fitted to a footprint, it's stretched to
// the length and width and made as tall as the two stretches' mean makes it: about 2.3 to 3 m.
export const CONTAINER_MODELS = [
  { file: 'cargo', len: 1.9, wid: 0.72, y0: -0.377, y1: 0.377, walkIn: 'cargo' }, // (in the old dark site office's place: doors swung open, to walk into: WALK_IN)
  { file: 'container3', len: 1.9, wid: 0.836, y0: -0.475, y1: 0.476 },
  { file: 'container4', len: 1.905, wid: 0.654, y0: -0.368, y1: 0.368 },
  { file: 'container5', len: 0.954, wid: 0.352, y0: -0.174, y1: 0.174 },
];
// The containers to walk into, from models (the project owner's own): each one's walls, roof and floor in its own
// units (x along, its open end or side named by `open`; y up; z across), which collide as invisible boxes inside
// the model, so they scale with it. rot: the model's turn in the container's own frame (+π/2: its -x end at +z).
//   cargo: an orange box, its doors swung open at its -x end (where the dark site office stood).
//   cabin: a teal site cabin, open at its -x end, with a side door (where the town's red containers stood open).
//   coldbox: a green and cream insulated one, open along its +z side (where the green one stood open).
export const WALK_IN = {
  cargo: { x0: -0.95, x1: 0.95, xin: 0.875, z0: -0.36, z1: 0.36, zin: 0.33, bot: -0.377, floor: -0.337, roof: 0.354, top: 0.377, open: '-x' },
  cabin: { x0: -0.95, x1: 0.91, xin: 0.89, z0: -0.322, z1: 0.283, zin0: -0.29, zin1: 0.264, bot: -0.32, floor: -0.304, roof: 0.286, top: 0.32, open: '-x',
    door: { x0: -0.63, x1: -0.37, top: 0.2 } }, // (the side door, in its +z wall)
  coldbox: { x0: -0.91, x1: 0.91, xin: 0.89, z0: -0.374, z1: 0.38, zin: 0.33, bot: -0.514, floor: -0.431, roof: 0.319, top: 0.35, open: '+z' },
};
const WALK_FILES = { cabin: { len: 1.86, wid: 0.605, y0: -0.32, y1: 0.32 }, coldbox: { len: 1.82, wid: 0.754, y0: -0.514, y1: 0.35 } };
const fitOf = (M, w, l) => { const sx = l / M.len, sz = w / M.wid, sy = (sx + sz) / 2; return { sx, sy, sz, h: (M.y1 - M.y0) * sy }; };

const loaded = new Map(); // file -> the model's scene
export async function loadContainerModels(loader) {
  await Promise.all([...CONTAINER_MODELS, ...Object.keys(WALK_FILES).map((file) => ({ file }))].map(async (M) => {
    if (loaded.has(M.file)) return;
    try {
      const g = await loader.loadAsync(`/models/containers/${M.file}.glb`);
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; } }); // (seen only: the box collides)
      loaded.set(M.file, g.scene);
    } catch (e) { console.warn('container model', M.file, e); }
  }));
}
// Their textures (sent to the GPU while loading, not mid-match).
export const containerTextures = () => {
  const out = new Set();
  for (const s of loaded.values()) s.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) out.add(o.material[k]); });
  return [...out];
};

// Which model stands at (x, z) (k: the second of a long pair): the same for everyone.
function pick(x, z, k) {
  let h = (Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663) ^ (k * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); h ^= h >>> 15;
  return CONTAINER_MODELS[(h >>> 0) % CONTAINER_MODELS.length];
}

const colliderMat = new THREE.MeshBasicMaterial({ visible: false });
export function buildContainer(scene, solids, { x: px, z: pz, w, l, yaw = 0, y = 0 } = CONTAINER) {
  const group = new THREE.Group();
  group.name = 'container';
  group.position.set(px, y, pz); group.rotation.y = yaw; // (built round its own middle, then placed)
  const n = l > CONTAINER.l * 1.5 ? 2 : 1, each = l / n;
  let top = 0;
  for (let k = 0; k < n; k++) {
    const M = pick(px, pz, k), f = fitOf(M, w, each), zc = -l / 2 + each * (k + 0.5);
    top = Math.max(top, f.h);
    const src = loaded.get(M.file);
    if (src && M.walkIn) { // (one to walk into: its own walls collide; its open end outwards, at either end of a pair)
      walkIn(group, src, WALK_IN[M.walkIn], f, n === 2 && k === 0 ? -Math.PI / 2 : Math.PI / 2, -M.y0 * f.sy, zc);
      top = Math.max(top, f.h);
      continue;
    }
    if (src) {
      const m = src.clone();
      m.scale.set(f.sx, f.sy, f.sz);
      m.rotation.y = -Math.PI / 2; // (its length along z, its doors at +z)
      m.position.set(0, -M.y0 * f.sy, zc);
      group.add(m);
    }
    // Its collision (and, with no model, what's seen: a plain steel box).
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, f.h, each), src ? colliderMat : new THREE.MeshStandardMaterial({ color: '#4a6a7a', metalness: 0.4, roughness: 0.7 }));
    box.position.set(0, f.h / 2, zc);
    box.visible = !src; box.userData.metal = true;
    box.castShadow = box.receiveShadow = !src;
    group.add(box);
  }
  scene.add(group);
  group.updateMatrixWorld(true);
  solids.add(group);
  const local = new THREE.Box3(new THREE.Vector3(-w / 2 - 0.1, 0, -l / 2 - 0.1), new THREE.Vector3(w / 2 + 0.1, top, l / 2 + 0.1));
  return local.applyMatrix4(group.matrixWorld); // (its box on the floor, in the world)
}

// A model to walk into, in `group` at (0, y, zc), stretched by f and turned rot: the model seen, and its walls, roof
// and floor (W, in its own units) as invisible metal boxes inside it.
function walkIn(group, src, W, f, rot, y, zc) {
  const m = src.clone();
  m.scale.set(f.sx, f.sy, f.sz); m.rotation.y = rot; m.position.set(0, y, zc);
  const box = (x0, y0, z0, x1, y1, z1) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), colliderMat);
    b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); b.visible = false; b.userData.metal = true; m.add(b);
  };
  const zin0 = W.zin0 ?? -W.zin, zin1 = W.zin1 ?? W.zin;
  box(W.x0, W.bot, W.z0, W.x1, W.floor, W.z1); // the floor
  box(W.x0, W.roof, W.z0, W.x1, W.top, W.z1); // the roof
  if (W.open !== '+x') box(W.xin, W.floor, W.z0, W.x1, W.roof, W.z1); // the closed end(s)
  if (W.open === '+z') box(W.x0, W.floor, W.z0, -W.xin, W.roof, W.z1);
  box(W.x0, W.floor, W.z0, W.x1, W.roof, zin0); // the -z side
  if (W.open !== '+z') { // the +z side (round its door, if it has one)
    const D = W.door;
    if (!D) box(W.x0, W.floor, zin1, W.x1, W.roof, W.z1);
    else { box(W.x0, W.floor, zin1, D.x0, W.roof, W.z1); box(D.x1, W.floor, zin1, W.x1, W.roof, W.z1); box(D.x0, D.top, zin1, D.x1, W.roof, W.z1); }
  }
  group.add(m);
  return m;
}
// One of the town's open containers as a model to walk into (cabin or coldbox: town.js picks by its colour).
export function buildWalkInContainer(scene, solids, { x: px, z: pz, w, l, yaw = 0, y = 0 }, file) {
  const M = WALK_FILES[file], src = loaded.get(file), f = fitOf(M, w, l);
  if (!src) return buildOpenContainer(scene, solids, { x: px, z: pz, w, l, yaw, y });
  const g = new THREE.Group();
  g.name = 'container_open'; g.position.set(px, y, pz); g.rotation.y = yaw;
  const W = WALK_IN[file];
  walkIn(g, src, W, f, W.open === '+z' ? -Math.PI / 2 : Math.PI / 2, -M.y0 * f.sy, 0);
  scene.add(g); g.updateMatrixWorld(true); solids.add(g);
  const local = new THREE.Box3(new THREE.Vector3(-w / 2 - 0.15, 0, -l / 2 - 0.1), new THREE.Vector3(w / 2 + 0.15, f.h, l / 2 + 0.1));
  return local.applyMatrix4(g.matrixWorld);
}

// ---- open containers: an empty steel box you can walk into ------------------------------------------------
// Some of the containers stand open (the town picks them: buildOpenContainer). Built in code: corrugated steel
// walls in the container's colour, a plank floor, a door frame at +z and its two doors swung right round flat
// against the sides. Each wall, the roof and each door collide as its own thin box (metal), so you can walk in,
// shoot out of it, and climb onto its roof as onto the others.
export const OPEN = { h: 2.7, t: 0.06, floor: 0.1, post: 0.16, header: 0.3, rib: 0.28 };
const ribTex = (() => { let t = null; return () => t ??= (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 64, 0);
  for (const [s, v] of [[0, 175], [0.18, 225], [0.32, 215], [0.5, 160], [0.68, 140], [0.82, 160], [1, 175]]) g.addColorStop(s, `rgb(${v},${v},${v})`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${90 + Math.random() * 60},${50 + Math.random() * 30},20,${Math.random() * 0.35})`; x.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 4, 1 + Math.random() * 6); }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; return tx; })(); })();
const plankTex = (() => { let t = null; return () => t ??= (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) { const v = 70 + Math.random() * 40; x.fillStyle = `rgb(${v + 30},${v},${v * 0.6})`; x.fillRect(i * 16, 0, 16, 128); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(i * 16, 0, 1, 128); }
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(30,20,10,${Math.random() * 0.25})`; x.fillRect(Math.random() * 128, Math.random() * 128, 1, 3 + Math.random() * 12); }
  const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; return tx; })(); })();
const steelMats = new Map();
function steel(color) {
  if (!steelMats.has(color)) steelMats.set(color, new THREE.MeshStandardMaterial({ color, map: ribTex(), bumpMap: ribTex(), bumpScale: 1.2, roughness: 0.78, metalness: 0.35, side: THREE.DoubleSide }));
  return steelMats.get(color);
}
let floorMat = null, darkMat = null;
// A box whose texture repeats once per `rib` metres along `along` ('x' | 'z'), ribs upright.
function slab(group, mat, x0, y0, z0, x1, y1, z1, along, rib = OPEN.rib, collide = true) {
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, geo = new THREE.BoxGeometry(sx, sy, sz), uv = geo.attributes.uv, n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) { // (each face: u across, along the ribs' run; v up)
    const ax = Math.abs(n.getX(i)), az = Math.abs(n.getZ(i));
    const w = ax > 0.5 ? sz : az > 0.5 ? sx : along === 'x' ? sx : sz, hgt = ax > 0.5 || az > 0.5 ? sy : (along === 'x' ? sz : sx);
    uv.setXY(i, uv.getX(i) * w / rib, uv.getY(i) * hgt / 2);
  }
  const m = new THREE.Mesh(geo, mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true; m.userData.ghost = !collide;
  if (collide) m.userData.metal = true;
  group.add(m); return m;
}
// x, z: its middle; w across, l along (z, before yaw), its doors at +z; color: its paint.
export function buildOpenContainer(scene, solids, { x: px, z: pz, w, l, yaw = 0, y = 0, color = 0x8a8f92 }) {
  const O = OPEN, g = new THREE.Group(), S = steel(color), hw = w / 2, hl = l / 2, H = O.h, T = O.t;
  floorMat ??= new THREE.MeshStandardMaterial({ map: plankTex(), roughness: 0.9 });
  darkMat ??= new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6, metalness: 0.5 });
  g.name = 'container_open'; g.position.set(px, y, pz); g.rotation.y = yaw;
  slab(g, S, -hw, 0, -hl, -hw + T, H, hl, 'z'); slab(g, S, hw - T, 0, -hl, hw, H, hl, 'z'); // the sides
  slab(g, S, -hw, 0, -hl, hw, H, -hl + T, 'x'); // the back
  slab(g, S, -hw, H - T, -hl, hw, H, hl, 'x', 0.5); // the roof
  slab(g, floorMat, -hw + T, 0, -hl + T, hw - T, O.floor, hl, 'x', 2); // the floor (a low step up)
  // The door frame: two corner posts and the header over the opening (the doorway 2.2 m wide, 2.4 m high).
  slab(g, darkMat, -hw, 0, hl - 0.12, -hw + O.post, H, hl, 'x', 1); slab(g, darkMat, hw - O.post, 0, hl - 0.12, hw, H, hl, 'x', 1);
  slab(g, darkMat, -hw, H - O.header, hl - 0.12, hw, H, hl, 'x', 1);
  slab(g, darkMat, -hw, -0.02, -hl, hw, 0.12, -hl + 0.12, 'x', 1); // (the bottom rail at the back)
  // The doors, swung right round: flat on the outside of each side, from the end back (their locking bars out).
  for (const s of [-1, 1]) {
    const x0 = s * (hw + 0.02), x1 = s * (hw + 0.07), d = slab(g, S, Math.min(x0, x1), 0.05, hl - hw, Math.max(x0, x1), H - 0.05, hl, 'z');
    d.name = 'door';
    for (const k of [0.25, 0.7]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, H - 0.25, 8), darkMat);
      bar.position.set(s * (hw + 0.095), H / 2, hl - hw * k); bar.castShadow = true; bar.userData.ghost = true; g.add(bar);
    }
  }
  scene.add(g); g.updateMatrixWorld(true); solids.add(g);
  const local = new THREE.Box3(new THREE.Vector3(-hw - 0.15, 0, -hl - 0.1), new THREE.Vector3(hw + 0.15, H, hl + 0.1));
  return local.applyMatrix4(g.matrixWorld);
}
