// Three of the town's buildings are houses from model files (public/models/houses/, packed from the scans by
// tools/pack-scans.mjs): a whitewashed house with an upper room, a mud-brick house with an archway, and a grey
// two-storey with a roof hut. Which building each takes is in world/town.js (BUILDINGS: `house`).
// Each is scaled whole to fit its building's footprint (HOUSE_FIT of it) and turned so its door faces the old
// building's first door. Seen: the full model (about 20 000 faces). Solid: a lighter copy of the same shape
// (houses/col/: 3 000 to 12 000 faces, never drawn), so you walk round its real walls and can stand on its roofs
// (closed: no way inside). It's in the multiplayer server's map too (tools/export-map.cjs).
//   await loadHouseModels(loader)  once, before the town is built (main.js)
//   buildHouse(b, [x, z])  (world/town.js) -> { group (seen and solid), box (THREE.Box3 on the floor), loot }
import * as THREE from 'three';

export const HOUSES = ['house1', 'subwayhouse2', 'stonehouse4'];
export const HOUSE_FIT = 0.95; // (of the footprint: a little room round it)
// Which way the model's door faces (its +z) turned to face a side of the footprint.
const FACE = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

const loaded = new Map(); // name -> { seen, solid }
export async function loadHouseModels(loader) {
  await Promise.all(HOUSES.map(async (n) => {
    if (loaded.has(n)) return;
    try {
      const [seen, solid] = await Promise.all([loader.loadAsync(`/models/houses/${n}.glb`), loader.loadAsync(`/models/houses/col/${n}.glb`)]);
      seen.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; } });
      const hide = new THREE.MeshBasicMaterial({ visible: false });
      solid.scene.traverse((o) => { if (o.isMesh) { o.material = hide; o.visible = false; o.name = 'house_solid'; } });
      loaded.set(n, { seen: seen.scene, solid: solid.scene, box: new THREE.Box3().setFromObject(seen.scene) });
    } catch (e) { console.warn('house model', n, e); }
  }));
}
export const hasHouse = (n) => loaded.has(n);
export const houseTextures = () => {
  const out = new Set();
  for (const { seen } of loaded.values()) seen.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) out.add(o.material[k]); });
  return [...out];
};

// b: the building (BUILDINGS: w, d in plan mm, doors, house); [x, z]: its middle (game m).
export function buildHouse(b, [x, z]) {
  const H = loaded.get(b.house), size = H.box.getSize(new THREE.Vector3()), mid = H.box.getCenter(new THREE.Vector3());
  const yaw = FACE[b.doors?.[0]?.[0] ?? 's'], across = Math.abs(Math.sin(yaw)) > 0.5; // (turned a quarter: its x along the footprint's z)
  const W = b.w / 10, D = b.d / 10, fx = across ? size.z : size.x, fz = across ? size.x : size.z;
  const k = Math.min(W / fx, D / fz) * HOUSE_FIT;
  const group = new THREE.Group(); group.name = 'town_house';
  group.position.set(x, 0.06, z); group.rotation.y = yaw;
  for (const src of [H.seen, H.solid]) {
    const m = src.clone();
    m.scale.setScalar(k); m.position.set(-mid.x * k, -H.box.min.y * k, -mid.z * k);
    group.add(m);
  }
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group.children[0]);
  // Loot: on the ground in front of its door, and by its back corner.
  const f = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw), s = new THREE.Vector3(f.z, 0, -f.x);
  const hx = size.x * k / 2, hz = size.z * k / 2; // (its half-size along its own x and z)
  const loot = [[x + f.x * (hz + 1.2), z + f.z * (hz + 1.2), 0.06, yaw], [x - f.x * (hz + 1.2) + s.x * (hx - 1), z - f.z * (hz + 1.2) + s.z * (hx - 1), 0.06, yaw]];
  return { group, box, loot, scale: k, height: size.y * k };
}
