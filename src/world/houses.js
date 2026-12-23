// Three of the town's buildings are houses from model files (public/models/houses/, packed from the scans by
// tools/pack-scans.mjs): a whitewashed house with an upper room, a mud-brick house with an archway, and a grey
// two-storey with a roof hut; and a rusty fuel stop (a kiosk, and a canopy over three pumps) for the gas station; a rusty water tower for the propane tank (TANK_MODEL).
// Which building each takes is in world/town.js (BUILDINGS: `house`).
// Each is scaled whole to fit its building's footprint (HOUSE_FIT of it) and turned so its door faces the old
// building's first door. Seen: the full model (about 20 000 faces). Solid: a lighter copy of the same shape
// (houses/col/: 3 000 to 12 000 faces, never drawn), so you walk round its real walls and can stand on its roofs
// (closed: no way inside). It's in the multiplayer server's map too (tools/export-map.cjs).
//   await loadHouseModels(loader)  once, before the town is built (main.js)
//   buildHouse(b, [x, z])  (world/town.js) -> { group (seen and solid), box (THREE.Box3 on the floor), loot }
import * as THREE from 'three';

export const HOUSES = ['house1', 'subwayhouse2', 'stonehouse4', 'fuelstop', 'watertower'];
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
  const k = Math.min(W / fx, D / fz) * HOUSE_FIT * (b.grow ?? 1); // (grow: past its footprint, where there's room: the fuel stop)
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

// The courtyard's walls (world/town.js) from a stone-block wall model (public/models/walls/, packed by
// tools/pack-scans.mjs): one section, lying along x, about twice as long as it is high. A wall is built of it in
// rows (WALL_ROW m high each) of sections side by side, each stretched a little to fill the wall's length, so the
// stones keep near their shape. Its old box still collides (never drawn).
export const WALL_ROW = 1.5;
let wallSrc = null, wallBox = null;
export async function loadWallModel(loader) {
  if (wallSrc) return;
  try {
    const g = await loader.loadAsync('/models/walls/standalone_walls.glb');
    g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; } });
    wallSrc = g.scene; wallBox = new THREE.Box3().setFromObject(wallSrc);
  } catch (e) { console.warn('wall model', e); }
}
export const hasWall = () => !!wallSrc;
export const wallTextures = () => {
  const out = new Set();
  wallSrc?.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) out.add(o.material[k]); });
  return [...out];
};
// The sections filling the box x0..x1, 0..h, z0..z1 (world m, lying along whichever of x and z is longer).
export function wallPieces(group, x0, z0, x1, z1, h) {
  const size = wallBox.getSize(new THREE.Vector3()), mid = wallBox.getCenter(new THREE.Vector3());
  const alongX = x1 - x0 >= z1 - z0, len = alongX ? x1 - x0 : z1 - z0, thick = alongX ? z1 - z0 : x1 - x0;
  const rows = Math.max(1, Math.round(h / WALL_ROW)), rh = h / rows;
  const n = Math.max(1, Math.round(len / (rh * size.x / size.y))), sl = len / n;
  const sx = sl / size.x, sy = rh / size.y, sz = thick / size.z;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const m = wallSrc.clone(), u = -len / 2 + sl * (i + 0.5);
    m.scale.set(sx, sy, sz);
    m.rotation.y = alongX ? 0 : Math.PI / 2;
    const cx = (x0 + x1) / 2 + (alongX ? u : 0), cz = (z0 + z1) / 2 + (alongX ? 0 : u);
    m.position.set(cx - (alongX ? mid.x * sx : mid.z * sz), r * rh - wallBox.min.y * sy, cz - (alongX ? mid.z * sz : -mid.x * sx));
    group.add(m);
  }
}
