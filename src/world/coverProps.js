// Low cover on the open floor: road barriers, about waist high, to crouch behind (the cover system,
// player/cover.js: 0.85 to 1.55 m is low cover). One of three models (public/models/barriers/, packed from the
// scans by tools/pack-scans.mjs: a concrete barrier, an orange water-filled plastic one and a low striped block),
// each as often as the others, in a fixed shuffled order (the same for everyone); one or two of them to a spot (BARRIERS
// .run: as long as the walls of sandbags and rows of crates there were). Each piece is solid: one invisible box
// (its footprint by its height) in world/solids.js (the multiplayer server's map has them too,
// tools/export-map.cjs); kept clear of by loot and spawns (the footprints returned, as the containers').
//   await loadBarrierModels(loader)  once, before they're built (main.js)
//   buildCoverProps(scene, solids, { K, floorAt }) -> { root, boxes: [THREE.Box3, ...] (their footprints), pieces:
//   [{ seen, solid, len, deep, high, file }] (each barrier: world/townBreak.js breaks them) }
import * as THREE from 'three';
import { spreadRoomZ } from './spread.js';

// Where they stand: [kind, x, z, yaw] with x, z in the room's own metres (as FOREST_CONTAINERS: scaled with the
// room, K, so they keep their places when it grows round smaller characters). The kind was the old piece's
// (a sandbag wall, a row of crates, a stack of them): now all barriers, along the same line (x, turned by yaw).
export const COVER_PROPS = [
  // the town's streets (world/town.js; the open floor in the middle of the room is its pad now)
  ['bags', 0.49, 0.42, 1.57], ['crates', -0.08, -0.47, 0], ['stack', -0.57, 0.509, 1.2], ['bags', 0.57, 0.49, 0.4],
  // the floor by the right sofa
  ['bags', 1.14, -1.96, 0], ['crates', 1.63, -1.79, 0.5], ['stack', 1.22, -1.3, 1.57], ['bags', 1.6, -1.2, 0],
  // behind the TV unit
  ['bags', -1.43, -3.34, 0], ['stack', -0.2, -3.18, 0.4], ['bags', 1.02, -3.42, 0], ['crates', 1.96, -3.1, 1.2],
  // in the forest's clearings
  ['bags', -0.546, 2.604, 0.6], ['crates', 0.187, 2.034, 0], ['bags', 1.65, 1.5, 0.3], ['crates', 0.513, 2.6, 1.1], ['stack', 0.513, 2.849, 0.8],
  // the strip beside the left sofa
  ['crates', -2.16, 0.2, 1.57],
].map(([k, x, z, yaw], i, all) => [k, x, i < all.length - 1 ? spreadRoomZ(z) : z, yaw]); // (the town's and the forest's moved as they were: world/spread.js; not the one by the sofa)

// Each model in its own units (lying along x, y up): its length (x), depth (z), bottom and top (y); scaled
// whole to `high` m tall.
export const BARRIERS = {
  run: 3.6, // m: about this long a spot (two pieces where one's much shorter), a gap of `gap` m between
  gap: 1.2, // (wide enough to walk through between the pieces)
  models: [
    { file: 'concrete_barrier', len: 1.9, deep: 0.4, y0: -0.46, y1: 0.45, high: 1.15 },
    { file: 'orange_barrier', len: 1.9, deep: 0.34, y0: -0.32, y1: 0.32, high: 1.05 },
    { file: 'construction_barricade_barrier', len: 0.96, deep: 0.4, y0: -0.13, y1: 0.13, high: 0.9 },
  ],
};
const loaded = new Map(); // file -> its scene
export async function loadBarrierModels(loader) {
  await Promise.all(BARRIERS.models.map(async (M) => {
    if (loaded.has(M.file)) return;
    try {
      const g = await loader.loadAsync(`/models/barriers/${M.file}.glb`);
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; } });
      loaded.set(M.file, g.scene);
    } catch (e) { console.warn('barrier model', M.file, e); }
  }));
}
export const coverPropTextures = () => {
  const out = new Set();
  for (const s of loaded.values()) s.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) out.add(o.material[k]); });
  return [...out];
};
function hash(x, z, k = 0) {
  let h = (Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663) ^ (k * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const hidden = new THREE.MeshBasicMaterial({ visible: false });

// One spot's barriers, round its middle along x: each piece seen (its model) and its box into `hit`.
function barriers(group, hit, x, z, M, pieces) {
  const k = M.high / (M.y1 - M.y0), L = M.len * k, D = M.deep * k;
  const n = Math.max(1, Math.round(BARRIERS.run / L)), span = n * L + (n - 1) * BARRIERS.gap;
  for (let i = 0; i < n; i++) {
    const cx = -span / 2 + L / 2 + i * (L + BARRIERS.gap), turn = (hash(x, z, i + 1) - 0.5) * 0.12, cz = (hash(x, z, i + 7) - 0.5) * 0.12;
    const src = loaded.get(M.file);
    let seen = null;
    if (src) {
      seen = src.clone();
      seen.scale.setScalar(k); seen.position.set(cx, -M.y0 * k, cz); seen.rotation.y = turn;
      group.add(seen);
    }
    const b = new THREE.Mesh(new THREE.BoxGeometry(L, M.high, D), src ? hidden : new THREE.MeshStandardMaterial({ color: '#9a9a96', roughness: 0.9 }));
    b.position.set(cx, M.high / 2, cz); b.rotation.y = turn;
    if (!src) { b.castShadow = b.receiveShadow = true; seen = b.clone(); group.add(seen); }
    hit.add(b);
    pieces.push({ seen, solid: b, len: L, deep: D, high: M.high, file: M.file }); // (each piece breaks on its own: world/townBreak.js)
  }
}

export function buildCoverProps(scene, solids, { K, floorAt, list = COVER_PROPS }) {
  const root = new THREE.Group(); root.name = 'cover_props';
  const hits = new THREE.Group(); // (not drawn: only into the solids)
  const boxes = [], pieces = [];
  // Which model goes where: each as often as the others, in a shuffled order (fixed: the same for everyone).
  const order = list.map((_, i) => i % BARRIERS.models.length);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (const [n, [, rx, rz, yaw]] of list.entries()) {
    const x = rx * K, z = rz * K, y = floorAt(x, z);
    const g = new THREE.Group(), h = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = yaw; h.position.copy(g.position); h.rotation.y = yaw;
    barriers(g, h, x, z, BARRIERS.models[order[n]], pieces);
    g.traverse((o) => { if (o.isMesh) o.userData.ghost = true; });
    root.add(g); hits.add(h);
    h.updateMatrixWorld(true);
    boxes.push(new THREE.Box3().setFromObject(h));
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  hits.updateMatrixWorld(true);
  solids.add(hits);
  return { root, boxes, pieces };
}
