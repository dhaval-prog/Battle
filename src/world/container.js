// A shipping container standing on the room's floor (made in code, no model file): green corrugated steel,
// darker corner posts and rails, a plank floor a step up, one door leaf shut (its locking rods and handles on
// it) and the other folded right back against the side, so you can walk in through the open half and hide
// inside. Its roof is flat and solid, tall (3.2 m, about 1.8 bodies) but still low enough to catch its edge at the top of a
// running jump (a jump rises about 1.6 m, the hands reach about 2 m over the feet) and climb up. A 20-foot
// container's footprint (2.5 x 6.1 m), a little taller than a high-cube one, against a 1.78 m body.
//   buildContainer(scene, solids, { x, z, w, l, h, door })  (x, z required: main.js gives them) -> THREE.Box3 (its footprint, for roomFree)
// x, z: the middle of its footprint; w: across (x), l: along (z), h: high; the doors are at the +z end.
import * as THREE from 'three';

// room: its middle in the room's own metres (main.js scales it with the room, so it stays in its corner when the
// room grows round smaller characters); w, l, h in game metres, the characters' own, so it keeps to their size.
export const CONTAINER = { room: [1.9084, 1.8857], w: 2.5, l: 6.1, h: 3.2 };

const GREEN = '#2f7f45', DARK = '#1f5a30', LIGHT = '#3c9654';

// Corrugated steel: vertical ribs (light and dark faces), `ribs` across the canvas; a bump map from the same.
function ribCanvas(wpx, hpx, ribs, { text = null, rods = 0, pal = [GREEN, DARK, LIGHT] } = {}) {
  const [GREEN, DARK, LIGHT] = pal;
  const c = document.createElement('canvas'), b = document.createElement('canvas');
  c.width = b.width = wpx; c.height = b.height = hpx;
  const g = c.getContext('2d'), k = b.getContext('2d');
  g.fillStyle = GREEN; g.fillRect(0, 0, wpx, hpx);
  k.fillStyle = '#808080'; k.fillRect(0, 0, wpx, hpx);
  const rw = wpx / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * rw;
    g.fillStyle = LIGHT; g.fillRect(x + rw * 0.1, 0, rw * 0.3, hpx);
    g.fillStyle = DARK; g.fillRect(x + rw * 0.6, 0, rw * 0.25, hpx);
    k.fillStyle = '#d0d0d0'; k.fillRect(x + rw * 0.15, 0, rw * 0.4, hpx);
    k.fillStyle = '#404040'; k.fillRect(x + rw * 0.65, 0, rw * 0.2, hpx);
  }
  // Wear: rust streaks and scuffs.
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < wpx / 6; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '120,70,40' : '20,40,25'},${0.08 + rnd() * 0.15})`;
    g.fillRect(rnd() * wpx, rnd() * hpx, 2 + rnd() * 5, 6 + rnd() * hpx * 0.12);
  }
  if (text) {
    g.fillStyle = 'rgba(235,235,225,0.92)';
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.font = `bold ${Math.round(hpx * 0.16)}px sans-serif`;
    g.fillText(text[0], wpx * 0.06, hpx * 0.1);
    g.font = `bold ${Math.round(hpx * 0.06)}px monospace`;
    g.fillText(text[1], wpx * 0.06, hpx * 0.3);
  }
  for (let i = 0; i < rods; i++) { // (where the door's rods go: a paler strip behind each)
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(wpx * (0.25 + i * 0.5) - 6, 0, 12, hpx);
  }
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = cv === c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  return { map: tex(c), bump: tex(b) };
}
function planks() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    g.fillStyle = ['#7a5534', '#6e4b2d', '#835c39', '#734f30'][i % 4]; g.fillRect(i * 32, 0, 32, 512);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(i * 32, 0, 2, 512);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// The materials, painted once and shared by every container: each set is about 22 MB on the graphics card (its
// canvases are sent unpacked), so four containers with their own would add nearly 90 MB the first time they came
// into view, enough mid-match for a phone to drop the graphics (and the game to restart).
let shared = null;
function materials() {
  if (shared) return shared;
  const steel = (tx, bumpScale = 0.02) => new THREE.MeshStandardMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale, roughness: 0.62, metalness: 0.35 });
  const ftex = planks(); ftex.repeat.set(CONTAINER.w / 2.2, CONTAINER.l / 4.4);
  shared = {
    side: steel(ribCanvas(1024, 512, 30, { text: ['BATTLE', 'BTLU 204718 2   45G1'] })),
    sideIn: steel(ribCanvas(1024, 512, 30)),
    end: steel(ribCanvas(512, 512, 14)),
    door: steel(ribCanvas(256, 512, 7, { rods: 2 })),
    roof: steel(ribCanvas(512, 1024, 3), 0.01),
    post: new THREE.MeshStandardMaterial({ color: 0x1b4527, roughness: 0.55, metalness: 0.45 }),
    rodM: new THREE.MeshStandardMaterial({ color: 0x9aa1a3, roughness: 0.35, metalness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.85 }),
  };
  return shared;
}
// Painted ones (the town's: world/town.js): one more set in pale grey, at half the size, shared by every colour,
// each colour its own materials (the steel's colour times the grey).
const PALE = ['#c8c8c4', '#9a9a96', '#e2e2de'];
let pale = null;
const painted = new Map();
function paintedMaterials(color) {
  if (!pale) {
    const steel = (tx, bumpScale = 0.02) => new THREE.MeshStandardMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale, roughness: 0.62, metalness: 0.3 });
    pale = {
      side: steel(ribCanvas(512, 256, 30, { pal: PALE })), end: steel(ribCanvas(256, 256, 14, { pal: PALE })),
      door: steel(ribCanvas(128, 256, 7, { rods: 2, pal: PALE })), roof: steel(ribCanvas(256, 512, 3, { pal: PALE }), 0.01),
    };
  }
  if (!painted.has(color)) {
    const c = new THREE.Color(color), m = {};
    for (const [k, v] of Object.entries(pale)) { m[k] = v.clone(); m[k].color.copy(c).multiplyScalar(1.15); }
    const base = materials();
    m.sideIn = m.side;
    m.post = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.55), roughness: 0.55, metalness: 0.45 });
    m.rodM = base.rodM; m.wood = base.wood;
    painted.set(color, m);
  }
  return painted.get(color);
}
// Its textures (main.js sends them to the graphics card while loading, not when a container first comes into view).
export const containerTextures = () => [...Object.values(materials()), ...(pale ? Object.values(pale) : [])].flatMap((m) => [m.map, m.bumpMap].filter(Boolean));

// yaw: turned about its middle (radians); y: the ground under it; color: painted that colour (not the green).
export function buildContainer(scene, solids, { x: px, z: pz, w, l, h, yaw = 0, y = 0, color = null } = CONTAINER) {
  const group = new THREE.Group();
  group.name = 'container';
  group.position.set(px, y, pz); group.rotation.y = yaw; // (built round its own middle, then placed)
  const x = 0, z = 0;
  const t = 0.12, floor = 0.3, x0 = x - w / 2, x1 = x + w / 2, z0 = z - l / 2, z1 = z + l / 2;
  const { side, sideIn, end, door, roof, post, rodM, wood } = color === null ? materials() : paintedMaterials(color);
  // A box (min, max corners); mats: one material, or six (+x, -x, +y, -y, +z, -z); ghost: seen only.
  const box = (a, b, mats, ghost = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]), mats);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.castShadow = m.receiveShadow = true;
    if (ghost) m.userData.ghost = true;
    group.add(m);
    return m;
  };
  // (the long sides' texture runs along z: turn the box's +x / -x faces' UVs so the ribs stand upright)
  box([x0, 0, z0], [x1, floor, z1], [post, post, wood, post, post, post]); // the floor (a step up)
  box([x0, 0, z0], [x0 + t, h, z1], [sideIn, side, post, post, post, post]); // west side
  box([x1 - t, 0, z0], [x1, h, z1], [side, sideIn, post, post, post, post]); // east side
  box([x0 + t, 0, z0], [x1 - t, h, z0 + t], [post, post, post, post, end, end]); // the closed end (north)
  box([x0, h - t, z0], [x1, h, z1], [post, post, roof, end, post, post]); // the roof
  box([x0, h - 0.3, z1 - 0.18], [x1, h, z1], post); // the header over the doors
  // Corner posts (proud of the walls) and the rails along the top and bottom of the sides.
  const p = 0.22, o = 0.04;
  for (const cx of [x0 - o, x1 - p + o]) for (const cz of [z0 - o, z1 - p + o]) box([cx, 0, cz], [cx + p, h + 0.02, cz + p], post);
  for (const [a0, a1] of [[x0 - o, x0], [x1, x1 + o]]) for (const [y0, y1] of [[0, 0.22], [h - 0.18, h]]) box([a0, y0, z0], [a1, y1, z1], post, true);
  // The doors: the east leaf shut (flush with the end), the west one folded right back against the west side.
  const leaf = x - (x0 + t) - 0.02, dh = h - 0.3 - floor; // (the doorway 2 m high)
  box([x, floor, z1 - 0.1], [x1 - t, floor + dh, z1], [post, post, post, post, door, end]);
  box([x0 - o - 0.1, floor, z1 - leaf], [x0 - o, floor + dh, z1], [end, door, post, post, post, post]);
  // Its rods (two, top to bottom), the cams at their ends and the handles: seen only.
  for (const rx of [x + leaf * 0.25, x + leaf * 0.75]) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, dh - 0.3, 8), rodM);
    r.position.set(rx, floor + dh / 2, z1 + 0.05); r.castShadow = true; r.userData.ghost = true; group.add(r);
    for (const cy of [floor + 0.2, floor + dh - 0.2]) box([rx - 0.08, cy - 0.06, z1], [rx + 0.08, cy + 0.06, z1 + 0.1], rodM, true);
    box([rx - 0.04, floor + 1.3, z1 + 0.05], [rx + 0.3, floor + 1.4, z1 + 0.12], rodM, true);
  }
  scene.add(group);
  group.updateMatrixWorld(true);
  solids.add(group);
  const local = new THREE.Box3(new THREE.Vector3(x0 - 0.15, 0, z0 - o), new THREE.Vector3(x1 + o, h, z1 + 0.1));
  return local.applyMatrix4(group.matrixWorld); // (its box on the floor, in the world)
}
