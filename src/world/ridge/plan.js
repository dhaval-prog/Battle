// VERDANT RIDGE: the map's plan. Pure data and functions, with no three.js, so it is unit-tested in Node
// (tests/ridge.test.mjs) and the server can use the same numbers later.
//
//  - The forest (forest.glb, its road, the two wooden houses and the towers) stays where it was, in the
//    middle of the map: the Greenfield Forest district. The ground round it is exactly y = 0, as before.
//  - Five more districts round it, joined by roads: Pinewood Village (south), Central Market (east), Ridge
//    Military Base (north-east, on a plateau), Quarry Point (north-west, a stepped pit) and Riverside (west,
//    along a river that runs the length of the map).
//  - Rolling hills between them, the ridge itself (a 16 m hill between the quarry and the base) and
//    mountains that rise at the map's edge.
//
// Axes as in the game: x east, z south (north is -z), y up. Metres.

// ---------------------------------------------------------------------------------------------------------
// Deterministic noise
const fract = (v) => v - Math.floor(v);
function hash2(x, z) { return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
}
export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, z * f) * 2 - 1); n += a; a *= 0.5; f *= 2.03; }
  return s / n; // about -1..1
}
export function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// Signed distance to a rounded rectangle (negative inside).
export function rrect(x, z, cx, cz, hx, hz, r = 0) {
  const qx = Math.abs(x - cx) - hx + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

// ---------------------------------------------------------------------------------------------------------
// The map
// The playable area (an invisible wall stands on its edge) and the terrain's extent (mountains beyond it).
export const PLAY = { x0: -225, x1: 218, z0: -296, z1: 180 };
export const WORLD = { x0: -285, x1: 278, z0: -356, z1: 240 };
// The old play area round the forest (its border, houses and bush ring): kept flat at y = 0.
export const FOREST_ZONE = { cx: -11.5, cz: -58, hx: 76, hz: 75, r: 30, blend: 22 };

// The six districts: where (a rounded rectangle), the height its ground is levelled to, and how it shows on
// the map. label: where the name is written.
export const DISTRICTS = [
  { id: 'forest', name: 'Greenfield Forest', cx: -14.5, cz: -56, hx: 48, hz: 48, h: 0, color: '#3f8f3a', flat: false },
  { id: 'village', name: 'Pinewood Village', cx: 15, cz: 98, hx: 72, hz: 50, r: 18, h: 0, blend: 24, color: '#e9a44c' },
  { id: 'market', name: 'Central Market', cx: 135, cz: -46, hx: 50, hz: 42, r: 14, h: 2.5, blend: 24, color: '#e8665a' },
  { id: 'base', name: 'Ridge Military Base', cx: 105, cz: -214, hx: 66, hz: 50, r: 10, h: 8, blend: 26, color: '#7b8f5a' },
  { id: 'quarry', name: 'Quarry Point', cx: -103, cz: -212, hx: 62, hz: 50, r: 16, h: 5, blend: 22, color: '#b7a38a' },
  { id: 'riverside', name: 'Riverside', cx: -150, cz: -18, hx: 56, hz: 86, r: 20, h: 0.6, blend: 20, color: '#4aa3d8' },
];
export const districtById = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));
// The central landmark: the forest's red and white radio mast (towers.js), at the middle of the map.
export const LANDMARK = { name: 'Ridge Mast', x: -9.75, z: -53.97 };

// Hills (gaussian bumps): the ridge between the quarry and the base, and softer hills to the south.
const HILLS = [
  { x: -12, z: -214, r: 40, h: 16 },   // the Verdant Ridge itself
  { x: 22, z: -238, r: 24, h: 6 },
  { x: -112, z: 118, r: 42, h: 10 },
  { x: 152, z: 98, r: 40, h: 11 },
  { x: -70, z: 150, r: 30, h: 6 },
  { x: 190, z: -140, r: 34, h: 9 },
  { x: -205, z: -140, r: 30, h: 8 },
];

// The river: its middle line x(z), half width of the water, the water's height.
export const RIVER = { level: -0.45, half: 8, depth: 1.25, bank: 7, ford: { z: 46, half: 9, depth: 0.42 } };
export const riverX = (z) => -152 + 9 * Math.sin(z / 62 + 0.5) + 4 * Math.sin(z / 23 + 1.3);

// The quarry's pit: a rounded rectangle, four steps of 3.5 m down to its floor, two ramps.
export const PIT = { cx: -105, cz: -214, hx: 38, hz: 30, r: 12, step: 3.5, bench: 7, levels: 4 };
const RAMPS = [
  { a: [-59, -200], b: [-93, -200], h0: 5, h1: 5 - 14, half: 3.6 }, // from the east rim, down westward
  { a: [-125, -252], b: [-125, -219], h0: 5, h1: 5 - 14, half: 3.6 }, // from the south rim, down northward
];

// Roads: polylines with a width; asphalt or dirt. The forest's own dirt road is in layout.js.
export const ROADS = [
  // Village main street: from the forest road's south end, round the blue house, south through the village.
  { id: 'village-main', kind: 'asphalt', w: 7, pts: [[2.5, -7.1], [15, -6], [22, -2], [24, 12], [20, 40], [16, 80], [14, 120], [12, 152]] },
  // Village cross street (east-west through its middle).
  { id: 'village-cross', kind: 'asphalt', w: 6.5, pts: [[-58, 95], [-20, 95], [15, 95], [60, 95], [84, 97]] },
  // East road: village street to the market, then through it.
  { id: 'east', kind: 'asphalt', w: 7, pts: [[22, -2], [50, -20], [80, -40], [100, -50], [135, -50], [182, -52]] },
  // Market to the base's south gate.
  { id: 'market-base', kind: 'asphalt', w: 6.5, pts: [[156, -50], [156, -90], [140, -130], [122, -160], [116, -176]] },
  // North road: past the red house, to the base's west gate.
  { id: 'north', kind: 'dirt', w: 6, pts: [[12.3, -102.6], [21, -101], [25, -112], [26, -128], [32, -165], [32, -195], [52, -205]] },
  // North-west branch: to the quarry's east rim and down its ramp.
  { id: 'quarry', kind: 'dirt', w: 6, pts: [[26, -128], [4, -150], [-30, -172], [-48, -198], [-59, -200]] },
  // West road: from the forest road's west bend, over the bridge, through Riverside.
  { id: 'west', kind: 'asphalt', w: 6.5, pts: [[-63, -46], [-100, -42], [-152, -40], [-196, -38]] },
  // Riverside's bank road, north to the quarry.
  { id: 'bank', kind: 'dirt', w: 5.5, pts: [[-124, 40], [-120, 0], [-120, -42], [-126, -90], [-134, -140], [-136, -180], [-125, -252]] },
  // Village to Riverside, over the ford.
  { id: 'ford', kind: 'dirt', w: 5.5, pts: [[-58, 95], [-90, 80], [-124, 40], [-150, 46], [-196, 52]] },
  // Village to the market (south-east).
  { id: 'southeast', kind: 'dirt', w: 5.5, pts: [[84, 97], [112, 60], [128, 18], [137, -6], [137, -21]] },
];

// ---------------------------------------------------------------------------------------------------------
// Buildings. type (buildings.js), x, z (its middle), rot: the way its front (door) faces, in degrees
// (0 south (+z), 90 east (+x), 180 north, -90 west). Some carry options (colour, storeys, roof).
export const BUILDINGS = [
  // ---- Pinewood Village (ground 0) ----
  // Main street, west side (fronts east) and east side (fronts west).
  { type: 'house2', x: 2, z: 58, rot: 90, wall: 0xf2c14e, roof: 0xc0392b },
  { type: 'house1', x: 2, z: 76, rot: 90, wall: 0x8fd3f4, roof: 0x34495e },
  { type: 'house2', x: 0, z: 114, rot: 90, wall: 0xf6a5c0, roof: 0x2c6e49 },
  { type: 'house1', x: 0, z: 134, rot: 90, wall: 0xb8e986, roof: 0xa0522d },
  { type: 'house1', x: 34, z: 56, rot: -90, wall: 0xffe0a3, roof: 0x2f5d8a },
  { type: 'house2', x: 33, z: 76, rot: -90, wall: 0xa3d9c9, roof: 0xb03a2e },
  { type: 'house1', x: 30, z: 114, rot: -90, wall: 0xf7b267, roof: 0x3d5a80 },
  { type: 'house2', x: 30, z: 134, rot: -90, wall: 0xd7c0f5, roof: 0x7d3c98 },
  { type: 'garage', x: 2, z: 44, rot: 90, wall: 0xdcdcdc },
  { type: 'garage', x: 34, z: 42, rot: -90, wall: 0xc9e4ff },
  // Cross street.
  { type: 'shop', x: -22, z: 83.5, rot: 0, wall: 0xf4d35e, sign: 'BAKERY' },
  { type: 'shop', x: -22, z: 106.5, rot: 180, wall: 0x9ad1d4, sign: 'GROCER' },
  { type: 'house2', x: -44, z: 83, rot: 0, wall: 0xf28482, roof: 0x264653 },
  { type: 'house1', x: -44, z: 107, rot: 180, wall: 0xcdeac0, roof: 0x8b2f1f },
  { type: 'house1', x: 54, z: 83, rot: 0, wall: 0xffd6a5, roof: 0x1d3557 },
  { type: 'house2', x: 54, z: 107, rot: 180, wall: 0xbde0fe, roof: 0x9b2226 },
  { type: 'house1', x: 72, z: 83, rot: 0, wall: 0xe9edc9, roof: 0x6a4c93 },
  { type: 'shop', x: 72, z: 107.5, rot: 180, wall: 0xff8fab, sign: 'CAFE' },
  // ---- Central Market (ground 2.5) ----
  { type: 'market2', x: 104, z: -72, rot: 0, wall: 0xe76f51, sign: 'MARKET' },
  { type: 'shop', x: 124, z: -70.5, rot: 0, wall: 0x2a9d8f, sign: 'TOOLS' },
  { type: 'restaurant', x: 141, z: -71, rot: 0, wall: 0xf4a261, sign: 'DINER' },
  { type: 'market2', x: 171, z: -72, rot: 0, wall: 0x8ecae6, sign: 'HOTEL' },
  { type: 'shop', x: 106, z: -26.5, rot: 180, wall: 0xffb703, sign: 'PHARMACY' },
  { type: 'market2', x: 126, z: -26, rot: 180, wall: 0xc77dff, sign: 'MALL' },
  { type: 'restaurant', x: 148, z: -27, rot: 180, wall: 0x90be6d, sign: 'PIZZA' },
  { type: 'shop', x: 168, z: -26.5, rot: 180, wall: 0xf28482, sign: 'BOOKS' },
  // ---- Ridge Military Base (ground 8) ----
  { type: 'hangar', x: 78, z: -240, rot: 90 },
  { type: 'warehouse', x: 134, z: -246, rot: 180 },
  { type: 'barracks', x: 72, z: -192, rot: 180 },
  { type: 'barracks', x: 128, z: -193, rot: 180 },
  { type: 'guard', x: 124, z: -178, rot: 0 },
  { type: 'guard', x: 56, z: -217, rot: -90 },
  { type: 'watchtower', x: 54, z: -178, rot: 135 },
  { type: 'watchtower', x: 156, z: -252, rot: -45 },
  { type: 'watchtower', x: 156, z: -178, rot: -135 },
  { type: 'watchtower', x: 54, z: -252, rot: 45 },
  // ---- Quarry Point (rim 5, floor -9) ----
  { type: 'office', x: -71, z: -176, rot: 180, wall: 0xf1c40f },
  { type: 'shed', x: -122, z: -172, rot: 90, wall: 0x95a5a6 },
  { type: 'watchtower', x: -150, z: -256, rot: -135 },
  // ---- Riverside (ground 0.6) ----
  { type: 'house2', x: -106, z: -20, rot: -90, wall: 0xfff1c1, roof: 0x1b4965 },
  { type: 'house1', x: -106, z: 2, rot: -90, wall: 0xf7cad0, roof: 0x2d6a4f },
  { type: 'house1', x: -104, z: -64, rot: -90, wall: 0xcaf0f8, roof: 0x9d0208 },
  { type: 'house2', x: -190, z: -66, rot: 90, wall: 0xffd166, roof: 0x3a5a40 },
  { type: 'house1', x: -190, z: -12, rot: 90, wall: 0xa8dadc, roof: 0x6d597a },
  { type: 'boathouse', x: -164, z: 14, rot: 90, wall: 0x8d6e63 },
  // ---- Greenfield Forest edge (ground 0): wooden shelters in the south-west woods ----
  { type: 'shelter', x: -64, z: 36, rot: 30 },
  { type: 'shelter', x: -28, z: 30, rot: -20 },
  { type: 'shelter', x: 58, z: 20, rot: 200 },
];

// Building footprints (half sizes in their own space, x across the front, z front to back) for the pads and
// for keeping trees and props off them. Must match buildings.js.
export const FOOT = {
  house1: [5, 4.8], house2: [5.5, 5.8], garage: [3.4, 4.6], shop: [6.3, 4.6], market2: [7, 5.5], restaurant: [7, 5.8],
  hangar: [15.5, 14], warehouse: [13, 9.2], barracks: [11, 5], guard: [2.2, 2.2], watchtower: [2.6, 9.4], office: [5, 4],
  shed: [4, 3.5], boathouse: [4.5, 5], shelter: [2.6, 4],
};
export function footprint(b, margin = 0) {
  const [hx, hz] = FOOT[b.type], a = (b.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { x0: b.x - (hx * c + hz * s) - margin, x1: b.x + (hx * c + hz * s) + margin, z0: b.z - (hx * s + hz * c) - margin, z1: b.z + (hx * s + hz * c) + margin };
}

// The base's perimeter fence (gates left open) and the market's plaza, for props.js.
export const BASE_FENCE = { x0: 46, x1: 164, z0: -260, z1: -170, gates: [[116, -170, 12], [46, -205, 12]] };
export const PLAZA = { x0: 112, x1: 162, z0: -44, z1: -34 };
// The bridge over the river (west road) and a footbridge further north.
export const BRIDGES = [
  { x: riverX(-40), z: -40, len: 30, w: 7, deck: 1.6, yaw: Math.atan2(-2, -52) + Math.PI / 2, kind: 'road' },
  { x: riverX(-118), z: -118, len: 24, w: 2.6, deck: 1.2, yaw: Math.PI / 2, kind: 'foot' },
];

// ---------------------------------------------------------------------------------------------------------
// The height of the ground
function natural(x, z) {
  let h = 3.2 * fbm(x / 95 + 3.1, z / 95 - 1.7, 4) + 0.9 * fbm(x / 27, z / 27, 3);
  for (const k of HILLS) h += k.h * Math.exp(-((x - k.x) ** 2 + (z - k.z) ** 2) / (2 * k.r * k.r));
  return h;
}
// Mountains round the edge: from 26 m inside the playable edge, steeper outside it.
function edgeRise(x, z) {
  const e = Math.min(x - PLAY.x0, PLAY.x1 - x, z - PLAY.z0, PLAY.z1 - z); // metres inside (negative: outside)
  if (e > 30) return 0;
  const k = smoothstep(30, -10, e), out = Math.max(0, -e);
  return k * (12 + 6 * fbm(x / 40, z / 40, 3)) + out * 0.55 + Math.max(0, -e - 25) * 0.4 + 10 * smoothstep(0, 60, out) * (0.6 + 0.4 * fbm(x / 60 + 7, z / 60, 3));
}
// Before the roads and the river: hills, the levelled districts, the forest's flat ground.
function shaped(x, z) {
  let h = natural(x, z);
  const fz = rrect(x, z, FOREST_ZONE.cx, FOREST_ZONE.cz, FOREST_ZONE.hx, FOREST_ZONE.hz, FOREST_ZONE.r);
  h = lerp(h, 0, 1 - smoothstep(0, FOREST_ZONE.blend, fz));
  for (const d of DISTRICTS) {
    if (d.flat === false) continue;
    const s = rrect(x, z, d.cx, d.cz, d.hx, d.hz, d.r);
    if (s < d.blend) h = lerp(h, d.h, 1 - smoothstep(0, d.blend, s));
  }
  // Each building's own pad, exactly level.
  for (const b of padList) {
    if (x < b.x0 - 4 || x > b.x1 + 4 || z < b.z0 - 4 || z > b.z1 + 4) continue;
    const s = Math.max(b.x0 - x, x - b.x1, b.z0 - z, z - b.z1);
    h = lerp(h, b.h, 1 - smoothstep(0, 4, s));
  }
  return h;
}
const padList = [];

// Roads: sampled every 3 m with the shaped ground's height, smoothed along the road; the ground near a road
// is eased to that line (level across it, gentle along it).
const ROAD_STEP = 3;
const roadSegs = []; // { ax, az, bx, bz, ha, hb, half, kind, road }
const segGrid = new Map();
const SEG_CELL = 16;
const skey = (i, j) => i * 100003 + j;
function nearSegs(x, z) { return segGrid.get(skey(Math.floor(x / SEG_CELL), Math.floor(z / SEG_CELL))) ?? []; }

// Quarry pit: the step-down at (x, z), or null outside the pit.
function pitHeight(x, z, rim) {
  const din = -rrect(x, z, PIT.cx, PIT.cz, PIT.hx, PIT.hz, PIT.r);
  if (din <= -1) return null;
  if (din <= 0) return rim;
  let h = rim;
  for (let l = 0; l < PIT.levels; l++) h -= PIT.step * smoothstep(0, 1.6, din - l * PIT.bench);
  return h;
}
function rampHeight(x, z, h) {
  for (const r of RAMPS) {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], L2 = dx * dx + dz * dz;
    const t = ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / L2;
    if (t < -0.15 || t > 1.15) continue;
    const tc = clamp(t, 0, 1), px = r.a[0] + dx * tc, pz = r.a[1] + dz * tc, d = Math.hypot(x - px, z - pz);
    if (d > r.half + 3) continue;
    const rh = lerp(r.h0, r.h1, tc), w = 1 - smoothstep(r.half, r.half + 3, d);
    // Within the pit the ramp is a raised causeway; along its sides it falls to the steps.
    h = lerp(h, rh, w * (t < 0 || t > 1 ? 1 - smoothstep(0, 0.15, Math.max(-t, t - 1)) : 1));
  }
  return h;
}

function riverCarve(x, z, h) {
  const d = Math.abs(x - riverX(z));
  const W = RIVER.half, B = RIVER.bank;
  if (d > W + B) return h;
  const ford = 1 - smoothstep(RIVER.ford.half - 4, RIVER.ford.half, Math.abs(z - RIVER.ford.z));
  const depth = lerp(RIVER.depth, RIVER.ford.depth, ford);
  const bed = RIVER.level - depth * (1 - (d / W) ** 2) - 0.05;
  if (d < W) return Math.min(h, bed + 0.04 * fbm(x, z, 2));
  return lerp(Math.min(h, RIVER.level + 0.12), h, smoothstep(W, W + B, d));
}

export function heightAt(x, z) {
  let h = shaped(x, z);
  // Roads.
  let best = null, bd = Infinity;
  for (const s of nearSegs(x, z)) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / L2, 0, 1);
    const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) - s.half;
    if (d < bd) { bd = d; best = { s, t }; }
  }
  if (best && bd < 6) h = lerp(h, lerp(best.s.ha, best.s.hb, best.t), 1 - smoothstep(0.5, 6, bd));
  // Quarry pit and ramps.
  const q = districtById.quarry;
  const ph = pitHeight(x, z, q.h);
  if (ph !== null) h = ph;
  if (Math.abs(x - PIT.cx) < 80 && Math.abs(z - PIT.cz) < 70) h = rampHeight(x, z, h);
  h = riverCarve(x, z, h);
  return h + edgeRise(x, z);
}

// ---------------------------------------------------------------------------------------------------------
// What the ground is at (x, z), for footsteps, bullet impacts and the ground's colour:
// 'water', 'asphalt', 'dirt', 'gravel' (quarry, base), 'grass', 'rock'.
export function roadAt(x, z) {
  let best = null, bd = Infinity;
  for (const s of nearSegs(x, z)) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / L2, 0, 1);
    const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
    if (d - s.half < bd) { bd = d - s.half; best = s; }
  }
  return best ? { d: bd, kind: best.kind, road: best.road } : null;
}
export function inWater(x, z, y = RIVER.level) {
  return Math.abs(x - riverX(z)) < RIVER.half - 0.3 && y < RIVER.level + 0.05 && insidePlay(x, z, -40);
}
export function surfaceAt(x, z, y = 0) {
  if (inWater(x, z, y)) return 'water';
  const r = roadAt(x, z);
  if (r && r.d < 0) return r.kind === 'asphalt' ? 'asphalt' : 'dirt';
  if (rrect(x, z, PIT.cx, PIT.cz, PIT.hx + 6, PIT.hz + 6, PIT.r) < 0) return 'gravel';
  const b = districtById.base;
  if (rrect(x, z, b.cx, b.cz, b.hx - 4, b.hz - 4, b.r) < 0) return 'gravel';
  return 'grass';
}
export function districtAt(x, z) {
  let best = null, bd = Infinity;
  for (const d of DISTRICTS) {
    const s = rrect(x, z, d.cx, d.cz, d.hx, d.hz, d.r ?? 0);
    if (s < bd) { bd = s; best = d; }
  }
  return bd < 30 ? best : null;
}
export function insidePlay(x, z, m = 0) { return x > PLAY.x0 + m && x < PLAY.x1 - m && z > PLAY.z0 + m && z < PLAY.z1 - m; }

// Keep trees, bushes and grass off here: roads, buildings and their yards, the river, the pit, bridges, props.
export function clearAt(x, z, m = 0) {
  const r = roadAt(x, z);
  if (r && r.d < 2.5 + m) return true;
  for (const b of padList) if (x > b.x0 - 3 - m && x < b.x1 + 3 + m && z > b.z0 - 3 - m && z < b.z1 + 3 + m) return true;
  if (Math.abs(x - riverX(z)) < RIVER.half + 1.5 + m) return true;
  if (rrect(x, z, PIT.cx, PIT.cz, PIT.hx + 3, PIT.hz + 3, PIT.r) < m) return true;
  if (x > BASE_FENCE.x0 - 4 && x < BASE_FENCE.x1 + 4 && z > BASE_FENCE.z0 - 4 && z < BASE_FENCE.z1 + 4) return true;
  if (x > PLAZA.x0 - 20 && x < PLAZA.x1 + 20 && z > -85 && z < -10) return true; // the market's blocks
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Trees and bushes outside the forest (the forest's own come from forest.glb): pine belts on the hills, the
// ridge and the mountains' foot, broadleaf trees in the village's yards and along the river.
// [{ x, z, h, broad }]
export function treeSpots(seed = 7) {
  const r = rng(seed), out = [];
  const far = (x, z, s) => out.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > s * s);
  const fz = (x, z) => rrect(x, z, FOREST_ZONE.cx, FOREST_ZONE.cz, FOREST_ZONE.hx - 8, FOREST_ZONE.hz - 8, FOREST_ZONE.r) < 0;
  for (let t = 0; t < 60000 && out.length < 520; t++) {
    const x = lerp(PLAY.x0 - 20, PLAY.x1 + 20, r()), z = lerp(PLAY.z0 - 20, PLAY.z1 + 20, r());
    if (fz(x, z) || clearAt(x, z, 1)) continue;
    const d = districtAt(x, z);
    // Density: thick on the hills and the edge, thin in the districts, a belt along the river.
    const e = Math.min(x - PLAY.x0, PLAY.x1 - x, z - PLAY.z0, PLAY.z1 - z);
    const riverBelt = Math.abs(Math.abs(x - riverX(z)) - 16) < 6;
    const woods = fbm(x / 70 + 11, z / 70 - 4, 3) > 0.05;
    let p = 0.05 + (woods ? 0.5 : 0) + (e < 35 ? 0.6 : 0) + (riverBelt ? 0.5 : 0);
    // The south-west woods (round the shelters) are part of the Greenfield Forest.
    if (x > -95 && x < 70 && z > 15 && z < 48) p += 0.7;
    if (d && d.id !== 'forest' && rrect(x, z, d.cx, d.cz, d.hx - 6, d.hz - 6, d.r ?? 0) < 0) p *= d.id === 'village' ? 0.35 : d.id === 'riverside' ? 0.5 : 0.06;
    if (r() > p) continue;
    const spacing = e < 35 ? 6 : 8;
    if (!far(x, z, spacing)) continue;
    const village = d?.id === 'village' || d?.id === 'riverside';
    out.push({ x, z, h: (village ? 8 : 11) + r() * 9, broad: village ? r() < 0.75 : r() < 0.22 });
  }
  return out;
}
// Bushes: hedges along the village's yards, clumps along the river and the woods' edges.
export function bushSpots(seed = 9) {
  const r = rng(seed), out = [];
  for (let t = 0; t < 30000 && out.length < 420; t++) {
    const x = lerp(PLAY.x0, PLAY.x1, r()), z = lerp(PLAY.z0, PLAY.z1, r());
    if (clearAt(x, z, 0.5)) continue;
    if (rrect(x, z, FOREST_ZONE.cx, FOREST_ZONE.cz, FOREST_ZONE.hx - 2, FOREST_ZONE.hz - 2, FOREST_ZONE.r) < 0) continue;
    const riverBelt = Math.abs(Math.abs(x - riverX(z)) - 12) < 4;
    const p = 0.08 + (riverBelt ? 0.6 : 0) + (fbm(x / 40, z / 40 + 5, 2) > 0.2 ? 0.35 : 0);
    if (r() > p) continue;
    if (out.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 9)) continue;
    out.push({ x, z, big: r() < 0.4 });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Set up (once, on import): the building pads, then the roads' height profiles.
for (const b of BUILDINGS) {
  const d = districtAt(b.x, b.z);
  const f = footprint(b, 1.2);
  b.y = b.type === 'shelter' ? null : d && d.flat !== false ? d.h : 0;
  if (b.y !== null) padList.push({ ...f, h: b.y });
}
for (const b of BUILDINGS) if (b.y === null) b.y = shaped(b.x, b.z);
for (const road of ROADS) {
  // Densify, sample, smooth.
  const pts = [];
  for (let i = 1; i < road.pts.length; i++) {
    const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / ROAD_STEP));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]);
  }
  let hs = pts.map(([x, z]) => shaped(x, z));
  for (let pass = 0; pass < 3; pass++) hs = hs.map((_, i) => { let s = 0, n = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < hs.length) { s += hs[j]; n++; } } return s / n; });
  // Its ends keep the ground's height there (where it meets the forest road or another road).
  hs = hs.map((v, i) => { const k = Math.min(1, Math.min(i, hs.length - 1 - i) / 6); return lerp(shaped(...pts[i]), v, k); });
  road.samples = pts.map((p, i) => [p[0], p[1], hs[i]]);
  for (let i = 1; i < pts.length; i++) {
    const s = { ax: pts[i - 1][0], az: pts[i - 1][1], bx: pts[i][0], bz: pts[i][1], ha: hs[i - 1], hb: hs[i], half: road.w / 2, kind: road.kind, road: road.id };
    roadSegs.push(s);
    const m = s.half + 7;
    for (let ix = Math.floor((Math.min(s.ax, s.bx) - m) / SEG_CELL); ix <= Math.floor((Math.max(s.ax, s.bx) + m) / SEG_CELL); ix++)
      for (let iz = Math.floor((Math.min(s.az, s.bz) - m) / SEG_CELL); iz <= Math.floor((Math.max(s.az, s.bz) + m) / SEG_CELL); iz++) {
        const k = skey(ix, iz);
        (segGrid.get(k) || segGrid.set(k, []).get(k)).push(s);
      }
  }
}
export { roadSegs };
