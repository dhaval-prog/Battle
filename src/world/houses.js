// Three of the town's buildings are houses from model files (public/models/houses/, packed from the scans by
// tools/pack-scans.mjs): a whitewashed house with an upper room, a mud-brick house with an archway, and a grey
// two-storey with a roof hut; and a four-storey corner block with shops on its ground floor where the gas station was; a rusty water tower for the propane tank (TANK_MODEL).
// Which building each takes is in world/town.js (BUILDINGS: `house`).
// Each is scaled whole to fit its building's footprint (HOUSE_FIT of it) and turned so its door faces the old
// building's first door. Seen: the full model (about 20 000 faces). Solid: a lighter copy of the same shape
// (houses/col/: 3 000 to 12 000 faces, never drawn), so you walk round its real walls and can stand on its roofs
// (closed: no way inside). It's in the multiplayer server's map too (tools/export-map.cjs).
//   await loadHouseModels(loader)  once, before the town is built (main.js)
//   buildHouse(b, [x, z])  (world/town.js) -> { group (seen and solid), box (THREE.Box3 on the floor), loot, doors (HOUSE_DOORS) }
import * as THREE from 'three';

export const HOUSES = []; // (BLDG 1, BLDG 3, the garage and the corner block were house models here: now kit buildings, world/kit/) // (stonebridge: the bridge between two of them, bridgeModel)
export const HOUSE_FIT = 0.95; // (of the footprint: a little room round it)
// The model's own ways in, on its front (+z), measured off each model once: u its middle across the model's width
// (0 its left edge, 1 its right, seen from in front), w its width and h its height (of the model's width and height).
// An arch is an open way through (no door to cut: the rooms either side open off it). world/houseInside.js cuts
// its doorways there, and nowhere else on the front near them.
export const HOUSE_DOORS = {
  house1: [{ u: 0.669, w: 0.14, h: 0.406 }], // (the wooden door)
  stonehouse4: [{ u: 0.517, w: 0.327, h: 0.275 }], // (the glass double door)
  subwayhouse2: [{ u: 0.51, w: 0.249, h: 0.45, arch: true }], // (the archway through it)
  cornerblock: [{ u: 0.72, w: 0.12, h: 0.135 }], // (the bookshop's door)
};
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
  const k = Math.min(W / fx, D / fz) * HOUSE_FIT * (b.grow ?? 1); // (grow: past its footprint, where there's room)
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
  return { group, box, loot, scale: k, height: size.y * k, doors: HOUSE_DOORS[b.house] ?? [] };
}
