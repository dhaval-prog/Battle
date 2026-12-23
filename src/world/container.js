// The shipping containers standing about the map: one of four models (public/models/containers/, packed from
// the scans by tools/pack-containers.mjs: a site office with windows and an aerial, a grey container, a blue
// shipping-line one and a small blue one), each fitted to a container's footprint, picked by where it stands (the
// same for everyone: a hash of its place). Closed: solid boxes to take cover behind and climb onto.
//   await loadContainerModels(loader)  once, before any is built (main.js)
//   buildContainer(scene, solids, { x, z, w, l, h, yaw, y })  (x, z required) -> THREE.Box3 (its footprint, for roomFree)
// x, z: the middle of its footprint; w: across (x), l: along (z), before the turn yaw; its doors at the +z end.
// l over CONTAINER.l * 1.5: two containers end to end (the town's long ones). h is not used: each model is as tall
// as its own shape makes it (CONTAINER_MODELS).
// Its collision: one invisible box (metal: sparks and a ping), its footprint by its model's height.
import * as THREE from 'three';

// room: its middle in the room's own metres (main.js scales it with the room, so it stays in its corner when the
// room grows round smaller characters); w, l, h in game metres, the characters' own, so it keeps to their size.
export const CONTAINER = { room: [1.9084, 1.8857], w: 2.5, l: 6.1, h: 3.2 };

// Each model's body in its own units (lying along x, doors at +x, y up): its length (x), width (z) and bottom
// and roof (y; the office's aerial and roof vents stand above its roof). Fitted to a footprint, it's stretched to
// the length and width and made as tall as the two stretches' mean makes it: about 2.3 to 3 m.
export const CONTAINER_MODELS = [
  { file: 'container2', len: 1.9, wid: 0.97, y0: -0.718, y1: 0.12 },
  { file: 'container3', len: 1.9, wid: 0.836, y0: -0.475, y1: 0.476 },
  { file: 'container4', len: 1.905, wid: 0.654, y0: -0.368, y1: 0.368 },
  { file: 'container5', len: 0.954, wid: 0.352, y0: -0.174, y1: 0.174 },
];
const fitOf = (M, w, l) => { const sx = l / M.len, sz = w / M.wid, sy = (sx + sz) / 2; return { sx, sy, sz, h: (M.y1 - M.y0) * sy }; };

const loaded = new Map(); // file -> the model's scene
export async function loadContainerModels(loader) {
  await Promise.all(CONTAINER_MODELS.map(async (M) => {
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
