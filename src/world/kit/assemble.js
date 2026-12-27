// A kit building from its layout (kit/layouts.js): every piece of geometry it draws, sorted by part and material
// slot and merged, its collision boxes (partitions and props; the outside walls, floor, roof and stairs collide
// from world/town.js), and its light baked in (kit/bake.js). No browser needed: tests build it in node.
//   assembleKit(L, { faces, hatches, top, h, lockAt }) -> { parts: { shell, detail, inside } (slot -> BufferGeometry),
//     collide: [[x0, y0, z0, x1, y1, z1]], lamps: [[x, y, z]], furn, chairs, hang, doors, stats: { tris, calls, bakeVerts, ms } }
// Handed on to world/interior/ (all in building metres):
//  - furn: the furniture that breaks (tables, overturned tables, crates, boxes, shelving, a locked door): each its
//    box (it collides as its own hidden box in world/town.js, taken out when it breaks: world/townBreak.js
//    'furniture') and its vertices' range in furnGeo (one geometry for all of them, drawn with the inside);
//  - chairs: drawn and moved by the indoor physics (world/interior/physics.js), not here;
//  - hang: the ceiling lamps (they swing: world/interior/indoor.js), with the ceiling's height;
//  - doors: the partitions' doorways (a door leaf that swings, or plastic strips in a kitchen's doorway).
// Parts: shell (always drawn: walls, big trims, roof), detail (close up: frames, sills, door leaves, the awning,
// outside decals), inside (only near or inside the building: rooms, props, lamps).
// Slots (kit/materials.js): wall (outside paint), trim (the trim sheet: stone, wood, metal, fabric, ...), plaster
// (inside walls and ceiling), panel (wainscot), tile, wood (floorboards), concrete, roof, lamp (lit), decal.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chamferBox, box, rectX, rectY, rectZ, holedRects, slabRects, worldUV, triCount } from './geo.js';
import { propBox } from './metrics.js';
import { bakeInside, bakeProbes } from './bake.js';

// The trim sheet: STRIP_N strips stacked up the texture, each tiling along u (2 m a repeat).
export const STRIPS = { stone: 0, plinth: 1, coping: 2, wood: 3, metal: 4, door: 5, fabric: 6, laminate: 7, cardboard: 8, steel: 9, awning: 10, ctile: 11, shade: 12, brass: 13, chalk: 14, dark: 15 };
export const STRIP_N = 16;
const stripV = (s) => [1 - (s + 1) / STRIP_N + 0.006, 1 - s / STRIP_N - 0.006];
const cl = (v) => Math.min(1, Math.max(0, v));
// The texture coordinates of a trim piece (bounds b) in a strip: along its long axis u, across it v (its face's
// height on the sides, its depth on top and below).
export function trimUV(strip, b, along) {
  const [v0, v1] = stripV(STRIPS[strip]), V = (t) => v0 + (v1 - v0) * cl(t), [x0, y0, z0, x1, y1, z1] = b;
  return (p, n) => {
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (along === 'y') return [p.y * 0.5, V(ax > az ? (p.z - z0) / (z1 - z0) : (p.x - x0) / (x1 - x0))];
    const a = along === 'x' ? p.x : p.z, c = along === 'x' ? (p.z - z0) / (z1 - z0) : (p.x - x0) / (x1 - x0);
    if (ay > ax && ay > az) return [a * 0.5, V(c)];
    const end = along === 'x' ? ax > az : az > ax;
    return end ? [(along === 'x' ? p.z : p.x) * 0.5, V((p.y - y0) / (y1 - y0))] : [a * 0.5, V((p.y - y0) / (y1 - y0))];
  };
}
// A trim piece: a chamfered box in a strip, along its longest side.
function trim(strip, x0, y0, z0, x1, y1, z1, r = 0.02, skip = '') {
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0, along = sy >= sx && sy >= sz ? 'y' : sx >= sz ? 'x' : 'z', b = [x0, y0, z0, x1, y1, z1];
  return chamferBox(x0, y0, z0, x1, y1, z1, r, trimUV(strip, b, along), skip);
}
// The decal atlas: 4 x 4 cells.
export const DECALS = { leak: 0, crack: 1, damp: 2, soot: 3, poster: 4, poster2: 5, stain: 6, scuff: 7, grime: 8, chip: 9, tag: 10, vent: 11, menu: 12, ring: 13, dust: 14, hands: 15 };
const cellUV = (cell, o, a, b, la, lb) => (p) => {
  const cx = cell % 4, cy = Math.floor(cell / 4), q = p.clone().sub(o), u = cl(q.dot(a) / la), v = cl(q.dot(b) / lb);
  return [(cx + 0.02 + u * 0.96) / 4, 1 - (cy + 0.98 - v * 0.96) / 4];
};

// The fake rooms behind the windows: the quad's place in the frame (m in from the outer face), the glass's, how deep
// a room may seem; the floor and lower-wall finishes as numbers for the shader (kit/materials.js FAKE_ROOM).
export const FAKE = { inset: 0.2, glass: 0.135, minDepth: 2.2, maxDepth: 7 };
const FLOOR_ID = { wood: 0, tile: 1, concrete: 2 }, LOWER_ID = { panel: 1, tile: 2 };
// The room of a storey a point is in (its rooms, else the rest of the floor).
const roomOf = (S, x, z) => (S.rooms ?? []).find((r) => x >= r.box[0] - 1e-6 && x <= r.box[2] + 1e-6 && z >= r.box[1] - 1e-6 && z <= r.box[3] + 1e-6) ?? S.rest ?? {};

// Seeded random numbers (the same building every match, for everyone).
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// flights: the stairs as world/town.js makes them ([{ i, hole }]: flight i comes up through the slab at level i, the
// last one through the roof); a one-storey building can give `hatches` (the roof's holes) instead.
export const KIT_SINK = { at: 0.55 }; // (m from a kitchen counter's first end: its sink)
export const FURN_KINDS = new Set(['table', 'flip', 'crates', 'boxes', 'shelf']); // (the props that break: world/townBreak.js 'furniture')
export function assembleKit(L, { faces, hatches = [], flights = null, top = L.roof, h = L.parapet, parapets = [], lockAt = [] } = {}) {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  const parts = { shell: {}, detail: {}, inside: {}, far: {} }, collide = [], lamps = [], occ = [], block = [], openings = [], windows = [], rnd = rng(1301);
  const furn = [], furnGeos = [], chairs = [], hang = [], doorsOut = [], floors = [];
  const add = (part, slot, g) => (parts[part][slot] ??= []).push(g);
  const { hx, hz, wall: T } = L, inX = hx - T, inZ = hz - T, O = L.outside ?? {};
  const levels = L.levels ?? [0], SLAB = L.midSlab ?? 0.3, storeys = L.storeys ?? [L];
  const holesAt = (i) => (flights ? flights.filter((f) => f.i === i).map((f) => f.hole) : i === levels.length ? hatches : []);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // Each face: its plane, which way is out, and how its u runs (n/s: x; w/e: z).
  const FACE = {
    n: { ns: true, out: -1, c: -hz }, s: { ns: true, out: 1, c: hz },
    w: { ns: false, out: -1, c: -hx }, e: { ns: false, out: 1, c: hx },
  };
  // a box on a face: u0..u1 along it, y0..y1 up, from `a` m outside its outer plane to `b` m in (negative: outside)
  const onFace = (f, u0, u1, y0, y1, a, b) => {
    const F2 = FACE[f], o1 = F2.c + F2.out * a, o2 = F2.c - F2.out * b, lo = Math.min(o1, o2), hi = Math.max(o1, o2);
    return F2.ns ? [u0, y0, lo, u1, y1, hi] : [lo, y0, u0, hi, y1, u1];
  };

  // ---- the outside walls (the same boxes world/town.js collides with), the plinth, band, cornice, coping, pilasters
  // (the parapet's sections that break, world/town.js `parapets`: each drawn on its own, its wall and coping, in
  // `pieces`; the rest of the parapet with the wall)
  const pieces = parapets.map(() => ({ wall: [], trim: [] }));
  const cutOut = (f, a, b) => { // (a..b along face f, less the sections on it)
    let segs = [[a, b]];
    for (const p of parapets) if (p.f === f) segs = segs.flatMap(([s0, s1]) => (p.u1 <= s0 || p.u0 >= s1 ? [[s0, s1]] : [[s0, p.u0], [p.u1, s1]].filter(([q0, q1]) => q1 - q0 > 1e-4)));
    return segs;
  };
  for (const [f, { len, holes }] of Object.entries(faces)) {
    const hl = len / 2, F2 = FACE[f], tl = F2.ns ? hx : hz, wrap = 0.18, ey = F2.ns ? 0 : 0.003; // (trims run to the corners and on round them; the east and west ones a hair higher: no flicker where they overlap)
    const wallBox = (u0, u1, y0, y1) => (F2.ns ? [u0, y0, F2.out < 0 ? -hz : hz - T, u1, y1, F2.out < 0 ? -hz + T : hz] : [F2.out < 0 ? -hx : hx - T, y0, u0, F2.out < 0 ? -hx + T : hx, y1, u1]);
    for (const [u0, u1, y0, y1] of holedRects(-hl, hl, 0, h, holes)) {
      if (y1 <= top + 0.01 || !parapets.length) { add('shell', 'wall', box(...wallBox(u0, u1, y0, y1), worldUV(2), y0 < 0.01 ? 'ny' : '')); continue; }
      if (y0 < top - 0.01) add('shell', 'wall', box(...wallBox(u0, u1, y0, top), worldUV(2), y0 < 0.01 ? 'ny' : ''));
      for (const [a, b] of cutOut(f, u0, u1)) add('shell', 'wall', box(...wallBox(a, b, Math.max(y0, top), y1), worldUV(2)));
    }
    for (const [i, p] of parapets.entries()) if (p.f === f) pieces[i].wall.push(box(...wallBox(p.u0, p.u1, p.y0, p.y1), worldUV(2)));
    const low = holes.filter((q) => q[2] < (O.plinth ?? 0.55));
    const pw = O.plinth ?? 0.55;
    for (const [u0, u1] of holedRects(-tl - 0.07, tl + 0.07, 0, 1, low.map((q) => [q[0], q[1], 0, 1])).map((r) => [r[0], r[1]])) add('shell', 'trim', trim('plinth', ...onFace(f, u0, u1, 0, pw + ey, 0.06, 0.02), 0.025, 'ny'));
    const [b0, b1] = O.band ?? [2.95, 3.1];
    add('shell', 'trim', trim('stone', ...onFace(f, -tl - 0.11, tl + 0.11, b0 + ey, b1 + ey, 0.1, 0.02), 0.025));
    const c0 = O.cornice ?? top - 0.15;
    add('shell', 'trim', trim('stone', ...onFace(f, -tl - 0.09, tl + 0.09, c0 + ey, c0 + 0.12 + ey, 0.08, 0.02), 0.02));
    add('shell', 'trim', trim('stone', ...onFace(f, -tl - wrap, tl + wrap, c0 + 0.12 + ey, c0 + 0.27 + ey, 0.17, 0.02), 0.03));
    // the coping over the parapet (its full thickness and a little over each side; the east and west ones between)
    const cu = F2.ns ? hx + 0.06 : hz - T - 0.06, ext = (u) => (u <= -hl + 1e-3 ? -cu : u >= hl - 1e-3 ? cu : u); // (a section at the end: its coping to the corner)
    for (const [a, b] of cutOut(f, -hl, hl)) add('shell', 'trim', trim('coping', ...onFace(f, ext(a), ext(b), h, h + 0.12, 0.06, T + 0.06), 0.03));
    for (const [i, p] of parapets.entries()) if (p.f === f) pieces[i].trim.push(trim('coping', ...onFace(f, ext(p.u0), ext(p.u1), h, h + 0.12, 0.06, T + 0.06), 0.03));
    // pilasters: at the corners and about every `pilasterEvery` m where no opening is near
    const pil = (u, w) => add('shell', 'trim', trim('stone', ...onFace(f, u - w / 2, u + w / 2, pw, c0, 0.06, 0.02), 0.02, 'ny'));
    const cw = F2.ns ? 0.55 : 0.45; pil(-tl + 0.2, cw); pil(tl - 0.2, cw);
    const every = O.pilasterEvery ?? 4;
    for (let u = -hl + every; u < hl - 1; u += every) if (!holes.some((q) => q[0] - 0.45 < u && q[1] + 0.45 > u && q[2] < c0)) pil(u, 0.4);
  }

  // ---- each window and door: reveal frame, sill, lintel, mullions; doors their casing and leaves; decals ----
  const decal = (part, o, a, b, la, lb, n, cell) => add(part, 'decal', quadAt(o.clone().addScaledVector(n, 0.006), a, b, la, lb, n, cellUV(cell, o.clone().addScaledVector(n, 0.006), a, b, la, lb)));
  for (const [f, { holes }] of Object.entries(faces)) {
    const F2 = FACE[f], outN = F2.ns ? V3(0, 0, F2.out) : V3(F2.out, 0, 0), along = F2.ns ? V3(1, 0, 0) : V3(0, 0, 1), up = V3(0, 1, 0);
    const P = (u, y, d = 0) => (F2.ns ? V3(u, y, F2.c + F2.out * d) : V3(F2.c + F2.out * d, y, u)); // (d: out from the outer plane)
    for (const [u0, u1, y0, y1] of holes) {
      if (y0 >= top - 0.02) continue; // (parapet gaps)
      const door = y0 < 0.3, w = u1 - u0, bay = door && w > 2.5; // (bay: a garage's roller door, half up, made by world/town.js)
      // the frame, set 0.12 m back in the reveal; the mullions
      const fr = (a0, a1, b0, b1, s = door && !bay ? 'wood' : 'metal') => add('detail', 'trim', trim(s, ...onFace(f, a0, a1, b0, b1, -0.1, 0.17), 0.01));
      fr(u0, u0 + 0.06, y0, y1); fr(u1 - 0.06, u1, y0, y1); fr(u0, u1, y1 - 0.06, y1);
      if (!door) { fr(u0, u1, y0, y0 + 0.06); fr((u0 + u1) / 2 - 0.02, (u0 + u1) / 2 + 0.02, y0, y1); fr(u0, u1, y0 + (y1 - y0) * 0.62 - 0.02, y0 + (y1 - y0) * 0.62 + 0.02); }
      if (!door) windows.push({ f, u0, u1, y0, y1 });
      // sill and lintel
      if (!door) add('detail', 'trim', trim('stone', ...onFace(f, u0 - 0.1, u1 + 0.1, y0 - 0.07, y0 + 0.005, 0.07, 0.16), 0.02));
      add('shell', 'trim', trim('stone', ...onFace(f, u0 - 0.15, u1 + 0.15, y1, y1 + 0.2, 0.035, 0.02), 0.02));
      // the opening lets light in (for the bake): on the wall's inner face, facing in
      openings.push({ c: P((u0 + u1) / 2, (y0 + y1) / 2, -T), n: outN.clone().negate(), u: along.clone(), v: up.clone(), w, h: y1 - y0 });
      if (bay) decal('detail', P(u0 - 0.2, y1 + 0.02, 0.0), along, up, w + 0.4, 0.55, outN, DECALS.soot);
      else if (door) {
        // two leaves, swung in 100° on hinges at the jambs (seen only)
        for (const sgn of [-1, 1]) {
          const hu = sgn < 0 ? u0 + 0.06 : u1 - 0.06, lw = w / 2 - 0.08, g = trim('door', 0, y0 + 0.01, -0.025, lw, y1 - 0.08, 0.025, 0.008);
          const shut = along.clone().multiplyScalar(-sgn), X = shut.multiplyScalar(Math.cos(1.75)).addScaledVector(outN, -Math.sin(1.75)).normalize();
          const m = new THREE.Matrix4().makeBasis(X, up, new THREE.Vector3().crossVectors(X, up)).setPosition(P(hu, 0, -T + 0.02));
          add('detail', 'trim', g.applyMatrix4(m));
        }
        decal('detail', P(u0 - 0.2, y1 + 0.02, 0.0), along, up, w + 0.4, 0.55, outN, DECALS.soot);
      } else {
        // a rain streak under the sill, now and then a crack off a corner
        decal('detail', P((u0 + u1) / 2 - 0.35, y0 - 1.05, 0), along, up, 0.7, 1.0, outN, DECALS.leak);
        if (rnd() < 0.5) decal('detail', P(rnd() < 0.5 ? u0 - 0.55 : u1 - 0.05, y1 + 0.05, 0), along, up, 0.6, 0.6, outN, DECALS.crack);
      }
    }
    // damp coming up over the plinth here and there
    const hl = faces[f].len / 2;
    for (let u = -hl + 0.5; u < hl - 1.5; u += 2.2 + rnd() * 2) if (!holes.some((q) => q[2] < 1.2 && q[0] < u + 1.3 && q[1] > u)) decal('detail', P(u, (O.plinth ?? 0.55), 0), along, up, 1.3, 0.55, outN, DECALS.damp);
  }
  // an awning over the main door (striped canvas on a steel frame)
  if (O.awning) {
    const [f, u] = O.awning, F2 = FACE[f], door = faces[f].holes.find((q) => q[2] < 0.3 && Math.abs((q[0] + q[1]) / 2 - u) < 0.5);
    if (door) {
      const w = door[1] - door[0] + 0.8, y = door[3] + 0.32, deep = 1.1, g = trim('awning', -w / 2, -0.02, 0, w / 2, 0.02, deep, 0.01);
      const m = new THREE.Matrix4().makeTranslation(...(F2.ns ? [u, y, F2.c] : [F2.c, y, u])).multiply(new THREE.Matrix4().makeRotationY(faceYaw(f))).multiply(new THREE.Matrix4().makeRotationX(0.38));
      add('detail', 'trim', g.applyMatrix4(m));
      const v = trim('awning', -w / 2, -0.22, deep - 0.02, w / 2, 0, deep + 0.005, 0.005); // (its valance)
      add('detail', 'trim', v.applyMatrix4(m));
    }
  }

  // ---- the roof terrace ----
  for (const [x0, z0, x1, z1] of slabRects(-inX, -inZ, inX, inZ, holesAt(levels.length))) add('shell', 'roof', rectY(top, x0, z0, x1, z1, 1, 2, worldUV(1.5)));

  // ---- inside, storey by storey ----
  for (let si = 0; si < levels.length; si++) {
    const S = storeys[si] ?? {}, F = levels[si] + (si === 0 ? L.floor : 0), last = si + 1 === levels.length;
    const ceil = last ? top - L.slab : levels[si + 1] - SLAB, ceilTop = last ? top : levels[si + 1];
    const fHoles = holesAt(si), cHoles = holesAt(si + 1);
    const roomAt = (x, z) => (S.rooms ?? []).find((r) => x >= r.box[0] - 1e-6 && x <= r.box[2] + 1e-6 && z >= r.box[1] - 1e-6 && z <= r.box[3] + 1e-6) ?? S.rest ?? {};
    floors.push({ F, ceil });
    // (the room the loot spot is in, if a store or an office: locked, its door shot open to get in)
    const lockRooms = si === 0 ? (S.rooms ?? []).filter((r) => /store|office/.test(r.name) && lockAt.some(([x, z]) => x > r.box[0] && x < r.box[2] && z > r.box[1] && z < r.box[3])) : [];
    // ---- inside: floors, ceiling, the outside walls' inner faces, partitions, finishes ----
    const others = (S.rooms ?? []).map((r) => r.box);
    const floorSlot = (r) => r.floor ?? 'wood';
    for (const r of S.rooms ?? []) for (const [x0, z0, x1, z1] of slabRects(Math.max(-inX, r.box[0]), Math.max(-inZ, r.box[1]), Math.min(inX, r.box[2]), Math.min(inZ, r.box[3]), fHoles)) add('inside', floorSlot(r), rectY(F, x0, z0, x1, z1, 1, 0.5, worldUV(floorSlot(r) === 'tile' ? 0.8 : 2)));
    for (const [x0, z0, x1, z1] of slabRects(-inX, -inZ, inX, inZ, [...others, ...fHoles])) add('inside', floorSlot(S.rest), rectY(F, x0, z0, x1, z1, 1, 0.5, worldUV(2)));
    for (const [x0, z0, x1, z1] of slabRects(-inX, -inZ, inX, inZ, cHoles)) add('inside', 'plaster', rectY(ceil, x0, z0, x1, z1, -1, 0.5, worldUV(2)));
    if (si === 0) occ.push([-hx, -0.2, -hz, hx, F, hz]);
    for (const [x0, z0, x1, z1] of slabRects(-inX, -inZ, inX, inZ, cHoles)) { const b = [x0, ceil, z0, x1, ceilTop, z1]; occ.push(b); if (si + 1 < levels.length) block.push(b); }

    // A wall surface inside (plane `axis` = c, facing s; u0..u1 along, y0..y1 up): plaster, with the room's lower
    // finish, skirting, a dado rail over panelling, a cornice at the ceiling in the dining room.
    const PL = (axis, c, s, u0, u1, y0, y1, slot) => (axis === 'z' ? rectZ(c, u0, y0, u1, y1, s, 0.5, worldUV(slot === 'tile' ? 0.8 : 2)) : rectX(c, u0, y0, u1, y1, s, 0.5, worldUV(slot === 'tile' ? 0.8 : 2)));
    const TB = (axis, c, s, u0, u1, y0, y1, out) => { const a = c, b2 = c + s * out, lo = Math.min(a, b2), hi = Math.max(a, b2); return axis === 'z' ? [u0, y0, lo, u1, y1, hi] : [lo, y0, u0, hi, y1, u1]; };
    const surface = (axis, c, s, rects, cuts) => {
      for (const [ra, rb, y0, y1] of rects) {
        const us = [ra, ...cuts.filter((u) => u > ra + 1e-3 && u < rb - 1e-3), rb];
        for (let i = 0; i < us.length - 1; i++) {
          const u0 = us[i], u1 = us[i + 1], um = (u0 + u1) / 2, room = axis === 'z' ? roomAt(um, c + s * 0.3) : roomAt(c + s * 0.3, um);
          const yl = room.lower === 'panel' ? 1.05 : room.lower === 'tile' ? 1.5 : 0, slot = room.lower;
          if (yl > y0 + 1e-3 && slot) add('inside', slot, PL(axis, c, s, u0, u1, y0, Math.min(y1, yl), slot));
          if (y1 > Math.max(y0, yl) + 1e-3) add('inside', 'plaster', PL(axis, c, s, u0, u1, Math.max(y0, yl), y1, 'plaster'));
          if (slot === 'panel' && y1 > yl && y0 < yl) add('inside', 'trim', trim('wood', ...TB(axis, c, s, u0, u1, yl - 0.035, yl + 0.025, 0.028), 0.008));
          if (y0 <= F + 1e-3) add('inside', 'trim', trim('wood', ...TB(axis, c, s, u0, u1, F, F + 0.12, 0.022), 0.006));
          if (room === S.rest && y1 >= ceil - 1e-3) add('inside', 'trim', trim('coping', ...TB(axis, c, s, u0, u1, ceil - 0.11, ceil, 0.07), 0.02));
        }
      }
    };
    const partCuts = { x: [], z: [] }; // (where partitions meet the outside walls: x along n/s faces, z along w/e)
    for (const w of S.walls ?? []) { if (w.a[0] === w.b[0]) partCuts.x.push(w.a[0]); else partCuts.z.push(w.a[1]); }
    const allCuts = { x: [...partCuts.x, ...(S.walls ?? []).filter((w) => w.a[1] === w.b[1]).flatMap((w) => [w.a[0], w.b[0]])], z: [...partCuts.z, ...(S.walls ?? []).filter((w) => w.a[0] === w.b[0]).flatMap((w) => [w.a[1], w.b[1]])] };
    for (const [f, { holes }] of Object.entries(faces)) {
      const F2 = FACE[f], c = F2.c - F2.out * (T + 0.004), s = -F2.out, ua = F2.ns ? -inX : -inZ, ub = -ua;
      const inner = holes.filter((q) => q[2] < ceil && q[3] > F).map((q) => [q[0], q[1], Math.max(q[2], F), Math.min(q[3], ceil)]);
      surface(F2.ns ? 'z' : 'x', c, s, holedRects(ua, ub, F, ceil, inner), F2.ns ? allCuts.x : allCuts.z);
      // the outside wall as an occluder (its inner part; once)
      if (si === 0) for (const [u0, u1, y0, y1] of holedRects(F2.ns ? -hx : -hz, F2.ns ? hx : hz, 0, top, holes)) occ.push(F2.ns ? [u0, y0, Math.min(F2.c, F2.c - F2.out * T), u1, y1, Math.max(F2.c, F2.c - F2.out * T)] : [Math.min(F2.c, F2.c - F2.out * T), y0, u0, Math.max(F2.c, F2.c - F2.out * T), y1, u1]);
    }
    // partitions: solid; plaster both sides with each side's room's finishes; their doorways cased in wood; the hatch
    // with a shelf; the kitchen door's leaf half open
    for (const w of S.walls ?? []) {
      const alongZ = w.a[0] === w.b[0], c = alongZ ? w.a[0] : w.a[1], ua = Math.min(alongZ ? w.a[1] : w.a[0], alongZ ? w.b[1] : w.b[0]), ub = Math.max(alongZ ? w.a[1] : w.a[0], alongZ ? w.b[1] : w.b[0]);
      const t = 0.075, axis = alongZ ? 'x' : 'z', holes = [...(w.doors ?? []).map(([u0, u1, hh = 2.3]) => [u0, u1, F, F + hh]), ...(w.hatches ?? []), ...(w.breach ?? []).map(([u0, u1, y0, y1]) => [u0, u1, F + y0, F + y1])];
      const rects = holedRects(ua, ub, F, ceil, holes);
      for (const [u0, u1, y0, y1] of rects) {
        const b = alongZ ? [c - t, y0, u0, c + t, y1, u1] : [u0, y0, c - t, u1, y1, c + t];
        collide.push(b); occ.push(b); block.push(b);
        add('inside', 'plaster', box(...b, worldUV(2), alongZ ? 'nxpx' : 'nzpz')); // (its ends and the edges of its openings)
      }
      const cuts = allCuts[alongZ ? 'z' : 'x'].filter((u) => u > ua && u < ub);
      for (const s of [-1, 1]) surface(axis, c + s * (t + 0.002), s, rects, cuts);
      for (const [u0, u1, hh = 2.3] of w.doors ?? []) for (const s of [-1, 1]) {
        const cas = (a0, a1, b0, b1) => add('inside', 'trim', trim('wood', ...TB(axis, c + s * t, s, a0, a1, b0, b1, 0.02), 0.006));
        cas(u0 - 0.08, u0, F, F + hh + 0.08); cas(u1, u1 + 0.08, F, F + hh + 0.08); cas(u0 - 0.08, u1 + 0.08, F + hh, F + hh + 0.08);
      }
      // a hole knocked through it (to look and shoot through): cracks round it both sides, broken block on the floor
      for (const [u0, u1, y0, y1] of w.breach ?? []) for (const s of [-1, 1]) {
        const n = alongZ ? V3(s, 0, 0) : V3(0, 0, s), a = alongZ ? V3(0, 0, 1) : V3(1, 0, 0), o = alongZ ? V3(c + s * (t + 0.003), F + y0 - 0.25, u0 - 0.3) : V3(u0 - 0.3, F + y0 - 0.25, c + s * (t + 0.003));
        decal('inside', o, a, V3(0, 1, 0), u1 - u0 + 0.6, y1 - y0 + 0.5, n, DECALS.crack);
        for (let k = 0; k < 4; k++) { const u = u0 + rnd() * (u1 - u0), d = s * (0.15 + rnd() * 0.35), q = 0.06 + rnd() * 0.08; add('inside', 'trim', trim('stone', ...(alongZ ? [c + d - q, F, u - q, c + d + q, F + q, u + q] : [u - q, F, c + d - q, u + q, F + q, c + d + q]), 0.015)); }
      }
      for (const [di, [u0, u1, hh = 2.3]] of (w.doors ?? []).entries()) {
        const um = (u0 + u1) / 2, [px, pz] = alongZ ? [c, um] : [um, c];
        const near = (r) => px > r.box[0] - 0.1 && px < r.box[2] + 0.1 && pz > r.box[1] - 0.1 && pz < r.box[3] + 0.1;
        const kitchen = (S.rooms ?? []).some((r) => r.name === 'kitchen' && near(r)), locked = lockRooms.some(near);
        if (locked) { // (a solid door that breaks: world/townBreak.js 'furniture', its leaf drawn here)
          const b = alongZ ? [c - 0.04, F, u0 + 0.01, c + 0.04, F + hh - 0.01, u1 - 0.01] : [u0 + 0.01, F, c - 0.04, u1 - 0.01, F + hh - 0.01, c + 0.04];
          const g = [trim('door', ...b, 0.01), trim('brass', ...(alongZ ? [c - 0.07, F + 1.0, u1 - 0.14, c + 0.07, F + 1.06, u1 - 0.1] : [u1 - 0.14, F + 1.0, c - 0.07, u1 - 0.1, F + 1.06, c + 0.07]), 0.005)];
          furn.push({ kind: 'door', box: b, geos: g }); occ.push(b); block.push(b);
        }
        doorsOut.push({ si, alongZ, c, u0, u1, F, hh, kitchen, locked, key: `${si}_${di}_${c}` });
      }
      for (const [u0, u1, y0] of w.hatches ?? []) add('inside', 'trim', trim('laminate', ...(alongZ ? [c - 0.3, y0 - 0.04, u0 - 0.05, c + 0.3, y0, u1 + 0.05] : [u0 - 0.05, y0 - 0.04, c - 0.3, u1 + 0.05, y0, c + 0.3]), 0.01));
    }

    // ---- props ----
    for (const p of S.props ?? []) {
      const [x0, z0, x1, z1] = propBox(p), y0 = F, y1 = F + (p.h ?? 1), b = [x0, y0, z0, x1, y1, z1];
      if (p.kind === 'chair') { chairs.push({ at: [(x0 + x1) / 2, (z0 + z1) / 2], y: F, rot: p.rot ?? 0, si }); continue; } // (the indoor physics draws and moves them)
      if (FURN_KINDS.has(p.kind) && p.solid !== false) { furn.push({ kind: p.kind, box: b, geos: propGeo(p, b, rnd).map(([, g]) => g), cover: p.cover ?? null, wide: x1 - x0 >= z1 - z0 }); occ.push(b); if ((p.h ?? 1) > 1.2) block.push(b); continue; }
      if (p.solid !== false) { collide.push(b); occ.push(b); if ((p.h ?? 1) > 1.2) block.push(b); }
      else occ.push(b);
      for (const [slot, g] of propGeo(p, b, rnd)) add('inside', slot, g);
    }
    // ---- lamps: a cord, a shade, its lit underside ----
    // (the cord, shade and glow are drawn by world/interior/indoor.js: they swing; here the ceiling rose and the
    // conduit run along the ceiling from it to the nearest wall)
    for (const [x, z] of S.lamps ?? []) {
      const y = ceil - 0.65, room = roomAt(x, z);
      add('inside', 'trim', trim('laminate', x - 0.07, ceil - 0.03, z - 0.07, x + 0.07, ceil, z + 0.07, 0.02));
      const dx = [inX - x, x + inX], dz = [inZ - z, z + inZ], ex = Math.min(...dx), ez = Math.min(...dz);
      if (ex < ez) { const xe = dx[0] < dx[1] ? inX : -inX; add('inside', 'trim', trim('dark', Math.min(x, xe), ceil - 0.035, z - 0.015, Math.max(x, xe), ceil - 0.005, z + 0.015, 0.008)); }
      else { const ze = dz[0] < dz[1] ? inZ : -inZ; add('inside', 'trim', trim('dark', x - 0.015, ceil - 0.035, Math.min(z, ze), x + 0.015, ceil - 0.005, Math.max(z, ze), 0.008)); }
      lamps.push([x, y - 0.1, z]);
      hang.push({ x, z, y, ceil, si, room: room.name ?? 'rest' });
    }
    // ---- inside decals: a menu board by the hatch, a poster, stains and scuffs, grime in the corners ----
    const iDecal = (o, a, b, la, lb, n, cell) => decal('inside', o, a, b, la, lb, n, cell);
    for (const d of S.decals ?? defaultInsideDecals({ ...L, ...S, floor: F, doors: si === 0 ? L.doors : [], boards: S.boards ?? si === 0 }, faces, rnd)) iDecal(V3(...d.o), V3(...d.a), V3(...d.b), d.w, d.h, V3(...d.n), DECALS[d.cell]);
  }

  // ---- fake rooms behind the windows (seen only from far off, when the real inside isn't drawn) and the glass ----
  const panes = [];
  for (const win of windows) {
    const { f, u0, u1, y0, y1 } = win, F2 = FACE[f];
    let si = 0; for (let i = 0; i < levels.length; i++) if (levels[i] <= y0) si = i;
    const S = storeys[si] ?? {}, F = levels[si] + (si === 0 ? L.floor : 0), last = si + 1 === levels.length;
    const ceil = last ? top - L.slab : levels[si + 1] - SLAB;
    const um = (u0 + u1) / 2, inn = F2.c - F2.out * (T + 0.5); // (a point half a metre in from the window)
    const [px, pz] = F2.ns ? [um, inn] : [inn, um];
    const room = roomOf(S, px, pz), bx = room.box ?? [-inX, -inZ, inX, inZ];
    const b = [Math.max(-inX, bx[0]), Math.max(-inZ, bx[1]), Math.min(inX, bx[2]), Math.min(inZ, bx[3])];
    // the room along the face (from the window's left edge, its u0) and how deep it goes in
    const uMin = (F2.ns ? b[0] : b[1]) - u0, uMax = (F2.ns ? b[2] : b[3]) - u0;
    const depth = Math.min(FAKE.maxDepth, Math.max(FAKE.minDepth, f === 'n' ? b[3] + inZ : f === 's' ? inZ - b[1] : f === 'w' ? b[2] + inX : inX - b[0]));
    const P = (u, y, d) => (F2.ns ? V3(u, y, F2.c - F2.out * d) : V3(F2.c - F2.out * d, y, u)); // (d: in from the outer plane)
    const along = F2.ns ? V3(1, 0, 0) : V3(0, 0, 1), outN = F2.ns ? V3(0, 0, F2.out) : V3(F2.out, 0, 0);
    // (u runs the way the face is seen from outside: the room shader needs it so; flip along on faces seen backwards)
    const seenFlip = (F2.ns ? F2.out < 0 : F2.out > 0);
    add('far', 'room', fakeRoomQuad({ P, along, outN, u0, u1, y0, y1, d: FAKE.inset, seenFlip,
      room: [Math.min(-0.15, uMin), Math.max(u1 - u0 + 0.15, uMax), F - y0, ceil - y0, depth, rnd()],
      kinds: [FLOOR_ID[room.floor ?? 'wood'] ?? 0, LOWER_ID[room.lower] ?? 0] }));
    // the glass: four panes between the frame's bars, set in the middle of the frame
    const uc = um, yt = y0 + (y1 - y0) * 0.62, e = 0.06, m = 0.02;
    for (const [a0, a1, b0, b1] of [[u0 + e, uc - m, y0 + e, yt - m], [uc + m, u1 - e, y0 + e, yt - m], [u0 + e, uc - m, yt + m, y1 - e], [uc + m, u1 - e, yt + m, y1 - e]]) {
      panes.push({ o: P(a0, b0, FAKE.glass).toArray(), a: along.toArray(), w: a1 - a0, h: b1 - b0, n: outN.toArray() });
    }
  }
  const probes = bakeProbes({ L, levels, storeys, top, SLAB, occ, block, openings, lamps });

  // ---- bake the light inside; merge ----
  let furnGeo = null;
  { let v = 0; for (const f of furn) { const a = v; for (const g of f.geos) { furnGeos.push(g); v += g.attributes.position.count; } f.range = [a, v]; delete f.geos; } }
  const insideGeos = [...Object.entries(parts.inside).filter(([s]) => s !== 'lamp' && s !== 'decal').flatMap(([, gs]) => gs), ...furnGeos];
  const bakeVerts = bakeInside(insideGeos, { occ, block, openings, lamps: lamps.map((l) => V3(...l)) });
  let tris = 0, calls = 0; const per = {};
  for (const [part, slots] of Object.entries(parts)) {
    per[part] = { tris: 0, calls: 0 };
    for (const slot of Object.keys(slots)) {
      const g = mergeGeometries(slots[slot], false); g.computeBoundingSphere(); g.computeBoundingBox(); slots[slot] = g;
      const n = triCount(g); tris += n; calls++; per[part].tris += n; per[part].calls++;
    }
  }
  if (furnGeos.length) { furnGeo = mergeGeometries(furnGeos, false); furnGeo.computeBoundingSphere(); furnGeo.computeBoundingBox(); tris += triCount(furnGeo); calls++; }
  const ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
  for (const k of Object.keys(parts)) if (!Object.keys(parts[k]).length) delete parts[k];
  const pieceGeos = pieces.map((q) => Object.fromEntries(Object.entries(q).filter(([, gs]) => gs.length).map(([slot, gs]) => { const g = mergeGeometries(gs, false); g.computeBoundingSphere(); g.computeBoundingBox(); return [slot, g]; })));
  return { parts, parapets: pieceGeos, collide, lamps, openings, panes, probes, furn, furnGeo, chairs, hang, doors: doorsOut, floors, stats: { tris, calls, per, bakeVerts, ms } };
}

// A window's fake room: a quad in the window, facing out, its corners carrying where they are in the window (lu, lv
// from its bottom left as seen from outside), the room round it (u from its left wall to its right, v from the floor
// to the ceiling, both from the window's bottom left; how deep; a seed), the window's size, the floor and lower-wall
// finishes, and the window's across axis (as seen from outside) for the shader to turn the view into the room.
function fakeRoomQuad({ P, along, outN, u0, u1, y0, y1, d, seenFlip, room, kinds }) {
  // ax: right as seen from outside (up x out); with it and up the quad's triangles below face out
  const w = u1 - u0, h = y1 - y0, ax = seenFlip ? along.clone().negate() : along;
  // (seen flipped, the room's left and right swap: its u bounds measured from the other edge)
  const [uMin, uMax, vMin, vMax, depth, seed] = room, R = seenFlip ? [w - uMax, w - uMin] : [uMin, uMax];
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]], pos = [], nor = [], A = [], B = [], C = [], tan = [];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const [cu, cv] = corners[i], lu = cu * w, p = P(seenFlip ? u1 - lu : u0 + lu, y0 + cv * h, d);
    pos.push(p.x, p.y, p.z); nor.push(outN.x, outN.y, outN.z); tan.push(ax.x, ax.y, ax.z);
    A.push(lu, cv * h, R[0], R[1]); B.push(vMin, vMax, depth, seed); C.push(kinds[0], kinds[1], w, h);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('ktan', new THREE.Float32BufferAttribute(tan, 3));
  g.setAttribute('kroomA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('kroomB', new THREE.Float32BufferAttribute(B, 4)); g.setAttribute('kroomC', new THREE.Float32BufferAttribute(C, 4));
  return g;
}

// A rectangle (corner o, sides a la and b lb, facing n) with its own uv function (p -> [u, v]).
function quadAt(o, a, b, la, lb, n, uv) {
  return rectGeneric(o, a, b, la, lb, n, (p) => uv(p));
}
function rectGeneric(o, a, b, la, lb, n, uv) {
  const g = new THREE.BufferGeometry(), P = [o, o.clone().addScaledVector(a, la), o.clone().addScaledVector(a, la).addScaledVector(b, lb), o.clone().addScaledVector(b, lb)];
  const flip = new THREE.Vector3().crossVectors(a, b).dot(n) < 0, idx = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  const pos = [], nor = [], uvs = [], bake = [];
  for (const i of idx) { pos.push(P[i].x, P[i].y, P[i].z); nor.push(n.x, n.y, n.z); uvs.push(...uv(P[i])); bake.push(1, 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('kbake', new THREE.Float32BufferAttribute(bake, 2));
  return g;
}
// The turn that faces a face's outward direction (a door leaf's frame, the awning).
function faceYaw(f) { return { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 }[f]; }

// Decals inside, placed from the layout: the menu board beside the kitchen hatch (on the north wall), a poster in
// the dining room, stains by the kitchen door and the tables, scuffs at the doorways.
function defaultInsideDecals(L, faces, rnd) {
  const out = [], F = L.floor, inZ = L.hz - L.wall, inX = L.hx - L.wall;
  if (L.boards !== false) out.push({ o: [(L.menuX ?? 0) - 0.6, F + 1.6, -inZ + 0.01], a: [1, 0, 0], b: [0, 1, 0], w: 1.2, h: 0.9, n: [0, 0, 1], cell: 'menu' });
  if (L.boards !== false) out.push({ o: [L.posterX ?? -0.15, F + 1.2, inZ - 0.01], a: [-1, 0, 0], b: [0, 1, 0], w: 0.6, h: 0.85, n: [0, 0, -1], cell: 'poster' });
  for (const p of L.props ?? []) if (p.kind === 'table' || p.kind === 'island') out.push({ o: [p.at[0] - 0.6, F + 0.002, p.at[1] - 0.6], a: [1, 0, 0], b: [0, 0, 1], w: 1.2, h: 1.2, n: [0, 1, 0], cell: rnd() < 0.5 ? 'stain' : 'ring' });
  for (const w of L.walls ?? []) for (const [u0, u1] of w.doors ?? []) {
    const alongZ = w.a[0] === w.b[0], c = alongZ ? w.a[0] : w.a[1];
    out.push(alongZ ? { o: [c - 0.9, F + 0.002, u0], a: [1, 0, 0], b: [0, 0, 1], w: 1.8, h: u1 - u0, n: [0, 1, 0], cell: 'scuff' } : { o: [u0, F + 0.002, c - 0.9], a: [1, 0, 0], b: [0, 0, 1], w: u1 - u0, h: 1.8, n: [0, 1, 0], cell: 'scuff' });
  }
  for (const [f, u] of (L.doors ?? []).map((d) => [d[0], d[1]])) {
    const s = { n: -1, s: 1 }[f]; if (!s) continue;
    out.push({ o: [u - 0.9, F + 0.002, s * inZ - (s > 0 ? 1.6 : 0)], a: [1, 0, 0], b: [0, 0, 1], w: 1.8, h: 1.6, n: [0, 1, 0], cell: 'dust' });
  }
  // grime in the corners of the dining room
  for (const [x, z, a, n] of [[-inX + 0.01, -inZ, [0, 0, 1], [1, 0, 0]], [inX - 0.01, inZ - 0.9, [0, 0, 1], [-1, 0, 0]]]) out.push({ o: [x, F, z], a, b: [0, 1, 0], w: 0.9, h: 0.7, n, cell: 'grime' });
  return out;
}

// The props, each a few trim pieces (one material for all of them: the trim sheet). b: its box [x0, y0, z0, x1, y1, z1].
function propGeo(p, b, rnd) {
  const [x0, y0, z0, x1, y1, z1] = b, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, out = [], T = (s, ...a) => out.push(['trim', trim(s, ...a)]);
  const wide = x1 - x0 >= z1 - z0; // (its long side along x)
  const rot = (p.rot ?? 0) * (Math.PI / 180);
  switch (p.kind) {
    case 'table': {
      // the top (its edge bevelled), an apron of rails under it, legs that taper to the floor
      T('wood', x0, y1 - 0.045, z0, x1, y1, z1, 0.018);
      T('wood', x0 + 0.07, y1 - 0.13, z0 + 0.07, x1 - 0.07, y1 - 0.045, z0 + 0.1, 0.006); T('wood', x0 + 0.07, y1 - 0.13, z1 - 0.1, x1 - 0.07, y1 - 0.045, z1 - 0.07, 0.006);
      T('wood', x0 + 0.07, y1 - 0.13, z0 + 0.1, x0 + 0.1, y1 - 0.045, z1 - 0.1, 0.006); T('wood', x1 - 0.1, y1 - 0.13, z0 + 0.1, x1 - 0.07, y1 - 0.045, z1 - 0.1, 0.006);
      for (const [lx, lz] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.11, z0 + 0.06], [x0 + 0.06, z1 - 0.11], [x1 - 0.11, z1 - 0.11]]) {
        T('dark', lx, y0 + 0.35, lz, lx + 0.05, y1 - 0.045, lz + 0.05, 0.008);
        T('dark', lx + 0.007, y0, lz + 0.007, lx + 0.043, y0 + 0.35, lz + 0.043, 0.006);
        T('metal', lx + 0.004, y0, lz + 0.004, lx + 0.046, y0 + 0.02, lz + 0.046, 0.004); // (a foot cap)
      }
      break;
    }
    case 'flip': {
      // a table knocked over onto its side for cover: its top stood on edge (the side away from the legs is what
      // you hide behind), the legs sticking out level
      const L2 = wide ? x1 - x0 : z1 - z0, D2 = 0.75;
      const g = [trim('wood', -L2 / 2, 0, -0.025, L2 / 2, y1 - y0, 0.025, 0.018)];
      for (const lx of [-L2 / 2 + 0.08, L2 / 2 - 0.13]) for (const ly of [0.08, y1 - y0 - 0.13]) g.push(trim('dark', lx, ly, 0.025, lx + 0.05, ly + 0.05, 0.025 + D2 * 0.85, 0.008));
      g.push(trim('wood', -L2 / 2 + 0.08, 0.02, 0.025, L2 / 2 - 0.08, 0.1, 0.11, 0.006));
      const m = new THREE.Matrix4().makeTranslation(cx, y0, cz).multiply(new THREE.Matrix4().makeRotationY(wide ? 0 : Math.PI / 2));
      for (const q of g) out.push(['trim', q.applyMatrix4(m)]);
      break;
    }
    case 'chair': {
      // seat, back (on the side away from its table: rot 0 the -z side), legs
      const g = [];
      g.push(trim('wood', -0.21, 0.42, -0.21, 0.21, 0.46, 0.21, 0.01));
      g.push(trim('wood', -0.21, 0.46, -0.21, 0.21, 0.88, -0.17, 0.01));
      for (const [lx, lz] of [[-0.2, -0.2], [0.16, -0.2], [-0.2, 0.16], [0.16, 0.16]]) g.push(trim('dark', lx, 0, lz, lx + 0.035, 0.42, lz + 0.035, 0.004));
      const m = new THREE.Matrix4().makeTranslation(cx, y0, cz).multiply(new THREE.Matrix4().makeRotationY(-rot));
      for (const q of g) out.push(['trim', q.applyMatrix4(m)]);
      break;
    }
    case 'booth': {
      // a bench with a high padded back against the wall (on its +z side), a wood plinth
      const back = z1 - 0.18;
      T('wood', x0, y0, z0, x1, y0 + 0.4, z1, 0.015);
      T('fabric', x0 + 0.03, y0 + 0.4, z0 + 0.02, x1 - 0.03, y0 + 0.5, back, 0.04);
      T('fabric', x0 + 0.03, y0 + 0.4, back, x1 - 0.03, y1, z1 - 0.02, 0.05);
      for (let u = x0 + 0.3; u < x1 - 0.2; u += 0.45) T('dark', u - 0.006, y0 + 0.55, back - 0.006, u + 0.006, y1 - 0.08, back + 0.004, 0.002); // (the back's stitched channels)
      T('wood', x0, y1 - 0.03, back - 0.02, x1, y1, z1, 0.01);
      break;
    }
    case 'counter': {
      T('door', x0 + 0.03, y0, z0 + 0.03, x1 - 0.03, y1 - 0.05, z1 - 0.03, 0.015);
      T('laminate', x0 - 0.03, y1 - 0.05, z0 - 0.03, x1 + 0.03, y1, z1 + 0.03, 0.012);
      T('dark', x0, y0, z0, x1, y0 + 0.08, z1, 0.005); // (its kick plate)
      { const front = wide ? z0 : x0, n = Math.max(2, Math.round((wide ? x1 - x0 : z1 - z0) / 0.45)); // (the front's panel grooves)
        for (let k = 1; k < n; k++) { const u = (wide ? x0 : z0) + k * ((wide ? x1 - x0 : z1 - z0) / n); if (wide) T('dark', u - 0.006, y0 + 0.12, front + 0.022, u + 0.006, y1 - 0.1, front + 0.032, 0.002); else T('dark', front + 0.022, y0 + 0.12, u - 0.006, front + 0.032, y1 - 0.1, u + 0.006, 0.002); } }
      T('brass', cx - 0.15, y1, cz - 0.2, cx + 0.15, y1 + 0.22, cz + 0.05, 0.02); // (the till)
      break;
    }
    case 'crates': {
      // two crates side by side, a smaller one on top, a little turned
      const w = (x1 - x0) / 2;
      T('wood', x0, y0, z0, x0 + w - 0.02, y0 + 0.6, z1, 0.02); T('wood', x0 + w + 0.02, y0, z0 + 0.04, x1, y0 + 0.55, z1 - 0.02, 0.02);
      T('cardboard', x0 + 0.15, y0 + 0.6, z0 + 0.12, x0 + w + 0.25, y1, z1 - 0.12, 0.02);
      break;
    }
    case 'kcounter': {
      // base cupboards, the top, a stove in the middle with its hood, wall cupboards over the rest
      const along = wide ? 'x' : 'z', a0 = wide ? x0 : z0, a1 = wide ? x1 : z1, mid = (a0 + a1) / 2;
      const seg = (s, u0, u1, ya, yb, d0, d1, r) => (along === 'z' ? T(s, x0 + d0, ya, u0, x0 + d1, yb, u1, r) : T(s, u0, ya, z0 + d0, u1, yb, z0 + d1, r));
      const D = wide ? z1 - z0 : x1 - x0;
      seg('door', a0, a1, y0 + 0.08, y1 - 0.04, 0.02, D, 0.012); seg('dark', a0, a1, y0, y0 + 0.08, 0.05, D, 0.005);
      seg('laminate', a0, a1, y1 - 0.04, y1, -0.02, D, 0.01);
      seg('steel', mid - 0.4, mid + 0.4, y1, y1 + 0.03, 0.05, D - 0.05, 0.01);
      seg('steel', mid - 0.45, mid + 0.45, y0 + 1.85, y0 + 2.2, 0.2, D, 0.03); // (the hood)
      // the sink near one end (its pipe sprays when shot: world/interior/indoor.js): the basin's rim, its dark well, the tap
      { const sk = a0 + KIT_SINK.at; seg('steel', sk - 0.3, sk + 0.3, y1, y1 + 0.012, 0.06, D - 0.1, 0.004); seg('dark', sk - 0.24, sk + 0.24, y1 + 0.012, y1 + 0.014, 0.12, D - 0.16, 0.002);
        seg('steel', sk - 0.02, sk + 0.02, y1, y1 + 0.26, 0.03, 0.08, 0.008); seg('steel', sk - 0.02, sk + 0.02, y1 + 0.22, y1 + 0.26, 0.03, 0.24, 0.008); }
      seg('door', a0, mid - 0.6, y0 + 1.5, y0 + 2.2, 0.35, D, 0.015); seg('door', mid + 0.6, a1, y0 + 1.5, y0 + 2.2, 0.35, D, 0.015);
      break;
    }
    case 'island': {
      T('steel', x0, y1 - 0.05, z0, x1, y1, z1, 0.01); T('steel', x0 + 0.04, y0 + 0.15, z0 + 0.04, x1 - 0.04, y0 + 0.19, z1 - 0.04, 0.005);
      for (const [lx, lz] of [[x0 + 0.03, z0 + 0.03], [x1 - 0.07, z0 + 0.03], [x0 + 0.03, z1 - 0.07], [x1 - 0.07, z1 - 0.07]]) T('steel', lx, y0, lz, lx + 0.04, y1 - 0.05, lz + 0.04, 0.005);
      T('laminate', cx - 0.25, y1, cz - 0.2, cx + 0.15, y1 + 0.03, cz + 0.2, 0.008); // (a chopping board)
      break;
    }
    case 'fridge': {
      T('steel', x0, y0, z0, x1, y1, z1, 0.04);
      T('brass', x1 - 0.12, y0 + 0.9, z1, x1 - 0.08, y0 + 1.5, z1 + 0.04, 0.008);
      break;
    }
    case 'shelf': {
      const posts = wide ? [[x0, z0], [x1 - 0.04, z0], [x0, z1 - 0.04], [x1 - 0.04, z1 - 0.04], [cx - 0.02, z0], [cx - 0.02, z1 - 0.04]] : [[x0, z0], [x0, z1 - 0.04], [x1 - 0.04, z0], [x1 - 0.04, z1 - 0.04], [x0, cz - 0.02], [x1 - 0.04, cz - 0.02]];
      for (const [px, pz] of posts) T('metal', px, y0, pz, px + 0.04, y1, pz + 0.04, 0.004);
      for (let k = 0; k < 5; k++) {
        const y = y0 + 0.12 + k * ((y1 - y0 - 0.15) / 4);
        T('metal', x0, y, z0, x1, y + 0.025, z1, 0.004);
        // boxes on it
        if (k < 4) for (let u = 0.05; u < (wide ? x1 - x0 : z1 - z0) - 0.3; u += 0.32 + rnd() * 0.2) {
          if (rnd() < 0.25) continue;
          const bw = 0.24 + rnd() * 0.08, bh = 0.18 + rnd() * 0.16;
          if (wide) T('cardboard', x0 + u, y + 0.025, z0 + 0.04, x0 + u + bw, y + 0.025 + bh, z1 - 0.06, 0.01); else T('cardboard', x0 + 0.04, y + 0.025, z0 + u, x1 - 0.06, y + 0.025 + bh, z0 + u + bw, 0.01);
        }
      }
      break;
    }
    case 'bed': {
      // a wood frame on legs, the mattress, a pillow at the head (its -z end... or its +z end, whichever is nearer
      // the wall: always the +z end here), a headboard
      T('wood', x0, y0 + 0.12, z0, x1, y0 + 0.3, z1, 0.02);
      for (const [lx, lz] of [[x0, z0], [x1 - 0.06, z0], [x0, z1 - 0.06], [x1 - 0.06, z1 - 0.06]]) T('wood', lx, y0, lz, lx + 0.06, y0 + 0.12, lz + 0.06, 0.005);
      T('fabric', x0 + 0.04, y0 + 0.3, z0 + 0.04, x1 - 0.04, y1, z1 - 0.04, 0.06);
      T('laminate', x0 + 0.15, y1, z1 - 0.5, x1 - 0.15, y1 + 0.12, z1 - 0.12, 0.05);
      T('wood', x0, y0, z1 - 0.06, x1, y0 + 1.0, z1, 0.02);
      break;
    }
    case 'boxes': {
      T('cardboard', x0, y0, z0, x0 + 0.5, y0 + 0.4, z0 + 0.45, 0.01); T('cardboard', x0 + 0.45, y0, z0 + 0.15, x1, y0 + 0.36, z1, 0.01); T('cardboard', x0 + 0.08, y0 + 0.4, z0 + 0.05, x0 + 0.48, y1, z0 + 0.42, 0.01);
      break;
    }
    default: T('wood', x0, y0, z0, x1, y1, z1, 0.02);
  }
  return out;
}
