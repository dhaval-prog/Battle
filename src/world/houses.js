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

// The courtyard's walls (world/town.js) from four wall models (public/models/walls/, packed by tools/pack-scans.mjs),
// shuffled so each stands for two of its eight arms (WALLS.order: fixed, the same for everyone):
//  - stone: a stone-block wall section, laid in rows (WALL_ROW m high each) of sections side by side, each
//    stretched a little to fill the arm, so the stones keep near their shape;
//  - wall2 (mossy brick), wall3 (thin brick with a window), wall4 (a ruin with a broken top): one piece an arm,
//    stretched to its length and height, `thick` m through.
// What collides: the arm's box, or (`col`) a lighter copy of the model's own shape (houses/col/), so shots pass
// the window and the ruin's low parts can be climbed.
export const WALL_ROW = 1.5;
export const WALLS = {
  models: [
    { file: 'standalone_walls', rows: true },
    { file: 'wall2', thick: 0.6 },
    { file: 'wall3', thick: 0.3, col: true },
    { file: 'wall4', thick: 0.7, col: true },
  ],
  order: [1, 3, 0, 2, 2, 0, 3, 1], // (which model each arm takes, in the order town.js builds them)
};
const walls = new Map(); // file -> { seen, solid, box }
export async function loadWallModel(loader) {
  await Promise.all(WALLS.models.map(async (W) => {
    if (walls.has(W.file)) return;
    try {
      const [seen, solid] = await Promise.all([loader.loadAsync(`/models/walls/${W.file}.glb`), W.col ? loader.loadAsync(`/models/walls/col/${W.file}.glb`) : null]);
      seen.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; } });
      const hide = new THREE.MeshBasicMaterial({ visible: false });
      solid?.scene.traverse((o) => { if (o.isMesh) { o.material = hide; o.visible = false; o.name = 'wall_solid'; } });
      walls.set(W.file, { seen: seen.scene, solid: solid?.scene ?? null, box: new THREE.Box3().setFromObject(seen.scene) });
    } catch (e) { console.warn('wall model', W.file, e); }
  }));
}
// The model for arm i (null: the plain brown wall), and whether its own box should collide.
export function wallFor(i) {
  const W = WALLS.models[WALLS.order[i % WALLS.order.length]];
  return walls.has(W.file) ? { ...W, boxSolid: !W.col } : null;
}
export const hasWall = () => walls.size > 0;
export const wallTextures = () => {
  const out = new Set();
  for (const { seen } of walls.values()) seen.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (o.material[k]) out.add(o.material[k]); });
  return [...out];
};
// The model W filling the box x0..x1, 0..h, z0..z1 (world m, lying along whichever of x and z is longer).
export function wallPieces(group, W, x0, z0, x1, z1, h) {
  const M = walls.get(W.file), size = M.box.getSize(new THREE.Vector3()), mid = M.box.getCenter(new THREE.Vector3());
  const alongX = x1 - x0 >= z1 - z0, len = alongX ? x1 - x0 : z1 - z0, thick = W.thick ?? (alongX ? z1 - z0 : x1 - x0);
  const rows = W.rows ? Math.max(1, Math.round(h / WALL_ROW)) : 1, rh = h / rows;
  const n = W.rows ? Math.max(1, Math.round(len / (rh * size.x / size.y))) : 1, sl = len / n;
  const sx = sl / size.x, sy = rh / size.y, sz = thick / size.z;
  const panels = [], hide = new THREE.MeshBasicMaterial({ visible: false });
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
    const u = -len / 2 + sl * (i + 0.5), cx = (x0 + x1) / 2 + (alongX ? u : 0), cz = (z0 + z1) / 2 + (alongX ? 0 : u);
    const P = { seen: null, solid: null, x: cx, y: r * rh, z: cz, len: sl, h: rh, thick, yaw: alongX ? 0 : Math.PI / 2, file: W.file };
    for (const src of [M.seen, M.solid]) {
      if (!src) continue;
      const m = src.clone();
      m.scale.set(sx, sy, sz);
      m.rotation.y = alongX ? 0 : Math.PI / 2;
      m.position.set(cx - (alongX ? mid.x * sx : mid.z * sz), r * rh - M.box.min.y * sy, cz - (alongX ? mid.z * sz : -mid.x * sx));
      group.add(m);
      if (src === M.seen) P.seen = m; else P.solid = m;
    }
    // (what collides: the model's own shape, or this piece's box)
    if (W.boxSolid) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(alongX ? sl : thick, rh, alongX ? thick : sl), hide);
      b.position.set(cx, r * rh + rh / 2, cz); b.visible = false; b.name = 'wall_solid';
      group.add(b); P.solid = b;
    }
    panels.push(P);
  }
  return panels; // (each piece: it breaks on its own, world/townBreak.js)
}
