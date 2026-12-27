// The middle-left wing's deck off its east side at the terrace's height, and its two flights down, built in code:
//  - Frame: square steel posts on concrete pads with base plates, steel channel beams round the edge and across
//    at the posts, knee braces, timber joists under the boards; a ledger bolted to the wing's wall.
//  - Deck: timber boards with gaps (each board its own shade), a fascia board round the edge.
//  - Railings: steel posts with a timber cap rail and flat-bar balusters, open where the flights come up.
//  - Flights: steel stairs (channel stringers, checker-plate treads with a yellow nosing, dark risers, open under
//    them), a handrail each side.
// Its layout (DECK_LAYOUT): a café terrace. A pergola with slats and string lights over the end by the wing's
// door, two café tables with chairs along the north rail, planters along the south rail, and a sandbag nest in
// the north-east corner (low cover) left over from the fighting.
// Solid: the deck, its posts, the steps (a slab each: open under the flight), the planters, the tables and the sandbags; the
// railings are grilles.
//   buildDeck({ M, rect: [x0, z0, x1, z1], y, flights: [{ rect, down }] }) -> { group, outline, lights }
import * as THREE from 'three';
import { Builder, place, seeded } from '../street/build.js';
import { cafeTable, planter, sandbags, crates } from './furniture.js';

export const DECK_KIT = {
  slab: 0.32, board: { w: 0.14, gap: 0.008, t: 0.032 }, joist: 0.45, post: 0.16, beam: 0.3,
  rail: { h: 1.05, post: 1.4, bal: 0.11 }, rise: 0.2,
  stair: { stringer: [0.07, 0.26], nosing: 0.04, plate: 0.025 },
  colours: { wood: [0.55, 0.38, 0.24], steel: [0.24, 0.26, 0.27], pad: [0.66, 0.64, 0.6], nosing: [0.86, 0.7, 0.18], tread: [0.36, 0.37, 0.38], cap: [0.5, 0.34, 0.21] },
};
// The café on it (deck metres from its north-west corner, x east, z south)
export const DECK_LAYOUT = {
  pergola: { x: [0.12, 3.4], h: 2.45, slat: 0.32 },
  tables: [[1.35, 0.78], [4.1, 0.78]],
  planters: [[3.6, -0.32, 1.3], [5.1, -0.32, 1.3]], // [x, z from the south edge, length]
  sandbags: { at: [-0.95, 0.95] }, // (from the north-east corner)
  crates: [2.75, -0.62], // (from the south edge)
  openSouth: 2.4, // m left open in the south rail (from the west end)
  land: 1.5, // the flat landing at the top of the flight beside the deck (m); the east rail is open all along it
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildDeck({ M, rect: [x0, z0, x1, z1], y: Y, flights }) {
  const K = DECK_KIT, C = K.colours, Lt = DECK_LAYOUT, rnd = seeded(61);
  const B = new Builder(), solid = new Builder(), grille = new Builder(), glow = new Builder();
  const col = (c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);
  const W = x1 - x0, D = z1 - z0;
  const box = (...a) => solid.box(...a);

  // ---- boards, joists, fascia ----
  for (let z = z0, i = 0; z < z1 - 0.02; z += K.board.w + K.board.gap, i++) col(C.wood, 0.85 + rnd() * 0.3).box(x0, Y - K.board.t, z, x1, Y, Math.min(z + K.board.w, z1));
  for (let x = x0 + 0.2; x < x1; x += K.joist) col(C.wood, 0.7).box(x - 0.025, Y - K.board.t - 0.2, z0 + 0.05, x + 0.025, Y - K.board.t, z1 - 0.05);
  col(C.wood, 0.78).box(x0, Y - 0.26, z0 - 0.03, x1 + 0.03, Y, z0); col(C.wood, 0.78).box(x0, Y - 0.26, z1, x1 + 0.03, Y, z1 + 0.03); col(C.wood, 0.78).box(x1, Y - 0.26, z0, x1 + 0.03, Y, z1);
  // ---- steel: ledger on the wall, edge beams, cross beams, posts on pads, knee braces ----
  const by = Y - K.board.t - 0.2;
  col(C.steel).box(x0, by - 0.22, z0, x0 + 0.08, by, z1); // (ledger)
  for (const z of [z0 + 0.06, z1 - 0.06]) col(C.steel).box(x0, by - K.beam, z - 0.05, x1, by, z + 0.05);
  const posts = [[x1 - 0.2, z0 + 0.2], [x1 - 0.2, z1 - 0.2], [x0 + W * 0.5, z0 + 0.2], [x0 + W * 0.5, z1 - 0.2]];
  for (const x of [x0 + W * 0.5, x1 - 0.2]) col(C.steel, 0.9).box(x - 0.05, by - K.beam, z0, x + 0.05, by, z1);
  for (const [px, pz] of posts) {
    const h = K.post / 2;
    col(C.pad).box(px - 0.3, 0.04, pz - 0.3, px + 0.3, 0.2, pz + 0.3);
    col(C.steel, 0.8).box(px - 0.15, 0.2, pz - 0.15, px + 0.15, 0.22, pz + 0.15);
    col(C.steel).box(px - h, 0.22, pz - h, px + h, by - K.beam, pz + h);
    box(px - h, 0, pz - h, px + h, by - K.beam, pz + h);
    // knee braces towards the deck's middle, both ways
    const sx = px > x0 + W * 0.75 ? -1 : 1, sz = pz < (z0 + z1) / 2 ? 1 : -1;
    B.colour(...C.steel).tube([V(px, by - K.beam - 0.9, pz), V(px + sx * 0.8, by - K.beam, pz)], 0.03, 4);
    B.tube([V(px, by - K.beam - 0.9, pz), V(px, by - K.beam, pz + sz * 0.8)], 0.03, 4);
  }
  box(x0, Y - K.slab, z0, x1, Y, z1); // (the deck)

  // ---- railings: north full, east open at the south end, south open at the west end ----
  const rail = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / K.rail.post)), ux = (bx - ax) / len, uz = (bz - az) / len;
    for (let i = 0; i <= n; i++) { const t = (len * i) / n, x = ax + ux * t, z = az + uz * t; col(C.steel).box(x - 0.035, Y, z - 0.035, x + 0.035, Y + K.rail.h, z + 0.035); }
    for (let t = K.rail.bal; t < len - 0.05; t += K.rail.bal) { const x = ax + ux * t, z = az + uz * t; col(C.steel, 0.9).box(x - (uz ? 0.02 : 0.006), Y + 0.08, z - (ux ? 0.02 : 0.006), x + (uz ? 0.02 : 0.006), Y + K.rail.h - 0.06, z + (ux ? 0.02 : 0.006)); }
    const e = 0.04;
    col(C.cap).box(Math.min(ax, bx) - e, Y + K.rail.h - 0.05, Math.min(az, bz) - e, Math.max(ax, bx) + e, Y + K.rail.h + 0.01, Math.max(az, bz) + e);
    col(C.steel, 0.9).box(Math.min(ax, bx) - 0.015, Y + 0.06, Math.min(az, bz) - 0.015, Math.max(ax, bx) + 0.015, Y + 0.1, Math.max(az, bz) + 0.015);
    grille.box(Math.min(ax, bx) - 0.05, Y, Math.min(az, bz) - 0.05, Math.max(ax, bx) + 0.05, Y + K.rail.h + 0.02, Math.max(az, bz) + 0.05);
  };
  rail(x0 + 0.05, z0 + 0.03, x1, z0 + 0.03);
  const side = flights.find((f) => Math.abs(f.rect[0] - x1) < 0.15); // (the flight beside the deck: its landing level with the deck)
  rail(x1 - 0.03, z0 + 0.03, x1 - 0.03, side ? z1 - Lt.land - 0.05 : z1 - 0.03);
  rail(x0 + Lt.openSouth, z1 - 0.03, x1, z1 - 0.03);

  // ---- the flights ----
  // (a flight beside the deck has no rail along the deck's edge: that side is open where they meet)
  for (const f of flights) stairs(B, solid, grille, f, Y, col, f === side ? { x: f.rect[0], a: z0, b: z1 } : null, f === side ? Lt.land : 0);

  // ---- the café ----
  const P = Lt.pergola, px0 = x0 + P.x[0], px1 = x0 + P.x[1], top = Y + P.h;
  for (const [x, z] of [[px1, z0 + 0.15], [px1, z1 - 0.15], [px0 + 0.1, z0 + 0.15]]) { col(C.wood, 0.7).box(x - 0.06, Y, z - 0.06, x + 0.06, top, z + 0.06); box(x - 0.06, Y, z - 0.06, x + 0.06, top, z + 0.06); }
  col(C.wood, 0.75).box(x0, top - 0.04, z0 + 0.1, px1 + 0.25, top + 0.16, z0 + 0.2);
  col(C.wood, 0.75).box(x0, top - 0.04, z1 - 0.2, px1 + 0.25, top + 0.16, z1 - 0.1);
  col(C.wood, 0.75).box(x0, top - 0.04, z0 + 0.1, x0 + 0.12, top + 0.16, z1 - 0.1); // (against the wall)
  for (let x = px0; x <= px1 + 0.1; x += P.slat) col(C.wood, 0.85 + rnd() * 0.2).box(x - 0.025, top + 0.16, z0 - 0.05, x + 0.025, top + 0.26, z1 + 0.05);
  // string lights in sags under the slats, bulbs on them
  for (let k = 0; k < 3; k++) {
    const z = z0 + 0.6 + k * (D - 1.2) / 2, pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(V(px0 + (px1 - px0) * t, top - 0.05 - Math.sin(t * Math.PI) * 0.32, z)); }
    B.colour(0.1, 0.1, 0.1).tube(pts, 0.006, 3);
    for (let i = 1; i < 10; i++) { const p = pts[i]; glow.colour(1, 1, 1); glow.box(p.x - 0.03, p.y - 0.07, p.z - 0.03, p.x + 0.03, p.y - 0.01, p.z + 0.03); }
  }
  for (const [tx, tz] of Lt.tables) { const s = cafeTable(B, place(x0 + tx, Y, z0 + tz, rnd() * 0.6), rnd, 2); B.at(new THREE.Matrix4()); box(x0 + tx - 0.32, Y, z0 + tz - 0.32, x0 + tx + 0.32, Y + s[2], z0 + tz + 0.32); }
  for (const [px, pz, len] of Lt.planters) { planter(B, place(x0 + px, Y, z1 + pz, 0), len, 0.42, 0.55, rnd); B.at(new THREE.Matrix4()); box(x0 + px - len / 2, Y, z1 + pz - 0.21, x0 + px + len / 2, Y + 0.55, z1 + pz + 0.21); }
  {
    const [ox, oz] = Lt.sandbags.at, cx = x1 + ox, cz = z0 + oz;
    const a = sandbags(B, place(cx, Y, cz + 0.55, 0), 1.65, 6, rnd); // (facing north: along x)
    const b = sandbags(B, place(cx - 0.65, Y, cz - 0.2, Math.PI / 2), 1.1, 6, rnd); // (and west)
    B.at(new THREE.Matrix4());
    box(cx - a[0] / 2, Y, cz + 0.55 - a[1] / 2, cx + a[0] / 2, Y + a[2], cz + 0.55 + a[1] / 2);
    box(cx - 0.65 - b[1] / 2, Y, cz - 0.2 - b[0] / 2, cx - 0.65 + b[1] / 2, Y + b[2], cz - 0.2 + b[0] / 2);
  }
  { const [cx, cz] = Lt.crates, s = crates(B, place(x0 + cx, Y, z1 + cz, 0.08), rnd, 3); B.at(new THREE.Matrix4()); box(x0 + cx - 0.6, Y, z1 + cz - 0.5, x0 + cx + 0.6, Y + s[2], z1 + cz + 0.5); }

  const group = new THREE.Group(); group.name = 'town_deck';
  const seen = new THREE.Mesh(B.geometry(), M.plain), lit = new THREE.Mesh(glow.geometry(), M.glow);
  seen.name = 'town_deck_seen'; lit.name = 'town_deck_lights';
  for (const o of [seen, lit]) { o.userData.ghost = true; o.userData.kit = true; o.castShadow = o === seen; o.receiveShadow = true; group.add(o); }
  const s = new THREE.Mesh(solid.geometry(), M.hidden), g = new THREE.Mesh(grille.geometry(), M.hidden);
  s.visible = g.visible = false; g.userData.see = true; s.name = 'town_deck_solid'; g.name = 'town_deck_rails';
  group.add(s, g);
  return { group, outline: [seen] };
}

// A steel flight in rect [x0, z0, x1, z1] (world), from the ground up to Y, going down towards `down` ('n' / 's').
// land: a flat landing that long at the top (level with the deck), the steps below it.
function stairs(B, solid, grille, { rect: [x0, z0, x1, z1], down }, Y, col, open = null, land = 0) {
  const K = DECK_KIT, C = K.colours, S = K.stair, len = z1 - z0, run = len - land, n = Math.max(2, Math.round(Y / K.rise)), r = Y / n, tread = run / n;
  const dir = down === 's' ? 1 : -1, zTop = down === 's' ? z0 : z1;
  const zAt = (k) => zTop + dir * (land + k * tread); // (k = 0: the first step down, below the landing)
  const hAt = (z) => { const d = Math.abs(z - zTop); return d <= land ? Y : Y * (1 - (d - land) / run); }; // (the walking line's height along the flight)
  if (land > 0) { // the landing: a steel frame, checker plate, a post under its outer corners
    const la = Math.min(zTop, zTop + dir * land), lb = Math.max(zTop, zTop + dir * land);
    solid.box(x0, Y - 0.34, la, x1, Y, lb);
    col(C.tread).box(x0, Y - S.plate, la, x1, Y, lb);
    col(C.steel, 0.8).box(x0, Y - 0.22, la, x1, Y - S.plate, lb);
    const ze = zTop + dir * land, nz = ze + dir * -0.05;
    col(C.nosing).box(x0 + S.stringer[0], Y - S.plate - 0.002, Math.min(ze, nz), x1 - S.stringer[0], Y + 0.003, Math.max(ze, nz));
    for (const [px, pz] of [[x1 - 0.08, zTop + dir * 0.08], [x1 - 0.08, ze - dir * 0.08]]) { col(C.steel).box(px - 0.06, 0, pz - 0.06, px + 0.06, Y - 0.22, pz + 0.06); solid.box(px - 0.06, 0, pz - 0.06, px + 0.06, Y - 0.22, pz + 0.06); }
  }
  for (let k = 0; k < n; k++) {
    const h = (n - k) * r, za = zAt(k), zb = zAt(k + 1), lo = Math.min(za, zb), hi = Math.max(za, zb);
    solid.box(x0, Math.max(0, h - 0.34), lo, x1, h, hi); // (each step a slab: walked up; under the flight is open, like the treads)
    col(C.tread, 0.9 + ((k * 37) % 10) / 60).box(x0 + S.stringer[0], h - S.plate, lo, x1 - S.stringer[0], h, hi);
    const ne = down === 's' ? lo : hi - S.nosing; // (the nosing on the edge you step down from)
    col(C.nosing).box(x0 + S.stringer[0], h - S.plate - 0.002, ne, x1 - S.stringer[0], h + 0.003, ne + S.nosing);
    col(C.steel, 0.6).box(x0 + S.stringer[0], h - r, down === 's' ? hi - 0.01 : lo, x1 - S.stringer[0], h - S.plate, down === 's' ? hi : lo + 0.01); // (the riser behind it: dark)
  }
  // stringers: sloped steel channels each side (open under the flight; each face both ways so it reads from either side)
  const top = zTop + dir * land, foot = down === 's' ? z1 : z0;
  for (const x of [x0, x1 - S.stringer[0]]) {
    const xo = x === x0 ? x0 : x1, nx = x === x0 ? -1 : 1;
    const band = (xx, f) => { col(C.steel, f); const a = V(xx, 0, foot), b = V(xx, Y - S.stringer[1], top), c = V(xx, Y + 0.02, top), d = V(xx, S.stringer[1], foot); B.quad(a, b, c, d); B.quad(d, c, b, a); };
    band(xo, 1); band(xo - nx * S.stringer[0], 0.8);
    // its top and bottom edges
    col(C.steel, 0.9); { const a = V(xo, S.stringer[1], foot), b = V(xo, Y + 0.02, top), c = V(xo - nx * S.stringer[0], Y + 0.02, top), d = V(xo - nx * S.stringer[0], S.stringer[1], foot); B.quad(a, b, c, d); B.quad(d, c, b, a); }
    { const a = V(xo, 0, foot), b = V(xo, Y - S.stringer[1], top), c = V(xo - nx * S.stringer[0], Y - S.stringer[1], top), d = V(xo - nx * S.stringer[0], 0, foot); B.quad(a, b, c, d); B.quad(d, c, b, a); }
    // handrail posts and the rail (not along the deck's edge, where the flight opens onto it)
    const inOpen = (z) => open && Math.abs(open.x - xo) < 0.15 && z > open.a - 0.05 && z < open.b + 0.05;
    const step = 1 / Math.max(2, Math.round(len / 1.6)), pts = [];
    const railTop = zTop; // (the rail runs on along the landing, flat)
    for (let t = 0; t <= 1.0001; t += step) {
      const z = railTop + (foot - railTop) * t, h = hAt(z), xr = xo - nx * 0.04;
      if (inOpen(z)) continue;
      col(C.steel).box(xr - 0.025, h, z - 0.025, xr + 0.025, h + 0.95, z + 0.025);
      pts.push(V(xr, h + 0.95, z));
    }
    if (pts.length > 1) col(C.cap).tube(pts, 0.028, 6);
    // the grille up its side
    const g0 = Math.min(zTop, foot), g1 = Math.max(zTop, foot);
    for (let i = 0; i < 8; i++) {
      const a = g0 + (g1 - g0) * (i / 8), b = g0 + (g1 - g0) * ((i + 1) / 8);
      if (inOpen(a) || inOpen(b)) continue;
      const hm = hAt((a + b) / 2);
      grille.box(xo - nx * 0.06 - 0.05, Math.max(0, hm - 0.3), a, xo - nx * 0.06 + 0.05, hm + 1.0, b);
    }
  }
}
