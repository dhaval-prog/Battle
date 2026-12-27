// The water tower (where the propane tank stood), built in code: a riveted steel tank on four braced legs.
//  - Legs: four steel box columns splaying out to concrete footings with anchor bolts; horizontal struts at three
//    heights and X-bracing of round rods (with turnbuckles) in every bay.
//  - A balcony round the tank's foot: steel grating on brackets with a railing.
//  - Tank: a steel drum in welded courses (a proud band at each seam, rows of rivet heads round them), a conical
//    roof with a hatch, a vent cap and a finial; a painted band with the town's made-up name; rust bleeding down
//    from the seams and the balcony brackets.
//  - Pipes: the riser down the middle with a valve and a flange at the ground, an overflow pipe down one leg.
//  - A ladder up one leg with a safety cage, onto the balcony, and on up the tank to the roof (seen only).
// Its yard (TOWER_LAYOUT): a pump house with a door and a vent beside it (solid: cover), a row of oil drums, a
// pallet of crates and a valve pit with a grate. The yard stays when the tower comes down.
// The tower is one group (it takes damage and collapses as a whole: world/townBreak.js `tower`). Solid: the legs,
// the riser, the balcony's floor and the tank (open between the legs).
//   buildTower({ M, x, z, h }) -> { group, yard, outline, box (THREE.Box3), solidYard }
import * as THREE from 'three';
import { Builder, place, seeded, canvas, canvasTex } from '../street/build.js';
import { drum, crates } from './furniture.js';
import { toonRamp } from '../look.js';

export const TOWER_KIT = {
  foot: 2.25, top: 1.45, // half spread of the legs at the ground and under the balcony (m)
  leg: 0.13, deck: 7.1, tank: { r: 1.85, y0: 7.35, y1: 10.35, courses: 3 }, cone: 1.15,
  struts: [2.4, 4.8], balcony: { r: 2.45, rail: 1.0 },
  colours: { steel: [0.36, 0.44, 0.46], tank: [0.62, 0.66, 0.64], band: [0.78, 0.8, 0.76], concrete: [0.66, 0.64, 0.6], rust: [0.44, 0.26, 0.14], dark: [0.18, 0.2, 0.2], roof: [0.48, 0.5, 0.5] },
  name: '한빛 HANBIT', // (a made-up town name)
};
// Its yard: things round it, from its middle (m; +z south)
export const TOWER_LAYOUT = {
  pumpHouse: { at: [-3.6, 0.6], size: [1.8, 1.5], h: 2.1, yaw: 0 },
  drums: [[2.9, 1.9], [3.5, 1.6], [3.15, 2.45]],
  crates: [2.95, -2.6, 0.2],
  pit: [0.9, 2.9],
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildTower({ M, x: cx, z: cz, h: H }) {
  const K = TOWER_KIT, C = K.colours, rnd = seeded(73), base = 0.06;
  const B = new Builder(), solid = new Builder(), Y = new Builder(), ys = new Builder(); // (tower seen, tower solid; yard seen, yard solid)
  const col = (c, f = 1, b = B) => b.colour(c[0] * f, c[1] * f, c[2] * f);
  const T = K.tank, top = Math.min(H - K.cone - 0.15, T.y1), y0 = T.y0;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const legAt = (sx, sz, y) => { const t = (y - base) / (K.deck - base), s = K.foot + (K.top - K.foot) * t; return V(cx + sx * s, y, cz + sz * s); };

  // ---- footings and legs ----
  for (const [sx, sz] of corners) {
    const f = legAt(sx, sz, base);
    col(C.concrete).box(f.x - 0.42, base - 0.02, f.z - 0.42, f.x + 0.42, base + 0.32, f.z + 0.42);
    col(C.concrete, 0.9).box(f.x - 0.36, base + 0.32, f.z - 0.36, f.x + 0.36, base + 0.36, f.z + 0.36);
    col(C.steel, 0.8).box(f.x - 0.24, base + 0.36, f.z - 0.24, f.x + 0.24, base + 0.39, f.z + 0.24);
    for (const [bx, bz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) col(C.dark).cyl(f.x + bx * 0.17, f.z + bz * 0.17, 0.022, base + 0.39, base + 0.45, 6);
    // the leg: a square tube from footing to balcony (as a tube of 4 sides, turned 45 so its faces read)
    const a = legAt(sx, sz, base + 0.39), b = legAt(sx, sz, K.deck);
    col(C.steel).tube([a, b], K.leg, 4);
    solid.tube([a, b], K.leg + 0.02, 4);
    // rust down its foot
    col(C.rust, 1, B).tube([a, legAt(sx, sz, base + 0.9)], K.leg + 0.004, 4);
  }
  // struts and X-bracing in each face
  const levels = [base + 0.5, ...K.struts, K.deck - 0.25];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    for (const y of levels.slice(1)) col(C.steel, 0.95).tube([legAt(ax, az, y), legAt(bx, bz, y)], 0.07, 4);
    for (let l = 0; l < levels.length - 1; l++) {
      const y1 = levels[l], y2 = levels[l + 1];
      for (const [p, q] of [[legAt(ax, az, y1), legAt(bx, bz, y2)], [legAt(bx, bz, y1), legAt(ax, az, y2)]]) {
        col(C.steel, 0.75).tube([p, q], 0.018, 4);
        const m = p.clone().lerp(q, 0.5); col(C.dark).box(m.x - 0.05, m.y - 0.05, m.z - 0.05, m.x + 0.05, m.y + 0.05, m.z + 0.05); // (turnbuckle)
      }
    }
  }
  // ---- balcony: grating on brackets, a railing ----
  const R = K.balcony, n = 16;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p = (a, r, y) => V(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
    col(C.dark, 1.4);
    B.quad(p(a0, T.r - 0.1, K.deck), p(a1, T.r - 0.1, K.deck), p(a1, R.r, K.deck), p(a0, R.r, K.deck), V(0, 1, 0));
    B.quad(p(a1, T.r - 0.1, K.deck - 0.05), p(a0, T.r - 0.1, K.deck - 0.05), p(a0, R.r, K.deck - 0.05), p(a1, R.r, K.deck - 0.05), V(0, -1, 0));
    // (the edge band, and the rail: posts, top and mid rails)
    col(C.steel); B.quad(p(a1, R.r, K.deck - 0.12), p(a0, R.r, K.deck - 0.12), p(a0, R.r, K.deck + 0.04), p(a1, R.r, K.deck + 0.04));
    const pp = p(a0, R.r - 0.04, K.deck);
    col(C.steel).box(pp.x - 0.025, K.deck, pp.z - 0.025, pp.x + 0.025, K.deck + R.rail, pp.z + 0.025);
    // a bracket under it, rust from it
    const q0 = p(a0, T.r, K.deck - 0.55), q1 = p(a0, R.r - 0.05, K.deck - 0.06);
    col(C.steel, 0.85).tube([q0, q1], 0.03, 4);
    if (i % 3 === 0) { const r0 = p(a0 + 0.03, T.r + 0.002, K.deck + 0.25); col(C.rust).box(r0.x - 0.03, K.deck + 0.05, r0.z - 0.03, r0.x + 0.03, K.deck + 0.9 + rnd() * 0.6, r0.z + 0.03); }
    // solid floor (as a ring of boxes square to each segment: approximated by a quad slab)
    solid.quad(p(a1, T.r - 0.1, K.deck), p(a0, T.r - 0.1, K.deck), p(a0, R.r, K.deck), p(a1, R.r, K.deck), V(0, 1, 0));
    solid.quad(p(a0, T.r - 0.1, K.deck - 0.2), p(a1, T.r - 0.1, K.deck - 0.2), p(a1, R.r, K.deck - 0.2), p(a0, R.r, K.deck - 0.2), V(0, -1, 0));
  }
  const ring = (r, y, rad, c) => { const pts = []; for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; pts.push(V(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); } col(c).tube(pts, rad, 5); };
  ring(R.r - 0.04, K.deck + R.rail, 0.03, C.steel); ring(R.r - 0.04, K.deck + R.rail * 0.5, 0.018, C.steel);
  // ---- the tank ----
  const segs = 28;
  B.colour(...C.tank).cyl(cx, cz, T.r, y0, top, segs, { open: true });
  B.colour(...C.dark).cyl(cx, cz, T.r * 0.98, y0 - 0.25, y0, segs); // (its floor's skirt)
  const courseH = (top - y0) / T.courses;
  for (let c = 0; c <= T.courses; c++) {
    const y = y0 + c * courseH;
    B.colour(...C.tank.map((v) => v * 0.9)).cyl(cx, cz, T.r + 0.025, y - 0.04, y + 0.04, segs, { open: true });
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, x = cx + Math.cos(a) * (T.r + 0.03), z = cz + Math.sin(a) * (T.r + 0.03); col(C.tank, 0.8).box(x - 0.015, y + 0.05, z - 0.015, x + 0.015, y + 0.08, z + 0.015); }
    // rust bleeding down from each seam, here and there
    if (c > 0) for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, w = 0.05 + rnd() * 0.12, len = 0.3 + rnd() * courseH * 0.8, r = T.r + 0.004;
      const v0 = B.count, P = (aa, yy) => V(cx + Math.cos(aa) * r, yy, cz + Math.sin(aa) * r), nrm = V(Math.cos(a), 0, Math.sin(a));
      B.colour(...C.rust); B.vert(P(a - w / r, y - 0.04), nrm, [0, 1]); B.vert(P(a + w / r, y - 0.04), nrm, [1, 1]);
      B.colour(...C.tank.map((v) => v * 0.97)); B.vert(P(a + w * 0.4 / r, y - len), nrm, [1, 0]); B.vert(P(a - w * 0.4 / r, y - len), nrm, [0, 0]);
      B.I.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  }
  // the name band
  const band = new Builder();
  {
    const r = T.r + 0.012, yb = y0 + courseH * 1.25, hb = 0.62, a0 = Math.PI * 0.55, a1 = Math.PI * 1.05, k = 12; // (facing the town: west-south-west)
    for (let i = 0; i < k; i++) {
      const aa = a0 + ((a1 - a0) * i) / k, ab = a0 + ((a1 - a0) * (i + 1)) / k;
      const p = (a, y) => V(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      band.quad(p(ab, yb), p(aa, yb), p(aa, yb + hb), p(ab, yb + hb), V(Math.cos((aa + ab) / 2), 0, Math.sin((aa + ab) / 2)), [[(k - i - 1) / k, 0], [(k - i) / k, 0], [(k - i) / k, 1], [(k - i - 1) / k, 1]]); // (read left to right from outside)
    }
  }
  // the roof: a cone with a lip, a hatch, a vent, a finial
  {
    const apex = V(cx, top + K.cone, cz);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = V(cx + Math.cos(a0) * (T.r + 0.08), top, cz + Math.sin(a0) * (T.r + 0.08)), p1 = V(cx + Math.cos(a1) * (T.r + 0.08), top, cz + Math.sin(a1) * (T.r + 0.08));
      col(C.roof, i % 2 ? 1 : 0.93); B.quad(p1, p0, apex, apex.clone());
    }
    col(C.dark).cyl(cx, cz, T.r + 0.09, top - 0.06, top + 0.02, segs, { open: true });
    col(C.roof, 0.8).cyl(cx, cz, 0.12, top + K.cone - 0.05, top + K.cone + 0.4, 8);
    col(C.roof, 0.7).cyl(cx, cz, 0.28, top + K.cone + 0.4, top + K.cone + 0.5, 10);
    col(C.dark).cyl(cx, cz, 0.02, top + K.cone + 0.5, top + K.cone + 1.0, 4);
    const hx = cx + T.r * 0.55, hz = cz; col(C.roof, 0.75).box(hx - 0.3, top + K.cone * 0.42, hz - 0.3, hx + 0.3, top + K.cone * 0.42 + 0.12, hz + 0.3);
  }
  // ---- pipes ----
  col(C.steel, 0.9).cyl(cx, cz, 0.2, base, y0 - 0.25, 12);
  col(C.dark).cyl(cx, cz, 0.3, base + 0.4, base + 0.48, 12); col(C.dark).cyl(cx, cz, 0.3, base + 1.2, base + 1.28, 12);
  col(C.rust).box(cx + 0.15, base + 0.9, cz - 0.08, cx + 0.42, base + 1.15, cz + 0.08); // (the valve's wheel housing)
  col(C.dark).cyl(cx + 0.5, cz, 0.18, base + 0.98, base + 1.02, 10);
  solid.box(cx - 0.22, 0, cz - 0.22, cx + 0.22, y0, cz + 0.22);
  {
    const [sx, sz] = corners[2], p0 = legAt(sx, sz, base + 0.2), p1 = legAt(sx, sz, K.deck);
    const off = V(-sx * 0.22, 0, -sz * 0.22);
    col(C.steel, 0.7).tube([p0.clone().add(off), p1.clone().add(off), V(cx + sx * (T.r - 0.2), y0 + 0.1, cz + sz * (T.r - 0.2)).add(off.clone().multiplyScalar(0)), V(cx + sx * (T.r * 0.72), top - 0.2, cz + sz * (T.r * 0.72))], 0.06, 6);
  }
  // ---- the ladder up leg 0 with a cage, and on up the tank ----
  {
    const [sx, sz] = corners[0], side = V(sz, 0, -sx).normalize(), out = V(sx, 0, sz).normalize();
    const lad = (y) => legAt(sx, sz, y).add(out.clone().multiplyScalar(0.3));
    for (const s of [-1, 1]) col(C.steel, 1.1).tube([lad(2.3).addScaledVector(side, s * 0.22), lad(K.deck + 1.05).addScaledVector(side, s * 0.22)], 0.02, 4);
    for (let y = 2.4; y < K.deck + 1; y += 0.3) { const a = lad(y).addScaledVector(side, -0.22), b = lad(y).addScaledVector(side, 0.22); col(C.steel, 1.1).tube([a, b], 0.012, 4); }
    for (let y = 3.2; y < K.deck + 1; y += 0.75) {
      const pts = []; for (let i = 0; i <= 10; i++) { const t = (i / 10) * Math.PI; pts.push(lad(y).addScaledVector(side, Math.cos(t) * 0.36).addScaledVector(out, Math.sin(t) * 0.42)); }
      col(C.steel).tube(pts, 0.014, 4);
    }
    for (const s of [-1, 0, 1]) col(C.steel).tube([lad(3.2).addScaledVector(side, s * 0.36).addScaledVector(out, s ? 0.08 : 0.42), lad(K.deck + 1).addScaledVector(side, s * 0.36).addScaledVector(out, s ? 0.08 : 0.42)], 0.012, 4);
    // up the tank to the roof
    const a = Math.atan2(sz, sx), tp = (y, s) => V(cx + Math.cos(a) * (T.r + 0.15), y, cz + Math.sin(a) * (T.r + 0.15)).addScaledVector(V(-Math.sin(a), 0, Math.cos(a)), s * 0.2);
    for (const s of [-1, 1]) col(C.steel, 1.1).tube([tp(K.deck, s), tp(top + 0.4, s)], 0.02, 4);
    for (let y = K.deck + 0.3; y < top + 0.3; y += 0.3) col(C.steel, 1.1).tube([tp(y, -1), tp(y, 1)], 0.012, 4);
  }
  // the tank's collision: a 12-sided drum and its roof as a lower drum
  {
    const k = 12;
    for (let i = 0; i < k; i++) {
      const a0 = (i / k) * Math.PI * 2, a1 = ((i + 1) / k) * Math.PI * 2;
      const p = (a, r, y) => V(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      solid.quad(p(a1, T.r, y0 - 0.25), p(a0, T.r, y0 - 0.25), p(a0, T.r, top), p(a1, T.r, top));
      solid.quad(p(a0, 0, top + K.cone), p(a1, 0, top + K.cone), p(a1, T.r, top), p(a0, T.r, top));
      solid.quad(p(a0, 0, y0 - 0.25), p(a0, T.r, y0 - 0.25), p(a1, T.r, y0 - 0.25), p(a1, 0, y0 - 0.25));
    }
  }

  // ---- the yard ----
  const L = TOWER_LAYOUT;
  {
    const P = L.pumpHouse, [px, pz] = P.at, [w, d] = P.size, m = place(cx + px, base, cz + pz, P.yaw);
    Y.at(m);
    col([0.72, 0.7, 0.64], 1, Y).box(-w / 2, 0, -d / 2, w / 2, P.h, d / 2);
    col([0.5, 0.5, 0.48], 1, Y).box(-w / 2 - 0.1, P.h, -d / 2 - 0.1, w / 2 + 0.1, P.h + 0.12, d / 2 + 0.1);
    col([0.3, 0.42, 0.45], 1, Y).box(-0.42, 0, d / 2, 0.42, 1.95, d / 2 + 0.03); // door
    col([0.2, 0.2, 0.2], 1, Y).box(0.25, 0.95, d / 2 + 0.03, 0.32, 1.02, d / 2 + 0.06);
    col([0.22, 0.24, 0.25], 1, Y).box(w / 2, 1.2, -0.3, w / 2 + 0.03, 1.7, 0.2); // vent
    for (let i = 0; i < 5; i++) col([0.15, 0.15, 0.15], 1, Y).box(w / 2 + 0.03, 1.25 + i * 0.09, -0.28, w / 2 + 0.035, 1.28 + i * 0.09, 0.18);
    col([0.42, 0.25, 0.15], 1, Y).box(-w / 2 + 0.05, 0.02, d / 2 + 0.002, w / 2 - 0.05, 0.25, d / 2 + 0.005); // (rust and dirt at its foot)
    Y.at(new THREE.Matrix4());
    // its pipe across to the riser
    col(C.steel, 0.8, Y).tube([V(cx + px + w / 2, base + 0.4, cz + pz), V(cx - 0.2, base + 0.4, cz + pz * 0.5), V(cx - 0.2, base + 0.4, cz)], 0.06, 6);
    ys.at(m).box(-w / 2, 0, -d / 2, w / 2, P.h + 0.12, d / 2); ys.at(new THREE.Matrix4());
  }
  for (const [dx, dz] of L.drums) {
    const c = rnd() < 0.5 ? [0.2, 0.36, 0.55] : [0.62, 0.22, 0.16];
    drum(Y, place(cx + dx, base, cz + dz, rnd() * 3), c, rnd); Y.at(new THREE.Matrix4());
    ys.cyl(cx + dx, cz + dz, 0.3, 0, 0.94, 8);
  }
  { const [dx, dz, yaw] = L.crates, s = crates(Y, place(cx + dx, base, cz + dz, yaw), rnd, 3); Y.at(new THREE.Matrix4()); ys.at(place(cx + dx, base, cz + dz, yaw)).box(-0.6, 0, -0.5, 0.6, s[2], 0.5); ys.at(new THREE.Matrix4()); }
  { const [dx, dz] = L.pit; col([0.55, 0.53, 0.5], 1, Y).box(cx + dx - 0.55, base, cz + dz - 0.55, cx + dx + 0.55, base + 0.08, cz + dz + 0.55); for (let i = 0; i < 7; i++) col([0.16, 0.17, 0.17], 1, Y).box(cx + dx - 0.42, base + 0.08, cz + dz - 0.42 + i * 0.13, cx + dx + 0.42, base + 0.09, cz + dz - 0.36 + i * 0.13); }

  // ---- meshes ----
  const group = new THREE.Group(); group.name = 'watertower';
  const seen = new THREE.Mesh(B.geometry(), M.plain); seen.name = 'town_tower_seen';
  const name = new THREE.Mesh(band.geometry(), nameMaterial()); name.name = 'town_tower_name';
  for (const o of [seen, name]) { o.userData.ghost = true; o.userData.kit = true; o.castShadow = o === seen; o.receiveShadow = true; group.add(o); }
  const coll = new THREE.Mesh(solid.geometry(), M.hidden); coll.visible = false; coll.name = 'town_tower_solid'; coll.userData.metal = true;
  group.add(coll);
  const yard = new THREE.Group(); yard.name = 'town_tower_yard';
  const ySeen = new THREE.Mesh(Y.geometry(), M.plain); ySeen.userData.ghost = true; ySeen.userData.kit = true; ySeen.castShadow = ySeen.receiveShadow = true; ySeen.name = 'town_tower_yard_seen';
  const yColl = new THREE.Mesh(ys.geometry(), M.hidden); yColl.visible = false; yColl.name = 'town_tower_yard_solid';
  yard.add(ySeen, yColl);
  const s = K.foot + 0.45, box = new THREE.Box3(V(cx - s, 0, cz - s), V(cx + s, H, cz + s));
  return { group, yard, outline: [seen, ySeen], box };
}

// the painted name: white letters on the band's shade, a little weathered
let nameMat = null;
function nameMaterial() {
  if (nameMat) return nameMat;
  const c = canvas(1024, 128), g = c.getContext('2d');
  g.fillStyle = '#5f7f88'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#eef0ea'; g.font = 'bold 84px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(TOWER_KIT.name, 512, 68);
  let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${90 + r() * 40 | 0},${70 + r() * 20 | 0},50,${r() * 0.35})`; g.fillRect(r() * 1024, r() * 128, 2 + r() * 10, 1 + r() * 4); }
  g.fillStyle = 'rgba(110,60,30,0.35)'; for (let i = 0; i < 18; i++) g.fillRect(r() * 1024, 0, 3 + r() * 6, 128 * r());
  nameMat = new THREE.MeshToonMaterial({ map: canvasTex(c), gradientMap: toonRamp() });
  return nameMat;
}
