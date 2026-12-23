// The town in the middle of the room (the diorama blueprint, at its labelled sizes, 1 mm = 0.1 game m): seven
// buildings on a concrete pad, a pedestrian bridge, a wing's outside stairs and deck, a walled courtyard, a
// propane tank, street lamps and shipping containers in among them. The forest grows round its south and east
// edges (world/roomForest.js keeps clear of it: TOWN.keepOut).
//
//  - Every building is a ground floor and a terrace: doors and open windows on the ground floor (shot and seen
//    through), a concrete floor, and a flight of stairs up through a hatch to a flat roof terrace with a parapet
//    round it (TERRACE m up, all the same height). The gas station is a canopy on four posts over two pump islands
//    and a kiosk; the garage has a wide door.
//  - BLDG 4's and the middle-left wing's terraces are joined by the bridge (through gaps in their parapets), and
//    the wing has a deck off its side at the terrace's height with two flights of stairs down.
//  - All of it is plain boxes, made here (no model files), merged into a few meshes for each building, and
//    solid (world/solids.js: walls, floors, steps), so the soldiers' walkable grid and the multiplayer server's
//    map (tools/export-map.cjs) have it too.
//
// Everything is placed from the layout's own numbers (mm on the plan from the pad's north-west corner, +x to the
// east, +z to the south, the room's front): TOWN below. buildTown({ scene, solids }) -> { root, boxes (Box3s on
// the floor, for roomFree), loot ([x, z, y, yaw] spots inside), keepOut (for the forest) }.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildContainer, buildOpenContainer, CONTAINER } from './container.js';
import { buildHouse, hasHouse, wallFor, wallPieces } from './houses.js';
import { stoneFlight, stoneCopies, STONE_RISERS, hasStoneStairs } from './stoneStairs.js';

// The pad's north-west corner in the room (game m): its west edge just clear of the left sofa, its north edge in
// front of the back sofa; 79.1 x 67.6 m. A plan mm is 0.1 m.
const O = { x: -33.5, z: -27 };
export const at = (x, z) => [O.x + x / 10, O.z + z / 10];
const mm = (v) => v / 10;

// The terrace's height (m above the ground: the top of the roof slab), the same on every building, and the
// buildings' height with the parapet round it.
export const TERRACE = 4.5;
const H = TERRACE + 1.0;
// The buildings: plan centre (mm), footprint W x D (mm), height (m, roof parapet included), the floors' levels
// (m above the ground: just the ground floor), its colour, the doors on the ground floor (side: n s e w, where along it from the
// building's middle, m) and which inside wall the stairs run along. `house`: a house model stands there instead,
// fitted to the footprint, its door where the first door was (world/houses.js; the plain building if it doesn't load).
export const BUILDINGS = [
  { name: 'BLDG 4', x: 222.1, z: 76.1, w: 180, d: 120, h: H, levels: [0], color: 0xa85646, doors: [['s', 3], ['e', 0]], stairs: 'w', bridgeDoor: ['s', -6.5] },
  { name: 'Gas station', x: 474.1, z: 75, w: 140, d: 120, h: 8.5, kind: 'canopy', color: 0xe2c880, house: 'fuelstop', grow: 1.3 },
  { name: 'Garage', x: 640.1, z: 75, w: 150, d: 110, h: H, levels: [0], color: 0x767e8c, house: 'subwayhouse2', doors: [['w', 2]], bay: ['s', 0, 6.5, 3.6], stairs: 'e' },
  { name: 'Middle-left wing', x: 60, z: 264.6, w: 90, d: 130, h: H, levels: [0], color: 0xba8a6c, doors: [['e', -3], ['s', 1]], stairs: 'w', bridgeDoor: ['n', 2.5], deckDoor: ['e', 3.2] },
  { name: 'BLDG 2', x: 342.9, z: 245.7, w: 160, d: 140, h: H, levels: [0], color: 0xc47658, doors: [['n', 2], ['s', -2]], stairs: 'w' },
  { name: 'BLDG 3', x: 560, z: 241.7, w: 150, d: 100, h: H, levels: [0], color: 0x96a492, house: 'stonehouse4', doors: [['w', 1.5], ['s', 2]], stairs: 'e' },
  { name: 'BLDG 1', x: 256.4, z: 487.3, w: 150, d: 120, h: H, levels: [0], color: 0xa66250, house: 'house1', doors: [['n', -2], ['w', 1]], stairs: 'e', ribbed: 0.4 },
];
// The courtyard (low walls, 3 m, open in the middle of each side), the propane tank (Ø 3.5 m, 11.5 m tall).
export const COURTYARD = { x: 590.9, z: 393.4, w: 140, d: 110, h: 3, t: 0.5, arm: [4.5, 3.5] };
export const TANK = { x: 758.7, z: 84.7, r: 1.75, h: 11.5 };
// The water tower standing for it: fitted to this square (plan mm), so it comes out about TANK.h tall.
export const TANK_MODEL = { w: 52, d: 52 };
// The bridge: from BLDG 4's south face to the wing's north face (plan mm), 4 m wide, its deck level with their
// terraces.
export const BRIDGE = { a: [157.1, 136.1], b: [85, 199.6], w: 4, y: TERRACE };
// The wing's deck off its east side at the terrace's height (plan mm, x0 z0 x1 z1), a flight down to the north along its east
// end and one down to the south from its west end.
export const DECK = { rect: [105, 274.9, 175, 317.3], y: TERRACE, flights: [{ rect: [175, 238, 196, 317.3], down: 'n' }, { rect: [106.4, 317.3, 129.3, 375], down: 's' }] };
// The street lamps (plan mm; 6 m posts: their height wasn't given).
export const LAMPS = [[112.1, 153.5], [542.8, 162.6], [499.3, 380.3], [30.8, 546.3], [432.8, 552.1], [133.9, 580.7]];
export const LAMP_H = 6;
// The shipping containers (plan mm, their length 60 mm a 20-foot one, 122 a 40-foot one, turned `rot` degrees
// from lying along +x, clockwise seen from above), and their colours.
export const CONTAINERS = [
  [348.1, 115.7, 60, 70, 0xb04030], [91.2, 147.5, 60, 0, 0x345c96], [701.7, 157.4, 122, 0, 0x8a8f92], [678.5, 206.7, 60, 30, 0xb04030],
  [235.3, 256.6, 60, 85, 0xd67c30], [460.3, 311.5, 60, 70, 0x427c48], [703.1, 317.3, 60, 90, 0x8a8f92], [252.4, 357.1, 60, -50, 0x345c96],
  [344.6, 394, 122, 30, 0x345c96], [76.6, 458.1, 60, 90, 0x783440], [422.5, 483.3, 60, -50, 0xd67c30], [501.5, 498.2, 122, 65, 0x8a8f92],
  [611.5, 515.4, 60, -30, 0xd67c30], [167.1, 607, 60, 0, 0xd67c30], [250.7, 597.9, 60, -40, 0xd67c30], [404.2, 601.3, 122, 22, 0x783440],
  [283.9, 647.1, 60, 0, 0x345c96], [373.3, 649.4, 60, 0, 0x345c96],
];
// How many of the containers stand open, their doors swung back: an empty steel box to walk into
// (world/container.js buildOpenContainer; the town picks those with room in front of their doors).
export const OPEN_CONTAINERS = 6;
// The pad: concrete under the buildings, its south band and its east strip left to the forest (plan mm).
export const PAD = [[0, 0], [791, 0], [791, 200], [696, 200], [696, 546], [0, 546]];
const WALL = 0.3, SLAB = 0.3, PARAPET = 1.0, STEP_RISE = 0.3, FLIGHT_W = 1.4, LANDING = 1.2;

// Where the forest must not grow: each building, the courtyard, the tank, the bridge and the deck with its
// stairs, grown by 2 m ([x0, z0, x1, z1] game m; the bridge as a strip [ax, az, bx, bz, half width]).
export function keepOut(m = 2) {
  const r = (x, z, w, d) => { const [cx, cz] = at(x, z); return [cx - mm(w) / 2 - m, cz - mm(d) / 2 - m, cx + mm(w) / 2 + m, cz + mm(d) / 2 + m]; };
  const rect = ([x0, z0, x1, z1]) => { const [a, b] = at(x0, z0), [c, d] = at(x1, z1); return [a - m, b - m, c + m, d + m]; };
  return {
    rects: [...BUILDINGS.map((b) => r(b.x, b.z, b.w, b.d)), r(COURTYARD.x, COURTYARD.z, COURTYARD.w, COURTYARD.d), r(TANK.x, TANK.z, TANK.r * 20, TANK.r * 20),
      rect(DECK.rect), ...DECK.flights.map((f) => rect(f.rect))],
    strips: [[...at(...BRIDGE.a), ...at(...BRIDGE.b), BRIDGE.w / 2 + m]],
  };
}
export function inKeepOut(x, z, k = keepOut()) {
  if (k.rects.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) return true;
  return k.strips.some(([ax, az, bx, bz, r]) => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < r;
  });
}
// On the pad (its concrete)?
export function onPad(x, z) {
  const px = (x - O.x) * 10, pz = (z - O.z) * 10;
  let ins = false;
  for (let i = 0, j = PAD.length - 1; i < PAD.length; j = i++) {
    const [xi, zi] = PAD[i], [xj, zj] = PAD[j];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}

// ---- textures: painted once, small, tiling (world-space UVs: 2 m a repeat) ----
function canvasTex(w, h, paint, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let rnd = 1;
const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
let MATS = null;
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false }); // (what collides but isn't drawn)
function materials() {
  if (MATS) return MATS;
  rnd = 11;
  // Painted render: pale with soft blotches and a few cracks (tinted by each building's colour).
  const plaster = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '90,80,70'},${0.03 + R() * 0.05})`; const r = 6 + R() * 28; g.beginPath(); g.arc(R() * w, R() * h, r, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(70,60,50,0.25)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) { let x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 30; y += R() * 18; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(60,50,40,0.18)'; g.fillRect(0, h - 10, w, 10); // (a band of grime at the foot of each 2 m)
  });
  // Concrete: slabs with joints, stains and oil spots (the pad and the floors).
  const concrete = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '60,55,50'},${0.03 + R() * 0.06})`; g.fillRect(R() * w, R() * h, 2 + R() * 10, 2 + R() * 10); }
    for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(40,35,30,0.12)'; g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 20, 6 + R() * 12, R() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(70,66,60,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
  });
  // Ribbed steel (the garage's walls, BLDG 1's annex roof, the canopy's fascia).
  const ribs = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#d4d6d6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = '#eef0f0'; g.fillRect(i * 16 + 2, 0, 5, h); g.fillStyle = '#a4a8a8'; g.fillRect(i * 16 + 10, 0, 4, h); }
  });
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  MATS = {
    plaster, concrete, ribs,
    floor: std({ map: concrete, color: 0xd8d2c6 }),
    pad: std({ map: concrete, color: 0xf0ece2 }),
    roof: std({ map: concrete, color: 0x8f8c86 }),
    trim: std({ color: 0x4a4540 }),
    steel: std({ map: ribs, color: 0xb8bcbe, roughness: 0.6, metalness: 0.3 }),
    stairs: std({ map: concrete, color: 0x9c968c }),
    wood: std({ color: 0x7a5534, roughness: 0.85 }),
    rail: std({ color: 0x2f3436, roughness: 0.5, metalness: 0.4 }),
    tank: std({ color: 0xeeeee8, roughness: 0.45, metalness: 0.2 }),
    pump: std({ color: 0xc8402e, roughness: 0.6 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe6a8 }),
    walls: new Map(), // (one for each building's colour)
  };
  return MATS;
}
const wallMat = (color, ribbed = false) => {
  const M = materials(), key = color + (ribbed ? 'r' : '');
  if (!M.walls.has(key)) M.walls.set(key, new THREE.MeshStandardMaterial({ map: ribbed ? M.ribs : M.plaster, color, roughness: ribbed ? 0.6 : 0.92, metalness: ribbed ? 0.3 : 0 }));
  return M.walls.get(key);
};

// ---- boxes, collected by material and merged ----
// A box's UVs from where its faces are (2 m a repeat, so a texture runs on across boxes of any size).
function boxGeo(x0, y0, z0, x1, y1, z1, tile = 2) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const u = ay > 0.5 ? p.getX(i) : ax > 0.5 ? p.getZ(i) : p.getX(i), v = ay > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / tile, v / tile);
  }
  return g;
}
class Kit {
  constructor() { this.sets = new Map(); }
  box(mat, x0, y0, z0, x1, y1, z1, ghost = false) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    const k = mat.uuid + (ghost ? 'g' : '');
    if (!this.sets.has(k)) this.sets.set(k, { mat, ghost, geos: [] });
    this.sets.get(k).geos.push(boxGeo(x0, y0, z0, x1, y1, z1));
  }
  geo(mat, g, ghost = false) {
    const k = mat.uuid + (ghost ? 'g' : '');
    if (!this.sets.has(k)) this.sets.set(k, { mat, ghost, geos: [] });
    this.sets.get(k).geos.push(g.index ? g.toNonIndexed() : g);
  }
  build(group, name) {
    for (const { mat, ghost, geos } of this.sets.values()) {
      const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      const m = new THREE.Mesh(merged, mat);
      m.name = name; m.castShadow = m.receiveShadow = true;
      if (ghost) m.userData.ghost = true;
      group.add(m);
    }
  }
}

// A wall from (u0..u1) along its face, (y0..y1) up, with rectangular holes [u0, u1, v0, v1]: the solid parts as
// boxes (cut into columns at the holes' edges). put(ua, ub, va, vb) adds one.
function holedWall(u0, u1, y0, y1, holes, put) {
  const cuts = [...new Set([u0, u1, ...holes.flatMap((h) => [h[0], h[1]]).filter((u) => u > u0 && u < u1)])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
    const open = holes.filter((h) => h[0] < mid && h[1] > mid).map((h) => [Math.max(y0, h[2]), Math.min(y1, h[3])]).sort((p, q) => p[0] - q[0]);
    let y = y0;
    for (const [v0, v1] of open) { if (v0 > y) put(a, b, y, v0); y = Math.max(y, v1); }
    if (y < y1) put(a, b, y, y1);
  }
}
// A slab (x0..x1, z0..z1) at top y, thickness t, with rectangular holes [x0, z0, x1, z1].
function holedSlab(kit, mat, x0, z0, x1, z1, y, t, holes) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[2]]).filter((v) => v > x0 && v < x1)])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], mid = (a + b) / 2;
    const open = holes.filter((h) => h[0] < mid && h[2] > mid).map((h) => [Math.max(z0, h[1]), Math.min(z1, h[3])]).sort((p, q) => p[0] - q[0]);
    let z = z0;
    for (const [v0, v1] of open) { if (v0 > z) kit.box(mat, a, y - t, z, b, y, v0); z = Math.max(z, v1); }
    if (z < z1) kit.box(mat, a, y - t, z, b, y, z1);
  }
}

// One building, in its own space (its middle on the ground at 0): returns { group, loot }.
function building(b) {
  const M = materials(), kit = new Kit(), W = mm(b.w), D = mm(b.d), hx = W / 2, hz = D / 2, T = WALL;
  const wall = wallMat(b.color), loot = [];
  const top = b.h - PARAPET; // the roof's top (the parapet round it up to b.h)
  const levels = b.levels ?? [0], nf = levels.length;
  // The stairs: alternate between two columns along the stair wall, each flight running the other way, so each
  // one starts where the last came up (and nobody climbs under the next). Holes in each slab over the flight
  // that comes up through it.
  const side = b.stairs ?? 'w', sx = side === 'w' ? -1 : 1, colX = (c) => { const a = sx * (hx - T) - sx * c * FLIGHT_W, o = a - sx * FLIGHT_W; return [Math.min(a, o), Math.max(a, o)]; };
  const zA = -hz + T + LANDING, zB = hz - T - LANDING, holes = new Map(); // (level index -> slab holes)
  const flights = [], stone = [], SM = hasStoneStairs() ? HIDDEN : M.stairs; // (the steps: hidden under a stone flight, world/stoneStairs.js)
  const ups = b.kind === 'canopy' ? [] : [...levels.slice(1), top]; // (up to each floor, and the terrace)
  let from = 0;
  ups.forEach((to, i) => {
    const rise = to - from, copies = stoneCopies(rise, STEP_RISE), n = STONE_RISERS * copies, r = rise / n, tread = Math.min(0.34, (zB - zA) / n), run = tread * n;
    const [x0, x1] = colX(i % 2), north = i % 2 === 0; // (the first flight goes south, the next north, ...)
    const s0 = north ? zA : zB - 0; // where it starts (at the bottom)
    for (let k = 0; k < n; k++) {
      const za = north ? s0 + k * tread : s0 - (k + 1) * tread, zb = za + tread;
      kit.box(SM, x0, from, za, x1, from + (k + 1) * r, zb);
    }
    stone.push({ x0, x1, a0: s0, a1: north ? s0 + run : s0 - run, y0: from, y1: to, copies });
    const z0 = north ? s0 : s0 - run, z1 = north ? s0 + run : s0;
    flights.push({ i: i + 1, hole: [x0, z0, x1, z1], col: i % 2, arrive: north ? 1 : 0, y: to, from: from, walk: [(x0 + x1) / 2, north ? s0 - LANDING / 2 : s0 + LANDING / 2, north ? s0 + run + LANDING / 2 : s0 - run - LANDING / 2] });
    from = to;
  });
  for (const f of flights) (holes.get(f.i) ?? holes.set(f.i, []).get(f.i)).push(f.hole);
  // Floors: the ground floor's (a step up), each level's slab and the roof's.
  if (b.kind !== 'canopy') {
    kit.box(M.floor, -hx, 0, -hz, hx, 0.15, hz);
    levels.forEach((y, i) => { if (i > 0) holedSlab(kit, M.floor, -hx + T, -hz + T, hx - T, hz - T, y, SLAB, holes.get(i) ?? []); });
    // The roof: concrete, its east part ribbed steel on BLDG 1 (the annex), the hatch over the last flight.
    const roofHoles = holes.get(nf) ?? [];
    if (b.ribbed) {
      const xr = hx - W * b.ribbed;
      holedSlab(kit, M.roof, -hx + T, -hz + T, xr, hz - T, top, 0.4, roofHoles.filter((h) => h[0] < xr));
      holedSlab(kit, wallMat(0x8d9294, true), xr, -hz + T, hx - T, hz - T, top, 0.4, roofHoles.filter((h) => h[0] >= xr));
    } else holedSlab(kit, M.roof, -hx + T, -hz + T, hx - T, hz - T, top, 0.4, roofHoles);
    // A rail round each opening (1 m, solid): along its open long sides and across the end the flight doesn't
    // come up at (the wall side of the column by the wall has the wall).
    for (const { hole: [x0, z0, x1, z1], col, arrive, y } of flights) {
      const wallSide = sx < 0 ? x0 : x1, inner = sx < 0 ? x1 : x0, rh = 1.0, t2 = 0.06;
      kit.box(M.rail, inner - t2, y, z0, inner + t2, y + rh, z1);
      if (col === 1) kit.box(M.rail, wallSide - t2, y, z0, wallSide + t2, y + rh, z1);
      const ze = arrive ? z0 : z1; // (the far end from where it arrives)
      kit.box(M.rail, x0, y, ze - t2, x1, y + rh, ze + t2);
    }
  }
  // The walls, floor by floor: windows on every floor (1.4 m square, 1 m off the floor, about every 3.5 m),
  // doors on the ground floor, gaps in the parapet onto the bridge and the deck (level with the terrace). Each face from end to end: the north and
  // south faces run the whole width, the east and west between them.
  const faces = { n: { len: W, at: (u0, u1, y0, y1) => [u0, y0, -hz, u1, y1, -hz + T] }, s: { len: W, at: (u0, u1, y0, y1) => [u0, y0, hz - T, u1, y1, hz] },
    w: { len: D - 2 * T, at: (u0, u1, y0, y1) => [-hx, y0, u0, -hx + T, y1, u1] }, e: { len: D - 2 * T, at: (u0, u1, y0, y1) => [hx - T, y0, u0, hx, y1, u1] } };
  const mat = b.name === 'Garage' ? wallMat(b.color, true) : wall;
  if (b.kind !== 'canopy') for (const [f, F] of Object.entries(faces)) {
    const hl = F.len / 2, holes = [];
    const doorAt = (u, y, w = 1.6, h = 2.6) => holes.push([u - w / 2, u + w / 2, y + 0.15, y + h]);
    for (const [s, u] of b.doors ?? []) if (s === f) doorAt(u, 0);
    const gap = (u, w) => holes.push([u - w / 2, u + w / 2, top - 0.01, b.h + 1]);
    if (b.bridgeDoor?.[0] === f) gap(b.bridgeDoor[1], 2.4);
    if (b.deckDoor?.[0] === f) gap(b.deckDoor[1], 2.0);
    if (b.bay?.[0] === f) holes.push([b.bay[1] - b.bay[2] / 2, b.bay[1] + b.bay[2] / 2, 0.15, b.bay[3]]);
    const nwin = Math.max(1, Math.floor((F.len - 2) / 3.5));
    for (let i = 0; i < levels.length; i++) {
      const y = levels[i] + (i === 0 ? 0.15 : 0), y1 = i + 1 < levels.length ? levels[i + 1] : top;
      if (y1 - y < 3) continue;
      for (let k = 0; k < nwin; k++) {
        const u = -hl + (k + 0.5) * (F.len / nwin), w0 = u - 0.7, w1 = u + 0.7;
        if (holes.some((h) => h[0] < w1 + 0.4 && h[1] > w0 - 0.4 && h[2] < y + 2.4 && h[3] > y + 1)) continue; // (not into a door)
        if (b.name === 'Garage' && i === 0) { holes.push([w0, w1, y1 - 2, y1 - 0.8]); continue; } // (high windows in the garage)
        holes.push([w0, w1, y + 1, y + 2.4]);
      }
    }
    holedWall(-hl, hl, 0, b.h, holes, (u0, u1, y0, y1) => kit.box(y0 >= top - 0.01 ? wall : mat, ...F.at(u0, u1, y0, y1)));
    // Sills under the windows and a dark band at each floor's level (the slab's edge), seen only.
    for (const h of holes) if (h[2] > 0.5 && h[3] - h[2] < 2) { const [x0, , z0, x1, , z1] = F.at(h[0] - 0.1, h[1] + 0.1, 0, 0); const o = 0.12; kit.box(M.trim, x0 - (f === 'w' ? o : 0), h[2] - 0.12, z0 - (f === 'n' ? o : 0), x1 + (f === 'e' ? o : 0), h[2], z1 + (f === 's' ? o : 0), true); }
  }
  // The parapet's coping, and a band at each upper floor (seen only).
  if (b.kind !== 'canopy') {
    const o = 0.08;
    kit.box(M.trim, -hx - o, b.h, -hz - o, hx + o, b.h + 0.12, -hz + T + o, true); kit.box(M.trim, -hx - o, b.h, hz - T - o, hx + o, b.h + 0.12, hz + o, true);
    kit.box(M.trim, -hx - o, b.h, -hz, -hx + T + o, b.h + 0.12, hz, true); kit.box(M.trim, hx - T - o, b.h, -hz, hx + o, b.h + 0.12, hz, true);
  }
  // The garage's roller door, half up (its slats over the top of the bay).
  if (b.bay) { const [, u, w, h] = b.bay; kit.box(M.steel, u - w / 2, h - 1.2, hz - 0.2, u + w / 2, h, hz - 0.05, true); }
  // The gas station: the canopy on four posts, two pump islands, the kiosk at the back (a room with a door).
  if (b.kind === 'canopy') {
    kit.box(M.roof, -hx, b.h - 0.9, -hz, hx, b.h - 0.1, hz);
    for (const [a0, c0, a1, c1] of [[-hx, -hz, hx, -hz + 0.1], [-hx, hz - 0.1, hx, hz], [-hx, -hz, -hx + 0.1, hz], [hx - 0.1, -hz, hx, hz]]) kit.box(M.steel, a0 - 0.05, b.h - 1.0, c0 - 0.05, a1 + 0.05, b.h, c1 + 0.05); // (the fascia round its edge)
    for (const px of [-hx + 1.5, hx - 1.5]) for (const pz of [-hz + 1.5, hz - 1.5]) kit.box(M.trim, px - 0.3, 0, pz - 0.3, px + 0.3, b.h - 0.9, pz + 0.3);
    kit.box(M.floor, -hx, 0, -hz, hx, 0.12, hz);
    for (const px of [-2.5, 2.5]) { kit.box(M.floor, px - 0.9, 0.12, -0.5, px + 0.9, 0.35, 3.5); for (const pz of [0.4, 2.6]) kit.box(M.pump, px - 0.4, 0.35, pz - 0.3, px + 0.4, 2.0, pz + 0.3); }
    const kx = 3, k0 = -hz + 0.5, k1 = -hz + 4.5, kh = 3.6, kw = wallMat(0xf2efe6);
    const kf = { n: [[-kx, kx], k0, 'z'], s: [[-kx, kx], k1, 'z'] };
    for (const [f, [[u0, u1], zz]] of Object.entries(kf)) holedWall(u0, u1, 0.12, kh, f === 's' ? [[-0.8, 0.8, 0.12, 2.5], [1.2, 2.6, 1, 2.2], [-2.6, -1.2, 1, 2.2]] : [], (a, c, y0, y1) => kit.box(kw, a, y0, zz - 0.15, c, y1, zz + 0.15));
    for (const xx of [-kx, kx]) kit.box(kw, xx - 0.15, 0.12, k0, xx + 0.15, kh, k1);
    kit.box(M.roof, -kx - 0.3, kh, k0 - 0.3, kx + 0.3, kh + 0.3, k1 + 0.3);
    loot.push([0, (k0 + k1) / 2, 0.12, 0]);
  }
  // Loot: one spot on the ground floor, by the wall away from the stairs, and one on the terrace.
  if (b.kind !== 'canopy') {
    levels.forEach((y, i) => loot.push([-sx * (hx - T - 1.2), (i % 2 ? -1 : 1) * (hz - T - 1.2), y + (i === 0 ? 0.15 : 0), 0]));
    loot.push([0, 0, top, 0]);
  }
  const group = new THREE.Group();
  group.name = 'town_' + b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  kit.build(group, group.name);
  for (const f of stone) { const m = stoneFlight(f); if (m) group.add(m); }
  return { group, loot, flights };
}

// The bridge: a deck with rails each side, on two beams; between a and b (game m, x z), at y.
function bridge(M) {
  const [ax, az] = at(...BRIDGE.a), [bx, bz] = at(...BRIDGE.b), L = Math.hypot(bx - ax, bz - az) + 0.8, hw = BRIDGE.w / 2, y = BRIDGE.y;
  const g = new THREE.Group(), k = new Kit();
  k.box(M.wood, -hw, y - 0.3, -L / 2, hw, y, L / 2);
  k.box(M.rail, -hw, y - 0.9, -L / 2, -hw + 0.3, y - 0.3, L / 2); k.box(M.rail, hw - 0.3, y - 0.9, -L / 2, hw, y - 0.3, L / 2);
  for (const s of [-1, 1]) {
    k.box(M.rail, s * hw - 0.08, y, -L / 2 + 0.4, s * hw + 0.08, y + 1.1, L / 2 - 0.4); // (the rail: a solid low wall of bars, read as one)
    for (let z = -L / 2 + 0.6; z < L / 2 - 0.4; z += 1.6) k.box(M.rail, s * hw - 0.1, y, z - 0.1, s * hw + 0.1, y + 1.2, z + 0.1, true);
  }
  k.build(g, 'town_bridge');
  g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = Math.atan2(bx - ax, bz - az);
  return g;
}

// A flight of stairs in a rect (game m, x0 z0 x1 z1), from the ground up to y, going down towards `down`.
function flight(kit, M, [x0, z0, x1, z1], y, down, group) {
  const along = down === 'n' || down === 's', len = along ? z1 - z0 : x1 - x0, copies = stoneCopies(y, 0.3), n = STONE_RISERS * copies, r = y / n, tread = len / n;
  const SM = hasStoneStairs() ? HIDDEN : M.stairs;
  for (let k = 0; k < n; k++) {
    const h = (n - k) * r, a = k * tread, b2 = a + tread; // (k = 0: the top step, at the deck)
    if (down === 's') kit.box(SM, x0, 0, z0 + a, x1, h, z0 + b2);
    else if (down === 'n') kit.box(SM, x0, 0, z1 - b2, x1, h, z1 - a);
  }
  const m = stoneFlight({ x0, x1, a0: down === 's' ? z1 : z0, a1: down === 's' ? z0 : z1, y0: 0, y1: y, copies });
  if (m) group.add(m);
  // Its rails (the open sides).
  for (const xx of [x0, x1]) kit.box(M.rail, xx - 0.05, 0, z0, xx + 0.05, 0.1, z1, true);
}

// The flights up a house model (it's closed: no way in). Its solid copy is read from above on a grid of CELL m to
// find its roofs: the main roof (the biggest flat part over 2.5 m) and the top (the highest flat part, if it's more
// than a step above the main roof). A flight goes straight at a wall: from the ground up to the main roof's edge,
// and from the main roof up to the top's, where its whole width meets the edge and the run in front of it is clear
// (on the ground: on the pad, out of the other buildings, containers and lamps, `avoid`; on a roof: flat), the
// nearest the middle of that side. Steps about ROOF_STEP m. -> [{ x0, x1, a0, a1, y0, y1, axis, copies }]
const CELL = 0.5, ROOF_W = 1.8, ROOF_TREAD = 0.34, ROOF_STEP = 0.28;
function houseStairs(h, avoid) {
  const solids = []; h.group.traverse((o) => { if (o.isMesh && o.name === 'house_solid') solids.push(o); });
  const box = h.box, rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const height = (x, z) => {
    if (x < box.min.x - 0.1 || x > box.max.x + 0.1 || z < box.min.z - 0.1 || z > box.max.z + 0.1) return 0.06;
    rc.set(o.set(x, box.max.y + 5, z), down); const hit = rc.intersectObjects(solids, false)[0];
    return hit ? hit.point.y : 0.06;
  };
  // The roof's levels: heights over 2.5 m in clusters (within 0.4 m of each other), with their areas.
  const xs = [], zs = [];
  for (let x = box.min.x + CELL / 2; x < box.max.x; x += CELL) xs.push(x);
  for (let z = box.min.z + CELL / 2; z < box.max.z; z += CELL) zs.push(z);
  const H = zs.map((z) => xs.map((x) => height(x, z)));
  const hs = H.flat().filter((y) => y > 2.5).sort((a, b) => a - b), levels = [];
  for (const y of hs) { const l = levels[levels.length - 1]; if (l && y - l.last < 0.4) { l.n++; l.last = y; l.sum += y; } else levels.push({ n: 1, last: y, sum: y }); }
  levels.forEach((l) => (l.y = l.sum / l.n));
  if (!levels.length) return [];
  const main = levels.reduce((a, b) => (b.n > a.n ? b : a)), top = levels.filter((l) => l.n * CELL * CELL >= 3).reduce((a, b) => (b.y > a.y ? b : a), main);
  const free = (x, z) => onPad(x, z) && !avoid.some((b) => x > b.min.x - 0.8 && x < b.max.x + 0.8 && z > b.min.z - 0.8 && z < b.max.z + 0.8);
  const out = [];
  // One flight from level `base` (null: the ground) up to `to`.
  const find = (base, to) => {
    const y0 = base ? base.y : 0.06, copies = stoneCopies(to.y - y0, ROOF_STEP), run = STONE_RISERS * copies * ROOF_TREAD, best = { score: -Infinity };
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // (the way up: towards the wall)
      const axis = dx ? 'x' : 'z', d = dx || dz, mid = axis === 'x' ? (box.min.z + box.max.z) / 2 : (box.min.x + box.max.x) / 2;
      const acrossList = axis === 'x' ? zs : xs;
      for (const c of acrossList) {
        // March towards the wall along this line from outside the house (or across the roof) to the edge of `to`.
        const c0 = c - ROOF_W / 2, c1 = c + ROOF_W / 2, P = (a, cc) => (axis === 'x' ? [a, cc] : [cc, a]);
        const start = axis === 'x' ? (d > 0 ? box.min.x - run - 1.5 : box.max.x + run + 1.5) : (d > 0 ? box.min.z - run - 1.5 : box.max.z + run + 1.5);
        const end = axis === 'x' ? (d > 0 ? box.max.x : box.min.x) : (d > 0 ? box.max.z : box.min.z);
        let edge = null;
        for (let a = start; (end - a) * d > 0; a += d * 0.1) {
          const ys = [c0 + 0.1, c, c1 - 0.1].map((cc) => height(...P(a, cc)));
          if (ys.every((y) => y > to.y - 0.35 && y < to.y + 1.3)) { edge = a; break; } // (a parapet: on it, and down inside)
          if (ys.some((y) => y > to.y + 1.3)) break; // (something taller in the way first: not this roof's edge)
        }
        if (edge === null) continue;
        const a1 = edge + d * 0.15, a0 = a1 - d * run, foot = a0 - d * 1.0;
        // The run and a metre in front of its foot: clear, at the base's level.
        let ok = true;
        for (let a = foot; ok && (edge - 1.0 * d - a) * d > 0; a += d * CELL / 2) for (const cc of [c0, c, c1]) {
          const [x, z] = P(a, cc), y = height(x, z);
          if (base ? Math.abs(y - y0) > 0.45 : y > 0.4) { ok = false; break; }
          if (!base && !free(x, z)) { ok = false; break; }
        }
        if (!ok) continue;
        // The top: the edge's height a little in from it, standable and level with the roof past it.
        const yTop = height(...P(edge + d * 0.3, c)), inner = height(...P(edge + d * 1.2, c));
        if (yTop < to.y - 0.5 || yTop > to.y + 1.3 || inner < yTop - 1.3 || inner > yTop + 0.5) continue;
        const score = -Math.abs(c - mid) - (base ? 0 : 0.01 * Math.abs(run));
        if (score > best.score) Object.assign(best, { score, f: { x0: c0, x1: c1, a0, a1, y0, y1: yTop, axis, copies } });
      }
    }
    return best.f ?? null;
  };
  const f1 = find(null, main);
  if (f1) out.push(f1);
  // (no way up to the main roof: straight up to the top instead, and down onto the main roof from there)
  if (top !== main && (!f1 || top.y - main.y > 0.68)) { const f2 = f1 ? find(main, top) : find(null, top); if (f2) out.push(f2); }
  if (!out.length) console.warn('no stairs up the house at', box.getCenter(o).x.toFixed(1));
  return out;
}

export function buildTown({ scene, solids }) {
  const M = materials(), root = new THREE.Group(), loot = [], boxes = [], stairs = [], houses = [];
  root.name = 'town';
  // The pad: a thin slab of concrete (its top 6 cm up: stepped onto).
  {
    const shape = new THREE.Shape(PAD.map(([x, z]) => new THREE.Vector2(...at(x, z))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
    g.rotateX(Math.PI / 2); g.translate(0, 0.06, 0); // (the shape's y is the world's z)
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4); // (4 m slabs)
    const pad = new THREE.Mesh(g, M.pad); pad.name = 'town_pad'; pad.receiveShadow = true;
    root.add(pad);
  }
  for (const b of BUILDINGS) {
    if (b.house && hasHouse(b.house)) {
      const h = buildHouse(b, at(b.x, b.z));
      root.add(h.group); loot.push(...h.loot); boxes.push(h.box); houses.push(h);
      continue;
    }
    const { group, loot: l, flights } = building(b), [x, z] = at(b.x, b.z);
    for (const f of flights) stairs.push({ name: b.name, x: x + f.walk[0], z0: z + f.walk[1], z1: z + f.walk[2], y0: f.from + 0.06, y1: f.y + 0.06 });
    group.position.set(x, 0.06, z);
    root.add(group);
    for (const [lx, lz, ly, yaw] of l) loot.push([x + lx, z + lz, ly + 0.06, yaw]);
    boxes.push(new THREE.Box3(new THREE.Vector3(x - mm(b.w) / 2, 0, z - mm(b.d) / 2), new THREE.Vector3(x + mm(b.w) / 2, b.h, z + mm(b.d) / 2)));
  }
  // The courtyard: four L-shaped corners of 3 m walls, open in the middle of each side. Seen: one of four wall
  // models an arm (world/houses.js WALLS, wallPieces; the plain brown walls if they don't load); solid: the arm's
  // box, or the model's own shape (the window wall and the ruin).
  {
    const C = COURTYARD, k = new Kit(), [cx, cz] = at(C.x, C.z), hx = mm(C.w) / 2, hz = mm(C.d) / 2, t = C.t;
    const brown = wallMat(0xa05c46), g = new THREE.Group();
    let arm = 0;
    const wall = (x0, z0, x1, z1) => {
      const W = wallFor(arm++);
      if (!W) { k.box(brown, x0, 0, z0, x1, C.h, z1); return; }
      if (W.boxSolid) k.box(HIDDEN, x0, 0, z0, x1, C.h, z1);
      wallPieces(g, W, x0, z0, x1, z1, C.h);
    };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = cx + sx * hx, z = cz + sz * hz;
      wall(Math.min(x, x - sx * C.arm[0]), Math.min(z, z - sz * t), Math.max(x, x - sx * C.arm[0]), Math.max(z, z - sz * t));
      wall(Math.min(x, x - sx * t), Math.min(z, z - sz * C.arm[1]), Math.max(x, x - sx * t), Math.max(z, z - sz * C.arm[1]));
    }
    k.build(g, 'town_courtyard'); root.add(g);
    g.children.forEach((o) => { if (o.isMesh && o.material === HIDDEN) { o.visible = false; o.castShadow = o.receiveShadow = false; } });
    boxes.push(new THREE.Box3(new THREE.Vector3(cx - hx, 0, cz - hz), new THREE.Vector3(cx + hx, C.h, cz + hz)));
    loot.push([cx, cz, 0.06, 0]);
  }
  // The propane tank on its saddle; or, where its model loads, a rusty water tower on braced legs, as tall
  // (world/houses.js; open between its legs).
  if (hasHouse('watertower')) {
    const M = TANK_MODEL, h = buildHouse({ ...M, house: 'watertower' }, at(TANK.x, TANK.z));
    root.add(h.group); boxes.push(h.box);
  } else {
    const [x, z] = at(TANK.x, TANK.z), k = new Kit(), r = TANK.r, base = 1.0;
    k.box(M.trim, x - r * 0.9, 0, z - r * 0.9, x + r * 0.9, base, z + r * 0.9);
    const body = new THREE.CapsuleGeometry(r, TANK.h - base - 2 * r, 6, 16); body.translate(x, base + (TANK.h - base) / 2, z);
    k.geo(M.tank, body);
    const g = new THREE.Group(); k.build(g, 'town_tank'); root.add(g);
    boxes.push(new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, TANK.h, z + r)));
  }
  // The bridge, and the wing's deck with its two flights.
  {
    const k = new Kit(), g = new THREE.Group();
    root.add(bridge(M));
    const [x0, z0] = at(DECK.rect[0], DECK.rect[1]), [x1, z1] = at(DECK.rect[2], DECK.rect[3]), y = DECK.y;
    k.box(M.wood, x0 - 0.2, y - 0.3, z0, x1, y, z1);
    for (const [px, pz] of [[x1 - 0.3, z0 + 0.3], [x1 - 0.3, z1 - 0.3], [(x0 + x1) / 2, z0 + 0.3], [(x0 + x1) / 2, z1 - 0.3]]) k.box(M.rail, px - 0.15, 0, pz - 0.15, px + 0.15, y - 0.3, pz + 0.15);
    k.box(M.rail, x0, y, z0, x1 - 2.2, y + 1.1, z0 + 0.1); // (its rails: north, south and east sides, open where the flights come up)
    k.box(M.rail, x0 + 2.4, y, z1 - 0.1, x1, y + 1.1, z1);
    for (const f of DECK.flights) { const [a, b2] = at(f.rect[0], f.rect[1]), [c, d] = at(f.rect[2], f.rect[3]); flight(k, M, [a, b2, c, d], y, f.down, g); }
    k.build(g, 'town_deck'); root.add(g);
    for (const f of [DECK.rect, ...DECK.flights.map((f) => f.rect)]) { const [a, b2] = at(f[0], f[1]), [c, d] = at(f[2], f[3]); boxes.push(new THREE.Box3(new THREE.Vector3(a, 0, b2), new THREE.Vector3(c, y, d))); }
  }
  // The street lamps: a post with an arm and a lamp (the post solid, the rest only seen).
  {
    const k = new Kit(), g = new THREE.Group();
    for (const [lx, lz] of LAMPS) {
      const [x, z] = at(lx, lz), h = LAMP_H;
      k.box(M.rail, x - 0.12, 0, z - 0.12, x + 0.12, h, z + 0.12);
      k.box(M.rail, x - 0.06, h - 0.15, z - 0.06, x + 1.2, h, z + 0.06, true);
      k.box(M.rail, x + 0.8, h - 0.35, z - 0.25, x + 1.5, h - 0.15, z + 0.25, true);
      k.box(M.glow, x + 0.85, h - 0.4, z - 0.2, x + 1.45, h - 0.35, z + 0.2, true);
    }
    k.build(g, 'town_lamps'); root.add(g);
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  solids.add(root);
  // The containers (world/container.js, in their colours: solid themselves).
  // Some of the 20-foot ones stand open, to walk into: up to OPEN_CONTAINERS of them, those with the ground in
  // front of their doors clear for 4 m (on the pad, nothing built there, no other container).
  const place = CONTAINERS.map(([cx, cz, len, rot]) => { const [x, z] = at(cx, cz), yaw = Math.PI / 2 - (rot * Math.PI) / 180, l = len > 100 ? CONTAINER.l * 2 : CONTAINER.l; return { x, z, yaw, l, len }; });
  const near = (i, px, pz) => place.some((c, j) => { if (j === i) return false; const dx = px - c.x, dz = pz - c.z, s = Math.sin(-c.yaw), co = Math.cos(-c.yaw); const lx = dx * co + dz * s, lz = -dx * s + dz * co; return Math.abs(lx) < CONTAINER.w / 2 + 0.6 && Math.abs(lz) < c.l / 2 + 0.6; });
  const doorsClear = (i) => { const c = place[i], fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), ax = Math.cos(c.yaw), az = -Math.sin(c.yaw);
    for (let d = 0.5; d <= 4; d += 0.5) for (const s of [-1, 0, 1]) { const px = c.x + fx * (c.l / 2 + d) + ax * s, pz = c.z + fz * (c.l / 2 + d) + az * s;
      if (!onPad(px, pz) || near(i, px, pz) || boxes.some((b) => px > b.min.x - 0.3 && px < b.max.x + 0.3 && pz > b.min.z - 0.3 && pz < b.max.z + 0.3)) return false; }
    return true; };
  let opened = 0;
  for (const [i, [, , , , color]] of CONTAINERS.entries()) {
    const { x, z, yaw, l, len } = place[i], open = len < 100 && opened < OPEN_CONTAINERS && doorsClear(i);
    if (open) opened++;
    boxes.push((open ? buildOpenContainer : buildContainer)(scene, solids, { ...CONTAINER, l, x, z, yaw, color }));
  }
  // Stairs up the house models (they have no way in): outside, from the ground to the main roof and from there to
  // the top (houseStairs), solid steps under stone flights.
  {
    const k = new Kit(), g = new THREE.Group(), lamps = LAMPS.map(([lx, lz]) => { const [x, z] = at(lx, lz); return new THREE.Box3(new THREE.Vector3(x - 0.3, 0, z - 0.3), new THREE.Vector3(x + 0.3, LAMP_H, z + 0.3)); });
    for (const h of houses) for (const f of houseStairs(h, [...boxes.filter((b) => b !== h.box), ...lamps])) {
      const SM = hasStoneStairs() ? HIDDEN : M.stairs, { x0, x1, a0, a1, y0, y1, axis, copies } = f, n = STONE_RISERS * copies;
      for (let i = 0; i < n; i++) {
        const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n, top = y0 + (y1 - y0) * (i + 1) / n;
        if (axis === 'z') k.box(SM, x0, y0, Math.min(p, q), x1, top, Math.max(p, q)); else k.box(SM, Math.min(p, q), y0, x0, Math.max(p, q), top, x1);
      }
      const m = stoneFlight(f); if (m) g.add(m);
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      boxes.push(axis === 'z' ? new THREE.Box3(new THREE.Vector3(x0, 0, lo), new THREE.Vector3(x1, y1, hi)) : new THREE.Box3(new THREE.Vector3(lo, 0, x0), new THREE.Vector3(hi, y1, x1)));
    }
    k.build(g, 'town_house_stairs'); root.add(g); g.updateMatrixWorld(true); solids.add(g);
  }
  root.traverse((o) => { if (o.isMesh && o.material === HIDDEN) { o.visible = false; o.castShadow = o.receiveShadow = false; } });
  return { root, boxes, loot, stairs, keepOut: keepOut() };
}
