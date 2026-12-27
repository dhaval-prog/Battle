// The town's footbridge (BLDG 4's terrace to the middle-left wing's), built in code: a concrete deck on two steel
// plate girders with a pier at mid-span, level with the two terraces (it used to be a stone arch model that
// humped up over its middle, with a watercolour overpass drawn round it).
//  - Deck: a dark anti-slip wearing surface with pale tactile strips at each end, a raised concrete kerb each side
//    with a chamfered fascia and a drip groove; steel expansion plates where it meets each building; scuppers
//    in the kerbs with rust stains down the fascia under them.
//  - Under it: two painted steel I-girders with web stiffeners and bolted splices, cross frames between them,
//    and at mid-span a concrete pier (two round columns on footings and a cross-head under the girders).
//  - Railings on the kerbs: posts, a round handrail, two mid rails and flat-bar balusters; two lamp posts.
// Its ends follow the two faces (they run east-west and the bridge crosses them at a slant), so the deck is a
// parallelogram: along it in the bridge's own direction, cut square to the world's z at each end.
// Solid: the deck (a sheared box), the railings as grilles (shots and the view pass, bodies don't), the pier.
//   buildBridge({ M, a, b, y, w }) -> { group (seen and solid), outline, pier: [[x, z, r], ...] (for the street) }
import * as THREE from 'three';
import { Builder, place, seeded } from '../street/build.js';

export const BRIDGE_KIT = {
  slab: 0.26, kerb: { w: 0.3, h: 0.16 }, fascia: 0.42, drip: 0.03,
  girder: { at: 1.25, d: 0.62, flange: 0.3, tf: 0.028, web: 0.014, stiff: 1.2 },
  pier: { col: 0.32, at: 1.35, head: [0.7, 0.55], foot: [1.1, 0.35] },
  rail: { h: 1.1, post: 1.5, bal: 0.125, inset: 0.15 },
  lamp: { h: 3.2, at: [0.3, 0.72] },
  tactile: 0.6, joint: 0.22,
  colours: {
    surface: [0.43, 0.42, 0.41], tactile: [0.86, 0.78, 0.48], concrete: [0.74, 0.72, 0.67], fascia: [0.7, 0.68, 0.63],
    steel: [0.27, 0.43, 0.43], rail: [0.2, 0.24, 0.24], joint: [0.5, 0.5, 0.5], rust: [0.42, 0.25, 0.15],
  },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildBridge({ M, a: [ax, az], b: [bx, bz], y: Y, w }) {
  const K = BRIDGE_KIT, C = K.colours, hw = w / 2;
  const A = V(ax, 0, az), dir = V(bx - ax, 0, bz - az), L = dir.length(); dir.normalize();
  const side = V(dir.z, 0, -dir.x), k = -side.z / dir.z; // (across, so that across × up = along: a right-handed frame; the shear that keeps the ends on the faces)
  // The deck's frame: local x across (v), y up, z along (t, 0 at the a face): world = A + side x + up y + dir (z + k x)
  const shear = new THREE.Matrix4().set(
    side.x, 0, dir.x, A.x, 0, 1, 0, 0, side.z, 0, dir.z, A.z, 0, 0, 0, 1,
  ).multiply(new THREE.Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, k, 0, 1, 0, 0, 0, 0, 1));
  const W = (v, yy, t) => V(v, yy, t).applyMatrix4(shear); // (a point of the deck in the world)
  const yaw = Math.atan2(dir.x, dir.z); // (a thing's +z along the bridge)
  const upright = (v, yy, t) => { const p = W(v, yy, t); return place(p.x, p.y, p.z, yaw); };

  const B = new Builder(), rnd = seeded(29); // (seen)
  const col = (c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);

  // ---- the deck ----
  B.at(shear);
  const top = Y, kh = K.kerb.h, kw = K.kerb.w;
  col(C.surface).box(-hw + kw, top - 0.04, 0, hw - kw, top, L, { skip: 'ny' });
  col(C.concrete, 0.9).box(-hw, top - K.slab, 0, hw, top - 0.04, L, { skip: 'py' });
  for (const t0 of [K.joint, L - K.joint - K.tactile]) col(C.tactile).box(-hw + kw + 0.1, top, t0, hw - kw - 0.1, top + 0.006, t0 + K.tactile, { skip: 'ny' }); // (tactile strips)
  for (const t0 of [0, L - K.joint]) col(C.joint).box(-hw + kw, top, t0, hw - kw, top + 0.01, t0 + K.joint, { skip: 'ny' }); // (expansion plates)
  // kerbs: chamfered top outside edge, the fascia down past the slab with a drip groove under it
  for (const s of [-1, 1]) {
    const o = s * hw, i = s * (hw - kw);
    const x0 = Math.min(o, i), x1 = Math.max(o, i);
    col(C.concrete).box(x0, top - 0.04, 0, x1, top + kh - 0.04, L, { skip: 'ny' });
    const f0 = s > 0 ? hw : -hw - 0.05, f1 = s > 0 ? hw + 0.05 : -hw;
    col(C.fascia).box(f0, top - K.fascia, 0, f1, top + kh, L, { skip: '' });
    col(C.concrete, 0.55).box(s > 0 ? hw - 0.02 : -hw - 0.03, top - K.fascia - K.drip, 0, s > 0 ? hw + 0.03 : -hw + 0.02, top - K.fascia, L);
  }
  // scuppers and their rust stains down the fascia (a gradient quad just proud of it)
  for (const s of [-1, 1]) for (let t = 1.6; t < L - 1; t += 2.4) {
    col(C.rail).box(s * (hw - kw) - 0.04, top - 0.02, t - 0.08, s * (hw - kw) + 0.04, top + 0.03, t + 0.08);
    const x = s * (hw + 0.051), y0 = top - K.fascia - 0.9 - rnd() * 0.6, y1 = top + 0.02;
    const n = V(s, 0, 0), tl = 0.06 + rnd() * 0.05;
    const v0 = B.count;
    B.colour(...C.fascia.map((c) => c * 0.98)); B.vert(V(x, y0, t - tl), n, [0, 0]); B.vert(V(x, y0, t + tl), n, [1, 0]);
    B.colour(...C.rust); B.vert(V(x, y1, t + tl * 1.6), n, [1, 1]); B.vert(V(x, y1, t - tl * 1.6), n, [0, 1]);
    if (s > 0) B.I.push(v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2); else B.I.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  }
  // ---- the girders, their stiffeners and splices, the cross frames ----
  const G = K.girder, gTop = top - K.slab, gBot = gTop - G.d;
  for (const s of [-1, 1]) {
    const c = s * G.at;
    col(C.steel).box(c - G.flange / 2, gTop - G.tf, 0.1, c + G.flange / 2, gTop, L - 0.1);
    col(C.steel, 0.92).box(c - G.flange / 2, gBot, 0.1, c + G.flange / 2, gBot + G.tf, L - 0.1);
    col(C.steel, 0.85).box(c - G.web / 2, gBot + G.tf, 0.1, c + G.web / 2, gTop - G.tf, L - 0.1);
    for (let t = 0.6; t < L - 0.4; t += G.stiff) col(C.steel, 0.95).box(c - G.flange / 2 + 0.02, gBot + G.tf, t - 0.008, c + G.flange / 2 - 0.02, gTop - G.tf, t + 0.008);
    // a bolted splice plate at mid-span, its bolt heads
    col(C.steel, 1.05).box(c - 0.03, gBot + 0.06, L / 2 - 0.25, c + 0.03, gTop - 0.06, L / 2 + 0.25);
    col(C.rail).box(c - 0.045, gBot + 0.1, L / 2 - 0.2, c + 0.045, gBot + 0.14, L / 2 + 0.2);
    // rust down the bottom flange's ends
    col(C.rust).box(c - G.flange / 2 - 0.002, gBot - 0.002, 0.1, c + G.flange / 2 + 0.002, gBot + 0.008, 0.6);
  }
  for (let t = 1.2; t < L - 0.8; t += 2.4) col(C.steel, 0.8).box(-G.at, gBot + 0.12, t - 0.04, G.at, gBot + 0.2, t + 0.04); // (cross frames)
  // ---- the pier at mid-span (square to the bridge: its own frame) ----
  const P = K.pier, mid = W(0, 0, L / 2), pier = [];
  {
    const m = place(mid.x, 0, mid.z, yaw);
    B.at(m);
    col(C.concrete, 0.95).box(-P.at - 0.45, gBot - P.head[1], -P.head[0] / 2, P.at + 0.45, gBot, P.head[0] / 2); // (cross-head)
    for (const s of [-1, 1]) {
      B.colour(...C.concrete).cyl(s * P.at, 0, P.col, 0.06 + P.foot[1], gBot - P.head[1], 14, { open: true });
      col(C.concrete, 0.85).box(s * P.at - P.foot[0] / 2, 0.04, -P.foot[0] / 2, s * P.at + P.foot[0] / 2, 0.06 + P.foot[1], P.foot[0] / 2);
      // bearings: a steel plate under each girder
      col(C.rail).box(s * G.at - 0.18, gBot - 0.04, -0.18, s * G.at + 0.18, gBot, 0.18);
      const c = new THREE.Vector3(s * P.at, 0, 0).applyMatrix4(m);
      pier.push([c.x, c.z, P.foot[0] * 0.72]);
    }
  }
  // ---- railings: posts square to the world, rails as tubes along the kerb ----
  const R = K.rail, n = Math.max(2, Math.round(L / R.post));
  for (const s of [-1, 1]) {
    const v = s * (hw - R.inset), y0 = top + kh - 0.04;
    for (let i = 0; i <= n; i++) {
      const t = 0.08 + (L - 0.16) * (i / n);
      B.at(upright(v, y0, t)); col(C.rail).box(-0.035, 0, -0.035, 0.035, R.h, 0.035);
      col(C.rail, 0.8).box(-0.07, 0, -0.07, 0.07, 0.012, 0.07); // (base plate)
    }
    B.at(new THREE.Matrix4());
    for (const [hh, r] of [[R.h, 0.03], [R.h * 0.55, 0.016], [0.12, 0.016]]) col(C.rail, hh === R.h ? 1.15 : 1).tube([W(v, y0 + hh, 0.03), W(v, y0 + hh, L - 0.03)], r, 8);
    for (let t = 0.2; t < L - 0.1; t += R.bal) { B.at(upright(v, y0 + 0.12, t)); col(C.rail, 0.9).box(-0.006, 0, -0.02, 0.006, R.h * 0.55 - 0.12, 0.02); B.at(upright(v, y0 + R.h * 0.55, t)); col(C.rail, 0.9).box(-0.006, 0, -0.02, 0.006, R.h * 0.45 - 0.03, 0.02); }
  }
  // ---- two lamp posts on the kerbs, opposite sides ----
  const glow = new Builder();
  K.lamp.at.forEach((u, i) => {
    const s = i ? 1 : -1, v = s * (hw - 0.12), m = upright(v, top + kh - 0.04, L * u);
    B.at(m); col(C.rail, 1.1).cyl(0, 0, 0.055, 0, K.lamp.h, 8);
    col(C.rail).box(-0.1, 0, -0.1, 0.1, 0.3, 0.1);
    col(C.rail, 1.1).box(-s * 0.55, K.lamp.h - 0.05, -0.03, 0.03, K.lamp.h, 0.03);
    col(C.rail, 1.2).box(-s * 0.72, K.lamp.h - 0.12, -0.13, -s * 0.36, K.lamp.h, 0.13);
    glow.at(m).box(-s * 0.7, K.lamp.h - 0.13, -0.11, -s * 0.38, K.lamp.h - 0.115, 0.11);
  });
  const group = new THREE.Group(); group.name = 'town_bridge';
  const seen = new THREE.Mesh(B.geometry(), M.plain); seen.name = 'town_bridge_seen';
  const lit = new THREE.Mesh(glow.geometry(), M.glow); lit.name = 'town_bridge_lamps';
  for (const o of [seen, lit]) { o.castShadow = o === seen; o.receiveShadow = true; o.userData.ghost = true; o.userData.kit = true; group.add(o); }
  // collision: the deck (a sheared box) and the pier solid; the railings a grille (bodies stop, shots and the view pass)
  const solid = new Builder(), rails = new Builder(), pm = place(mid.x, 0, mid.z, yaw);
  for (const s of [-1, 1]) solid.at(pm).box(s * P.at - P.col, 0, -P.col, s * P.at + P.col, gBot - P.head[1], P.col);
  solid.at(pm).box(-P.at - 0.45, gBot - P.head[1], -P.head[0] / 2, P.at + 0.45, gBot, P.head[0] / 2);
  solid.at(shear).box(-hw, top - K.slab - G.d, 0, hw, top, L);
  for (const s of [-1, 1]) { const v = s * (hw - K.rail.inset); rails.at(shear).box(v - 0.06, top, 0, v + 0.06, top + kh + K.rail.h, L); }
  const coll = new THREE.Mesh(solid.geometry(), M.hidden); coll.visible = false; coll.name = 'town_bridge_solid';
  const grille = new THREE.Mesh(rails.geometry(), M.hidden); grille.visible = false; grille.userData.see = true; grille.name = 'town_bridge_rails';
  group.add(coll, grille);
  return { group, outline: [seen], pier };
}
