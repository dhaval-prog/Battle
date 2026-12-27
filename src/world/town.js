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
import { dressBuilding } from './greenery.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildContainers, CONTAINER } from './container.js';
import { houseInside } from './houseInside.js';
import { buildHouse, hasHouse } from './houses.js';
import { structMaterials } from './structures/mats.js';
import { buildBridge } from './structures/bridge.js';
import { buildDeck } from './structures/deck.js';
import { buildTower } from './structures/tower.js';
import { buildCourtyard } from './structures/courtyard.js';
import { buildWingRoof } from './structures/roof.js';
import { buildTerrace, terraceHut } from './structures/terrace.js';
import { stoneFlight, stoneCopies, STONE_RISERS, hasStoneStairs } from './stoneStairs.js';
import { faceHoles } from './kit/faces.js';
import { KIT_LAYOUTS } from './kit/layouts.js';
import { assembleKit } from './kit/assemble.js';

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
// `brick`: warm red-orange brick walls with stone blocks up the corners (brickMat, quoins). `dress`: planters with bushes, ivy over the parapet, gutters and downpipes (world/greenery.js).
export const BUILDINGS = [
  { name: 'BLDG 4', x: 222.1, z: 76.1, w: 180, d: 120, h: H, levels: [0], color: 0xa85646, doors: [['s', 3], ['e', 0]], stairs: 'w', bridgeDoor: ['s', -6.5], kit: true },
  { name: 'Corner block', x: 459.1, z: 75, w: 120, d: 120, h: 8.5, levels: [0, 4.25], color: 0xe2c880, doors: [['n', -2.1], ['w', 2]], stairs: 'e', kit: true }, // (12 m wide, 1.5 m west of where it stood: a 4.6 m lane to the garage, not 2.1) (was the gas station, then a house model: a café below, flats above)
  { name: 'Garage', x: 640.1, z: 75, w: 150, d: 110, h: H, levels: [0], color: 0x767e8c, doors: [['w', 2]], bay: ['s', 0, 6.5, 3.6], stairs: 'e', kit: true },
  { name: 'Middle-left wing', x: 60, z: 294.6, w: 90, d: 130, h: H, levels: [0], color: 0xba8a6c, doors: [['e', -3], ['s', 1]], stairs: 'w', bridgeDoor: ['n', 2.5], deckDoor: ['e', 3.2], kit: true },
  { name: 'BLDG 2', x: 342.9, z: 275.7, w: 160, d: 140, h: H, levels: [0], color: 0xc47658, doors: [['n', 2], ['s', -2]], stairs: 'w', dress: true, brick: true, kit: true },
  { name: 'BLDG 3', x: 575, z: 271.7, w: 150, d: 100, h: H, levels: [0], color: 0x96a492, doors: [['w', 1.5], ['s', 2]], stairs: 'e', kit: true },
  { name: 'BLDG 1', x: 256.4, z: 547.3, w: 150, d: 120, h: H, levels: [0], color: 0xa66250, doors: [['n', -2], ['w', 1]], stairs: 'e', kit: true },
];
// The courtyard (low walls, 3 m, open in the middle of each side), the propane tank (Ø 3.5 m, 11.5 m tall).
export const COURTYARD = { x: 605.9, z: 453.4, w: 140, d: 110, h: 3, t: 0.5, arm: [4.5, 3.5] };
export const TANK = { x: 758.7, z: 84.7, r: 1.75, h: 11.5 };
// The bridge: from BLDG 4's south face to the wing's north face (plan mm), 4 m wide, its deck level with their
// terraces.
export const BRIDGE = { a: [157.1, 136.1], b: [85, 229.6], w: 4, y: TERRACE };
// (it crosses the faces at a slant: as wide along them as w over the cosine; m)
const BRIDGE_GAP = BRIDGE.w * Math.hypot(BRIDGE.b[0] - BRIDGE.a[0], BRIDGE.b[1] - BRIDGE.a[1]) / Math.abs(BRIDGE.b[1] - BRIDGE.a[1]) + 0.1;
// The wing's deck off its east side at the terrace's height (plan mm, x0 z0 x1 z1), a flight down to the north along its east
// end and one down to the south from its west end.
export const DECK = { rect: [105, 304.9, 175, 347.3], y: TERRACE, flights: [{ rect: [175, 268, 196, 347.3], down: 'n' }, { rect: [106.4, 347.3, 129.3, 405], down: 's' }] };
// The street lamps (plan mm; 6 m posts: their height wasn't given). (The one by the bridge stands well off it.)
export const LAMPS = [[40, 180], [542.8, 175], [480, 420], [30.8, 606.3], [432.8, 612.1], [133.9, 640.7]];
export const LAMP_H = 6;
// The shipping containers (plan mm, their length 60 mm a 20-foot one, 122 a 40-foot one, turned `rot` degrees
// from lying along +x, clockwise seen from above), and their colours. (None under the bridge.)
export const CONTAINERS = [
  [348.1, 115.7, 60, 70, 0xb04030], [45, 150, 60, 0, 0x345c96], [701.7, 157.4, 122, 0, 0x8a8f92], [712, 235, 60, 90, 0xb04030],
  [235.3, 286.6, 60, 85, 0xd67c30], [455, 455, 60, 90, 0x427c48], [712, 317.3, 60, 90, 0x8a8f92], [252.4, 405, 60, -50, 0x345c96],
  [355, 405, 122, 30, 0x345c96], [76.6, 488, 60, 90, 0x783440], [422.5, 543.3, 60, -50, 0xd67c30], [501.5, 558, 122, 65, 0x8a8f92],
  [620, 578, 60, -30, 0xd67c30], [150, 672, 60, 0, 0xd67c30], [240, 680, 60, -40, 0xd67c30], [560, 668, 122, 22, 0x783440],
  [225, 735, 60, 0, 0x345c96], [660, 700, 60, 0, 0x345c96],
];
// How many of the containers stand open, their doors swung back: an empty steel box to walk into
// (world/container.js buildOpenContainer; the town picks those with room in front of their doors).
export const OPEN_CONTAINERS = 6;
// The stacks: every `every`-th closed 20-foot container (n of them) carries another, set off `shift` m along and
// turned `turn` rad, in one of `colors`.
export const STACKED = { n: 3, every: 3, shift: 0.45, turn: 0.07, colors: [0xb04030, 0x345c96, 0x8a8f92] };
// The pad: concrete under the buildings, its south band and its east strip left to the forest (plan mm).
export const PAD = [[0, 0], [791, 0], [791, 200], [696, 200], [696, 620], [0, 620]];
// FLIGHT_W: each flight's width (and so the hatch over it, m); LANDING: the floor at its foot and its top, to turn on.
// STEP_TREAD: each step's depth at most (m; less where the building's too short for it): the flight (and its hatch)
// as long as that makes it, a gentler climb (0.34 before: a shorter, steeper flight).
const PARAPET_SECTION = 3.2; // m: a parapet section that breaks on its own
const WALL = 0.3, SLAB = 0.3, PARAPET = 1.0, STEP_RISE = 0.3, FLIGHT_W = 2.2, LANDING = 1.8, STEP_TREAD = 0.6;
// The rail round each stair opening: open (posts at most `post` m apart, a handrail `h` m up and a middle rail), not
// a solid wall: seen through and shot through; the body can't go over it (an invisible grille as tall: SEE_HIDDEN).
const STAIR_RAIL = { h: 0.9, post: 1.1, postW: 0.06, rail: 0.05, mid: 0.45 };

// Where the forest must not grow: each building, the courtyard, the tank, the bridge, the deck with its
// stairs and the containers, grown by 2 m ([x0, z0, x1, z1] game m; the bridge as a strip [ax, az, bx, bz, half width]).
export function keepOut(m = 2) {
  const r = (x, z, w, d) => { const [cx, cz] = at(x, z); return [cx - mm(w) / 2 - m, cz - mm(d) / 2 - m, cx + mm(w) / 2 + m, cz + mm(d) / 2 + m]; };
  const rect = ([x0, z0, x1, z1]) => { const [a, b] = at(x0, z0), [c, d] = at(x1, z1); return [a - m, b - m, c + m, d + m]; };
  return {
    rects: [...BUILDINGS.map((b) => r(b.x, b.z, b.w, b.d)), r(COURTYARD.x, COURTYARD.z, COURTYARD.w, COURTYARD.d), r(TANK.x, TANK.z, TANK.r * 20, TANK.r * 20),
      rect(DECK.rect), ...DECK.flights.map((f) => rect(f.rect)),
      // the containers (those out past the pad's edge stand among the trees: none grows in them), each as the box round it
      ...CONTAINERS.map(([x, z, len, rot]) => { const [cx, cz] = at(x, z), l = len > 100 ? CONTAINER.l * 2 : CONTAINER.l, a = (rot * Math.PI) / 180;
        const ex = Math.abs(Math.cos(a)) * l / 2 + Math.abs(Math.sin(a)) * CONTAINER.w / 2, ez = Math.abs(Math.sin(a)) * l / 2 + Math.abs(Math.cos(a)) * CONTAINER.w / 2;
        return [cx - ex - m, cz - ez - m, cx + ex + m, cz + ez + m]; })],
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
const SEE_HIDDEN = new THREE.MeshBasicMaterial({ visible: false }); // (the same, but bullets and the view go through: a grille)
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

// Brick: warm red-orange bricks in running bond (a 2 m repeat: 26 courses of 9 bricks, about 21 x 6.5 cm with 1 cm
// joints), each brick its own shade (a few darker, burnt ones), speckled, in pale mortar; a bump map sinks the
// joints. Stone: pale sandstone for the corner blocks, in three tints.
let BRICK = null;
function brickMat() {
  if (BRICK) return BRICK;
  rnd = 29;
  const S = 1024, rows = 26, per = 9, ch = S / rows, bw = S / per, j = 3.2;
  const bricks = [];
  for (let r = 0; r < rows; r++) for (let k = -1; k < per; k++) bricks.push([(k + (r % 2) * 0.5) * bw, r * ch, R(), R(), R()]);
  const map = canvasTex(S, S, (g) => {
    g.fillStyle = '#b8ab98'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '70,60,50'},0.12)`; g.fillRect(R() * S, R() * S, 2, 2); }
    for (const [x, y, a, b2, c] of bricks) {
      const burnt = c < 0.1, h = 10 + (a - 0.5) * 9, l = burnt ? 26 + b2 * 6 : 38 + (b2 - 0.5) * 12, sat = burnt ? 38 : 58 + (c - 0.5) * 16;
      for (const xx of [x, x - S]) {
        g.fillStyle = `hsl(${h},${sat}%,${l}%)`; g.fillRect(xx + j / 2, y + j / 2, bw - j, ch - j);
        const grd = g.createLinearGradient(0, y, 0, y + ch); grd.addColorStop(0, 'rgba(255,230,200,0.10)'); grd.addColorStop(1, 'rgba(40,10,0,0.16)');
        g.fillStyle = grd; g.fillRect(xx + j / 2, y + j / 2, bw - j, ch - j);
      }
    }
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${R() < 0.45 ? '255,215,180' : '50,18,8'},${0.08 + R() * 0.12})`; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(230,225,210,0.10)'; g.beginPath(); g.ellipse(R() * S, R() * S, 20 + R() * 60, 10 + R() * 30, 0, 0, 7); g.fill(); } // (a little efflorescence)
  });
  const bump = canvasTex(S, S, (g) => {
    g.fillStyle = '#202020'; g.fillRect(0, 0, S, S);
    // (each brick bevelled: lower at its edges, so the joints read as sunk and the arrises rounded)
    for (const [x, y, a] of bricks) for (const xx of [x, x - S]) for (const [k, v] of [[0, 120], [1.5, 165], [3, 195 + Math.floor(a * 35)]]) { g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(xx + j / 2 + k, y + j / 2 + k * 0.7, bw - j - 2 * k, ch - j - 1.4 * k); }
    for (let i = 0; i < 30000; i++) { const v = 110 + Math.floor(R() * 140); g.fillStyle = `rgba(${v},${v},${v},0.3)`; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); } // (rough, pitted faces)
  }, false);
  BRICK = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 3.4, color: 0xffffff, roughness: 0.93, metalness: 0 });
  // No visible repeat, and weathering (kept through the toon look: look.js keepShader): each brick re-tinted by its
  // own place on the wall (so the 2 m texture doesn't repeat brick for brick), a broad blotchy shade across the wall,
  // damp darkening the bottom 40-80 cm, and pale salt bloom in patches, mostly low down.
  BRICK.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBW;
float bH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bH(i), bH(i + vec2(1.0, 0.0)), f.x), mix(bH(i + vec2(0.0, 1.0)), bH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float row = floor(vMapUv.y * 26.0), col = floor(vMapUv.x * 9.0 - 0.5 * mod(row, 2.0));
  float h = bH(vec2(col, row) + 17.0), h2 = bH(vec2(row, col) + 3.0);
  float brick = smoothstep(0.02, 0.09, diffuseColor.r - diffuseColor.g);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.84 + 0.3 * h, 0.86 + 0.26 * h2, 0.9 + 0.2 * h), brick);
  vec2 q = vec2(vBW.x + vBW.z, vBW.y);
  diffuseColor.rgb *= 0.88 + 0.22 * (bN(q * 0.35) * 0.6 + bN(q * 1.3) * 0.4);
  float damp = 1.0 - smoothstep(0.1, 0.5 + 0.3 * bN(q * 2.0), vBW.y);
  diffuseColor.rgb *= 1.0 - 0.34 * damp;
  float salt = smoothstep(0.7, 0.9, bN(q * 1.7 + 3.0)) * (1.0 - smoothstep(0.5, 1.6, vBW.y)) + 0.5 * smoothstep(0.84, 0.96, bN(q * 0.9 + 9.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.78), 0.38 * salt * brick);
}`);
  };
  BRICK.customProgramCacheKey = () => 'brick';
  BRICK.userData.keepShader = true;
  return BRICK;
}
let STONES = null;
function stoneMats() {
  if (STONES) return STONES;
  rnd = 53;
  const map = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8ccb4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,250,235' : '90,75,55'},${0.05 + R() * 0.1})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(120,100,70,0.07)'; g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 40, 6 + R() * 20, R() * 3, 0, 7); g.fill(); }
  });
  STONES = [0xe6dcc6, 0xd9cbb0, 0xcdbfa3].map((c) => new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, color: c, roughness: 0.88, metalness: 0 }));
  return STONES;
}
// Stone blocks up each corner (quoins), seen only: from the plinth to under the coping, about 4 courses each,
// alternately long on one face and short on the other, standing 2.5 cm proud, with fine joints between.
function quoins(kit, hx, hz, y0, y1) {
  const st = stoneMats(), n = Math.max(1, Math.round((y1 - y0) / 0.3077)), bh = (y1 - y0) / n, gap = 0.012, L = 0.5, Sh = 0.28;
  rnd = 71;
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) for (let k = 0; k < n; k++) {
    // (each block its own size and how far it stands proud, its edges rounded)
    const long = (k + (cx * cz > 0 ? 0 : 1)) % 2 === 0, lx = (long ? L : Sh) + (R() - 0.5) * 0.07, lz = (long ? Sh : L) + (R() - 0.5) * 0.07, out = 0.018 + R() * 0.018, y = y0 + k * bh;
    const xa = cx * (hx + out), xb = cx * (hx - lx), za = cz * (hz + out), zb = cz * (hz - lz);
    const w = Math.abs(xa - xb), d = Math.abs(za - zb), hh = bh - gap, g = new RoundedBoxGeometry(w, hh, d, 2, 0.018);
    g.translate((xa + xb) / 2, y + gap / 2 + hh / 2, (za + zb) / 2);
    kit.geo(st[(k * 7 + (cx + 1) * 3 + (cz + 1)) % 3], g, true);
  }
}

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
      if (mat === SEE_HIDDEN) m.userData.see = true;
      group.add(m);
    }
  }
}

// An open rail (STAIR_RAIL) along `axis` ('z': at x = c from a0 to a1; 'x': at z = c), standing on y: posts, a
// handrail and a middle rail, seen only; an invisible grille as tall for the body (shots and the view go through).
function stairRail(kit, M, axis, c, a0, a1, y) {
  const R = STAIR_RAIL, t = 0.05, put = (mat, u0, u1, y0, y1, w, ghost) => (axis === 'z' ? kit.box(mat, c - w, y0, u0, c + w, y1, u1, ghost) : kit.box(mat, u0, y0, c - w, u1, y1, c + w, ghost));
  put(SEE_HIDDEN, a0, a1, y, y + R.h, t, false);
  const n = Math.max(1, Math.ceil((a1 - a0) / R.post));
  for (let i = 0; i <= n; i++) { const u = a0 + (a1 - a0) * i / n; put(M.rail, u - R.postW / 2, u + R.postW / 2, y, y + R.h, R.postW / 2, true); }
  put(M.rail, a0, a1, y + R.h - R.rail, y + R.h, R.rail / 2 + 0.01, true);
  put(M.rail, a0, a1, y + R.mid - R.rail / 2, y + R.mid + R.rail / 2, R.rail / 2, true);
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
  // A kit building (world/kit/): its walls, floor and roof made here only to collide (hidden); the kit draws it.
  const L = b.kit ? KIT_LAYOUTS[b.name] : null;
  const wall = L ? HIDDEN : b.brick ? brickMat() : wallMat(b.color), loot = [], openings = []; // (openings: the windows and doors, for the sun coming in: fx/shafts.js)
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
    const rise = to - from, copies = stoneCopies(rise, STEP_RISE), n = STONE_RISERS * copies, r = rise / n, tread = Math.min(STEP_TREAD, (zB - zA) / n), run = tread * n;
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
    kit.box(L ? HIDDEN : M.floor, -hx, 0, -hz, hx, 0.15, hz);
    levels.forEach((y, i) => { if (i > 0) holedSlab(kit, L ? HIDDEN : M.floor, -hx + T, -hz + T, hx - T, hz - T, y, SLAB, holes.get(i) ?? []); });
    // The roof: concrete, its east part ribbed steel on BLDG 1 (the annex), the hatch over the last flight.
    const roofHoles = holes.get(nf) ?? [];
    if (b.ribbed && !L) {
      const xr = hx - W * b.ribbed;
      holedSlab(kit, M.roof, -hx + T, -hz + T, xr, hz - T, top, 0.4, roofHoles.filter((h) => h[0] < xr));
      holedSlab(kit, wallMat(0x8d9294, true), xr, -hz + T, hx - T, hz - T, top, 0.4, roofHoles.filter((h) => h[0] >= xr));
    } else holedSlab(kit, L ? HIDDEN : M.roof, -hx + T, -hz + T, hx - T, hz - T, top, 0.4, roofHoles);
    // An open rail round each opening (STAIR_RAIL): along its open long sides and across the end the flight doesn't
    // come up at (the wall side of the column by the wall has the wall).
    for (const { hole: [x0, z0, x1, z1], col, arrive, y } of flights) {
      const wallSide = sx < 0 ? x0 : x1, inner = sx < 0 ? x1 : x0, ze = arrive ? z0 : z1; // (ze: the far end from where it arrives)
      stairRail(kit, M, 'z', inner, z0, z1, y);
      if (col === 1) stairRail(kit, M, 'z', wallSide, z0, z1, y);
      stairRail(kit, M, 'x', ze, x0, x1, y);
    }
  }
  // The walls, floor by floor: windows on every floor (1.4 m square, 1 m off the floor, about every 3.5 m),
  // doors on the ground floor, gaps in the parapet onto the bridge and the deck (level with the terrace). Each face from end to end: the north and
  // south faces run the whole width, the east and west between them.
  const faces = { n: { len: W, at: (u0, u1, y0, y1) => [u0, y0, -hz, u1, y1, -hz + T] }, s: { len: W, at: (u0, u1, y0, y1) => [u0, y0, hz - T, u1, y1, hz] },
    w: { len: D - 2 * T, at: (u0, u1, y0, y1) => [-hx, y0, u0, -hx + T, y1, u1] }, e: { len: D - 2 * T, at: (u0, u1, y0, y1) => [hx - T, y0, u0, hx, y1, u1] } };
  const mat = b.name === 'Garage' && !L ? wallMat(b.color, true) : wall, winByFace = {}; // (winByFace: each face's windows and doors, for world/greenery.js)
  const fh = faceHoles(b, W, D, T, top, { bridge: BRIDGE_GAP, deck: 2.0 }), parCols = [];
  if (b.kind !== 'canopy') for (const [f, F] of Object.entries(faces)) {
    const hl = F.len / 2, holes = fh[f].holes;
    winByFace[f] = holes.filter((h) => h[2] < top - 0.02);
    // Brick outside, plaster inside: a thin skin of plaster over the wall's inner face, the windows and doors cut out (seen only).
    if (b.brick && !L) {
      const L = 0.012, ui = f === 'n' || f === 's' ? hx - T : hl, y1 = top - 0.4, plasterIn = wallMat(0xe9e2d4);
      const inner = { n: (u0, u1, y0, ya) => [u0, y0, -hz + T, u1, ya, -hz + T + L], s: (u0, u1, y0, ya) => [u0, y0, hz - T - L, u1, ya, hz - T],
        w: (u0, u1, y0, ya) => [-hx + T, y0, u0, -hx + T + L, ya, u1], e: (u0, u1, y0, ya) => [hx - T - L, y0, u0, hx - T, ya, u1] }[f];
      holedWall(-ui, ui, 0.15, y1, holes.filter((h) => h[2] < y1), (u0, u1, y0, ya) => kit.box(plasterIn, ...inner(u0, u1, y0, ya), true));
    }
    holedWall(-hl, hl, 0, b.h, holes, (u0, u1, y0, y1) => {
      // (a kit building's parapet, above the roof: kept apart, cut into sections that break below)
      if (L && y1 > top + 0.01) { if (y0 < top - 0.01) kit.box(mat, ...F.at(u0, u1, y0, top)); parCols.push({ f, u0, u1, y0: Math.max(y0, top), y1 }); return; }
      kit.box(y0 >= top - 0.01 ? wall : mat, ...F.at(u0, u1, y0, y1));
    });
    // Each window and door: its outside face (x or z fixed), its floor (the level it's on).
    for (const h of holes) {
      if (h[2] >= top - 0.02) continue; // (the gaps in the parapet: open to the sky anyway)
      const fl = [...levels].reverse().find((y) => y <= h[2] + 0.01) ?? 0, out = { n: -hz, s: hz, w: -hx, e: hx }[f];
      openings.push({ face: f, u0: h[0], u1: h[1], y0: h[2], y1: h[3], floor: fl + (fl === 0 ? 0.15 : 0), out });
    }
    // Sills under the windows and a dark band at each floor's level (the slab's edge), seen only.
    // (on brick: a stone sill under each window and a stone lintel over each window and door, like the corner stones)
    const proud = (u0, u1, y0, y1, o) => { const [x0, , z0, x1, , z1] = F.at(u0, u1, 0, 0); return [x0 - (f === 'w' ? o : 0), y0, z0 - (f === 'n' ? o : 0), x1 + (f === 'e' ? o : 0), y1, z1 + (f === 's' ? o : 0)]; };
    if (L) { /* (the kit's own sills, lintels and frames) */ } else if (b.brick) {
      const st = stoneMats();
      holes.forEach((h, i) => {
        if (h[2] >= top - 0.02) return;
        if (h[2] > 0.5) kit.box(st[i % 3], ...proud(h[0] - 0.1, h[1] + 0.1, h[2] - 0.1, h[2], 0.06), true);
        kit.box(st[(i + 1) % 3], ...proud(h[0] - 0.15, h[1] + 0.15, h[3], h[3] + 0.22, 0.015), true);
      });
    } else for (const h of holes) if (h[2] > 0.5 && h[3] - h[2] < 2) kit.box(M.trim, ...proud(h[0] - 0.1, h[1] + 0.1, h[2] - 0.12, h[2], 0.12), true);
  }
  // The parapet's coping, and a band at each upper floor (seen only).
  if (b.kind !== 'canopy' && !L) {
    const o = 0.08;
    kit.box(M.trim, -hx - o, b.h, -hz - o, hx + o, b.h + 0.12, -hz + T + o, true); kit.box(M.trim, -hx - o, b.h, hz - T - o, hx + o, b.h + 0.12, hz + o, true);
    kit.box(M.trim, -hx - o, b.h, -hz, -hx + T + o, b.h + 0.12, hz, true); kit.box(M.trim, hx - T - o, b.h, -hz, hx + o, b.h + 0.12, hz, true);
  }
  if (b.brick && b.kind !== 'canopy' && !L) quoins(kit, hx, hz, 0.15, b.h);
  // Greenery and rainwater pipes (world/greenery.js).
  const plants = b.dress && b.kind !== 'canopy' ? dressBuilding(kit, M, b, { hx, hz, top, h: b.h, T, sx, windows: winByFace, hidden: HIDDEN }) : null;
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
  // The parapet's sections (a kit building's): each about PARAPET_SECTION m long, its own hidden box (world/townBreak.js
  // breaks them one by one: a grenade knocks one off, a gap in the cover), except over the stair hut (world/structures/
  // terrace.js: its wall stands on the parapet there).
  const hut = flights.length && b.kind !== 'canopy' ? terraceHut(flights[flights.length - 1], { hx, hz, T, sx, top, h: b.h }) : null;
  const parapets = [];
  { const runs = [];
    for (const c of parCols.sort((a, q) => (a.f < q.f ? -1 : a.f > q.f ? 1 : a.u0 - q.u0))) {
      const r = runs[runs.length - 1];
      if (r && r.f === c.f && Math.abs(r.u1 - c.u0) < 1e-3 && Math.abs(r.y0 - c.y0) < 1e-3 && Math.abs(r.y1 - c.y1) < 1e-3) r.u1 = c.u1; else runs.push({ ...c });
    }
    for (const r of runs) {
      const n = Math.max(1, Math.round((r.u1 - r.u0) / PARAPET_SECTION)), w = (r.u1 - r.u0) / n;
      for (let k = 0; k < n; k++) {
        const sec = { f: r.f, u0: r.u0 + k * w, u1: r.u0 + (k + 1) * w, y0: r.y0, y1: r.y1 }, bx = faces[r.f].at(sec.u0, sec.u1, sec.y0, sec.y1);
        if (hut && bx[0] < hut.box[3] + 0.05 && bx[3] > hut.box[0] - 0.05 && bx[2] < hut.box[5] + 0.05 && bx[5] > hut.box[2] - 0.05) { kit.box(wall, ...bx); continue; }
        sec.box = bx; parapets.push(sec);
      }
    }
  }
  // The kit's rooms: their partitions and props collide (hidden boxes); all it draws is made by main.js from `kitOut`.
  const kitOut = L ? assembleKit(L, { faces: fh, flights: flights.map((f) => ({ i: f.i, hole: f.hole })), top, h: b.h, parapets, lockAt: [[-sx * (hx - T - 1.2), hz - T - 1.2]] }) : null;
  if (kitOut) for (const c of kitOut.collide) kit.box(HIDDEN, ...c);
  const group = new THREE.Group();
  group.name = 'town_' + b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  kit.build(group, group.name);
  for (const [i, sec] of parapets.entries()) { // (each its own mesh: taken out of the collision when it breaks)
    const [x0, y0, z0, x1, y1, z1] = sec.box, m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), HIDDEN);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.name = `${group.name}_parapet_${i}`; group.add(m); sec.solid = m;
  }
  // the kit's furniture that breaks: each its own hidden box (taken out of the collision when it breaks)
  const furn = (kitOut?.furn ?? []).map((f, i) => {
    const [x0, y0, z0, x1, y1, z1] = f.box, m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), HIDDEN);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.name = `${group.name}_furn_${i}`; group.add(m);
    return { ...f, i, solid: m };
  });
  for (const f of stone) { const m = stoneFlight(f); if (m) group.add(m); }
  return { group, loot, flights, openings, plants, kitOut, parapets, top, hut, fh, furn, planters: (kit.planters ?? []).filter((q) => Math.abs(q[4] - top) < 0.2) };
}

export function buildTown({ scene, solids }) {
  const M = materials(), root = new THREE.Group(), loot = [], boxes = [], stairs = [], houses = [], panels = [], openings = [], greenery = new THREE.Group(), kits = [];
  const SM = structMaterials(), outline = [], obstacles = [], roofs = { parapets: [], units: [], screens: [], life: [] }, furniture = []; // (furniture: the kit buildings' furniture that breaks: world/townBreak.js) // (roofs: the terraces' pieces that break and move: world/structures/terrace.js)
  greenery.name = 'town_greenery'; // (only seen, not solid: added to the scene by main.js, after the town's toon look)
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
      const h = buildHouse(b, at(b.x, b.z)), inside = houseInside(h); // (its rooms, doorways, stairs: world/houseInside.js)
      h.name = b.house; root.add(h.group); loot.push(...(inside.loot.length ? inside.loot : h.loot)); boxes.push(h.box); houses.push(h);
      continue;
    }
    const { group, loot: l, flights, openings: op, plants, kitOut, parapets, top, hut, fh, furn, planters } = building(b), [x, z] = at(b.x, b.z);
    if (kitOut) { // (its terrace laid out; its parapet's sections and what hangs on them)
      const W = mm(b.w), D = mm(b.d), gaps = Object.entries(fh).flatMap(([f, F]) => F.holes.filter((q) => q[2] >= top - 0.02).map((q) => ({ f, u0: q[0], u1: q[1] })));
      const tr = buildTerrace({ M: SM, b, x, z, top, h: b.h, hx: W / 2, hz: D / 2, T: WALL, hut, gaps, parapets, blocked: planters, props: !b.bridgeDoor && !b.deckDoor || b.name === 'BLDG 4' });
      root.add(tr.group); outline.push(...tr.outline);
      for (const [i, sec] of parapets.entries()) roofs.parapets.push({ name: b.name, i, sec, x, z, y: 0.06, attached: tr.attached[i], stains: tr.stains[i] });
      roofs.units.push(...tr.units); roofs.screens.push(...tr.screens.map((q) => ({ ...q, name: b.name }))); roofs.life.push(...tr.life);
    }
    if (kitOut) kits.push({ name: b.name, x, z, y: 0.06, out: kitOut });
    for (const f of furn) furniture.push({ ...f, name: b.name, x, z, y: 0.06 });
    if (plants) { plants.position.set(x, 0.06, z); greenery.add(plants); }
    for (const o of op) openings.push({ ...o, x, z, y: 0.06 });
    for (const f of flights) stairs.push({ name: b.name, x: x + f.walk[0], z0: z + f.walk[1], z1: z + f.walk[2], y0: f.from + 0.06, y1: f.y + 0.06 });
    group.position.set(x, 0.06, z);
    root.add(group);
    for (const [lx, lz, ly, yaw] of l) loot.push([x + lx, z + lz, ly + 0.06, yaw]);
    boxes.push(new THREE.Box3(new THREE.Vector3(x - mm(b.w) / 2, 0, z - mm(b.d) / 2), new THREE.Vector3(x + mm(b.w) / 2, b.h, z + mm(b.d) / 2)));
  }
  // The code-built structures (world/structures/): the courtyard with its walls from the wall kit and its yard, the
  // water tower and its yard, the bridge, the wing's deck and its flights, and the wing's roof terrace. All seen
  // meshes in their own look (userData.kit: left alone by the toon pass); solid where they say.
  {
    const C = COURTYARD, [cx, cz] = at(C.x, C.z), hx = mm(C.w) / 2, hz = mm(C.d) / 2;
    const ct = buildCourtyard({ M: SM, C, cx, cz });
    root.add(ct.group); panels.push(...ct.panels); outline.push(...ct.outline); loot.push(...ct.loot);
    boxes.push(new THREE.Box3(new THREE.Vector3(cx - hx, 0, cz - hz), new THREE.Vector3(cx + hx, C.h, cz + hz)));
  }
  {
    const [x, z] = at(TANK.x, TANK.z), tw = buildTower({ M: SM, x, z, h: TANK.h });
    root.add(tw.group, tw.yard); outline.push(...tw.outline);
    houses.push({ name: 'watertower', group: tw.group, box: tw.box }); boxes.push(tw.box);
    obstacles.push([x - 4.6, z - 3.4, x + 4.6, z + 3.4]); // (the tower and its yard: the street keeps clear)
  }
  {
    const br = buildBridge({ M: SM, a: at(...BRIDGE.a), b: at(...BRIDGE.b), y: BRIDGE.y + 0.06, w: BRIDGE.w });
    root.add(br.group); outline.push(...br.outline);
    for (const [x, z, r] of br.pier) { obstacles.push([x - r, z - r, x + r, z + r]); boxes.push(new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, BRIDGE.y, z + r))); }
    const r = (f) => { const [a, b2] = at(f[0], f[1]), [c, d] = at(f[2], f[3]); return [a, b2, c, d]; };
    const dk = buildDeck({ M: SM, rect: r(DECK.rect), y: DECK.y + 0.06, flights: DECK.flights.map((f) => ({ rect: r(f.rect), down: f.down })) });
    root.add(dk.group); outline.push(...dk.outline);
    for (const f of [DECK.rect, ...DECK.flights.map((f) => f.rect)]) { const [a, b2, c, d] = r(f); boxes.push(new THREE.Box3(new THREE.Vector3(a, 0, b2), new THREE.Vector3(c, DECK.y, d))); }
    const wing = BUILDINGS.find((b) => b.name === 'Middle-left wing'), [wx, wz] = at(wing.x, wing.z);
    const rf = buildWingRoof({ M: SM, x: wx, z: wz, y: TERRACE + 0.06, h: wing.h });
    root.add(rf.group); outline.push(...rf.outline);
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
  // Then a few of the closed 20-foot ones carry a second on top (STACKED: set off along and turned a little, as a
  // crane leaves them): one yard (world/street/containers.js), a few draw calls for them all.
  let opened = 0;
  const specs = [];
  for (const [i, [, , , , color]] of CONTAINERS.entries()) {
    const { x, z, yaw, l, len } = place[i], open = len < 100 && opened < OPEN_CONTAINERS && doorsClear(i);
    if (open) opened++;
    specs.push({ w: CONTAINER.w, l, x, z, y: 0.06, yaw, color, open, logo: i }); // (on the pad)
  }
  const closedShort = specs.map((s, i) => [s, i]).filter(([s]) => !s.open && s.l < CONTAINER.l * 1.5);
  for (const [k, [s, i]] of closedShort.entries()) {
    if (k % STACKED.every !== 0 || k / STACKED.every >= STACKED.n) continue;
    const off = STACKED.shift * (k % 2 ? -1 : 1), turn = STACKED.turn * (k % 2 ? 1 : -1), c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    specs.push({ ...s, open: false, y: 0.06 + CONTAINER.h, x: s.x + sn * off, z: s.z + c * off, yaw: s.yaw + turn, color: STACKED.colors[k / STACKED.every % STACKED.colors.length], logo: i + 3 });
  }
  const yard = buildContainers(scene, solids, specs, { name: 'town_containers', seed: 11 });
  boxes.push(...yard.boxes.slice(0, CONTAINERS.length));
  root.traverse((o) => { if (o.isMesh && (o.material === HIDDEN || o.material === SEE_HIDDEN)) { o.visible = false; o.castShadow = o.receiveShadow = false; } });
  return { root, boxes, loot, stairs, houses, panels, openings, greenery, kits, yard, roofs, furniture, structures: { outline, obstacles }, keepOut: keepOut() };
}
