// The courtyard (world/town.js COURTYARD: four L-shaped corners of 3 m walls, open in the middle of each side),
// built in code: its walls from the wall kit (world/structures/walls.js), each corner its own kind, and a new
// layout inside (COURTYARD_LAYOUT): a small neighbourhood yard.
//  - Ground: gravel, with flagstone paths from the four gateways to a paved ring round the middle.
//  - The middle: an old tree in a raised stone planter (solid: cover all round), four benches facing it.
//  - A hand pump over a stone trough in one corner; a washing line between two posts with sheets and shirts on it
//    (seen only: they hide you, they don't stop bullets); a sandbag position facing the south gateway; clay pots
//    of plants along the walls; rubble at the foot of the ruined corner; a lamp on one gate pier.
//   buildCourtyard({ M, C, cx, cz }) -> { group (seen and solid), panels (the walls' pieces, for townBreak), outline, loot }
import * as THREE from 'three';
import { Builder, place, seeded } from '../street/build.js';
import { buildArm, WALL_KIT } from './walls.js';
import { ball, bench, sandbags, shrub } from './furniture.js';

export const COURTYARD_LAYOUT = {
  walls: { nw: 'ashlar', sw: 'brick', ne: 'render', se: 'ruin' }, // (each corner's kind)
  path: { ns: 1.8, ew: 1.6, slab: 0.6, ring: [1.35, 2.3] },
  planter: { r: 1.3, h: 0.55 },
  tree: { trunk: 0.2, h: 2.6, crown: 2.3 },
  benches: { r: 3.25, len: 1.8 },
  pump: [5.3, -3.9], // (from the middle: +x east, +z south)
  line: { a: [-6.0, -4.3], b: [-2.9, -4.3], h: 2.0 },
  sandbags: [-4.9, 3.8],
  pots: [[6.2, 2.6], [6.2, 3.4], [5.4, 4.6], [-6.2, -1.0 - 2.5]],
  lamp: 'ne', // (the gate pier with a lamp on it)
  loot: [2.4, 2.4],
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildCourtyard({ M, C, cx, cz }) {
  const L = COURTYARD_LAYOUT, rnd = seeded(83), base = 0.06;
  const hx = C.w / 20, hz = C.d / 20, t = C.t, H = C.h;
  const B = new Builder(), S = new Builder(), glow = new Builder();
  const col = (c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);
  const panels = [], rubble = [];
  // ---- the walls: each corner an x-arm (along the north / south side) and a z-arm (along the west / east side) ----
  let seed = 101;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const corner = (sz < 0 ? 'n' : 's') + (sx < 0 ? 'w' : 'e'), kind = L.walls[corner];
    const T = WALL_KIT[kind].t;
    const a = buildArm({ M, kind, origin: V(cx + sx * hx, base, cz + sz * (hz - t / 2)), dir: V(-sx, 0, 0), len: C.arm[0], h: H, seed: seed++ });
    const zStart = hz - t / 2 - T / 2; // (the z-arm starts where the x-arm's inner face is)
    const b = buildArm({ M, kind, origin: V(cx + sx * (hx - t / 2), base, cz + sz * zStart), dir: V(0, 0, -sz), len: C.arm[1] - (hz - zStart), h: H, seed: seed++ });
    panels.push(...a.panels, ...b.panels); rubble.push(...a.rubble, ...b.rubble);
  }
  // ---- ground: gravel, paths, the ring ----
  const ix0 = cx - hx + t, ix1 = cx + hx - t, iz0 = cz - hz + t, iz1 = cz + hz - t, gy = base + 0.004;
  col([0.62, 0.58, 0.5]); B.ground((ix0 + ix1) / 2, (iz0 + iz1) / 2, ix1 - ix0, iz1 - iz0, 0, gy);
  const P = L.path, slab = (x, z, w, d) => { col([0.7, 0.68, 0.63], 0.86 + rnd() * 0.22); B.box(x - w / 2 + 0.012, base, z - d / 2 + 0.012, x + w / 2 - 0.012, base + 0.022, z + d / 2 - 0.012, { skip: 'ny' }); };
  for (let z = cz - hz - 0.3; z < cz + hz + 0.3; z += P.slab) { if (Math.abs(z + P.slab / 2 - cz) < P.ring[1]) continue; for (let x = cx - P.ns / 2; x < cx + P.ns / 2 - 0.01; x += P.ns / 3) slab(x + P.ns / 6, z + P.slab / 2, P.ns / 3, P.slab); }
  for (let x = cx - hx - 0.3; x < cx + hx + 0.3; x += P.slab) { if (Math.abs(x + P.slab / 2 - cx) < P.ring[1]) continue; for (let z = cz - P.ew / 2; z < cz + P.ew / 2 - 0.01; z += P.ew / 2) slab(x + P.slab / 2, z + P.ew / 4, P.slab, P.ew / 2); }
  // the ring: wedge-shaped setts round the planter
  {
    const n = 28, [r0, r1] = P.ring;
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
      const a0 = (i / n) * Math.PI * 2 + 0.005, a1 = ((i + 1) / n) * Math.PI * 2 - 0.005, ra = r0 + (r1 - r0) * k / 2 + 0.01, rb = r0 + (r1 - r0) * (k + 1) / 2 - 0.01;
      const p = (a, r) => V(cx + Math.cos(a) * r, base + 0.022, cz + Math.sin(a) * r);
      col([0.66, 0.63, 0.57], 0.85 + rnd() * 0.25); B.quad(p(a0, ra), p(a1, ra), p(a1, rb), p(a0, rb), V(0, 1, 0));
    }
  }
  // ---- the planter and the tree ----
  {
    const R = L.planter, n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + Math.PI / 8, a1 = ((i + 1) / n) * Math.PI * 2 + Math.PI / 8, am = (a0 + a1) / 2;
      const len = 2 * R.r * Math.sin(Math.PI / n), m = place(cx + Math.cos(am) * R.r * Math.cos(Math.PI / n), base, cz + Math.sin(am) * R.r * Math.cos(Math.PI / n), -am + Math.PI / 2);
      B.at(m); col(WALL_KIT.colours.stone, 0.9 + rnd() * 0.15).box(-len / 2 - 0.05, 0, -0.14, len / 2 + 0.05, R.h, 0.14);
      col(WALL_KIT.colours.cap).box(-len / 2 - 0.08, R.h, -0.19, len / 2 + 0.08, R.h + 0.07, 0.19);
      B.at(new THREE.Matrix4());
    }
    col([0.27, 0.2, 0.14]); B.cyl(cx, cz, R.r - 0.1, base, base + R.h - 0.08, 16);
    S.box(cx - R.r * 0.95, 0, cz - R.r * 0.95, cx + R.r * 0.95, base + R.h + 0.07, cz + R.r * 0.95);
    // the tree: a leaning trunk, branches, a crown of leaf balls
    const T = L.tree, y0 = base + R.h - 0.08, lean = V(0.25, 0, -0.15);
    const pts = [0, 0.35, 0.7, 1].map((k) => V(cx + lean.x * k * k, y0 + T.h * k, cz + lean.z * k * k));
    col([0.33, 0.25, 0.18]);
    for (let i = 0; i < 3; i++) B.tube([pts[i], pts[i + 1]], T.trunk * (1 - i * 0.22), 7);
    const tip = pts[3];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd(), r = 0.9 + rnd() * 0.7, e = V(tip.x + Math.cos(a) * r, tip.y + 0.4 + rnd() * 0.6, tip.z + Math.sin(a) * r);
      col([0.33, 0.25, 0.18], 0.9); B.tube([pts[2].clone().lerp(tip, 0.6), e], 0.06, 5);
    }
    for (let i = 0; i < 34; i++) { // (a crown of many small clumps, darker inside and low, lighter on top)
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * T.crown * 0.85, yy = tip.y + 0.3 + rnd() * 1.5 - d * 0.3, f = 0.7 + (yy - tip.y) * 0.12 + rnd() * 0.25;
      B.colour(0.34 * f, 0.5 * f, 0.2 * f);
      ball(B, tip.x + Math.cos(a) * d, yy, tip.z + Math.sin(a) * d, 0.42 + rnd() * 0.38, 8, 0.85);
    }
    S.cyl(cx + lean.x * 0.5, cz + lean.z * 0.5, T.trunk, 0, y0 + T.h, 6);
  }
  // ---- benches facing it ----
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = cx + Math.cos(a) * L.benches.r, z = cz + Math.sin(a) * L.benches.r * 0.86;
    const yaw = Math.atan2(cx - x, cz - z) + Math.PI; // (its back away from the tree: it faces it)
    const s = bench(B, place(x, base, z, yaw), L.benches.len); B.at(new THREE.Matrix4());
    S.at(place(x, base, z, yaw)).box(-s[0] / 2, 0, -s[1] / 2, s[0] / 2, 0.5, s[1] / 2); S.at(new THREE.Matrix4());
  }
  // ---- the hand pump and trough ----
  {
    const [px, pz] = L.pump, x = cx + px, z = cz + pz;
    col(WALL_KIT.colours.stone, 0.95).box(x - 0.75, base, z - 0.32, x + 0.75, base + 0.55, z + 0.32);
    col([0.24, 0.3, 0.34]).box(x - 0.68, base + 0.3, z - 0.25, x + 0.68, base + 0.53, z + 0.25); // (water)
    col([0.2, 0.22, 0.22]); B.cyl(x + 0.95, z, 0.09, base, base + 1.05, 8); B.cyl(x + 0.95, z, 0.12, base + 1.05, base + 1.15, 8);
    B.tube([V(x + 0.95, base + 0.95, z), V(x + 0.6, base + 0.92, z)], 0.035, 5);
    B.tube([V(x + 0.95, base + 1.12, z), V(x + 1.25, base + 1.35, z)], 0.025, 4);
    col([0.42, 0.26, 0.15]).box(x + 0.85, base, z - 0.1, x + 1.05, base + 0.08, z + 0.1);
    S.box(x - 0.75, 0, z - 0.32, x + 0.75, base + 0.55, z + 0.32); S.cyl(x + 0.95, z, 0.1, 0, base + 1.15, 6);
  }
  // ---- the washing line ----
  {
    const Ln = L.line, a = V(cx + Ln.a[0], base, cz + Ln.a[1]), b = V(cx + Ln.b[0], base, cz + Ln.b[1]);
    for (const p of [a, b]) { col([0.3, 0.32, 0.32]); B.cyl(p.x, p.z, 0.04, base, base + Ln.h + 0.15, 6); B.box(p.x - 0.05, base + Ln.h, p.z - 0.45, p.x + 0.05, base + Ln.h + 0.05, p.z + 0.45); S.cyl(p.x, p.z, 0.05, 0, base + Ln.h, 6); }
    const cloth = [[0.86, 0.86, 0.82], [0.48, 0.62, 0.78], [0.84, 0.46, 0.4], [0.9, 0.82, 0.5], [0.82, 0.84, 0.86]];
    for (const off of [-0.4, 0.4]) {
      const sag = (k) => V(a.x + (b.x - a.x) * k, base + Ln.h + 0.02 - Math.sin(k * Math.PI) * 0.18, a.z + (b.z - a.z) * k + off);
      const pts = []; for (let i = 0; i <= 10; i++) pts.push(sag(i / 10));
      B.colour(0.85, 0.85, 0.8).tube(pts, 0.005, 3);
      for (let k = 0.08; k < 0.9; k += 0.17 + rnd() * 0.08) {
        const w = 0.4 + rnd() * 0.45, h = 0.5 + rnd() * 0.5, c = cloth[Math.floor(rnd() * cloth.length)], p0 = sag(k), p1 = sag(Math.min(0.97, k + w / (b.x - a.x || 1)));
        const sw = (rnd() - 0.5) * 0.12; // (a little swing)
        col(c, 0.92 + rnd() * 0.1);
        const q = [p0, p1, V(p1.x, p1.y - h, p1.z + sw), V(p0.x, p0.y - h, p0.z + sw)];
        B.quad(q[0], q[1], q[2], q[3]); B.quad(q[1], q[0], q[3], q[2]);
      }
    }
  }
  // ---- the sandbag position facing the south gateway ----
  {
    const [sx2, sz2] = L.sandbags, x = cx + sx2, z = cz + sz2;
    const s1 = sandbags(B, place(x, base, z, 0), 2.2, 6, rnd), s2 = sandbags(B, place(x + 1.15, base, z - 0.7, Math.PI / 2), 1.2, 6, rnd);
    B.at(new THREE.Matrix4());
    S.box(x - s1[0] / 2, 0, z - s1[1] / 2, x + s1[0] / 2, base + s1[2], z + s1[1] / 2);
    S.box(x + 1.15 - s2[1] / 2, 0, z - 0.7 - s2[0] / 2, x + 1.15 + s2[1] / 2, base + s2[2], z - 0.7 + s2[0] / 2);
  }
  // ---- pots along the walls ----
  for (const [px, pz] of L.pots) {
    const x = cx + px, z = cz + pz, r = 0.2 + rnd() * 0.08;
    col([0.66, 0.36, 0.24], 0.9 + rnd() * 0.15); B.cyl(x, z, r, base, base + 0.38, 9); B.cyl(x, z, r + 0.03, base + 0.34, base + 0.42, 9, { open: true });
    shrub(B, x, base + 0.38, z, 0.26, rnd);
  }
  // ---- rubble at the foot of the ruin ----
  for (const [x, z, a, b] of rubble) for (let i = 0; i < 7; i++) {
    const f = 0.8 + rnd() * 0.3, px = x + (rnd() - 0.5) * a, pz = z + (rnd() - 0.5) * b, s = 0.06 + rnd() * 0.1;
    B.at(place(px, base, pz, rnd() * 3)); col(i % 3 ? [0.66, 0.36, 0.27] : [0.75, 0.72, 0.66], f).box(-s * 1.6, 0, -s, s * 1.6, s * (0.6 + rnd()), s); B.at(new THREE.Matrix4());
  }
  // ---- the lamp on a gate pier ----
  {
    const sx = L.lamp.includes('e') ? 1 : -1, sz = L.lamp.includes('n') ? -1 : 1;
    const x = cx + sx * (hx - C.arm[0] + WALL_KIT.pier.w / 2), z = cz + sz * (hz - t / 2), y = base + H + WALL_KIT.pier.cap;
    col([0.16, 0.17, 0.17]); B.box(x - 0.1, y, z - 0.1, x + 0.1, y + 0.08, z + 0.1); B.cyl(x, z, 0.03, y + 0.08, y + 0.5, 6);
    B.box(x - 0.16, y + 0.5, z - 0.16, x + 0.16, y + 0.56, z + 0.16); B.box(x - 0.18, y + 0.9, z - 0.18, x + 0.18, y + 0.96, z + 0.18);
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.box(x + a * 0.15 - 0.012, y + 0.56, z + c * 0.15 - 0.012, x + a * 0.15 + 0.012, y + 0.9, z + c * 0.15 + 0.012);
    glow.box(x - 0.12, y + 0.58, z - 0.12, x + 0.12, y + 0.88, z + 0.12);
  }

  const group = new THREE.Group(); group.name = 'town_courtyard';
  const seen = new THREE.Mesh(B.geometry(), M.plain), lit = new THREE.Mesh(glow.geometry(), M.glow);
  seen.name = 'town_courtyard_seen'; lit.name = 'town_courtyard_lamp';
  for (const o of [seen, lit]) { o.userData.ghost = true; o.userData.kit = true; o.castShadow = o === seen; o.receiveShadow = true; group.add(o); }
  const solid = new THREE.Mesh(S.geometry(), M.hidden); solid.visible = false; solid.name = 'town_courtyard_solid';
  group.add(solid);
  for (const p of panels) group.add(p.seen, p.solid);
  return { group, panels, outline: [seen, ...panels.map((p) => p.seen)], loot: [[cx + L.loot[0], cz + L.loot[1], base, 0]] };
}
