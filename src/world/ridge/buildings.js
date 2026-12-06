// Verdant Ridge's buildings, built from the kit (kit.js) in their own space: x across the front, z from back
// (-z) to front (+z, the side the door faces), y up from their pad. Every one can be walked into: real door
// and window openings, floors, stairs, upper floors and roofs you can reach, furniture to hide behind.
// Their footprints match FOOT in plan.js. Each records where loot lies (kit.loot, world space).
import * as THREE from 'three';

const T = 0.22;      // wall thickness
const FL = 0.3;      // ground floor height (on its base)
const WHITE = 0xf7f4ee, TRIM = 0xffffff, DARKWOOD = 0x6b4a32, FLOORWOOD = 0xc89a6a, STEEL = 0x9aa4ad;
const DOORS = [0x2a6f97, 0xc0392b, 0x2d6a4f, 0x8e44ad, 0xd35400, 0x1d3557];

// Openings: a window / a door centred at a (along the wall), on a floor at y.
const W = (a, y = FL, w = 1.2, top = 2.15) => ({ a: a - w / 2, b: a + w / 2, y0: y + 0.95, y1: y + top, glass: true, bars: w > 1.3 });
const D = (a, y = FL, w = 1.1, h = 2.2) => ({ a: a - w / 2, b: a + w / 2, y0: y, y1: y + h });
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function loot(k, x, y, z) { (k.loot ??= []).push(V3(x, y, z).applyMatrix4(k.m)); }

// Four walls round x0..x1, z0..z1 from y0 to y1 (openings per side: along x for front/back, along z for the
// sides). Outside: key/color; trims white.
function shell(k, { x0, x1, z0, z1, y0, y1, key = 'plaster', color = WHITE, front = [], back = [], left = [], right = [], frame = TRIM }) {
  k.wallX(x0, x1, z1 - T / 2, y0, y1, T, key, color, front, { frame });
  k.wallX(x0, x1, z0 + T / 2, y0, y1, T, key, color, back, { frame });
  k.wallZ(z0 + T, z1 - T, x0 + T / 2, y0, y1, T, key, color, left, { frame });
  k.wallZ(z0 + T, z1 - T, x1 - T / 2, y0, y1, T, key, color, right, { frame });
}
// Base slab and floor boards, a front step at the door (x), corner trims and a brick plinth.
function base(k, x0, x1, z0, z1, doorX = null, { floor = 'wood', floorColor = FLOORWOOD, plinth = 'brick' } = {}) {
  k.box(x0 - 0.08, 0, z0 - 0.08, x1 + 0.08, FL - 0.02, z1 + 0.08, plinth, 0xffffff);
  k.box(x0 + T, FL - 0.03, z0 + T, x1 - T, FL, z1 - T, floor, floorColor);
  if (doorX !== null) k.box(doorX - 0.9, 0, z1, doorX + 0.9, FL * 0.5, z1 + 0.7, 'concrete', 0xffffff);
}
function corners(k, x0, x1, z0, z1, y0, y1, color = TRIM) {
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) k.box(x - 0.14, y0, z - 0.14, x + 0.14, y1, z + 0.14, 'paint', color);
}
// A floor slab over x0..x1, z0..z1 at y (thickness t) with a hole (stairwell) { x0, x1, z0, z1 }.
function slab(k, x0, x1, z0, z1, y, t, hole, key = 'wood', color = FLOORWOOD, under = 'plaster') {
  const parts = hole ? [
    [x0, hole.x0, z0, z1], [hole.x1, x1, z0, z1], [hole.x0, hole.x1, z0, hole.z0], [hole.x0, hole.x1, hole.z1, z1],
  ] : [[x0, x1, z0, z1]];
  for (const [a, b, c, d] of parts) {
    if (b - a < 0.01 || d - c < 0.01) continue;
    k.box(a, y - t, c, b, y - 0.03, d, under, 0xf2efe8);
    k.box(a, y - 0.03, c, b, y, d, key, color);
  }
}
// Parapet round a flat roof (gaps: [[side, a, b]]: side 'f','b','l','r').
function parapet(k, x0, x1, z0, z1, y, h, key, color, gaps = []) {
  const run = (side, a0, a1, mk) => {
    const gs = gaps.filter((g) => g[0] === side).sort((p, q) => p[1] - q[1]);
    let s = a0;
    for (const [, a, b] of gs) { mk(s, a); s = b; }
    mk(s, a1);
  };
  const t = 0.25;
  run('f', x0, x1, (a, b) => k.box(a, y, z1 - t, b, y + h, z1, key, color));
  run('b', x0, x1, (a, b) => k.box(a, y, z0, b, y + h, z0 + t, key, color));
  run('l', z0 + t, z1 - t, (a, b) => k.box(x0, y, a, x0 + t, y + h, b, key, color));
  run('r', z0 + t, z1 - t, (a, b) => k.box(x1 - t, y, a, x1, y + h, b, key, color));
  // Coping.
  k.box(x0 - 0.04, y + h, z0 - 0.04, x1 + 0.04, y + h + 0.06, z0 + t + 0.04, 'concrete', 0xffffff);
  k.box(x0 - 0.04, y + h, z1 - t - 0.04, x1 + 0.04, y + h + 0.06, z1 + 0.04, 'concrete', 0xffffff);
}

// ---------------------------------------------------------------------------------------------------------
// Furniture (solid: cover indoors). x, z in the building's space; rot in radians.
const F = {
  bed(k, x, y, z, rot = 0, c = 0x5dade2) {
    k.push(x, y, z, rot);
    k.box(-0.5, 0, -1, 0.5, 0.35, 1, 'wood', 0xffffff); k.box(-0.47, 0.35, -0.97, 0.47, 0.55, 0.97, 'fabric', c);
    k.box(-0.42, 0.55, -0.92, 0.42, 0.66, -0.55, 'fabric', 0xffffff); k.box(-0.5, 0, -1.08, 0.5, 0.95, -0.98, 'wood', 0xffffff);
    k.pop();
  },
  table(k, x, y, z, rot = 0, w = 1.4, d = 0.8, c = 0xffffff) {
    k.push(x, y, z, rot);
    k.box(-w / 2, 0.72, -d / 2, w / 2, 0.78, d / 2, 'wood', c);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(a * (w / 2 - 0.08) - 0.03, 0, b * (d / 2 - 0.08) - 0.03, a * (w / 2 - 0.08) + 0.03, 0.72, b * (d / 2 - 0.08) + 0.03, 'wood', c);
    k.pop();
  },
  chair(k, x, y, z, rot = 0, c = 0xffffff) {
    k.push(x, y, z, rot);
    k.box(-0.21, 0.42, -0.21, 0.21, 0.47, 0.21, 'wood', c);
    k.box(-0.21, 0.47, -0.21, 0.21, 0.95, -0.17, 'wood', c);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(a * 0.18 - 0.02, 0, b * 0.18 - 0.02, a * 0.18 + 0.02, 0.42, b * 0.18 + 0.02, 'wood', c);
    k.pop();
  },
  sofa(k, x, y, z, rot = 0, c = 0xe67e22) {
    k.push(x, y, z, rot);
    k.box(-1, 0, -0.45, 1, 0.42, 0.45, 'fabric', c); k.box(-1, 0.42, -0.45, 1, 0.85, -0.22, 'fabric', c);
    k.box(-1, 0.42, -0.45, -0.82, 0.62, 0.45, 'fabric', c); k.box(0.82, 0.42, -0.45, 1, 0.62, 0.45, 'fabric', c);
    k.pop();
  },
  shelf(k, x, y, z, rot = 0, w = 1.6, h = 1.9, c = 0xffffff, goods = true) {
    k.push(x, y, z, rot);
    k.box(-w / 2, 0, -0.2, -w / 2 + 0.04, h, 0.2, 'wood', c); k.box(w / 2 - 0.04, 0, -0.2, w / 2, h, 0.2, 'wood', c);
    k.box(-w / 2, 0, -0.2, w / 2, h, -0.17, 'wood', c);
    const cols = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0x9b59b6, 0xe67e22];
    for (let i = 0; i < 4; i++) {
      const sy = 0.1 + i * (h - 0.15) / 3.6;
      k.box(-w / 2, sy, -0.2, w / 2, sy + 0.03, 0.2, 'wood', c);
      if (goods && i < 3) for (let j = 0; j < 4; j++) k.box(-w / 2 + 0.1 + j * (w - 0.2) / 4, sy + 0.03, -0.12, -w / 2 + 0.1 + j * (w - 0.2) / 4 + (w - 0.2) / 4 - 0.06, sy + 0.25 + (j % 2) * 0.08, 0.12, 'paint', cols[(i * 4 + j + Math.round(x * 7)) % cols.length]);
    }
    k.pop();
  },
  counter(k, x, y, z, rot = 0, w = 2.4, c = 0xffffff, top = 0x8d99ae) {
    k.push(x, y, z, rot);
    k.box(-w / 2, 0, -0.3, w / 2, 0.88, 0.3, 'paint', c); k.box(-w / 2 - 0.03, 0.88, -0.33, w / 2 + 0.03, 0.93, 0.33, 'concrete', top);
    k.pop();
  },
  wardrobe(k, x, y, z, rot = 0, c = 0xd8c3a5) {
    k.push(x, y, z, rot); k.box(-0.55, 0, -0.3, 0.55, 2, 0.3, 'wood', c); k.box(-0.01, 0.2, 0.3, 0.01, 1.9, 0.31, 'dark', 0xffffff); k.pop();
  },
  crate(k, x, y, z, s = 1, rot = 0, c = 0xd9a066) {
    k.push(x, y, z, rot);
    k.box(-s / 2, 0, -s / 2, s / 2, s, s / 2, 'wood', c);
    for (const a of [-1, 1]) { k.box(-s / 2 - 0.02, 0, a * s / 2 - 0.02 - (a > 0 ? 0 : -0.04) * 0, s / 2 + 0.02, 0.08, a * s / 2 + 0.02, 'wood', 0xa0703c); k.box(-s / 2 - 0.02, s - 0.08, a * s / 2 - 0.02, s / 2 + 0.02, s, a * s / 2 + 0.02, 'wood', 0xa0703c); }
    k.pop();
  },
  bunk(k, x, y, z, rot = 0) {
    k.push(x, y, z, rot);
    for (const yy of [0.35, 1.45]) { k.box(-0.45, yy, -1, 0.45, yy + 0.08, 1, 'steel', STEEL); k.box(-0.42, yy + 0.08, -0.95, 0.42, yy + 0.24, 0.95, 'fabric', 0x6b8e23); }
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(a * 0.43 - 0.03, 0, b * 0.98 - 0.03, a * 0.43 + 0.03, 1.9, b * 0.98 + 0.03, 'steel', STEEL);
    k.pop();
  },
  stove(k, x, y, z, rot = 0) { k.push(x, y, z, rot); k.box(-0.35, 0, -0.3, 0.35, 0.9, 0.3, 'paint', 0xecf0f1); k.box(-0.3, 0.9, -0.25, 0.3, 0.92, 0.25, 'dark', 0xffffff); k.pop(); },
  fridge(k, x, y, z, rot = 0) { k.push(x, y, z, rot); k.box(-0.35, 0, -0.33, 0.35, 1.8, 0.33, 'paint', 0xf5f6fa); k.box(0.2, 0.9, 0.33, 0.24, 1.5, 0.36, 'steel', STEEL); k.pop(); },
  tv(k, x, y, z, rot = 0) { k.push(x, y, z, rot); k.box(-0.6, 0, -0.22, 0.6, 0.5, 0.22, 'wood', 0x5d4037); k.box(-0.55, 0.5, -0.04, 0.55, 1.15, 0.04, 'dark', 0xffffff); k.pop(); },
  rug(k, x, y, z, w, d, c) { k.box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.015, z + d / 2, 'fabric', c); },
  barrel(k, x, y, z, c = 0x2e86c1) { k.cyl(x, y, z, 0.3, 0.9, 'metal', c, { n: 10 }); },
  desk(k, x, y, z, rot = 0) { F.table(k, x, y, z, rot, 1.4, 0.7, 0xb08968); k.push(x, y, z, rot); k.box(-0.25, 0.78, -0.15, 0.25, 1.1, -0.12, 'dark', 0xffffff); k.pop(); },
};
export const FURNITURE = F;

// ---------------------------------------------------------------------------------------------------------
// One storey family house: living room with sofa and TV, kitchen, bedroom; front and back doors; gable roof
// with a chimney. 9.2 x 8 m.
function house1(k, b) {
  const x0 = -4.6, x1 = 4.6, z0 = -4, z1 = 4, H = FL + 2.9, door = DOORS[Math.abs(Math.round(b.x * 3 + b.z)) % DOORS.length];
  base(k, x0, x1, z0, z1, -2.2);
  shell(k, { x0, x1, z0, z1, y0: FL, y1: H, color: b.wall, front: [D(-2.2), W(0.6), W(3)], back: [W(-2.6), D(2.9)], left: [W(-1.6), W(1.8)], right: [W(-2), W(1.6)] });
  // Inside: a wall between the living room (left) and the kitchen / bedroom (right), and one between those.
  k.wallZ(z0 + T, z1 - T, 0.9, FL, H, 0.14, 'plaster', 0xfbf6ea, [D(1.6, FL, 1)], { frame: 0xffffff });
  k.wallX(0.97, x1 - T, -0.4, FL, H, 0.14, 'plaster', 0xfbf6ea, [D(2.4, FL, 1)], { frame: 0xffffff });
  // Ceiling (the attic is closed) and the roof.
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H + 0.12, 0.12, null, 'plaster', 0xfdfdfd, 'plaster');
  k.gable(x0, x1, z0, z1, H + 0.12, 2.3, 'roof', b.roof ?? 0xb03a2e, { gableKey: 'plaster', gableColor: b.wall });
  k.box(2.4, H + 0.6, -2.2, 3.1, H + 3.2, -1.5, 'brick', 0xffffff); // chimney
  corners(k, x0, x1, z0, z1, FL, H);
  // Front door (open, painted leaf swung in against the wall), porch light, house number board.
  k.box(-2.75, FL, z1 - T - 1.0, -2.71, FL + 2.15, z1 - T - 0.05, 'paint', door);
  k.box(-1.35, FL + 2.0, z1 + 0.02, -1.15, FL + 2.25, z1 + 0.14, 'light', 0xffffff);
  // Furniture.
  F.sofa(k, -2.4, FL, -2.6, 0, [0xe67e22, 0x27ae60, 0x8e44ad, 0xc0392b][Math.abs(Math.round(b.z)) % 4]);
  F.tv(k, -2.4, FL, 0.2, Math.PI);
  F.rug(k, -2.2, FL, -1.2, 2.4, 1.6, 0xf6e58d);
  F.table(k, 2.8, FL, 1.8, 0, 1.2, 0.8);
  F.chair(k, 2.4, FL, 2.5, Math.PI); F.chair(k, 3.2, FL, 1.1);
  F.counter(k, 3.95, FL, 1.4, -Math.PI / 2, 1.6);
  F.fridge(k, 1.45, FL, 3.35, Math.PI);
  F.bed(k, 3.1, FL, -2.6, Math.PI / 2, 0x74b9ff);
  F.wardrobe(k, 1.55, FL, -3.45);
  loot(k, -3.6, FL, 1.5); loot(k, 2.2, FL, 0.8); loot(k, 2.2, FL, -2.6);
}

// Two storey house: stairs up the left wall, living room and kitchen below, two bedrooms above. 10 x 9 m.
function house2(k, b) {
  const x0 = -5, x1 = 5, z0 = -4.5, z1 = 4.5, H1 = FL + 3.0, F2 = H1 + 0.2, H2 = F2 + 2.8;
  base(k, x0, x1, z0, z1, 1.6);
  shell(k, { x0, x1, z0, z1, y0: FL, y1: F2, color: b.wall, front: [D(1.6), W(-2.6), W(3.6)], back: [W(-2), W(2.4), D(0.2)], left: [W(-2.8)], right: [W(-2.4), W(1.8)] });
  shell(k, { x0, x1, z0, z1, y0: F2, y1: H2, key: 'siding', color: b.wall, front: [W(-3, F2), W(0, F2), W(3, F2)], back: [W(-2.6, F2), W(2.6, F2)], left: [W(-2, F2), W(2, F2)], right: [W(0, F2)] });
  k.box(x0 - 0.06, F2 - 0.12, z0 - 0.06, x1 + 0.06, F2 + 0.06, z1 + 0.06, 'paint', TRIM); // band between the storeys
  // Stairs up the left wall, going back (-z) from the front.
  const S = { x0: x0 + T, x1: x0 + T + 1.0, z0: -1.4, z1: z1 - T - 0.1 };
  k.stairs(S.x0, S.x1, S.z1, FL, 16, (F2 - FL) / 16, (S.z1 - S.z0) / 16, 'wood', 0xa47148, -1);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, F2, 0.2, { x0: S.x0 - 0.01, x1: S.x1 + 0.05, z0: S.z0 - 0.05, z1: S.z1 + 0.05 });
  // A rail along the stairwell upstairs (stops you walking off into it).
  k.box(S.x1 + 0.03, F2, S.z0, S.x1 + 0.09, F2 + 1.0, S.z1, 'wood', DARKWOOD);
  // Partitions: downstairs kitchen at the back right; upstairs two bedrooms.
  k.wallX(-1.0, x1 - T, -0.8, FL, F2 - 0.2, 0.14, 'plaster', 0xfbf6ea, [D(1.0, FL, 1.0)]);
  k.wallZ(z0 + T, z1 - T, 0.4, F2, H2, 0.14, 'plaster', 0xfbf6ea, [D(-1.9, F2, 1.0), D(2.8, F2, 1.0)]);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H2 + 0.12, 0.12, null, 'plaster', 0xfdfdfd);
  k.gable(x0, x1, z0, z1, H2 + 0.12, 2.5, 'roof', b.roof ?? 0x2c3e50, { gableKey: 'siding', gableColor: b.wall });
  corners(k, x0, x1, z0, z1, FL, H2);
  k.box(1.05, FL, z1 - T - 1.0, 1.09, FL + 2.15, z1 - T - 0.05, 'paint', DOORS[Math.abs(Math.round(b.z)) % DOORS.length]);
  // Porch roof over the front door.
  k.box(0.2, FL + 2.6, z1, 3.0, FL + 2.72, z1 + 1.3, 'roof', b.roof ?? 0x2c3e50);
  for (const px of [0.3, 2.9]) k.box(px - 0.07, 0, z1 + 1.1, px + 0.07, FL + 2.6, z1 + 1.24, 'paint', TRIM);
  // Downstairs.
  F.sofa(k, -1.6, FL, 2.9, Math.PI, 0x16a085); F.tv(k, -1.6, FL, 0.3); F.rug(k, -1.5, FL, 1.6, 2.2, 1.6, 0xfab1a0);
  F.counter(k, 2.4, FL, -3.95, 0, 3.2); F.stove(k, 4.4, FL, -3.9); F.fridge(k, 0.3, FL, -3.9);
  F.table(k, 2.5, FL, -2.3, 0, 1.2, 0.8); F.chair(k, 2.0, FL, -1.6, Math.PI); F.chair(k, 3.0, FL, -1.6, Math.PI);
  F.shelf(k, 4.55, FL, 2.0, -Math.PI / 2, 1.4, 1.8);
  // Upstairs.
  F.bed(k, 3.0, F2, -2.9, Math.PI / 2, 0xff7675); F.wardrobe(k, 1.1, F2, -4.0);
  F.bed(k, 3.0, F2, 2.6, Math.PI / 2, 0x55efc4); F.desk(k, 4.3, F2, 0.6, -Math.PI / 2);
  F.bed(k, -1.6, F2, -3.3, Math.PI / 2, 0xa29bfe); F.shelf(k, -2.4, F2, 3.9, Math.PI, 1.4, 1.6);
  loot(k, -3.2, FL, 2.0); loot(k, 3.4, FL, 1.4); loot(k, 2.0, F2, -1.2); loot(k, -2.4, F2, 1.6); loot(k, 2.2, F2, 3.2);
}

// Garage: one big open door, a workbench and shelves. 6 x 7 m.
function garage(k, b) {
  const x0 = -3, x1 = 3, z0 = -3.4, z1 = 3.4, H = FL + 2.9;
  base(k, x0, x1, z0, z1, null, { floor: 'concrete', floorColor: 0xd5d5d5 });
  k.box(-2.4, 0, z1, 2.4, FL * 0.5, z1 + 1.2, 'concrete', 0xffffff);
  shell(k, { x0, x1, z0, z1, y0: FL, y1: H, key: 'siding', color: b.wall, front: [{ a: -2.3, b: 2.3, y0: FL, y1: FL + 2.4 }], back: [D(1.6)], left: [W(0)], right: [] });
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H + 0.1, 0.1, null, 'plaster', 0xeeeeee);
  k.gable(x0, x1, z0, z1, H + 0.1, 1.2, 'metal', 0x7f8c8d, { gableKey: 'siding', gableColor: b.wall });
  // Roll-up door, rolled up under the lintel.
  k.box(-2.3, FL + 2.4, z1 - T - 0.5, 2.3, FL + 2.8, z1 - T - 0.05, 'metal', 0xbdc3c7);
  F.counter(k, 0, FL, -3.0, 0, 3.4, 0x95a5a6, 0x6d4c41); F.shelf(k, 2.55, FL, 0, -Math.PI / 2, 2.2, 2.0, 0x95a5a6);
  F.barrel(k, -2.4, FL, -2.6, 0xe74c3c); F.barrel(k, -2.4, FL, -1.9, 0x2980b9);
  loot(k, 0, FL, 0.5); loot(k, -1.5, FL, -2.2);
}

// Shop: storefront glass, awning and sign, counter and shelves, a back room, outside stairs to the roof.
function shop(k, b) {
  const x0 = -5, x1 = 5, z0 = -4, z1 = 4, H = FL + 3.6, R = H + 0.25;
  base(k, x0, x1, z0, z1, 0, { floor: 'concrete', floorColor: 0xe8e1d5 });
  const front = [{ a: -4.4, b: -1.0, y0: FL + 0.5, y1: FL + 2.9, glass: true, bars: true }, D(0, FL, 1.5, 2.5), { a: 1.0, b: 4.4, y0: FL + 0.5, y1: FL + 2.9, glass: true, bars: true }];
  shell(k, { x0, x1, z0, z1, y0: FL, y1: R, color: b.wall, front, back: [D(3.6), W(-2.5)], left: [W(0.8)], right: [W(1.5)] });
  k.box(x0 - 0.06, FL, z1 - 0.02, x1 + 0.06, FL + 0.5, z1 + 0.06, 'brick', 0xffffff); // under the windows
  // Back room.
  k.wallX(x0 + T, x1 - T, -1.6, FL, H, 0.14, 'plaster', 0xfbf6ea, [D(-2.8, FL, 1.0)]);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H, 0.15, null, 'plaster', 0xffffff);
  // Flat roof (walkable), parapet with a gap where the stairs come up.
  k.box(x0, H, z0, x1, R, z1, 'concrete', 0xc8c8c8);
  parapet(k, x0, x1, z0, z1, R, 0.75, 'plaster', b.wall, [['r', -2.6, -0.6]]);
  // Outside stairs up the right side, from the front to the back.
  const sx0 = x1 + 0.05, sx1 = x1 + 1.15;
  k.stairs(sx0, sx1, 3.6, 0, 17, R / 17, 0.29, 'concrete', 0xbdbdbd, -1);
  k.box(sx1, 0, -1.4, sx1 + 0.06, R + 1.0, 3.6, 'steel', 0x5d6d7e); // rail
  k.box(sx0, R - 0.25, -2.6, sx1, R, -1.3, 'concrete', 0xbdbdbd); // landing
  // Awning and sign.
  k.hexa([V3(x0 + 0.2, FL + 3.0, z1), V3(x1 - 0.2, FL + 3.0, z1), V3(x1 - 0.2, FL + 2.6, z1 + 1.6), V3(x0 + 0.2, FL + 2.6, z1 + 1.6),
    V3(x0 + 0.2, FL + 3.06, z1), V3(x1 - 0.2, FL + 3.06, z1), V3(x1 - 0.2, FL + 2.66, z1 + 1.6), V3(x0 + 0.2, FL + 2.66, z1 + 1.6)], 'fabric', b.awning ?? 0xe74c3c);
  if (b.sign) k.sign(0, FL + 3.35, z1 + 0.09, 3.2, 0.8, b.sign);
  // Inside.
  F.counter(k, -2.6, FL, 0.2, 0, 2.6, 0xffffff, 0x34495e);
  F.shelf(k, x0 + T + 0.25, FL, 1.8, Math.PI / 2, 2.6, 1.9); F.shelf(k, x1 - T - 0.25, FL, 1.8, -Math.PI / 2, 2.6, 1.9);
  F.shelf(k, 1.8, FL, 0.4, 0, 2.2, 1.6);
  F.crate(k, 2.8, FL, -3.0, 0.9); F.crate(k, 3.9, FL, -3.1, 0.8, 0.4); F.crate(k, 3.3, FL + 0.9, -3.0, 0.7, 0.2);
  loot(k, -0.5, FL, 2.4); loot(k, -2.4, FL, -2.8); loot(k, 0, R, 0);
}

// Two storey commercial block: shop below, offices above, stairs inside up to a roof with a stair hut.
function market2(k, b) {
  const x0 = -6.8, x1 = 6.8, z0 = -5.2, z1 = 5.2, H1 = FL + 3.5, F2 = H1 + 0.2, H2 = F2 + 3.2, R = H2 + 0.25;
  base(k, x0, x1, z0, z1, 0, { floor: 'concrete', floorColor: 0xece4d8 });
  const front = [{ a: -6.0, b: -1.2, y0: FL + 0.4, y1: FL + 3.0, glass: true, bars: true }, D(0, FL, 1.8, 2.6), { a: 1.2, b: 6.0, y0: FL + 0.4, y1: FL + 3.0, glass: true, bars: true }];
  shell(k, { x0, x1, z0, z1, y0: FL, y1: F2, key: 'brick', color: 0xffffff, front, back: [D(4.6), W(-1)], left: [W(2.5)], right: [W(-2), W(2)] });
  shell(k, { x0, x1, z0, z1, y0: F2, y1: R, color: b.wall, front: [W(-4.5, F2, 1.6), W(-1.5, F2, 1.6), W(1.5, F2, 1.6), W(4.5, F2, 1.6)], back: [W(-4, F2), W(0, F2), W(4, F2)], left: [W(-2, F2), W(2.5, F2)], right: [W(-2.5, F2), W(2, F2)] });
  k.box(x0 - 0.08, F2 - 0.15, z0 - 0.08, x1 + 0.08, F2 + 0.1, z1 + 0.08, 'concrete', 0xffffff);
  // Stairs 1: up the left wall, back from the front.
  const s1 = { x0: x0 + T, x1: x0 + T + 1.1, z1: z1 - T - 0.1, n: 19 };
  const run = 0.27, s1z0 = s1.z1 - s1.n * run;
  k.stairs(s1.x0, s1.x1, s1.z1, FL, s1.n, (F2 - FL) / s1.n, run, 'concrete', 0xbdbdbd, -1);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, F2, 0.2, { x0: s1.x0 - 0.01, x1: s1.x1 + 0.05, z0: s1z0 - 0.05, z1: s1.z1 + 0.05 }, 'wood', 0xb08968);
  k.box(s1.x1 + 0.03, F2, s1z0, s1.x1 + 0.09, F2 + 1.0, s1.z1, 'steel', 0x566573);
  // Stairs 2: along the back wall, going right, up to the roof; a hut round its top.
  const s2 = { z0: z0 + T, z1: z0 + T + 1.1, x0: x0 + T + 0.2, n: 17 };
  const s2x1 = s2.x0 + s2.n * run;
  k.push(0, 0, 0, 0);
  for (let i = 0; i < s2.n; i++) k.box(s2.x0 + i * run, F2, s2.z0, s2.x0 + (i + 1) * run, F2 + (i + 1) * (R - F2) / s2.n, s2.z1, 'concrete', 0xbdbdbd);
  k.pop();
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, R, 0.25, { x0: s2.x0 - 0.05, x1: s2x1 + 0.05, z0: s2.z0 - 0.01, z1: s2.z1 + 0.05 }, 'concrete', 0xc8c8c8, 'plaster');
  k.box(s2.x0, F2, s2.z1 + 0.03, s2x1, F2 + 1.0, s2.z1 + 0.09, 'steel', 0x566573);
  // Stair hut on the roof: walls round the stairwell's top part, a door on its front.
  const hx0 = s2.x0 - 0.3, hx1 = s2x1 + 0.3, hz0 = z0, hz1 = s2.z1 + 1.4, hh = R + 2.4;
  k.wallX(hx0, hx1, hz1 - 0.1, R, hh, 0.2, 'plaster', b.wall, [D(s2x1 - 0.7, R, 1.0)]);
  k.wallZ(hz0 + 0.25, hz1 - 0.2, hx0 + 0.1, R, hh, 0.2, 'plaster', b.wall);
  k.wallZ(hz0 + 0.25, hz1 - 0.2, hx1 - 0.1, R, hh, 0.2, 'plaster', b.wall);
  k.box(hx0 - 0.1, hh, hz0, hx1 + 0.1, hh + 0.15, hz1 + 0.1, 'concrete', 0xb0b0b0);
  parapet(k, x0, x1, z0, z1, R, 0.8, 'plaster', b.wall);
  // Sign and awnings.
  if (b.sign) k.sign(0, H1 - 0.3, z1 + 0.1, 4.0, 1.0, b.sign);
  for (const [a, c] of [[-3.6, 0x27ae60], [3.6, 0xf39c12]]) k.hexa([V3(a - 2.4, FL + 3.0, z1), V3(a + 2.4, FL + 3.0, z1), V3(a + 2.4, FL + 2.6, z1 + 1.4), V3(a - 2.4, FL + 2.6, z1 + 1.4),
    V3(a - 2.4, FL + 3.06, z1), V3(a + 2.4, FL + 3.06, z1), V3(a + 2.4, FL + 2.66, z1 + 1.4), V3(a - 2.4, FL + 2.66, z1 + 1.4)], 'fabric', c);
  // Rooftop: AC units and a water tank (cover).
  k.box(1.5, R, 1.0, 3.0, R + 1.1, 2.4, 'metal', 0xd0d3d4); k.box(3.6, R, 1.0, 5.1, R + 1.1, 2.4, 'metal', 0xd0d3d4);
  k.cyl(-3.2, R, 2.4, 0.9, 1.6, 'metal', 0x5dade2, { n: 10 });
  // Ground floor: shop. Upstairs: offices.
  F.counter(k, 3.2, FL, -1.5, 0, 3.2, 0xffffff, 0x2c3e50);
  F.shelf(k, -3.0, FL, 1.2, 0, 2.6, 1.9); F.shelf(k, 0.6, FL, 1.2, 0, 2.6, 1.9); F.shelf(k, 0.6, FL, -1.8, Math.PI, 2.6, 1.9);
  F.shelf(k, x1 - T - 0.25, FL, 2.0, -Math.PI / 2, 2.2, 1.9);
  F.desk(k, 3.5, F2, 2.6, Math.PI); F.desk(k, 0.5, F2, 2.6, Math.PI); F.chair(k, 3.5, F2, 1.9); F.chair(k, 0.5, F2, 1.9);
  F.sofa(k, 4.2, F2, -1.0, -Math.PI / 2, 0x34495e); F.table(k, 1.5, F2, -1.0, 0, 1.6, 0.9);
  k.wallZ(z0 + T + 1.3, z1 - T, -2.4, F2, H2, 0.14, 'plaster', 0xfbf6ea, [D(1.5, F2, 1.0)]);
  F.shelf(k, -4.2, F2, 3.9, Math.PI, 2.0, 1.9);
  loot(k, -1.5, FL, 3.0); loot(k, 4.6, FL, 2.5); loot(k, 2.0, F2, 0.6); loot(k, -4.5, F2, 1.0); loot(k, 2.0, R, 1.8);
}

// Restaurant: dining room with booths, a kitchen at the back, terrace tables under an awning out front.
function restaurant(k, b) {
  const x0 = -6.8, x1 = 6.8, z0 = -4.6, z1 = 3.6, H = FL + 3.4, R = H + 0.25;
  base(k, x0, x1, z0, z1 + 1.9, null, { floor: 'wood', floorColor: 0xd4a373 });
  const front = [{ a: -6.2, b: -1.2, y0: FL + 0.6, y1: FL + 2.7, glass: true, bars: true }, D(0, FL, 1.6, 2.4), { a: 1.2, b: 6.2, y0: FL + 0.6, y1: FL + 2.7, glass: true, bars: true }];
  shell(k, { x0, x1, z0, z1, y0: FL, y1: R, key: 'siding', color: b.wall, front, back: [D(-4.5), W(2)], left: [W(-1), W(1.8)], right: [W(-2.5), D(1.4)] });
  k.wallX(x0 + T, x1 - T, -1.8, FL, H, 0.14, 'plaster', 0xfbf6ea, [D(-1.0, FL, 1.2)]);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H, 0.15, null, 'plaster', 0xffffff);
  k.box(x0, H, z0, x1, R, z1, 'concrete', 0xc8c8c8);
  parapet(k, x0, x1, z0, z1, R, 0.6, 'siding', b.wall);
  // Terrace roof on posts.
  k.hexa([V3(x0, FL + 2.9, z1), V3(x1, FL + 2.9, z1), V3(x1, FL + 2.6, z1 + 2.1), V3(x0, FL + 2.6, z1 + 2.1),
    V3(x0, FL + 2.96, z1), V3(x1, FL + 2.96, z1), V3(x1, FL + 2.66, z1 + 2.1), V3(x0, FL + 2.66, z1 + 2.1)], 'fabric', b.awning ?? 0x1abc9c);
  for (const px of [x0 + 0.2, -2.5, 2.5, x1 - 0.2]) k.box(px - 0.06, FL, z1 + 1.9, px + 0.06, FL + 2.62, z1 + 2.02, 'paint', TRIM);
  if (b.sign) k.sign(0, R + 0.55, z1 + 0.05, 3.6, 0.9, b.sign);
  for (const tx of [-4.5, 4.5]) { F.table(k, tx, FL, z1 + 1.0, 0, 1.0, 0.8, 0xffffff); F.chair(k, tx - 0.8, FL, z1 + 1.0, Math.PI / 2); F.chair(k, tx + 0.8, FL, z1 + 1.0, -Math.PI / 2); }
  // Booths and tables.
  for (const tx of [-4.6, -1.6, 2.6, 5.0]) { F.table(k, tx, FL, 1.0, 0, 1.0, 0.8); F.chair(k, tx, FL, 1.8, Math.PI); F.chair(k, tx, FL, 0.2); }
  F.counter(k, 0, FL, -1.2, 0, 5, 0xffffff, 0x8d6e63);
  F.stove(k, -5.5, FL, -4.0); F.stove(k, -4.7, FL, -4.0); F.fridge(k, 5.6, FL, -3.9); F.counter(k, 1.5, FL, -4.0, 0, 3.4);
  loot(k, 3.8, FL, -2.8); loot(k, -2.8, FL, 2.4); loot(k, 0, FL, z1 + 1.2);
}

// Hangar: an arched metal roof over a wide open front, a light aircraft inside, a catwalk along the back wall.
function hangar(k) {
  const x0 = -15, x1 = 15, z0 = -11.5, z1 = 11.5, Hw = 6.5, Hr = 11.5, n = 12;
  k.box(x0 - 0.3, 0, z0 - 0.3, x1 + 0.3, 0.15, z1 + 2.5, 'concrete', 0xc7c7c7);
  // Side walls (along z) and the back wall with its doors, corrugated metal.
  k.wallZ(z0, z1, x0 + 0.15, 0.15, Hw, 0.3, 'metal', 0x6f8f72, [D(-6, 0.15, 1.2), W(4, 1.6, 1.6, 2.6)], { frame: 0x2c3e50 });
  k.wallZ(z0, z1, x1 - 0.15, 0.15, Hw, 0.3, 'metal', 0x6f8f72, [D(6, 0.15, 1.2), W(-4, 1.6, 1.6, 2.6)], { frame: 0x2c3e50 });
  k.wallX(x0, x1, z0 + 0.15, 0.15, Hw, 0.3, 'metal', 0x6f8f72, [D(-10, 0.15, 1.2), D(10, 0.15, 1.2)], { frame: 0x2c3e50 });
  // The arch: n slabs from wall top to wall top, and the gable ends filled above the front opening / back wall.
  const arc = (i) => { const t = i / n, a = Math.PI * t; return [x0 + (x1 - x0) * t, Hw + (Hr - Hw) * Math.sin(a)]; };
  for (let i = 0; i < n; i++) {
    const [xa, ya] = arc(i), [xb, yb] = arc(i + 1), th = 0.2;
    k.hexa([V3(xa, ya, z0 - 0.3), V3(xb, yb, z0 - 0.3), V3(xb, yb, z1 + 0.3), V3(xa, ya, z1 + 0.3), V3(xa, ya + th, z0 - 0.3), V3(xb, yb + th, z0 - 0.3), V3(xb, yb + th, z1 + 0.3), V3(xa, ya + th, z1 + 0.3)], 'metal', 0x7f9c82);
    for (const z of [z0 + 0.15, z1 - 0.15]) {
      const y0 = z > 0 ? Hw : Hw; // fill above the wall line
      k.face([V3(xa, y0, z), V3(xb, y0, z), V3(xb, yb, z), V3(xa, ya, z)], 'metal', 0x5f7f62);
      k.face([V3(xb, y0, z), V3(xa, y0, z), V3(xa, ya, z), V3(xb, yb, z)], 'metal', 0x5f7f62);
    }
  }
  // Front: big opening; short wall stubs either side and a header beam with a stripe.
  k.box(x0, 0.15, z1 - 0.3, x0 + 2.2, Hw, z1, 'metal', 0x6f8f72); k.box(x1 - 2.2, 0.15, z1 - 0.3, x1, Hw, z1, 'metal', 0x6f8f72);
  k.box(x0, Hw - 0.6, z1 - 0.35, x1, Hw + 0.05, z1 + 0.05, 'paint', 0xf1c40f);
  // Catwalk along the back at 4 m, stairs up at the left.
  const cy = 4.0;
  k.box(x0 + 0.3, cy - 0.2, z0 + 0.3, x1 - 0.3, cy, z0 + 1.8, 'steel', 0x7f8c8d);
  k.box(x0 + 2.6, cy, z0 + 1.75, x1 - 0.3, cy + 1.0, z0 + 1.82, 'steel', 0xf39c12);
  k.push(x0 + 1.4, 0.15, z0 + 1.9, 0); k.stairs(-0.55, 0.55, 6.0, 0, 15, (cy - 0.15) / 15, 0.4, 'steel', 0x95a5a6, -1); k.pop();
  // A light aircraft.
  k.push(0, 0.15, 1.5, -0.1);
  k.cyl(0, 1.5, -6, 0.75, 10, 'car', 0xecf0f1, { axis: 'z', n: 10, r2: 0.35 });
  k.cyl(0, 1.5, -6.6, 0.45, 0.6, 'car', 0xc0392b, { axis: 'z', n: 10, r2: 0.75 });
  k.box(-5.5, 1.85, -4.8, 5.5, 2.0, -3.2, 'car', 0xecf0f1); // wing
  k.box(-2.2, 1.6, 2.6, 2.2, 1.7, 3.6, 'car', 0xecf0f1); k.box(-0.06, 1.6, 2.7, 0.06, 3.2, 3.9, 'car', 0xc0392b);
  k.box(-0.7, 2.0, -5.2, 0.7, 2.55, -3.6, 'dark', 0x2c3e50);
  for (const [wx, wz] of [[-1.4, -3.9], [1.4, -3.9], [0, 3.1]]) { k.cyl(wx, 0.3, wz, 0.3, 0.2, 'dark', 0xffffff, { axis: 'x', n: 8 }); k.box(wx - 0.04, 0.5, wz - 0.04, wx + 0.04, 1.5, wz + 0.04, 'steel', STEEL); }
  k.pop();
  // Crates, barrels and a toolbench as cover.
  F.crate(k, -11, 0.15, -6, 1.2); F.crate(k, -11, 1.35, -6, 1.0, 0.3); F.crate(k, -9.6, 0.15, -6.3, 1.2, 0.2);
  F.crate(k, 11, 0.15, 3, 1.2); F.crate(k, 11.2, 0.15, 4.5, 1.2, 0.5);
  F.barrel(k, 12.8, 0.15, -8, 0xc0392b); F.barrel(k, 12.2, 0.15, -8.5, 0xc0392b); F.barrel(k, 13.2, 0.15, -8.6, 0x2c3e50);
  F.counter(k, -6, 0.15, z0 + 2.4, 0, 3.6, 0x7f8c8d, 0x5d4037);
  loot(k, -10, 0.15, -4); loot(k, 10, 0.15, 6); loot(k, 6, cy, z0 + 1.0); loot(k, -12, cy, z0 + 1.0); loot(k, 0, 0.15, 8);
}

// Warehouse: gable metal roof, two big doors, racks of crates, an office mezzanine with stairs.
function warehouse(k) {
  const x0 = -12.6, x1 = 12.6, z0 = -7.6, z1 = 7.6, Hw = 6.0, my = 3.2;
  k.box(x0 - 0.2, 0, z0 - 0.2, x1 + 0.2, 0.2, z1 + 1.5, 'concrete', 0xcfcfcf);
  const hi = (a) => ({ a: a - 1.2, b: a + 1.2, y0: 4.2, y1: 5.3, glass: true, bars: true });
  shell(k, { x0, x1, z0, z1, y0: 0.2, y1: Hw, key: 'metal', color: 0xb5651d, frame: 0x34495e,
    front: [{ a: -9.5, b: -5, y0: 0.2, y1: 4.6 }, { a: 5, b: 9.5, y0: 0.2, y1: 4.6 }, D(0, 0.2, 1.2)],
    back: [D(-8, 0.2, 1.2), hi(0), hi(6)], left: [D(-3, 0.2, 1.2), hi(3)], right: [D(3, 0.2, 1.2), hi(-3)] });
  k.box(x0, 0.2, z1 - 0.05, x1, 1.0, z1 + 0.05, 'concrete', 0x95a5a6);
  k.gable(x0, x1, z0, z1, Hw, 2.4, 'metal', 0x8d99ae, { gableKey: 'metal', gableColor: 0xb5651d, o: 0.6 });
  k.box(-9.6, 4.6, z1 - 0.1, -4.9, 5.2, z1 + 0.25, 'paint', 0xf1c40f); k.box(4.9, 4.6, z1 - 0.1, 9.6, 5.2, z1 + 0.25, 'paint', 0xf1c40f);
  // Mezzanine office at the back right, stairs up from the front.
  const mx0 = 3.5, mx1 = x1 - 0.25, mz0 = z0 + 0.25, mz1 = -2.6;
  k.box(mx0, my - 0.25, mz0, mx1, my, mz1, 'steel', 0x7f8c8d);
  for (const [px, pz] of [[mx0 + 0.1, mz1 - 0.1], [mx1 - 0.3, mz1 - 0.1]]) k.box(px - 0.1, 0.2, pz - 0.1, px + 0.1, my - 0.25, pz + 0.1, 'steel', 0xf39c12);
  k.wallX(mx0, mx1, mz1 - 0.1, my, my + 2.6, 0.15, 'metal', 0xdfe6e9, [W(6, my), D(9.8, my, 1.0), W(11, my, 1.0)], { frame: 0x34495e });
  k.wallZ(mz0, mz1 - 0.2, mx0 + 0.07, my, my + 2.6, 0.15, 'metal', 0xdfe6e9, [W(-5, my, 1.6)], { frame: 0x34495e });
  k.box(mx0, my + 2.6, mz0, mx1, my + 2.75, mz1, 'metal', 0xdfe6e9);
  k.push(mx0 - 0.7, 0.2, mz1 + 5.0, 0); k.stairs(-0.55, 0.55, 0, 0, 12, (my - 0.2) / 12, 0.42, 'steel', 0x95a5a6, -1); k.pop();
  k.box(mx0 - 0.7 - 0.55, my - 0.25, mz1 - 0.05, mx0 + 0.05, my, mz1 + 0.05 + 0.0, 'steel', 0x7f8c8d);
  F.desk(k, 7, my, -5.5); F.desk(k, 10, my, -5.5); F.shelf(k, 11.8, my, -4.2, -Math.PI / 2, 1.6, 1.8, 0x95a5a6);
  // Racks with crates (rows of cover).
  for (const rz of [-4.5, 0.5]) for (const rx of [-9, -3.5]) {
    k.push(rx, 0.2, rz, 0);
    for (const yy of [0, 1.7, 3.4]) k.box(-2.3, yy + 1.5, -0.6, 2.3, yy + 1.6, 0.6, 'steel', 0xe67e22);
    for (const px of [-2.3, 2.3]) for (const pz of [-0.6, 0.6]) k.box(px - 0.06, 0, pz - 0.06, px + 0.06, 5.0, pz + 0.06, 'steel', 0x2980b9);
    for (const yy of [0, 1.6]) for (const cx of [-1.4, 0, 1.4]) if ((cx + yy + rx) % 3 !== 0) F.crate(k, cx, yy + (yy ? 0.1 : 0), 0, 1.1, 0, 0xc8a165);
    k.pop();
  }
  F.crate(k, 6, 0.2, 4.5, 1.3); F.crate(k, 7.3, 0.2, 4.2, 1.3, 0.3); F.crate(k, 6.6, 1.5, 4.4, 1.1, 0.1);
  F.barrel(k, -11.5, 0.2, 6.5, 0x27ae60); F.barrel(k, -10.9, 0.2, 6.8, 0x27ae60);
  loot(k, -6.2, 0.2, -2); loot(k, 0, 0.2, 4); loot(k, 8, my, -4.5); loot(k, -6.2, 0.2, 3.0); loot(k, 10, 0.2, 2);
}

// Barracks: long single storey, three doors, bunk rows, gable roof.
function barracks(k) {
  const x0 = -10.4, x1 = 10.4, z0 = -4.1, z1 = 4.1, H = FL + 2.9;
  base(k, x0, x1, z0, z1, null, { floor: 'wood', floorColor: 0xb99671, plinth: 'concrete' });
  for (const dx of [-6.5, 0, 6.5]) k.box(dx - 0.9, 0, z1, dx + 0.9, FL * 0.5, z1 + 0.8, 'concrete', 0xffffff);
  shell(k, { x0, x1, z0, z1, y0: FL, y1: H, key: 'siding', color: 0x7d8f5f, frame: 0xecf0f1,
    front: [D(-6.5), W(-3.4), D(0), W(3.4), D(6.5), W(-9), W(9)], back: [W(-8), W(-4), W(0), W(4), W(8)], left: [W(0)], right: [D(0)] });
  k.wallZ(z0 + T, z1 - T, -3.2, FL, H, 0.14, 'plaster', 0xf0ead6, [D(-1.5, FL, 1.0), D(2.0, FL, 1.0)]);
  k.wallZ(z0 + T, z1 - T, 3.2, FL, H, 0.14, 'plaster', 0xf0ead6, [D(-1.5, FL, 1.0), D(2.0, FL, 1.0)]);
  slab(k, x0 + T, x1 - T, z0 + T, z1 - T, H + 0.1, 0.1, null, 'plaster', 0xf5f5f5);
  k.gable(x0, x1, z0, z1, H + 0.1, 1.8, 'metal', 0x556b2f, { gableKey: 'siding', gableColor: 0x7d8f5f });
  for (const bx of [-9, -5, 5, 9]) { F.bunk(k, bx, FL, -2.6, Math.PI / 2); }
  F.table(k, 0, FL, -1.6, 0, 1.8, 0.9, 0x95a5a6); F.chair(k, -0.6, FL, -0.9, Math.PI); F.chair(k, 0.6, FL, -0.9, Math.PI);
  F.shelf(k, -9.9, FL, 2.4, Math.PI / 2, 1.4, 1.8, 0x95a5a6); F.shelf(k, 9.9, FL, -1.0, -Math.PI / 2, 1.4, 1.8, 0x95a5a6);
  loot(k, -7, FL, 1.5); loot(k, 7, FL, 1.5); loot(k, 1.5, FL, 2.4);
}

// Guard hut: windows all round, a door, flat roof.
function guard(k) {
  const x0 = -1.8, x1 = 1.8, z0 = -1.8, z1 = 1.8, H = FL + 2.6;
  base(k, x0, x1, z0, z1, null, { floor: 'concrete', floorColor: 0xcccccc, plinth: 'concrete' });
  shell(k, { x0, x1, z0, z1, y0: FL, y1: H, color: 0xe8e2cf, front: [D(-0.7, FL, 0.9), W(0.8, FL, 1.2)], back: [W(0, FL, 2.4)], left: [W(0, FL, 2.4)], right: [W(0, FL, 2.4)] });
  k.box(x0 - 0.3, H, z0 - 0.3, x1 + 0.3, H + 0.2, z1 + 0.3, 'concrete', 0xb0b0b0);
  k.box(x0 - 0.3, H + 0.2, z0 - 0.3, x1 + 0.3, H + 0.3, z1 + 0.3, 'paint', 0xc0392b);
  F.counter(k, 0, FL, -1.2, 0, 2.6, 0xbdc3c7, 0x7f8c8d); F.chair(k, 0.6, FL, -0.4, Math.PI);
  loot(k, -0.6, FL, 0.2);
}

// Watchtower: a 4 m square lookout on four legs, 5 m up, a low wall round it and a roof; straight stairs.
function watchtower(k) {
  const P = 2, Y = 5.2;
  for (const [x, z] of [[-P, -P], [P, -P], [-P, P], [P, P]]) k.box(x - 0.15, 0, z - 0.15, x + 0.15, Y + 3.0, z + 0.15, 'wood', 0x8d6e63);
  // Cross braces (thin, not in the way at head height: high up).
  for (const s of [-1, 1]) { k.box(-P, Y - 1.6, s * P - 0.06, P, Y - 1.45, s * P + 0.06, 'wood', 0x795548); k.box(s * P - 0.06, Y - 1.6, -P, s * P + 0.06, Y - 1.45, P, 'wood', 0x795548); }
  k.box(-P - 0.3, Y - 0.2, -P - 0.3, P + 0.3, Y, P + 0.3, 'wood', 0xa47148);
  // Low wall round the deck, a gap at the stairs.
  const wh = 1.05;
  k.box(-P - 0.3, Y, -P - 0.3, P + 0.3, Y + wh, -P - 0.15, 'wood', 0x8d6e63);
  k.box(-P - 0.3, Y, -P - 0.15, -P - 0.15, Y + wh, P + 0.3, 'wood', 0x8d6e63);
  k.box(P + 0.15, Y, -P - 0.15, P + 0.3, Y + wh, P + 0.3, 'wood', 0x8d6e63);
  k.box(-P - 0.15, Y, P + 0.15, -0.65, Y + wh, P + 0.3, 'wood', 0x8d6e63);
  k.box(0.65, Y, P + 0.15, P + 0.15, Y + wh, P + 0.3, 'wood', 0x8d6e63);
  // Roof.
  k.hexa([V3(-P - 0.6, Y + 2.9, -P - 0.6), V3(P + 0.6, Y + 2.9, -P - 0.6), V3(P + 0.6, Y + 2.9, P + 0.6), V3(-P - 0.6, Y + 2.9, P + 0.6),
    V3(-0.2, Y + 3.9, -0.2), V3(0.2, Y + 3.9, -0.2), V3(0.2, Y + 3.9, 0.2), V3(-0.2, Y + 3.9, 0.2)], 'roof', 0x556b2f);
  // Stairs out the front.
  const n = 21, run = 0.33;
  k.stairs(-0.6, 0.6, P + 0.3 + n * run, 0, n, Y / n, run, 'wood', 0xa47148, -1);
  for (const s of [-1, 1]) k.hexa([V3(s * 0.66 - 0.04, 0.9, P + 0.3 + n * run), V3(s * 0.66 + 0.04, 0.9, P + 0.3 + n * run), V3(s * 0.66 + 0.04, Y + 0.9, P + 0.3), V3(s * 0.66 - 0.04, Y + 0.9, P + 0.3),
    V3(s * 0.66 - 0.04, 1.0, P + 0.3 + n * run), V3(s * 0.66 + 0.04, 1.0, P + 0.3 + n * run), V3(s * 0.66 + 0.04, Y + 1.0, P + 0.3), V3(s * 0.66 - 0.04, Y + 1.0, P + 0.3)].map((v, i) => i < 4 ? v : v), 'wood', 0x795548);
  F.crate(k, -1.3, Y, -1.3, 0.7);
  loot(k, 0.8, Y, -0.8);
}

// Site office (portacabin) on blocks.
function office(k, b) {
  const x0 = -4.6, x1 = 4.6, z0 = -2.6, z1 = 2.6, Y = 0.45, H = Y + 2.6;
  for (const x of [-4, 0, 4]) for (const z of [-2, 2]) k.box(x - 0.25, 0, z - 0.25, x + 0.25, Y, z + 0.25, 'concrete', 0xaaaaaa);
  k.box(x0, Y - 0.12, z0, x1, Y, z1, 'metal', 0x7f8c8d);
  k.box(x0 + 0.1, Y, z0 + 0.1, x1 - 0.1, Y + 0.02, z1 - 0.1, 'wood', 0xb08968);
  shell(k, { x0, x1, z0, z1, y0: Y, y1: H, key: 'metal', color: b.wall ?? 0xf1c40f, frame: 0x2c3e50, front: [D(-2.5, Y, 1.0), W(0.5, Y, 1.4), W(3, Y, 1.4)], back: [W(-2, Y, 1.4), W(2, Y, 1.4)], left: [W(0, Y)], right: [] });
  k.box(x0 - 0.1, H, z0 - 0.1, x1 + 0.1, H + 0.15, z1 + 0.1, 'metal', 0xdfe6e9);
  k.stairs(-3.1, -1.9, z1 + 1.2, 0, 3, Y / 3, 0.4, 'steel', 0x95a5a6, -1);
  F.desk(k, 2.5, Y, -1.5); F.desk(k, -0.5, Y, -1.5); F.shelf(k, 4.1, Y, 0.3, -Math.PI / 2, 1.6, 1.8, 0x95a5a6);
  loot(k, 1, Y, 0.8);
}

// Open-fronted shed for machinery.
function shed(k, b) {
  const x0 = -3.6, x1 = 3.6, z0 = -3.1, z1 = 3.1, H = 4.0;
  k.box(x0, 0, z0, x1, 0.15, z1, 'concrete', 0xbdbdbd);
  k.wallX(x0, x1, z0 + 0.1, 0.15, H, 0.2, 'metal', b.wall ?? 0x95a5a6, [], {});
  k.wallZ(z0 + 0.2, z1, x0 + 0.1, 0.15, H, 0.2, 'metal', b.wall ?? 0x95a5a6, [W(0, 0.15)], { frame: 0x34495e });
  k.wallZ(z0 + 0.2, z1, x1 - 0.1, 0.15, H, 0.2, 'metal', b.wall ?? 0x95a5a6, [], {});
  k.hexa([V3(x0 - 0.3, H, z0 - 0.3), V3(x1 + 0.3, H, z0 - 0.3), V3(x1 + 0.3, H - 0.6, z1 + 0.5), V3(x0 - 0.3, H - 0.6, z1 + 0.5),
    V3(x0 - 0.3, H + 0.12, z0 - 0.3), V3(x1 + 0.3, H + 0.12, z0 - 0.3), V3(x1 + 0.3, H - 0.48, z1 + 0.5), V3(x0 - 0.3, H - 0.48, z1 + 0.5)], 'metal', 0xc0392b);
  F.barrel(k, -2.8, 0.15, -2.3, 0xf39c12); F.barrel(k, -2.1, 0.15, -2.5, 0xf39c12); F.crate(k, 2.5, 0.15, -2.2, 1.1);
  loot(k, 0, 0.15, -1);
}

// Boathouse: a wooden shed open to the river, a jetty inside.
function boathouse(k, b) {
  const x0 = -4.2, x1 = 4.2, z0 = -4.6, z1 = 4.6, H = 3.6, Y = 0.6;
  k.box(x0, 0, z0, x1, Y, z0 + 3.0, 'wood', 0x9c6b43);
  k.box(x0, 0, z0, x0 + 1.4, Y, z1, 'wood', 0x9c6b43);
  k.box(x1 - 1.4, 0, z0, x1, Y, z1, 'wood', 0x9c6b43);
  k.wallX(x0, x1, z0 + 0.1, Y, H, 0.2, 'siding', b.wall ?? 0x8d6e63, [D(0, Y, 1.1)], { frame: 0xf5f5f5 });
  k.wallZ(z0 + 0.2, z1, x0 + 0.1, Y, H, 0.2, 'siding', b.wall ?? 0x8d6e63, [W(0, Y)], { frame: 0xf5f5f5 });
  k.wallZ(z0 + 0.2, z1, x1 - 0.1, Y, H, 0.2, 'siding', b.wall ?? 0x8d6e63, [W(0, Y)], { frame: 0xf5f5f5 });
  k.gable(x0, x1, z0, z1, H, 1.6, 'roof', 0x5d4037, {});
  // (a gable roof's ridge runs along x; this one should run along z: turn it)
  F.crate(k, -3.2, Y, -3.4, 0.8); F.barrel(k, 3.3, Y, -3.4, 0x16a085);
  loot(k, 0, Y, -3.2);
}

// Wooden forest shelter: a lean-to on posts, a back wall, a bench and a fire ring.
function shelter(k) {
  const x0 = -2.2, x1 = 2.2, z0 = -1.6, z1 = 1.6;
  k.box(x0, 0, z0, x1, 0.2, z1, 'wood', 0x9c6b43);
  for (const [x, z, h] of [[x0, z0, 2.2], [x1, z0, 2.2], [x0, z1, 2.8], [x1, z1, 2.8]]) k.box(x - 0.1, 0, z - 0.1, x + 0.1, h, z + 0.1, 'wood', 0x6d4c41);
  k.box(x0, 0.2, z0 - 0.05, x1, 2.1, z0 + 0.1, 'wood', 0x8d6e63);
  k.hexa([V3(x0 - 0.4, 2.15, z0 - 0.5), V3(x1 + 0.4, 2.15, z0 - 0.5), V3(x1 + 0.4, 2.85, z1 + 0.5), V3(x0 - 0.4, 2.85, z1 + 0.5),
    V3(x0 - 0.4, 2.27, z0 - 0.5), V3(x1 + 0.4, 2.27, z0 - 0.5), V3(x1 + 0.4, 2.97, z1 + 0.5), V3(x0 - 0.4, 2.97, z1 + 0.5)], 'wood', 0x7b5236);
  k.box(-1.6, 0.2, -1.2, 1.6, 0.6, -0.8, 'wood', 0xa1887f);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; k.box(Math.cos(a) * 0.6 - 0.12, 0, 3.2 + Math.sin(a) * 0.6 - 0.12, Math.cos(a) * 0.6 + 0.12, 0.25, 3.2 + Math.sin(a) * 0.6 + 0.12, 'rock', 0x9e9e9e); }
  loot(k, 0.8, 0.2, 0.4);
}

export const BUILDERS = { house1, house2, garage, shop, market2, restaurant, hangar, warehouse, barracks, guard, watchtower, office, shed, boathouse, shelter };
