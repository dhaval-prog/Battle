// Packs the room map (raw/map/room.glb: the play mat and tile floor room, in metres, the tile floor 4.8 m
// square round 0, walls 2.8 m, with two sofas along the back and left walls, a TV unit with a TV and a remote
// on the right) into public/models/room.glb. The game scales it up about 8x (main.js ROOM), so the furniture is
// big and close: it's made to look real for a phone's budget.
//  - glass: a plain see-through pane (no transmission: that costs a whole extra render of the scene).
//  - The sofas: the export's 20 alpha-cut fur shells (4.5 million triangles, and overdraw) are dropped; the
//    fabric is deep charcoal velvet instead: a tiling velvet normal map (tools/room-textures.py) and a soft
//    sheen, no colour texture. Sofa parts simplified (SIMPLIFY).
//  - The TV unit: one wood texture for all of it, a light clearcoat on the top only; flat light grey handles;
//    the screws, smudges and chips left out. The TV's screen: dark and glossy, with a faint reflection of the
//    window and curtains in its texture. The remote: one mesh, its colours (buttons included) in its vertices.
//  - Baked shading: every furniture vertex gets ambient occlusion (rays cast against the furniture, the walls
//    and the floor) in its vertex colour, so creases, the cushions' gaps, under the seats, the unit's
//    compartments and under the TV stand are darker, at no cost per frame. Big faces are cut into smaller
//    triangles first (SPLIT) so the shading has vertices to vary over.
//  - Each piece's parts are merged into one mesh per material (a few draw calls in all, not hundreds). Names:
//    sofa_back_*, sofa_left_*, tv_unit_*, tv_set_*, remote_*; parts that are only seen (nothing stops at them)
//    have _detail_ in their name (main.js ROOM_GHOST).
//  - The extensions three.js doesn't need here (bump, specular, transmission, volume) left out.
// Usage:
//   node tools/pack-room.mjs [raw/map/room.glb]
//   KTX2_MODE=color node tools/ktx2.mjs public/models/room.glb
//   node tools/pack-room.mjs --compress   (last: meshopt-compresses the geometry of public/models/room.glb)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRTextureTransform } from '@gltf-transform/extensions';
import { dedup, prune, weldPrimitive, simplifyPrimitive, reorder } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { spawnSync } from 'node:child_process';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

if (process.argv[2] === '--compress') {
  const f = process.argv[3] ?? 'public/models/room.glb';
  const doc = await io.read(f);
  // (Positions stay floats: the game moves and copies some of the room's walls by their nodes.)
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(f, doc);
  console.log(f, 'compressed');
  process.exit(0);
}

const GROUPS = [['sofa_back', /^sofa_back/], ['sofa_left', /^sofa_left/], ['tv_unit', /^tv_unit/], ['tv_set', /^tv_/], ['remote', /^remote/]];
// (Left out. All four drawers of the TV unit are taken out: its lower level is four open rooms; TVB below.)
const DROP = /fur_shell|^tv_unit_(screw|smudge|chip)|^tv_unit_drawer(_cavity|_handle)?_[0-3]$/;
// What stops players and shots at the furniture: plain boxes (room metres: x0 y0 z0 x1 y1 z1), not the detailed
// meshes. One invisible mesh, collide_furniture (main.js hides it; the furniture's own meshes are only seen).
// The TV's screen is the one exception: a pane of glass in front of the panel's box (it breaks).
// How much further the left sofa stands from the back one (room metres; see MOVE).
const LANE = 0.1;
// The back sofa's seat made deeper (room metres): its front half brought forward by DEEP, the part between the
// back cushions and the front (z from `from` to `to`) stretched to fit; the back and its cushions stay.
const DEEP = { by: 0.12, from: -1.68, to: -1.4 };
const deepZ = (z) => z + DEEP.by * Math.min(1, Math.max(0, (z - DEEP.from) / (DEEP.to - DEEP.from)));
const SEAT_FRONT = deepZ(-1.276); // the sofa's front (it was -1.276)
// The stairwell in the back sofa, at the far end of the lane (room metres): between x0 and x1, from the
// sofa's front back to `back`; a torn hole in the front up to `lintel` (a strip of the seat's front edge left
// over it, back to lintelBack), `steps` wooden steps up from the floor to the seat (`top`), out through a torn
// hole in the seat. `fine`: how small the sofa's faces are cut round it, so the torn edges can be ragged.
// (Made 40% smaller with the characters: as narrow, round the same middle, and 17 steps where there were 10, so
// each is as high against a character as before; main.js CHARACTER_SIZE. Then 52, a third as high: about 0.2 m
// against a 1.75 m character, so the stairs clip's feet land on each one.)
const STAIR = { x0: -2.094, x1: -1.926, front: SEAT_FRONT, back: -1.70, top: 0.425, lintel: 0.362, lintelBack: deepZ(-1.34), steps: 52, fine: 0.03, wood: 0.07 };
const stepFront = (i) => STAIR.front - i * (STAIR.front - STAIR.back) / STAIR.steps; // step i's front edge
// Pieces moved from where the export has them (room metres, world x y z): the sofa along the left wall
// LANE further from the back one, so the slot between them is a lane about 1.35 m wide in the game.
// The pillow on the back sofa still leans back on the back cushions, but further (`angle`, more than the
// export's), its foot forward on the seat (its back's bottom edge at `rear`) and along from the arm (`x`): a
// lean-to with a way through under it along the seat, in at one end and out at the other (about 1.7 m wide at
// the seat in the game, narrowing up to where its top rests on the cushions). Its collision is a wedge the
// shape of it (worked out from it once placed).
// The torn edge (room metres): how deep the foam shows, what part of the edge gets threads, their length, width and droop.
const TEAR = { foam: 0.01, threads: 0.22, len: [0.005, 0.016], width: 0.0013, droop: 0.5 };
const LEAN = { name: 'sofa_back_pillow_0', angle: 21, rear: -1.5, seat: 0.426, x: -0.1 };
const MOVE = [[/^sofa_left/, [0, 0, LANE + DEEP.by]]];
const L = LANE + DEEP.by; // (how far the left sofa moved)
const COLLIDE = [
  // The sofa along the back wall: base, seat, back (frame and cushions), arms, the cushion on the seat.
  // (base and seat: either side of the stairwell, and behind it; its lintel and steps: below)
  // (the base and the seat on it as one box each side: no ledge inside at the base's top to stand on)
  [-2.381, 0, -2.112, STAIR.x0, 0.425, SEAT_FRONT], [STAIR.x1, 0, -2.112, 0.2, 0.425, SEAT_FRONT], [STAIR.x0, 0, -2.112, STAIR.x1, 0.425, STAIR.back],
  [STAIR.x0, STAIR.lintel, STAIR.lintelBack, STAIR.x1, STAIR.top, STAIR.front],
  ...Array.from({ length: STAIR.steps }, (_, i) => [STAIR.x0, 0, STAIR.back, STAIR.x1, STAIR.top * (i + 1) / STAIR.steps, stepFront(i)]),
  [-2.201, 0.256, -2.123, 0.023, 0.864, -1.71],
  [-2.396, 0, -2.14, -2.185, 0.6, deepZ(-1.254)], [0.004, 0, -2.137, 0.216, 0.597, deepZ(-1.253)],
  // (the pillow on it: a wedge worked out from where LEAN puts it, below)
  // The sofa along the left wall.
  // (its base, seat and arms: SOFL below, with the room inside, its doors, stair and slits)
  [-2.361, 0.259, -1.013 + L, -1.945, 0.866, 1.512 + L], [-1.98, 0.428, 0.64 + L, -1.68, 0.859, 1.562 + L],
  // (The TV unit's boxes: TVB below, with its doors, holes and stairs.)
  // The TV: panel (behind the screen), back housing, stand.
  [2.218, 0.575, -1.075, 2.244, 1.41, 0.375], [2.245, 0.703, -0.785, 2.295, 1.162, 0.085],
  [2.235, 0.505, -0.385, 2.265, 0.575, -0.315], [2.121, 0.5, -0.529, 2.339, 0.512, -0.171],
];
// The TV unit's upper compartments made as tall as its lower ones (the export has them shorter): everything over
// the shelf goes up (`tvLift`, room metres): between the shelf and the top stretched, the top and all on it (the
// TV, the remote) lifted by the difference. Its collision boxes too (COLLIDE, from x 1.9 on).
const TV_UNIT = { shelf: 0.313, top: 0.47, lower: 0.287 - 0.075 };
const tvLift = (y) => { const T = TV_UNIT; return y <= T.shelf ? y : y <= T.top ? T.shelf + (y - T.shelf) * T.lower / (T.top - T.shelf) : y + T.shelf + T.lower - T.top; };
for (const b of COLLIDE) if (b[0] >= 1.9) { b[1] = tvLift(b[1]); b[4] = tvLift(b[4]); }

// ---- The TV unit as a building (room metres, after tvLift; about 24.5 game metres to one) ----
// Four blocks between its five panels (the two ends and three dividers), each two storeys: the lower floor
// (the bottom board, 1.8 m up in the game), the upper (the shelf, 7.7 m up) and the top (13.6 m, the TV's).
// - Arched doors (`doors`): one low in each end panel near the back, with steps up to it from the floor
//   outside (`outside`); one in each divider on each storey, front and middle by turns below and middle and
//   back by turns above, so the way through zig-zags and no one sees down the whole unit.
// - In every block two stairs of about 0.2 m steps (like the sofa stairwell's): the lower along the back wall,
//   up towards -z through a hole in the shelf; the upper along the open front, up the other way (+z) through
//   a hole in the top board, so you don't come out right over where you went in.
// - A warm light strip under the shelf and the top in each block, and the inside lit warmer in the baked
//   colours (`glow`), so it isn't a dark box. The drawers are all gone (DROP): the lower storey is open.
const TVB = (() => {
  const floor = 0.075, shelf = [0.287, 0.313], top = [0.525, 0.555], front = 1.96, back = 2.368, T = 0.025;
  const panels = [-1.25, -0.806, -0.363, 0.081, 0.525]; // each from z to z + T
  const bays = [0, 1, 2, 3].map((i) => [panels[i] + T, panels[i + 1]]);
  const W = 0.085, H = 0.12; // a door: 2.1 m wide, 2.95 m to the top of its arch
  const door = (k, x0, y0) => ({ z0: panels[k], z1: panels[k] + T, x0, x1: x0 + W, y0, h: H });
  const doors = [
    door(0, 2.19, floor), door(4, 2.19, floor), // the ends
    door(1, 2.12, floor), door(2, 1.995, floor), door(3, 2.12, floor), // lower: middle, front, middle
    door(1, 2.195, shelf[1]), door(2, 2.10, shelf[1]), door(3, 2.195, shelf[1]), // upper: back, middle, back
  ];
  const lower = bays.map(([zlo, zhi]) => ({ x0: 2.29, x1: 2.366, z0: zhi - 0.015, z1: zlo + 0.08, y0: floor, y1: shelf[1], n: 29, sides: [-1] }));
  const upper = bays.map(([zlo, zhi]) => ({ x0: 1.965, x1: 2.045, z0: zlo + 0.02, z1: zhi - 0.08, y0: shelf[1], y1: top[1], n: 30, sides: [-1, 1] }));
  const outside = [
    { x0: doors[0].x0, x1: doors[0].x1, z0: panels[0] - 0.095, z1: panels[0], y0: 0, y1: floor, n: 9, sides: [-1, 1] },
    { x0: doors[1].x0, x1: doors[1].x1, z0: panels[4] + T + 0.095, z1: panels[4] + T, y0: 0, y1: floor, n: 9, sides: [-1, 1] },
  ];
  // Holes in the boards (x0 x1 z0 z1, y0 y1 the board; open: the sides with no edge to trim, at the unit's front or back).
  const holes = [
    ...bays.map(([zlo]) => ({ x0: 2.288, x1: back, z0: zlo + 0.08, z1: zlo + 0.27, y0: shelf[0], y1: shelf[1], open: ['x1'] })),
    ...bays.map(([, zhi]) => ({ x0: 1.947, x1: 2.047, z0: zhi - 0.27, z1: zhi - 0.08, y0: top[0], y1: top[1], open: ['x0'] })),
  ];
  const strips = bays.flatMap(([zlo, zhi]) => [shelf[0], top[0]].map((y) => ({ y: y - 0.0008, x0: 1.972, x1: 1.979, z0: zlo + 0.012, z1: zhi - 0.012 })));
  const inside = (v) => v[0] > front - 0.001 && v[0] < back + 0.001 && v[1] > floor - 0.001 && v[1] < top[0] + 0.001 && v[2] > panels[0] + T - 0.001 && v[2] < panels[4] + 0.001;
  return { floor, shelf, top, front, back, T, panels, bays, doors, lower, upper, outside, holes, strips, inside };
})();
// An arched door's outline in its panel (x, y): up the left side, over the arch, down the right (bottom open).
const ARCH_SEG = 14;
const archOutline = (d) => {
  const r = (d.x1 - d.x0) / 2, cx = d.x0 + r, ys = d.y0 + d.h - r, pts = [[d.x0, d.y0], [d.x0, ys]];
  for (let i = 1; i < ARCH_SEG; i++) { const a = Math.PI - (Math.PI * i) / ARCH_SEG; pts.push([cx + r * Math.cos(a), ys + r * Math.sin(a)]); }
  pts.push([d.x1, ys], [d.x1, d.y0]);
  return pts;
};
const inArch = (d, x, y, g = 0) => {
  const r = (d.x1 - d.x0) / 2, cx = d.x0 + r, ys = d.y0 + d.h - r;
  if (y < d.y0 - g || x < d.x0 - g || x > d.x1 + g) return false;
  return y <= ys || Math.hypot(x - cx, y - ys) < r + g;
};
// Stairs (x0..x1 across; up from z0 at y0 to z1 at y1 in n steps): step i's z span and tread height.
const stepAt = (s, i) => { const dz = (s.z1 - s.z0) / s.n, a = s.z0 + dz * i, b = a + dz; return { za: Math.min(a, b), zb: Math.max(a, b), y: s.y0 + (s.y1 - s.y0) * (i + 1) / s.n }; };
// A box less some rectangles in two of its axes (a, b: 0 x, 1 y, 2 z): the solid pieces left, as boxes.
function boxLess(box, rects, a, b) {
  const lo = [box[0], box[1], box[2]], hi = [box[3], box[4], box[5]];
  const cuts = [...new Set([lo[a], hi[a], ...rects.flatMap((r) => [r[0], r[1]]).filter((v) => v > lo[a] && v < hi[a])])].sort((p, q) => p - q);
  const out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const m = (cuts[i] + cuts[i + 1]) / 2, over = rects.filter((r) => r[0] < m && r[1] > m).map((r) => [Math.max(lo[b], r[2]), Math.min(hi[b], r[3])]).sort((p, q) => p[0] - q[0]);
    let y = lo[b];
    const emit = (y0, y1) => { if (y1 - y0 < 1e-5) return; const l = [...lo], h = [...hi]; l[a] = cuts[i]; h[a] = cuts[i + 1]; l[b] = y0; h[b] = y1; out.push([...l, ...h]); };
    for (const [p, q] of over) { emit(y, p); y = Math.max(y, q); }
    emit(y, hi[b]);
  }
  return out;
}
{
  const { floor, shelf, top, front, back, T, panels } = TVB;
  COLLIDE.push([2.01, 0, -1.21, 2.37, 0.05, 0.51], [front, 0.05, panels[0], 2.38, floor, panels[4] + T]); // plinth, bottom
  COLLIDE.push([back, 0.055, -1.245, 2.38, 0.55, 0.545]); // back
  const holeRects = (y) => TVB.holes.filter((h) => h.y0 === y).map((h) => [h.x0, h.x1, h.z0, h.z1]);
  COLLIDE.push(...boxLess([front, shelf[0], panels[0] + T, back, shelf[1], panels[4]], holeRects(shelf[0]), 0, 2));
  COLLIDE.push(...boxLess([1.947, top[0], -1.26, 2.383, top[1], 0.56], holeRects(top[0]), 0, 2));
  // (a door's opening in the collision: up to a little into its arch, so a head never catches its corners)
  for (const z of panels) COLLIDE.push(...boxLess([front, floor, z, 2.38, top[0], z + T], TVB.doors.filter((d) => d.z0 === z).map((d) => [d.x0, d.x1, d.y0, d.y0 + d.h - 0.4 * (d.x1 - d.x0) / 2]), 0, 1));
  for (const s of [...TVB.lower, ...TVB.upper, ...TVB.outside]) for (let i = 0; i < s.n; i++) { const st = stepAt(s, i); COLLIDE.push([s.x0, s.y0, st.za, s.x1, st.y, st.zb]); }
}
// ---- The sofa along the left wall as a building (room metres; about 24.5 game metres to one) ----
// Its base is hollow: one long room under the seat cushions (`room`: 20 m by 61 m in the game, 5.8 m to a
// sagging fabric ceiling crossed by wooden slats, a few broken, and sprung wires between them, one hanging).
// - An arched doorway through each arm at the floor (`doors`, 2.45 m wide, 2.95 m to the arch's top), framed
//   in wood, the fabric round it torn back over the frame; a low sill to step over.
// - A wooden stair of about 0.2 m steps along the inside of the front panel (`stair`), up through a torn hole
//   in the front seat cushion (`hole`) onto the seat, so you can climb out on top and back down.
// - Two slits in the front panel at shooting height (`slits`), framed: look and shoot out from inside.
// - A fabric tunnel across the lane at the corner (`tunnel`), from the near arm's door straight into the
//   foot of the back sofa's stairwell, with a door in its side onto the lane; the corner behind it filled
//   solid, so no one is ever shut in there.
// - Daylight through the seams between the seat cushions (`seams`), the inside's baked shading lifted a little.
const SOFL = (() => {
  const room = { x0: -2.30, x1: -1.47, z0: -0.774, z1: 1.715, ceil: 0.235, top: 0.273 }; // (inside the base; the arms' inner faces at z0, z1)
  const arms = [[-0.986, -0.774], [1.715, 1.927]], armX = [-2.38, -1.39], armTop = 0.597;
  const W = 0.1, H = 0.12;
  const doors = [
    { z0: arms[0][0], z1: arms[0][1], x0: -2.06, x1: -2.06 + W, y0: 0, h: H }, // the near arm: faces the back sofa's stairwell across the lane
    { z0: arms[1][0], z1: arms[1][1], x0: -1.95, x1: -1.95 + W, y0: 0, h: H }, // the front arm
  ];
  const sill = 0.006;
  const stair = { x0: -1.62, x1: room.x1, z0: 1.0, z1: 1.6, y0: 0, y1: 0.428, n: 52, sides: [-1] }; // up along +z
  const hole = { x0: stair.x0, x1: stair.x1, z0: 1.19, z1: 1.62, y0: room.ceil, y1: 0.428 };
  const slits = [[-0.42, -0.30], [0.10, 0.22]].map(([z0, z1]) => ({ z0, z1, y0: 0.048, y1: 0.082, x0: room.x1, x1: -1.418 }));
  const tunnel = { x0: -2.100, x1: -1.920, z0: -1.156, z1: arms[0][0], roof: [0.15, 0.162], wall: 0.012, side: { z0: -1.115, z1: -1.025, y1: 0.115 }, fill: -2.38 };
  const seams = [0.053, 0.887].map((z) => ({ z0: z - 0.002, z1: z + 0.002, x0: room.x0 + 0.03, x1: room.x1 - 0.03 }));
  const slats = Array.from({ length: 16 }, (_, i) => room.z0 + 0.08 + i * 0.155).filter((z) => z < room.z1 - 0.05 && !(z > hole.z0 - 0.02 && z < hole.z1 + 0.02));
  const inside = (v) => v[0] > room.x0 - 0.001 && v[0] < room.x1 + 0.001 && v[1] < room.ceil + 0.001 && v[2] > room.z0 - 0.001 && v[2] < room.z1 + 0.001;
  const inTunnel = (v) => v[0] > tunnel.x0 - 0.001 && v[0] < tunnel.x1 + 0.001 && v[1] < tunnel.roof[0] + 0.001 && v[2] > tunnel.z0 - 0.001 && v[2] < tunnel.z1 + 0.001;
  return { room, arms, armX, armTop, doors, sill, stair, hole, slits, tunnel, seams, slats, inside, inTunnel };
})();
{
  const { room, arms, armX, armTop, doors, sill, stair, hole, slits, tunnel } = SOFL;
  const base = [-2.353, 0, room.z0, -1.418, room.top, room.z1];
  COLLIDE.push([base[0], 0, room.z0, room.x0, room.top, room.z1]); // the back panel
  COLLIDE.push(...boxLess([room.x1, 0, room.z0, base[3], room.top, room.z1], slits.map((w) => [w.z0, w.z1, w.y0, w.y1]), 2, 1)); // the front, less the slits
  const holeRect = [[hole.x0, hole.x1, hole.z0, hole.z1]];
  COLLIDE.push(...boxLess([room.x0, room.ceil, room.z0, room.x1, room.top, room.z1], holeRect, 0, 2)); // the ceiling
  COLLIDE.push(...boxLess([-2.193, 0.259, -1.006 + L, -1.419, 0.428, 1.505 + L], holeRect, 0, 2)); // the seat cushions
  // (a door's opening in the collision: up to a little into its arch, as the TV unit's)
  arms.forEach(([z0, z1], k) => COLLIDE.push(...boxLess([armX[0], 0, z0, armX[1], armTop, z1], [[doors[k].x0, doors[k].x1, 0, doors[k].y0 + doors[k].h - 0.4 * W2(doors[k])]], 0, 1)));
  for (const d of doors) COLLIDE.push([d.x0, 0, d.z0, d.x1, sill, d.z1]);
  for (let i = 0; i < stair.n; i++) { const st = stepAt(stair, i); COLLIDE.push([stair.x0, 0, st.za, stair.x1, st.y, st.zb]); }
  // The tunnel: its roof, the corner behind it filled to the roof, and its lane side less its door.
  const t = tunnel;
  COLLIDE.push([t.fill, t.roof[0], t.z0, t.x1 + t.wall, t.roof[1], t.z1]);
  COLLIDE.push([t.fill, 0, t.z0, t.x0, t.roof[0], t.z1]);
  COLLIDE.push(...boxLess([t.x1, 0, t.z0, t.x1 + t.wall, t.roof[0], t.z1], [[t.side.z0, t.side.z1, 0, t.side.y1]], 2, 1));
}
function W2(d) { return (d.x1 - d.x0) / 2; }
const DETAIL = /^tv_(vent|port|led|cable)|^tv_unit_(cable_|drawer_handle|contact_shadow)|^remote/; // seen only
const SIMPLIFY = { sofa: { ratio: 0.08, error: 0.004 }, tv: { ratio: 0.15, error: 0.002 } };
const SPLIT = { sofa_back: 0.25, sofa_left: 0.25, tv_unit: 0.12, tv_set: 0.2, remote: 1 }; // longest edge, m
const AO = { rays: 40, reach: 0.25, floorY: 0.0, power: 1.25, min: 0.22 };
const SOFA = { color: [0.032, 0.032, 0.036], sheen: [0.16, 0.16, 0.18], sheenRough: 0.45, rough: 0.92, normal: 1.6, tile: 2 };

const src = process.argv[2] ?? 'raw/map/room.glb', out = process.argv[3] ?? 'public/models/room.glb';
const doc = await io.read(src);
const root = doc.getRoot(), scene = root.listScenes()[0];
const tris = () => root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);
const before = tris();
const matByName = (n) => root.listMaterials().find((m) => m.getName() === n);
const groupOf = (name) => GROUPS.find(([, re]) => re.test(name))?.[0];

// The pillow leaning back (LEAN): turned about x, its top further back, then put down with its foot on the
// seat, its back's bottom edge at LEAN.rear; the wedge it fills is kept for its collision (pillowWedge).
let pillowWedge = null;
const leanTurn = (v) => { const a = -LEAN.angle * Math.PI / 180, y = v[1], z = v[2]; v[1] = y * Math.cos(a) - z * Math.sin(a); v[2] = y * Math.sin(a) + z * Math.cos(a); };
// (all the pillow's pieces, turned and put down together: `all`, every piece's points, decides where)
function leanPillow(pos, nrm, all) {
  for (const v of [...pos, ...nrm]) leanTurn(v);
  if (!leanPillow.shift) {
    const pts = all.map((v) => { const u = [...v]; leanTurn(u); return u; });
    const y0 = Math.min(...pts.map((v) => v[1]));
    const dz = LEAN.rear - Math.min(...pts.filter((v) => v[1] <= y0 + 0.03).map((v) => v[2]));
    leanPillow.shift = [LEAN.x, LEAN.seat - y0, dz];
    for (const v of pts) for (let k = 0; k < 3; k++) v[k] += leanPillow.shift[k];
    const ys = pts.map((v) => v[1]), yb = Math.min(...ys), yt = Math.max(...ys), xs = pts.map((v) => v[0]);
    const band = (lo, hi) => pts.filter((v) => v[1] >= lo && v[1] <= hi).map((v) => v[2]);
    const lo = band(yb, yb + 0.04), hi = band(yt - 0.06, yt);
    pillowWedge = { x0: Math.min(...xs), x1: Math.max(...xs), yb, yt, rearB: Math.min(...lo), frontB: Math.max(...lo), rearT: Math.min(...hi), frontT: Math.max(...hi) };
    console.log('pillow wedge', JSON.stringify(Object.fromEntries(Object.entries(pillowWedge).map(([k, v]) => [k, +v.toFixed(3)]))));
  }
  for (const v of pos) for (let k = 0; k < 3; k++) v[k] += leanPillow.shift[k];
}

// --- 1. Gather the furniture in world space (arrays), simplified; the originals go.
const parts = []; // { group, mat, detail, pos[], nrm[], uv[], idx[] }
const m4 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const n4 = (m, x, y, z) => { const v = [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z], l = Math.hypot(...v) || 1; return v.map((a) => a / l); };
let leanAll = null; // (the leaning pillow's points, all its pieces)
const furnitureNodes = root.listNodes().filter((n) => n.getMesh() && groupOf(n.getName()));
for (const n of furnitureNodes) {
  const name = n.getName(), group = groupOf(name);
  if (!DROP.test(name)) {
    const wm = [...n.getWorldMatrix()];
    const mv = MOVE.find(([re]) => re.test(name))?.[1];
    if (mv) for (let k = 0; k < 3; k++) wm[12 + k] += mv[k];
    for (const p of n.getMesh().listPrimitives()) {
      const mat = p.getMaterial()?.getName();
      if (!mat || mat === 'hidden') continue;
      weldPrimitive(p);
      if (/^(sofa|tv)/.test(name) && (p.getIndices()?.getCount() ?? 0) > 300) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, lockBorder: false, ...(/^sofa/.test(name) ? SIMPLIFY.sofa : SIMPLIFY.tv) });
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), I = p.getIndices();
      const pos = [], nrm = [], uv = [], t = [];
      for (let i = 0; i < P.getCount(); i++) {
        pos.push(m4(wm, ...P.getElement(i, t)));
        nrm.push(N ? n4(wm, ...N.getElement(i, t)) : [0, 1, 0]);
        uv.push(T ? T.getElement(i, t).slice(0, 2) : [0, 0]);
      }
      if (group === 'sofa_back' && name !== LEAN.name) { // (the seat made deeper: DEEP; normals follow the stretch)
        const k = DEEP.by / (DEEP.to - DEEP.from);
        for (let i = 0; i < pos.length; i++) {
          const z = pos[i][2];
          if (z > DEEP.from && z < DEEP.to) { const n = nrm[i], m = [n[0], n[1], n[2] / (1 + k)], l = Math.hypot(...m) || 1; nrm[i] = m.map((a) => a / l); }
          pos[i][2] = deepZ(z);
        }
      }
      if (name === LEAN.name) leanPillow(pos, nrm, leanAll ??= n.getMesh().listPrimitives().flatMap((q) => { const A = q.getAttribute('POSITION'), u = []; return Array.from({ length: A.getCount() }, (_, i) => m4(wm, ...A.getElement(i, u))); }));
      const idx = I ? Array.from(I.getArray()) : pos.map((_, i) => i);
      parts.push({ group, mat, detail: DETAIL.test(name), pos, nrm, uv, idx });
    }
  }
}
for (const n of furnitureNodes) n.dispose();

// The stairwell's inside (STAIR): wooden walls either side, the lintel's underside and back, and the steps
// (treads and risers), planar texture coordinates (4 repeats a metre).
{
  const { x0, x1, front, back, top, lintel, lintelBack, steps } = STAIR;
  const walls = { group: 'sofa_back', mat: 'tv_unit_wood_side', detail: false, pos: [], nrm: [], uv: [], idx: [] };
  const treads = { group: 'sofa_back', mat: 'tv_unit_wood_top', detail: false, pos: [], nrm: [], uv: [], idx: [] };
  // A quad from its corners (in order round it) facing n.
  const quad = (part, a, b, c, d, n) => {
    const o = part.pos.length, ax = Math.abs(n[0]) > 0.5 ? [2, 1] : Math.abs(n[1]) > 0.5 ? [0, 2] : [0, 1];
    for (const v of [a, b, c, d]) { part.pos.push(v); part.nrm.push(n); part.uv.push([v[ax[0]] * 4, v[ax[1]] * 4]); }
    // (wound to face n)
    const e1 = b.map((v, i) => v - a[i]), e2 = c.map((v, i) => v - a[i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) part.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    else part.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  };
  quad(walls, [x0, 0, back], [x0, 0, front], [x0, top, front], [x0, top, back], [1, 0, 0]);
  quad(walls, [x1, 0, back], [x1, 0, front], [x1, top, front], [x1, top, back], [-1, 0, 0]);
  quad(walls, [x0, lintel, lintelBack], [x1, lintel, lintelBack], [x1, lintel, front], [x0, lintel, front], [0, -1, 0]);
  quad(walls, [x0, lintel, lintelBack], [x1, lintel, lintelBack], [x1, top, lintelBack], [x0, top, lintelBack], [0, 0, -1]);
  for (let i = 0; i < steps; i++) {
    const y0 = top * i / steps, y1 = top * (i + 1) / steps, z0 = stepFront(i), z1 = i + 1 < steps ? stepFront(i + 1) : back;
    quad(treads, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, 1]); // riser
    quad(treads, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]); // tread
  }
  parts.push(walls, treads);
}
// The left sofa's building (SOFL): the room's wooden lining, its sagging ceiling with slats and springs, the
// stair, the doors' and slits' frames and sills, the tunnel (fabric) and the light through the seams.
const SOFQ = (() => {
  const { room, doors, sill, stair, hole, slits, tunnel: t, seams, slats } = SOFL;
  const mk = (mat, detail = false) => ({ group: 'sofa_left', mat, detail, made: true, pos: [], nrm: [], uv: [], idx: [] });
  const wood = mk('tv_unit_wood_side'), tread = mk('tv_unit_wood_top'), cloth = mk('sofa_foam'), cover = mk('sofa_fabric'), wire = mk('tv_unit_handle', true), glow = mk('sofa_glow', true), floorShade = mk('sofa_floor', true);
  const quad = (part, a, b, c, d, n) => {
    const o = part.pos.length, ax = Math.abs(n[0]) > 0.5 ? [2, 1] : Math.abs(n[1]) > 0.5 ? [0, 2] : [0, 1];
    for (const v of [a, b, c, d]) { part.pos.push(v); part.nrm.push(n); part.uv.push([v[ax[0]] * 4, v[ax[1]] * 4]); }
    const e1 = b.map((v, i) => v - a[i]), e2 = c.map((v, i) => v - a[i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) part.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    else part.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  };
  // A box's faces (those listed: '+x' '-x' '+y' '-y' '+z' '-z'; all by default).
  const box = (part, [x0, y0, z0, x1, y1, z1], faces = ['+x', '-x', '+y', '-y', '+z', '-z']) => {
    for (const f of faces) {
      if (f === '+x') quad(part, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
      if (f === '-x') quad(part, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
      if (f === '+y') quad(part, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
      if (f === '-y') quad(part, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
      if (f === '+z') quad(part, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
      if (f === '-z') quad(part, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    }
  };
  // A flat wall less some rectangles: at x (facing nx) over z and y, or at z (facing nz) over x and y.
  const wallX = (part, x, nx, z0, z1, y0, y1, rects = []) => { for (const b of boxLess([x, y0, z0, x, y1, z1], rects, 2, 1)) quad(part, [x, b[1], b[2]], [x, b[1], b[5]], [x, b[4], b[5]], [x, b[4], b[2]], [nx, 0, 0]); };
  const E = 0.002; // (the lining this far in from the sofa's own faces)
  // The long walls (the front with its slits) and the ends (with their arched doors: the wall beside each
  // door, and strips from the arch up to the ceiling).
  wallX(wood, room.x0 + E, 1, room.z0, room.z1, 0, room.ceil);
  wallX(wood, room.x1 - E, -1, room.z0, room.z1, 0, room.ceil, slits.map((w) => [w.z0, w.z1, w.y0, w.y1]));
  for (const [k, z, nz] of [[0, room.z0 + E, 1], [1, room.z1 - E, -1]]) {
    const d = doors[k], pts = archOutline(d);
    quad(wood, [room.x0, 0, z], [d.x0, 0, z], [d.x0, room.ceil, z], [room.x0, room.ceil, z], [0, 0, nz]);
    quad(wood, [d.x1, 0, z], [room.x1, 0, z], [room.x1, room.ceil, z], [d.x1, room.ceil, z], [0, 0, nz]);
    for (let i = 0; i + 1 < pts.length; i++) { const [p, q] = [pts[i], pts[i + 1]]; if (Math.abs(q[0] - p[0]) < 1e-6) continue; quad(wood, [p[0], p[1], z], [q[0], q[1], z], [q[0], room.ceil, z], [p[0], room.ceil, z], [0, 0, nz]); }
    // the arch's reveal through the arm (facing into the opening), and the sill
    const r = (d.x1 - d.x0) / 2, cx = d.x0 + r, ys = d.y0 + d.h - r;
    const inward = ([x, y]) => (y <= ys + 1e-6 ? [-Math.sign(x - cx), 0] : (() => { const l = Math.hypot(x - cx, y - ys); return [-(x - cx) / l, -(y - ys) / l]; })());
    for (let i = 0; i + 1 < pts.length; i++) { const [p, q] = [pts[i], pts[i + 1]], a = inward(p), b = inward(q), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(...m) || 1; quad(wood, [p[0], p[1], d.z0], [q[0], q[1], d.z0], [q[0], q[1], d.z1], [p[0], p[1], d.z1], [m[0] / l, m[1] / l, 0]); }
    box(tread, [d.x0, 0, d.z0, d.x1, sill, d.z1], ['+y', '+z', '-z']);
  }
  // The ceiling: the seat's dust cover, sagging between the slats and towards the middle, less the stair's hole.
  {
    const NX = 8, NZ = 64, sag = (x, z) => room.ceil - E - 0.007 * Math.sin(Math.PI * (x - room.x0) / (room.x1 - room.x0)) * (0.55 + 0.45 * Math.abs(Math.sin(Math.PI * (z - room.z0) / 0.155)));
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const xa = room.x0 + (room.x1 - room.x0) * i / NX, xb = room.x0 + (room.x1 - room.x0) * (i + 1) / NX, za = room.z0 + (room.z1 - room.z0) * j / NZ, zb = room.z0 + (room.z1 - room.z0) * (j + 1) / NZ;
      if (xb > hole.x0 && xa < hole.x1 && zb > hole.z0 && za < hole.z1) continue;
      quad(cloth, [xa, sag(xa, za), za], [xb, sag(xb, za), za], [xb, sag(xb, zb), zb], [xa, sag(xa, zb), zb], [0, -1, 0]);
    }
    // round the hole's edge where the grid skipped part of a cell: a flat collar
    quad(cloth, [hole.x0 - 0.11, room.ceil - E, hole.z0 - 0.04], [hole.x0, room.ceil - E, hole.z0 - 0.04], [hole.x0, room.ceil - E, hole.z1 + 0.04], [hole.x0 - 0.11, room.ceil - E, hole.z1 + 0.04], [0, -1, 0]);
  }
  // Slats across under it (one broken, its half hanging), and zig-zag springs between them (one snapped and dangling).
  slats.forEach((z, i) => {
    const y1 = room.ceil - 0.004, y0 = y1 - 0.012;
    if (i === 5) { // broken: the near half in place, the far half hanging down from the break
      box(wood, [room.x0, y0, z, (room.x0 + room.x1) / 2 - 0.01, y1, z + 0.025], ['-y', '+z', '-z', '+x']);
      const bx = (room.x0 + room.x1) / 2, a = 0.6, L2 = (room.x1 - room.x0) / 2 - 0.02; // (tipped down 0.6 rad from the break)
      const P = (u, v) => [bx + u * Math.cos(a), y1 - 0.006 - u * Math.sin(a) + v, z];
      quad(wood, P(0, 0.006), P(L2 * 0.55, 0.006), [P(L2 * 0.55, 0.006)[0], P(L2 * 0.55, 0.006)[1], z + 0.025], [P(0, 0.006)[0], P(0, 0.006)[1], z + 0.025], [Math.sin(a), Math.cos(a), 0]);
      quad(wood, P(0, -0.006), P(L2 * 0.55, -0.006), [P(L2 * 0.55, -0.006)[0], P(L2 * 0.55, -0.006)[1], z + 0.025], [P(0, -0.006)[0], P(0, -0.006)[1], z + 0.025], [-Math.sin(a), -Math.cos(a), 0]);
      for (const zz of [z, z + 0.025]) quad(wood, P(0, -0.006), P(L2 * 0.55, -0.006), P(L2 * 0.55, 0.006), P(0, 0.006), [0, 0, zz === z ? -1 : 1]);
      return;
    }
    box(wood, [room.x0, y0, z, room.x1, y1, z + 0.025], ['-y', '+z', '-z']);
  });
  const W = 0.0012; // a spring's wire (both faces drawn)
  const seg = (a, b) => { // a thin strip from a to b, seen from below and above
    const d = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...d) || 1, s2 = [-d[1] / l * W, d[0] / l * W];
    quad(wire, [a[0] - s2[0], a[1], a[2] - s2[1]], [a[0] + s2[0], a[1], a[2] + s2[1]], [b[0] + s2[0], b[1], b[2] + s2[1]], [b[0] - s2[0], b[1], b[2] - s2[1]], [0, -1, 0]);
    quad(wire, [a[0] - s2[0], a[1] + 0.0004, a[2] - s2[1]], [a[0] + s2[0], a[1] + 0.0004, a[2] + s2[1]], [b[0] + s2[0], b[1] + 0.0004, b[2] + s2[1]], [b[0] - s2[0], b[1] + 0.0004, b[2] - s2[1]], [0, 1, 0]);
  };
  slats.slice(0, -1).forEach((z, i) => {
    const za = z + 0.025, zb = slats[i + 1], y = room.ceil - 0.006;
    if (zb - za > 0.2 || i % 2) return; // (every other bay, and none over the hole)
    for (const xm of [room.x0 + 0.2, room.x0 + 0.42, room.x0 + 0.64]) {
      const n = 7, hang = i === 2 && xm > room.x0 + 0.6; // (one snapped: its end hangs down)
      for (let k = 0; k < n; k++) {
        const z0 = za + (zb - za) * k / n, z1 = za + (zb - za) * (k + 1) / n, x0 = xm + (k % 2 ? 0.02 : -0.02), x1 = xm + (k % 2 ? -0.02 : 0.02);
        const sagY = (zz) => y - 0.004 * Math.sin(Math.PI * (zz - za) / (zb - za)) - (hang ? 0.06 * Math.max(0, (zz - za) / (zb - za) - 0.3) : 0);
        seg([x0, sagY(z0), z0], [x1, sagY(z1), z1]);
      }
    }
  });
  // The hole's sides (from the ceiling up through the seat), and the stair (risers, treads, its open side).
  quad(wood, [hole.x0, hole.y0, hole.z0], [hole.x0, hole.y0, hole.z1], [hole.x0, hole.y1, hole.z1], [hole.x0, hole.y1, hole.z0], [1, 0, 0]);
  quad(wood, [hole.x1, hole.y0, hole.z0], [hole.x1, hole.y0, hole.z1], [hole.x1, hole.y1, hole.z1], [hole.x1, hole.y1, hole.z0], [-1, 0, 0]);
  quad(wood, [hole.x0, hole.y0, hole.z0], [hole.x1, hole.y0, hole.z0], [hole.x1, hole.y1, hole.z0], [hole.x0, hole.y1, hole.z0], [0, 0, 1]);
  quad(wood, [hole.x0, hole.y0, hole.z1], [hole.x1, hole.y0, hole.z1], [hole.x1, hole.y1, hole.z1], [hole.x0, hole.y1, hole.z1], [0, 0, -1]);
  for (let i = 0; i < stair.n; i++) {
    const st = stepAt(stair, i), yPrev = i ? stepAt(stair, i - 1).y : 0;
    quad(tread, [stair.x0, yPrev, st.za], [stair.x1, yPrev, st.za], [stair.x1, st.y, st.za], [stair.x0, st.y, st.za], [0, 0, -1]);
    quad(tread, [stair.x0, st.y, st.za], [stair.x1, st.y, st.za], [stair.x1, st.y, st.zb], [stair.x0, st.y, st.zb], [0, 1, 0]);
    quad(wood, [stair.x0, 0, st.za], [stair.x0, 0, st.zb], [stair.x0, st.y, st.zb], [stair.x0, st.y, st.za], [-1, 0, 0]);
  }
  // The slits' frames through the front panel.
  for (const w of slits) {
    quad(wood, [w.x0, w.y0, w.z0], [w.x1, w.y0, w.z0], [w.x1, w.y0, w.z1], [w.x0, w.y0, w.z1], [0, 1, 0]);
    quad(wood, [w.x0, w.y1, w.z0], [w.x1, w.y1, w.z0], [w.x1, w.y1, w.z1], [w.x0, w.y1, w.z1], [0, -1, 0]);
    quad(wood, [w.x0, w.y0, w.z0], [w.x1, w.y0, w.z0], [w.x1, w.y1, w.z0], [w.x0, w.y1, w.z0], [0, 0, 1]);
    quad(wood, [w.x0, w.y0, w.z1], [w.x1, w.y0, w.z1], [w.x1, w.y1, w.z1], [w.x0, w.y1, w.z1], [0, 0, -1]);
  }
  // The tunnel, in the sofas' fabric: the roof over it and the corner filled behind it, its inside, and the
  // lane side with its door.
  box(cover, [t.fill, t.roof[0], t.z0, t.x1 + t.wall, t.roof[1], t.z1], ['+y', '+x']);
  quad(cloth, [t.x0, t.roof[0], t.z0], [t.x1, t.roof[0], t.z0], [t.x1, t.roof[0], t.z1], [t.x0, t.roof[0], t.z1], [0, -1, 0]);
  quad(cover, [t.x0, 0, t.z0], [t.x0, 0, t.z1], [t.x0, t.roof[0], t.z1], [t.x0, t.roof[0], t.z0], [1, 0, 0]);
  const dz = [[t.side.z0, t.side.z1, 0, t.side.y1]];
  wallX(cover, t.x1, -1, t.z0, t.z1, 0, t.roof[0], dz);
  wallX(cover, t.x1 + t.wall, 1, t.z0, t.z1, 0, t.roof[0], dz);
  quad(cover, [t.x1, t.side.y1, t.side.z0], [t.x1 + t.wall, t.side.y1, t.side.z0], [t.x1 + t.wall, t.side.y1, t.side.z1], [t.x1, t.side.y1, t.side.z1], [0, -1, 0]);
  for (const [z, nz] of [[t.side.z0, 1], [t.side.z1, -1]]) quad(cover, [t.x1, 0, z], [t.x1 + t.wall, 0, z], [t.x1 + t.wall, t.side.y1, z], [t.x1, t.side.y1, z], [0, 0, nz]);
  // The floor inside, in the shade under the sofa (the tile is lit as everywhere else: a dusty dark board over it).
  for (const [x0, z0, x1, z1] of [[room.x0, room.z0, room.x1, room.z1], [t.x0, t.z0, t.x1, t.z1], ...doors.map((d) => [d.x0, d.z0, d.x1, d.z1])])
    quad(floorShade, [x0, 0.0006, z0], [x1, 0.0006, z0], [x1, 0.0006, z1], [x0, 0.0006, z1], [0, 1, 0]);
  // Light through the seams between the seat cushions.
  for (const m of seams) quad(glow, [m.x0, room.ceil - E - 0.0005, m.z0], [m.x1, room.ceil - E - 0.0005, m.z0], [m.x1, room.ceil - E - 0.0005, m.z1], [m.x0, room.ceil - E - 0.0005, m.z1], [0, -1, 0]);
  parts.push(wood, tread, cloth, cover, wire, glow, floorShade);
  return { wood, tread, cloth, cover };
})();
// The left sofa's own fabric faces in its doors, slits and seat hole go: the cut a little inside the frame
// (ragged, `rag`), so the torn cloth hangs over the frame's edge; the stair's hole as the stairwell's.
const inSoflCut = ([x, y, z]) => {
  const { doors, slits, hole } = SOFL;
  for (const d of doors) if (z > d.z0 - 0.016 && z < d.z1 + 0.016 && inArch(d, x, y, -0.4 * rag(y, z))) return true;
  for (const w of slits) if (x > w.x0 - 0.01 && x < w.x1 + 0.01 && z > w.z0 + 0.25 * rag(y, x) && z < w.z1 - 0.25 * rag(y + 2, x) && y > w.y0 + 0.2 * rag(z, x) && y < w.y1 - 0.2 * rag(z + 4, x)) return true;
  return y > 0.2 && y < 0.45 && x > hole.x0 + rag(y, z) && x < hole.x1 - rag(y + 3, z) && z > hole.z0 + rag(x, y + 5) && z < hole.z1 - rag(x + 7, y);
};
const nearSofl = ([x, y, z]) => {
  const { doors, slits, hole } = SOFL;
  if (slits.some((w) => x > w.x0 - 0.02 && x < w.x1 + 0.02 && z > w.z0 - 0.02 && z < w.z1 + 0.02 && y > w.y0 - 0.02 && y < w.y1 + 0.02)) return 0.005; // (small: the slits are thin)
  if (slits.some((w) => x > w.x0 - 0.15 && x < w.x1 + 0.15 && z > w.z0 - 0.15 && z < w.z1 + 0.15 && y > w.y0 - 0.15 && y < w.y1 + 0.15)) return 0.03; // (a step down first: the panel's big faces would hide a slit between their edges)
  return doors.some((d) => z > d.z0 - 0.03 && z < d.z1 + 0.03 && x > d.x0 - 0.03 && x < d.x1 + 0.03 && y < d.y0 + d.h + 0.03) ||
    slits.some((w) => x > w.x0 - 0.02 && x < w.x1 + 0.02 && z > w.z0 - 0.03 && z < w.z1 + 0.03 && y > w.y0 - 0.03 && y < w.y1 + 0.03) ||
    (y > 0.2 && y < 0.45 && x > hole.x0 - 0.03 && x < hole.x1 + 0.03 && z > hole.z0 - 0.03 && z < hole.z1 + 0.03);
};
// The TV unit's building (TVB): the doors' frames (a reveal across the panel's thickness along the arch and a
// trim round it on both faces, over the cut's jagged edge), the board holes' frames, the stairs (treads,
// risers, the open sides), and the light strips.
const TVQ = (() => {
  const mk = (mat) => ({ group: 'tv_unit', mat, detail: false, pos: [], nrm: [], uv: [], idx: [] });
  const side = mk('tv_unit_wood_side'), topw = mk('tv_unit_wood_top'), led = { ...mk('tv_unit_led'), detail: true };
  const quad = (part, a, b, c, d, n) => {
    const o = part.pos.length, ax = Math.abs(n[0]) > 0.5 ? [2, 1] : Math.abs(n[1]) > 0.5 ? [0, 2] : [0, 1];
    for (const v of [a, b, c, d]) { part.pos.push(v); part.nrm.push(n); part.uv.push([v[ax[0]] * 4, v[ax[1]] * 4]); }
    const e1 = b.map((v, i) => v - a[i]), e2 = c.map((v, i) => v - a[i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) part.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    else part.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  };
  const TRIM = 0.011, LIFT = 0.0007;
  for (const d of TVB.doors) {
    const pts = archOutline(d), r = (d.x1 - d.x0) / 2, cx = d.x0 + r, ys = d.y0 + d.h - r;
    const out = ([x, y]) => (y <= ys + 1e-6 ? [Math.sign(x - cx), 0] : (() => { const l = Math.hypot(x - cx, y - ys); return [(x - cx) / l, (y - ys) / l]; })());
    const za = d.z0 - LIFT, zb = d.z1 + LIFT;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, q] = [pts[i], pts[i + 1]], op = out(p), oq = out(q), m = [-(op[0] + oq[0]) / 2, -(op[1] + oq[1]) / 2], ml = Math.hypot(...m) || 1;
      quad(side, [p[0], p[1], za], [q[0], q[1], za], [q[0], q[1], zb], [p[0], p[1], zb], [m[0] / ml, m[1] / ml, 0]); // reveal (facing into the opening)
      for (const [z, nz] of [[za, -1], [zb, 1]]) // trim, on both faces
        quad(side, [p[0], p[1], z], [q[0], q[1], z], [q[0] + oq[0] * TRIM, q[1] + oq[1] * TRIM, z], [p[0] + op[0] * TRIM, p[1] + op[1] * TRIM, z], [0, 0, nz]);
    }
  }
  for (const h of TVB.holes) {
    const edges = [['x0', [h.x0, h.z0], [h.x0, h.z1], [1, 0]], ['x1', [h.x1, h.z1], [h.x1, h.z0], [-1, 0]], ['z0', [h.x1, h.z0], [h.x0, h.z0], [0, 1]], ['z1', [h.x0, h.z1], [h.x1, h.z1], [0, -1]]];
    const ya = h.y0 - LIFT, yb = h.y1 + LIFT;
    for (const [k, p, q, n] of edges) {
      if (h.open.includes(k)) continue;
      quad(side, [p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yb, q[1]], [p[0], yb, p[1]], [n[0], 0, n[1]]);
      const o = [-n[0] * TRIM, -n[1] * TRIM];
      for (const [y, ny] of [[ya, -1], [yb, 1]]) quad(side, [p[0], y, p[1]], [q[0], y, q[1]], [q[0] + o[0], y, q[1] + o[1]], [p[0] + o[0], y, p[1] + o[1]], [0, ny, 0]);
    }
  }
  for (const s of [...TVB.lower, ...TVB.upper, ...TVB.outside]) {
    const up = Math.sign(s.z1 - s.z0); // (the way up the stairs, along z)
    for (let i = 0; i < s.n; i++) {
      const st = stepAt(s, i), yPrev = i ? stepAt(s, i - 1).y : s.y0, zFront = up > 0 ? st.za : st.zb, zBack = up > 0 ? st.zb : st.za;
      quad(side, [s.x0, yPrev, zFront], [s.x1, yPrev, zFront], [s.x1, st.y, zFront], [s.x0, st.y, zFront], [0, 0, -up]); // riser
      quad(topw, [s.x0, st.y, zFront], [s.x1, st.y, zFront], [s.x1, st.y, zBack], [s.x0, st.y, zBack], [0, 1, 0]); // tread
      for (const sd of s.sides) { const x = sd < 0 ? s.x0 : s.x1; quad(side, [x, s.y0, st.za], [x, s.y0, st.zb], [x, st.y, st.zb], [x, st.y, st.za], [sd, 0, 0]); }
    }
  }
  for (const l of TVB.strips) quad(led, [l.x0, l.y, l.z0], [l.x1, l.y, l.z0], [l.x1, l.y, l.z1], [l.x0, l.y, l.z1], [0, -1, 0]);
  side.lifted = topw.lifted = led.lifted = true;
  parts.push(side, topw, led);
  return { side, topw };
})();
// The TV unit's own faces in a door or a board hole (grown a little: the trim covers the jagged edge).
const CUT_G = 0.004;
const inTvCut = ([x, y, z]) =>
  TVB.doors.some((d) => z > d.z0 - 0.002 && z < d.z1 + 0.002 && inArch(d, x, y, CUT_G)) ||
  TVB.holes.some((h) => y > h.y0 - 0.002 && y < h.y1 + 0.002 && x > h.x0 - CUT_G - (h.open.includes('x0') ? 0.02 : 0) && x < h.x1 + CUT_G && z > h.z0 - CUT_G && z < h.z1 + CUT_G);
const nearTvCut = ([x, y, z]) =>
  TVB.doors.some((d) => z > d.z0 - 0.01 && z < d.z1 + 0.01 && x > d.x0 - 0.025 && x < d.x1 + 0.025 && y > d.y0 - 0.025 && y < d.y0 + d.h + 0.025) ||
  TVB.holes.some((h) => y > h.y0 - 0.01 && y < h.y1 + 0.01 && x > h.x0 - 0.025 && x < h.x1 + 0.025 && z > h.z0 - 0.025 && z < h.z1 + 0.025);
// Inside the torn holes (front and seat), a little in from the stairwell's sides so the cut fabric's ragged
// edge hangs over them: ragged by a mix of waves of the position (0 to about 0.035 m in).
const rag = (a, b) => 0.006 + 0.012 * (1 + Math.sin(a * 97 + b * 31)) / 2 + 0.017 * (1 + Math.sin(a * 41 - b * 73 + 1.3)) / 2;
const inStairHole = ([x, y, z]) => {
  const { x0, x1, back, lintel, lintelBack } = STAIR;
  if (x < x0 + rag(y, z) || x > x1 - rag(y + 3, z) || z < back + rag(x, y + 5) || y > 0.6) return false;
  if (z > lintelBack - rag(x + 7, 0) * 0.5 && y > lintel - rag(x, 9)) return false; // the strip over the front hole
  return true;
};
const nearStair = ([x, y, z]) => x > STAIR.x0 - 0.03 && x < STAIR.x1 + 0.03 && z > STAIR.back - 0.03 && z < STAIR.front + 0.05 && y < 0.5;

// --- 2. Cut big faces (conforming: an edge is split wherever it's long, the same on both its triangles).
function split(part, L) {
  for (let pass = 0; pass < 9; pass++) {
    const { pos, nrm, uv } = part, mid = new Map();
    const len = (a, b) => Math.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1], pos[a][2] - pos[b][2]);
    const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    const midOf = (a, b) => {
      const k = key(a, b);
      if (len(a, b) <= (typeof L === 'function' ? L(pos[a].map((v, i) => (v + pos[b][i]) / 2)) : L)) return -1;
      let m = mid.get(k);
      if (m === undefined) {
        m = pos.length;
        pos.push(pos[a].map((v, i) => (v + pos[b][i]) / 2));
        const nn = nrm[a].map((v, i) => v + nrm[b][i]), l = Math.hypot(...nn) || 1;
        nrm.push(nn.map((v) => v / l));
        uv.push(uv[a].map((v, i) => (v + uv[b][i]) / 2));
        mid.set(k, m);
      }
      return m;
    };
    const out = [];
    let any = false;
    for (let i = 0; i < part.idx.length; i += 3) {
      let [a, b, c] = part.idx.slice(i, i + 3);
      let ab = midOf(a, b), bc = midOf(b, c), ca = midOf(c, a);
      const n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!n) { out.push(a, b, c); continue; }
      any = true;
      // Turn the triangle so its splits start at a-b (one: ab; two: ab and bc).
      for (let r = 0; r < 3 && !(ab >= 0 && (n !== 2 || bc >= 0)); r++) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      if (n === 1) out.push(a, ab, c, ab, b, c);
      else if (n === 2) out.push(ab, b, bc, a, ab, bc, a, bc, c);
      else out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    part.idx = out;
    if (!any) break;
  }
}
for (const p of parts) if ((p.group === 'tv_unit' || p.group === 'tv_set' || p.group === 'remote') && !p.lifted) for (const v of p.pos) v[1] = tvLift(v[1]); // (TVQ's are made lifted)
for (const p of parts) if (!p.detail && p !== TVQ.side && p !== TVQ.topw) split(p, p.made ? 0.11 : p.group === 'sofa_left' ? (m) => { const f = nearSofl(m); return f === true ? 0.016 : f || SPLIT.sofa_left; } : p.group === 'tv_unit' ? (m) => (nearTvCut(m) ? 0.008 : SPLIT.tv_unit) : p.group !== 'sofa_back' ? SPLIT[p.group] : /^tv_unit/.test(p.mat) ? STAIR.wood : (m) => (nearStair(m) ? STAIR.fine : SPLIT.sofa_back));
// The TV unit's doors and holes: its own faces there go (not the frames and stairs made for them).
{
  let n = 0;
  for (const p of parts) if (p.group === 'tv_unit' && !p.detail && p !== TVQ.side && p !== TVQ.topw) {
    const keep = [];
    for (let i = 0; i < p.idx.length; i += 3) {
      const [a, b, c] = [p.idx[i], p.idx[i + 1], p.idx[i + 2]].map((k) => p.pos[k]);
      if (!inTvCut([0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3))) keep.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]); else n++;
    }
    p.idx = keep;
  }
  console.log('tv unit: cut', n, 'faces for', TVB.doors.length, 'doors and', TVB.holes.length, 'holes');
}
// The torn holes: the back sofa's fabric faces inside them go.
let cutFaces = 0;
for (const p of parts) if ((p.group === 'sofa_back' || p.group === 'sofa_left') && p.mat === 'sofa_fabric' && !p.made) {
  const keep = [], inHole = p.group === 'sofa_back' ? inStairHole : inSoflCut;
  for (let i = 0; i < p.idx.length; i += 3) {
    const [a, b, c] = [p.idx[i], p.idx[i + 1], p.idx[i + 2]].map((k) => p.pos[k]);
    if (!inHole([0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3))) keep.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]);
  }
  cutFaces += (p.idx.length - keep.length) / 3;
  p.before = p.idx;
  p.idx = keep;
}
console.log('stairwell and left sofa: cut', cutFaces, 'faces of fabric');
// The torn look round the holes: along every edge the cut left open, a strip of pale foam going in (the
// cushion's thickness, seen through the tear) and, here and there, loose threads hanging out into the hole.
{
  const foam = { group: 'sofa_back', mat: 'sofa_foam', detail: true, pos: [], nrm: [], uv: [], idx: [] };
  const thread = { group: 'sofa_back', mat: 'sofa_thread', detail: true, pos: [], nrm: [], uv: [], idx: [] };
  const quad = (q, a, b, c, d, n) => { const o = q.pos.length; q.pos.push(a, b, c, d); q.nrm.push(n, n, n, n); q.uv.push([0, 0], [1, 0], [1, 1], [0, 1]); q.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const add = (u, v, k = 1) => u.map((x, i) => x + v[i] * k), sub = (u, v) => u.map((x, i) => x - v[i]);
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const unit = (u) => { const l = Math.hypot(...u) || 1; return u.map((x) => x / l); };
  let rnd = 7; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  let edges = 0, threads = 0;
  for (const p of parts) if ((p.group === 'sofa_back' || p.group === 'sofa_left') && p.mat === 'sofa_fabric' && p.before) {
    const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a), count = (idx) => { const m = new Map(); for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const k = key(idx[i + e], idx[i + (e + 1) % 3]); m.set(k, (m.get(k) ?? 0) + 1); } return m; };
    const was = count(p.before), now = count(p.idx);
    for (let i = 0; i < p.idx.length; i += 3) for (let e = 0; e < 3; e++) {
      const ia = p.idx[i + e], ib = p.idx[i + (e + 1) % 3], ic = p.idx[i + (e + 2) % 3], k = key(ia, ib);
      if (now.get(k) !== 1 || was.get(k) !== 2) continue;
      const a = p.pos[ia], b = p.pos[ib], c = p.pos[ic];
      const n = unit(cross(sub(b, a), sub(c, a))), along = unit(sub(b, a));
      let out = unit(cross(along, n)); // in the cloth, across the edge: turned away from the kept face's third corner
      if ((c[0] - a[0]) * out[0] + (c[1] - a[1]) * out[1] + (c[2] - a[2]) * out[2] > 0) out = out.map((x) => -x);
      const deep = TEAR.foam * (0.85 + 0.3 * rand());
      quad(foam, a, b, add(add(b, n, -deep), out, 0.002), add(add(a, n, -deep), out, 0.002), out);
      edges++;
      for (let t = 0; t < 1; t++) {
        if (rand() > TEAR.threads) continue;
        const at = add(add(a, sub(b, a), 0.15 + 0.7 * rand()), n, -deep * rand());
        const len = TEAR.len[0] + (TEAR.len[1] - TEAR.len[0]) * rand();
        const dir = unit(add(add(add(out, along, (rand() - 0.5) * 0.9), n, (rand() - 0.3) * 0.6), [0, -1, 0], TEAR.droop));
        const mid = add(add(at, dir, len * 0.5), [0, -1, 0], len * TEAR.droop * 0.5), end = add(add(at, dir, len), [0, -1, 0], len * TEAR.droop * 1.5);
        for (const side of [unit(cross(dir, n)), n]) { // (crossed: seen from any side)
          const w = side.map((x) => x * TEAR.width / 2), wn = unit(cross(side, dir));
          quad(thread, sub(at, w), add(at, w), add(mid, w), sub(mid, w), wn);
          quad(thread, sub(mid, w), add(mid, w), add(end, w, 0.5), sub(end, w, 0.5), wn);
        }
        threads++;
      }
    }
    delete p.before;
  }
  parts.push(foam, thread);
  console.log('torn edges', edges, 'threads', threads);
}

// --- 3. Ambient occlusion into the vertex colours: rays against the furniture, the walls and the floor.
const occ = []; // 9 floats a triangle
for (const p of parts) if (!/contact_shadow/.test(p.mat)) for (let i = 0; i < p.idx.length; i += 3) occ.push(...p.pos[p.idx[i]], ...p.pos[p.idx[i + 1]], ...p.pos[p.idx[i + 2]]);
for (const n of root.listNodes()) {
  if (!n.getMesh() || !/wall|skirting|window_sill|door_frame/.test(n.getName())) continue;
  const wm = n.getWorldMatrix(), t = [];
  for (const p of n.getMesh().listPrimitives()) {
    const P = p.getAttribute('POSITION'), I = p.getIndices();
    const v = (i) => m4(wm, ...P.getElement(i, t));
    const cnt = I ? I.getCount() : P.getCount();
    for (let i = 0; i < cnt; i++) occ.push(...v(I ? I.getScalar(i) : i));
  }
}
const CELL = 0.04, lo = [-2.7, -0.05, -2.7], DIM = [Math.ceil(5.4 / CELL), Math.ceil(1.9 / CELL), Math.ceil(5.4 / CELL)];
const grid = new Map(), cellKey = (x, y, z) => (x * DIM[1] + y) * DIM[2] + z;
for (let t = 0; t < occ.length / 9; t++) {
  const o = t * 9, mn = [0, 1, 2].map((a) => Math.min(occ[o + a], occ[o + 3 + a], occ[o + 6 + a])), mx = [0, 1, 2].map((a) => Math.max(occ[o + a], occ[o + 3 + a], occ[o + 6 + a]));
  const c0 = mn.map((v, a) => Math.max(0, Math.floor((v - lo[a]) / CELL))), c1 = mx.map((v, a) => Math.min(DIM[a] - 1, Math.floor((v - lo[a]) / CELL)));
  if (c0.some((v, a) => v > c1[a])) continue;
  for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) {
    const k = cellKey(x, y, z);
    (grid.get(k) ?? grid.set(k, []).get(k)).push(t);
  }
}
const stamp = new Uint32Array(occ.length / 9);
let mark = 0;
function hitTri(t, o, d, far) { // Möller-Trumbore: distance or Infinity
  const i = t * 9;
  const e1x = occ[i + 3] - occ[i], e1y = occ[i + 4] - occ[i + 1], e1z = occ[i + 5] - occ[i + 2];
  const e2x = occ[i + 6] - occ[i], e2y = occ[i + 7] - occ[i + 1], e2z = occ[i + 8] - occ[i + 2];
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det, sx = o[0] - occ[i], sy = o[1] - occ[i + 1], sz = o[2] - occ[i + 2];
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return dist > 1e-4 && dist < far ? dist : Infinity;
}
function cast(o, d, far) { // nearest hit within far (3D DDA through the grid)
  let best = d[1] < 0 ? Math.min(far, (AO.floorY - o[1]) / d[1]) : far;
  if (best < 0) best = 0;
  mark++;
  const c = o.map((v, a) => Math.floor((v - lo[a]) / CELL)), step = d.map((v) => (v > 0 ? 1 : -1));
  const tMax = d.map((v, a) => (v === 0 ? Infinity : ((c[a] + (v > 0 ? 1 : 0)) * CELL + lo[a] - o[a]) / v)), tDelta = d.map((v) => (v === 0 ? Infinity : CELL / Math.abs(v)));
  let t0 = 0;
  while (t0 < best) {
    if (c.every((v, a) => v >= 0 && v < DIM[a])) {
      const list = grid.get(cellKey(...c));
      if (list) for (const t of list) { if (stamp[t] === mark) continue; stamp[t] = mark; const h = hitTri(t, o, d, best); if (h < best) best = h; }
    }
    const a = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
    t0 = tMax[a];
    c[a] += step[a];
    tMax[a] += tDelta[a];
  }
  return best;
}
// Cosine-weighted directions over a hemisphere (z up), a fixed set turned a little for each vertex.
const DIRS = Array.from({ length: AO.rays }, (_, i) => { const r = Math.sqrt((i + 0.5) / AO.rays), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; });
function ao(p, n, seed) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let tx = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
  const l = Math.hypot(...tx); tx = tx.map((v) => v / l);
  const ty = [n[1] * tx[2] - n[2] * tx[1], n[2] * tx[0] - n[0] * tx[2], n[0] * tx[1] - n[1] * tx[0]];
  const rot = (seed * 0.618034 % 1) * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
  const o = p.map((v, a) => v + n[a] * 0.002);
  let shade = 0;
  for (const [x0, y0, z] of DIRS) {
    const x = x0 * cr - y0 * sr, y = x0 * sr + y0 * cr;
    const d = [0, 1, 2].map((a) => tx[a] * x + ty[a] * y + n[a] * z);
    const h = cast(o, d, AO.reach);
    if (h < AO.reach) shade += 1 - (h / AO.reach) ** 2;
  }
  return Math.max(AO.min, (1 - shade / AO.rays) ** AO.power);
}
let nv = 0;
const t0 = Date.now();
for (const p of parts) {
  const base = /^remote/.test(p.mat) || p.mat === 'toy_plastic_d23a2a' ? matByName(p.mat).getBaseColorFactor().slice(0, 3) : [1, 1, 1];
  p.col = p.pos.map((v, i) => {
    if (/contact_shadow/.test(p.mat)) return [1, 1, 1];
    const s = p.detail && !/^remote/.test(p.group) ? 1 : ao(v, p.nrm[i], i);
    // (inside the TV unit: lit warm by its light strips, TVB)
    if (p.group === 'tv_unit' && !p.detail && TVB.inside(v)) return base.map((c, k) => c * (s * 0.45 + 0.55 * [1, 0.86, 0.66][k]));
    // (inside the left sofa's room and its tunnel: dim daylight through the seams and the doors, SOFL)
    if (p.group === 'sofa_left' && !p.detail && (SOFL.inside(v) || SOFL.inTunnel(v))) return base.map((c, k) => c * (s * 0.5 + 0.3 * [0.95, 0.95, 1][k]));
    return base.map((c) => c * s);
  });
  nv += p.pos.length;
}
console.log('baked', nv, 'vertices,', occ.length / 9, 'occluding triangles,', ((Date.now() - t0) / 1000).toFixed(1), 's');

// --- 4. Materials.
const tt = doc.createExtension(KHRTextureTransform);
const png = (what) => { const r = spawnSync('python3', ['-I', 'tools/room-textures.py', what], { maxBuffer: 1 << 26 }); if (r.status) throw new Error(r.stderr.toString()); return r.stdout; };
const fabric = matByName('sofa_fabric');
fabric.setBaseColorTexture(null).setBaseColorFactor([...SOFA.color, 1]).setRoughnessFactor(SOFA.rough).setMetallicFactor(0);
const sheen = fabric.getExtension('KHR_materials_sheen');
sheen?.setSheenColorFactor(SOFA.sheen).setSheenRoughnessFactor(SOFA.sheenRough);
fabric.setNormalTexture(doc.createTexture('velvet_n').setImage(png('velvet')).setMimeType('image/png')).setNormalScale(SOFA.normal);
fabric.getNormalTextureInfo().setExtension('KHR_texture_transform', tt.createTransform().setScale([SOFA.tile, SOFA.tile]));
const woodTop = matByName('tv_unit_wood_top'), woodSide = matByName('tv_unit_wood_side');
woodSide.setBaseColorTexture(woodTop.getBaseColorTexture()).setMetallicRoughnessTexture(woodTop.getMetallicRoughnessTexture());
woodSide.setExtension('KHR_materials_clearcoat', null);
woodTop.getExtension('KHR_materials_clearcoat')?.setClearcoatFactor(0.35).setClearcoatRoughnessFactor(0.25);
matByName('tv_unit_handle').setBaseColorFactor([0.62, 0.62, 0.6, 1]).setRoughnessFactor(0.45).setExtension('KHR_materials_clearcoat', null);
const scr = matByName('tv_screen');
scr.setBaseColorTexture(doc.createTexture('tv_screen').setImage(png('screen')).setMimeType('image/png')).setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.12).setMetallicFactor(0);
scr.setExtension('KHR_materials_clearcoat', null);
doc.createMaterial('sofa_foam').setBaseColorFactor([0.06, 0.052, 0.04, 1]).setRoughnessFactor(0.95).setMetallicFactor(0).setDoubleSided(true);
doc.createMaterial('sofa_thread').setBaseColorFactor([0.1, 0.1, 0.105, 1]).setRoughnessFactor(0.9).setMetallicFactor(0).setDoubleSided(true);
doc.createMaterial('sofa_floor').setBaseColorFactor([0.14, 0.13, 0.12, 1]).setRoughnessFactor(0.95).setMetallicFactor(0);
doc.createMaterial('sofa_glow').setBaseColorFactor([1, 0.97, 0.9, 1]).setEmissiveFactor([0.55, 0.52, 0.46]).setRoughnessFactor(0.9).setMetallicFactor(0);
doc.createMaterial('tv_unit_led').setBaseColorFactor([1, 0.9, 0.7, 1]).setEmissiveFactor([1, 0.78, 0.5]).setRoughnessFactor(0.6).setMetallicFactor(0);
const remote = doc.createMaterial('remote').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.45).setMetallicFactor(0);
// The screen's picture across it, seen from the room (it faces -x; right is +z, the top is up).
for (const p of parts) if (p.mat === 'tv_screen') {
  const zs = p.pos.map((v) => v[2]), ys = p.pos.map((v) => v[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  p.uv = p.pos.map((v) => [(v[2] - z0) / (z1 - z0), (y1 - v[1]) / (y1 - y0)]);
}

// --- 5. One mesh per piece and material (the remote: one in all).
const merged = new Map();
for (const p of parts) {
  const mat = p.group === 'remote' ? 'remote' : p.mat, k = `${p.group}|${mat}|${p.detail}`;
  (merged.get(k) ?? merged.set(k, { group: p.group, mat, detail: p.detail, list: [] }).get(k)).list.push(p);
}
for (const { group, mat, detail, list } of merged.values()) {
  const P = [], N = [], T = [], C = [], I = [];
  for (const p of list) {
    const off = P.length / 3;
    for (let i = 0; i < p.pos.length; i++) { P.push(...p.pos[i]); N.push(...p.nrm[i]); T.push(...p.uv[i]); C.push(...p.col[i]); }
    for (const i of p.idx) I.push(i + off);
  }
  const buf = root.listBuffers()[0];
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T)))
    .setAttribute('COLOR_0', acc('VEC3', new Float32Array(C)))
    .setIndices(acc('SCALAR', P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)))
    .setMaterial(mat === 'remote' ? remote : matByName(mat));
  const name = `${group}_${detail ? 'detail_' : ''}${mat}`;
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}

// The collision boxes: one mesh, its own plain material.
{
  const P = [], I = [];
  const w = pillowWedge, hulls = COLLIDE.map(([x0, y0, z0, x1, y1, z1]) => [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  // (the leaning pillow: its back and front slope; the same corners as a box's, the top ones moved)
  hulls.push([[w.x0, w.yb, w.rearB], [w.x1, w.yb, w.rearB], [w.x1, w.yt, w.rearT], [w.x0, w.yt, w.rearT], [w.x0, w.yb, w.frontB], [w.x1, w.yb, w.frontB], [w.x1, w.yt, w.frontT], [w.x0, w.yt, w.frontT]]);
  for (const c of hulls) {
    const o = P.length / 3;
    for (const v of c) P.push(...v);
    for (const f of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) I.push(o + f[0], o + f[1], o + f[2], o + f[0], o + f[2], o + f[3]);
  }
  const buf = root.listBuffers()[0];
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(I)).setBuffer(buf))
    .setMaterial(doc.createMaterial('collider'));
  scene.addChild(doc.createNode('collide_furniture').setMesh(doc.createMesh('collide_furniture').addPrimitive(prim)));
}

// --- 6. The rest of the room as before.
for (const m of root.listMaterials()) {
  for (const e of m.listExtensions()) if (!/clearcoat|unlit|sheen/.test(e.extensionName) || (/sheen/.test(e.extensionName) && m !== fabric)) m.setExtension(e.extensionName, null);
  if (m.getName() === 'glass') m.setBaseColorFactor([0.85, 0.92, 0.95, 0.22]).setRoughnessFactor(0.05);
}
for (const e of root.listExtensionsUsed()) if (/transmission|volume|specular|bump/.test(e.extensionName)) e.dispose();
await doc.transform(dedup(), prune());
console.log('triangles', Math.round(before), '->', Math.round(tris()), '; furniture meshes', merged.size);
for (const { group, mat, detail, list } of merged.values()) console.log('  ', `${group}_${detail ? 'detail_' : ''}${mat}`, list.reduce((s, p) => s + p.idx.length / 3, 0));
await io.write(out, doc);
console.log(out, 'written');
