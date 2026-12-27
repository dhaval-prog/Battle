// The kit buildings' roof terraces, laid out to be fought over (world/town.js calls it for each one, after the
// building): a stair hut over the hatch (high cover, open at the top of the stairs), a block of packaged AC units
// against a parapet (low cover; each unit breaks on its own: world/townBreak.js 'unit'), a water tank on a stand
// you can climb onto, a raised block screen on the parapet facing the open town, a sandbag or crate nest in the
// open, styrofoam boxes of vegetables, vent stacks; pipes run along the parapets' inner face on small supports
// (never across the floor), a washing line kept to one wall above head height, a satellite dish and a rusty railing
// on the parapet. The floor: a painted waterproof coat worn through along where people walk, tar-filled joints,
// puddles by the drains, moss in the corners, leaves against the parapet, shadow under the units. Scuppers and
// downpipes at the corners, drip stains under the coping.
// What hangs on a parapet section (its pipe run, the dish, the railing, the stains, a spout) is drawn with that
// section and falls with it when it breaks.
// Things that move (life: update each frame near the camera): the AC fans turn, the washing sways, the AC drains
// drip, the exhausts breathe out a little haze.
// Building metres from its middle (x east, z south; y up from its foot): `top` the roof, `h` the parapet's top.
//   terraceHut(flight, { hx, hz, T, sx, top, h }) -> { box, walls, roof, exit }
//   buildTerrace({ M, b, x, z, top, h, hx, hz, T, hut, gaps, parapets, props }) -> { group, outline, units, screens, attached, stains, life }
import * as THREE from 'three';
import { Builder, place, seeded } from '../street/build.js';
import { sandbags, styroBox, crates, chair } from './furniture.js';

export const TERRACE_KIT = {
  hut: { h: 2.45, wall: 0.15, porch: 0, roof: 0.14, over: 0.15, lintel: 0.32 },
  exit: 2.6, // m kept clear past the top of the stairs
  gap: 2.6, // m kept clear inside a gap in the parapet (the bridge, the deck)
  cell: 0.25, // the layout's grid (m)
  ac: { w: 1.45, d: 0.95, h: 0.92, skid: 0.1, gapWall: 0.3 }, // one packaged unit; two side by side
  tank: { stand: 1.05, w: 1.7, d: 1.45, r: 0.5, h: 1.3 },
  screen: { len: 3.2, h: 1.05 }, // the raised block screen over the parapet (to h + this)
  pipe: { y: 0.32, out: 0.16, r: 0.045, every: 1.4 }, // its height off the roof, off the parapet, radius, supports
  line: { y: 1.95, posts: 3.4 }, // the washing line's height, its length
  coat: [0.34, 0.41, 0.38], worn: 0.55, // the waterproof coat's colour; how wide a path wears it off (m, each side)
};

// The stair hut over the last flight's hatch: walls along its sides and across its foot, a flat roof over it, open
// where the stairs come up onto the roof (exit: that end, which way it faces, its width). By the building's wall
// (the first column) the hut's side wall is the parapet carried up.
export function terraceHut(f, { hx, hz, T, sx, top, h }) {
  const H = TERRACE_KIT.hut, [x0, z0, x1, z1] = f.hole, dir = f.arrive ? 1 : -1, zt = f.arrive ? z1 : z0, zb = f.arrive ? z0 : z1;
  const ztop = top + H.h, walls = [], wallX = sx > 0 ? x1 : x0, byWall = Math.abs(Math.abs(wallX) - (hx - T)) < 0.02;
  const zFront = zt + dir * H.porch, zBack = zb - dir * H.wall, za = Math.min(zFront, zBack), zc = Math.max(zFront, zBack);
  let xa = x0 - H.wall, xb = x1 + H.wall;
  if (byWall) { if (sx > 0) { xb = hx; walls.push([hx - T, h, za, hx, ztop, zc]); } else { xa = -hx; walls.push([-hx, h, za, -hx + T, ztop, zc]); } }
  if (!byWall || sx < 0) walls.push([x1, top, za, x1 + H.wall, ztop, zc]);
  if (!byWall || sx > 0) walls.push([x0 - H.wall, top, za, x0, ztop, zc]);
  walls.push([xa, top, Math.min(zb, zBack), xb, ztop, Math.max(zb, zBack)]); // (across its foot)
  walls.push([xa, ztop - H.lintel, Math.min(zFront - dir * H.wall, zFront), xb, ztop, Math.max(zFront - dir * H.wall, zFront)]); // (the lintel over the way out)
  const ro = H.over, roof = [xa - ro, ztop, za - ro, xb + ro, ztop + H.roof, zc + ro];
  return { box: [xa, top, za, xb, ztop + H.roof, zc], walls, roof, exit: { z: zFront, dir, x0, x1 } };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildTerrace({ M, b, x: bx, z: bz, top, h, hx, hz, T, hut, gaps = [], parapets = [], blocked = [], props = true }) {
  const K = TERRACE_KIT, rnd = seeded([...b.name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991 + 1);
  const B = new Builder(), S = new Builder(), F = new Builder(), group = new THREE.Group(), outline = [], units = [], screens = [], life = [], puddles = [];
  group.name = 'town_terrace_' + b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  group.position.set(bx, 0.06, bz);
  const ix0 = -hx + T, ix1 = hx - T, iz0 = -hz + T, iz1 = hz - T, Y = top;
  const col = (c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);
  const reset = (...bs) => { for (const q of bs.length ? bs : [B, S]) q.at(new THREE.Matrix4()); };
  // ---- the layout's grid: what's taken (the hut, the way out of it, inside the parapet's gaps, what's placed) ----
  const nx = Math.ceil((ix1 - ix0) / K.cell), nz = Math.ceil((iz1 - iz0) / K.cell), taken = new Uint8Array(nx * nz);
  const cellsOf = (x0, z0, x1, z1, fn) => {
    const a = Math.max(0, Math.floor((x0 - ix0) / K.cell)), c = Math.min(nx - 1, Math.ceil((x1 - ix0) / K.cell) - 1);
    const d = Math.max(0, Math.floor((z0 - iz0) / K.cell)), e = Math.min(nz - 1, Math.ceil((z1 - iz0) / K.cell) - 1);
    for (let i = a; i <= c; i++) for (let j = d; j <= e; j++) if (fn(i + j * nx)) return true;
    return false;
  };
  const take = (x0, z0, x1, z1) => cellsOf(x0, z0, x1, z1, (k) => { taken[k] = 1; });
  const free = (x0, z0, x1, z1) => x0 >= ix0 - 1e-6 && x1 <= ix1 + 1e-6 && z0 >= iz0 - 1e-6 && z1 <= iz1 + 1e-6 && !cellsOf(x0, z0, x1, z1, (k) => taken[k]);
  const paths = []; // (where people walk: the coat wears off along them)
  if (hut) {
    const [a, , c, d, , e] = hut.box; take(a - 0.3, c - 0.3, d + 0.3, e + 0.3);
    const E = hut.exit, z2 = E.z + E.dir * K.exit; take(E.x0 - 0.4, Math.min(E.z, z2), E.x1 + 0.4, Math.max(E.z, z2));
  }
  for (const [a0, c0, a1, c1] of blocked) take(a0 - 0.3, c0 - 0.3, a1 + 0.3, c1 + 0.3); // (planters already there: world/greenery.js)
  take(-0.8, -0.8, 0.8, 0.8); // (the terrace's loot spot, its middle: world/town.js)
  const gapAt = []; // (each gap: its middle on the roof just inside it)
  for (const g of gaps) {
    const ns = g.f === 'n' || g.f === 's', out = g.f === 'n' || g.f === 'w' ? -1 : 1, c = ns ? (out < 0 ? iz0 : iz1) : (out < 0 ? ix0 : ix1);
    if (ns) take(g.u0 - 0.6, Math.min(c, c - out * K.gap), g.u1 + 0.6, Math.max(c, c - out * K.gap)); else take(Math.min(c, c - out * K.gap), g.u0 - 0.6, Math.max(c, c - out * K.gap), g.u1 + 0.6);
    gapAt.push(ns ? [(g.u0 + g.u1) / 2, c - out * 0.6] : [c - out * 0.6, (g.u0 + g.u1) / 2]);
  }
  const start = hut ? [(hut.exit.x0 + hut.exit.x1) / 2, hut.exit.z + hut.exit.dir * 1.2] : [0, 0];
  for (const g of gapAt) paths.push([start, g]);
  // Place something w x d (turned a quarter when yaw is ±π/2) at the first free spot among `spots` ([x, z, yaw]).
  const fit = (w, d, spots, pad = 0.15) => {
    for (const [x, z, yaw = 0] of spots) {
      const q = Math.abs(Math.sin(yaw)) > 0.5, hw = (q ? d : w) / 2, hd = (q ? w : d) / 2;
      if (free(x - hw - pad, z - hd - pad, x + hw + pad, z + hd + pad)) { take(x - hw - pad, z - hd - pad, x + hw + pad, z + hd + pad); return [x, z, yaw, hw, hd]; }
    }
    return null;
  };
  // spots along the parapets' inner face, every `step` m, facing in (yaw: the thing's +z away from the wall)
  const along = (depth, step = 0.5, margin = 0.6) => {
    const out = [];
    for (let u = ix0 + margin; u <= ix1 - margin; u += step) { out.push([u, iz0 + K.ac.gapWall + depth / 2, 0]); out.push([u, iz1 - K.ac.gapWall - depth / 2, Math.PI]); }
    for (let u = iz0 + margin; u <= iz1 - margin; u += step) { out.push([ix0 + K.ac.gapWall + depth / 2, u, Math.PI / 2]); out.push([ix1 - K.ac.gapWall - depth / 2, u, -Math.PI / 2]); }
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  const corners = (w, d) => { const m = K.ac.gapWall; return [[ix0 + m + w / 2, iz0 + m + d / 2], [ix1 - m - w / 2, iz0 + m + d / 2], [ix0 + m + w / 2, iz1 - m - d / 2], [ix1 - m - w / 2, iz1 - m - d / 2]].sort(() => rnd() - 0.5); };
  const world = (lx, ly, lz) => new THREE.Vector3(bx + lx, 0.06 + ly, bz + lz);
  const solidMesh = (builder, name) => { const m = new THREE.Mesh(builder.geometry(), M.hidden); m.visible = false; m.name = name; return m; };
  const seenMesh = (builder, name, shadow = true) => {
    const m = new THREE.Mesh(builder.geometry(), M.plain); m.name = name;
    m.userData.ghost = true; m.userData.kit = true; m.castShadow = shadow; m.receiveShadow = true; return m;
  };

  // ---- the stair hut: rendered block walls, a concrete roof with a lip, a light by the way out ----
  if (hut) {
    const hr = seeded(977); // (its own: the rest of the roof's layout stays as it was)
    for (const w of hut.walls) {
      col([0.84, 0.8, 0.72], 0.94 + rnd() * 0.08); B.box(...w); S.box(...w);
      // (built, not a flat sheet: a darker plinth at its foot, a coping cap on top, render joints and rain streaks
      // on its long faces: it reads as the building's own wall, solid)
      const [x0, y0, z0, x1, y1, z1] = w, lx = x1 - x0, lz = z1 - z0, alongX = lx >= lz, hgt = y1 - y0;
      if (hgt < 1) continue;
      col([0.6, 0.56, 0.5]); B.box(x0 - 0.025, y0, z0 - 0.025, x1 + 0.025, y0 + 0.22, z1 + 0.025);
      col([0.74, 0.71, 0.66]); B.box(x0 - 0.04, y1 - 0.08, z0 - 0.04, x1 + 0.04, y1, z1 + 0.04);
      const L = alongX ? lx : lz, n = Math.max(1, Math.round(L / 1.2));
      for (let k = 1; k < n; k++) { const u = (alongX ? x0 : z0) + (L * k) / n; col([0.7, 0.66, 0.6]); alongX ? B.box(u - 0.012, y0 + 0.22, z0 - 0.006, u + 0.012, y1 - 0.08, z1 + 0.006) : B.box(x0 - 0.006, y0 + 0.22, u - 0.012, x1 + 0.006, y1 - 0.08, u + 0.012); }
      col([0.76, 0.72, 0.66]); B.box(x0 - 0.006, y0 + hgt * 0.55, z0 - 0.006, x1 + 0.006, y0 + hgt * 0.55 + 0.03, z1 + 0.006); // (a band course)
      for (let k = 0; k < n; k++) { const u = (alongX ? x0 : z0) + (L * (k + 0.3 + hr() * 0.4)) / n, wd = 0.12 + hr() * 0.18, top2 = y1 - 0.08, bot = top2 - 0.5 - hr() * 0.9; col([0.72, 0.68, 0.61]); alongX ? B.box(u - wd / 2, bot, z0 - 0.004, u + wd / 2, top2, z1 + 0.004) : B.box(x0 - 0.004, bot, u - wd / 2, x1 + 0.004, top2, u + wd / 2); }
    }
    const r = hut.roof; col([0.62, 0.6, 0.57]); B.box(...r); S.box(r[0], r[1], r[2], r[3], r[4], r[5]);
    col([0.5, 0.48, 0.46]); B.box(r[0] - 0.02, r[4], r[2] - 0.02, r[3] + 0.02, r[4] + 0.05, r[2] + 0.12); B.box(r[0] - 0.02, r[4], r[5] - 0.12, r[3] + 0.02, r[4] + 0.05, r[5] + 0.02);
    const E = hut.exit, lx = (E.x0 + E.x1) / 2, lz = E.z - E.dir * 0.05;
    col([0.25, 0.25, 0.25]); B.box(lx - 0.12, Y + K.hut.h - 0.5, lz - 0.05, lx + 0.12, Y + K.hut.h - 0.36, lz + 0.05);
    col([1, 0.92, 0.7]); B.box(lx - 0.09, Y + K.hut.h - 0.55, lz - 0.04, lx + 0.09, Y + K.hut.h - 0.5, lz + 0.04);
  }

  // ---- packaged AC units: two side by side on steel skids against a parapet, fans on top (each its own piece) ----
  const A = K.ac;
  let acSpot = props ? fit(A.w * 2 + 0.1, A.d, [...corners(A.w * 2 + 0.1, A.d).map(([x, z]) => [x, z, z < 0 ? 0 : Math.PI]), ...along(A.d, 0.75)]) : null;
  if (acSpot) {
    const [cx, cz, yaw] = acSpot;
    for (const s of [-1, 1]) {
      const ub = new Builder(), us = new Builder(), m = place(cx + Math.cos(yaw) * s * (A.w / 2 + 0.05), Y, cz - Math.sin(yaw) * s * (A.w / 2 + 0.05), yaw);
      ub.at(m); us.at(m);
      ub.colour(0.42, 0.43, 0.44).box(-A.w / 2, 0, -A.d / 2, A.w / 2, A.skid, A.d / 2);
      ub.colour(0.86, 0.87, 0.86).box(-A.w / 2 + 0.03, A.skid, -A.d / 2 + 0.03, A.w / 2 - 0.03, A.h, A.d / 2 - 0.03);
      ub.colour(0.7, 0.72, 0.72); for (let k = 0; k < 7; k++) ub.box(-A.w / 2 + 0.12, A.skid + 0.12 + k * 0.09, A.d / 2 - 0.035, A.w / 2 - 0.55, A.skid + 0.15 + k * 0.09, A.d / 2 - 0.01); // (the louvres)
      ub.colour(0.3, 0.32, 0.34).box(A.w / 2 - 0.45, A.skid + 0.2, A.d / 2 - 0.035, A.w / 2 - 0.12, A.skid + 0.5, A.d / 2 - 0.01); // (the service panel)
      ub.colour(0.78, 0.5, 0.3); ub.tube([V(A.w / 2 - 0.2, A.skid + 0.1, -A.d / 2 + 0.05), V(A.w / 2 - 0.2, 0.06, -A.d / 2 - 0.12), V(A.w / 2 - 0.2, 0.06, -A.d / 2 - 0.3)], 0.025, 5); // (copper lines into the wall's pipe run)
      ub.colour(0.25, 0.26, 0.28).cyl(0, 0, 0.38, A.h, A.h + 0.02, 14); // (the fan's ring)
      us.box(-A.w / 2, 0, -A.d / 2, A.w / 2, A.h, A.d / 2);
      const seen = seenMesh(ub, `${group.name}_ac_${s < 0 ? 0 : 1}`), solid = solidMesh(us, `${group.name}_ac_${s < 0 ? 0 : 1}_solid`), c = m.elements;
      // the fan: a few blades under a grille, turning (stops when the unit's badly hurt)
      const fb = new Builder(); fb.colour(0.18, 0.18, 0.2); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; fb.at(new THREE.Matrix4().makeRotationY(a)); fb.box(0.02, 0, -0.06, 0.34, 0.012, 0.06); }
      fb.at(new THREE.Matrix4()).colour(0.6, 0.6, 0.6); for (let k = -3; k <= 3; k++) fb.box(-0.37, 0.03, k * 0.1 - 0.006, 0.37, 0.036, k * 0.1 + 0.006);
      const fan = seenMesh(fb, `${group.name}_ac_fan`, false); fan.position.set(c[12], Y + A.h - 0.04, c[14]); seen.add(fan);
      group.add(seen, solid); outline.push(seen);
      const wp = world(c[12], Y, c[14]);
      units.push({ sub: 'ac', seen, solid, pos: wp, foot: [A.w / 2, A.d / 2, yaw], h: A.h, r: A.w / 2, fan, yaw, color: 0xd8dad8, drip: world(c[12] + Math.cos(yaw) * (A.w / 2 - 0.2) + Math.sin(yaw) * (A.d / 2 + 0.02), Y + 0.25, c[14] - Math.sin(yaw) * (A.w / 2 - 0.2) + Math.cos(yaw) * (A.d / 2 + 0.02)) });
      life.push({ kind: 'fan', mesh: fan, speed: 9 + rnd() * 3, unit: units[units.length - 1] });
      life.push({ kind: 'drip', at: units[units.length - 1].drip, floor: 0.06 + Y + 0.01, t: rnd(), unit: units[units.length - 1] });
      F.colour(0.4, 0.41, 0.4); const fm = place(c[12], Y + 0.004, c[14], yaw); F.at(fm).box(-A.w / 2 - 0.12, 0, -A.d / 2 - 0.12, A.w / 2 + 0.12, 0.002, A.d / 2 + 0.12); // (its shadow on the coat)
    }
  }

  // ---- the water tank on its stand (the stand's deck is climbed onto; the tank breaks: world/townBreak.js) ----
  const TK = K.tank, tankSpot = props ? fit(TK.w, TK.d, corners(TK.w, TK.d).map(([x, z]) => [x, z, 0])) : null;
  if (tankSpot) {
    const [cx, cz] = tankSpot, m = place(cx, Y, cz);
    B.at(m); S.at(m);
    col([0.45, 0.46, 0.47]);
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.box(a * (TK.w / 2 - 0.05) - 0.04, 0, c * (TK.d / 2 - 0.05) - 0.04, a * (TK.w / 2 - 0.05) + 0.04, TK.stand, c * (TK.d / 2 - 0.05) + 0.04);
    B.box(-TK.w / 2, TK.stand - 0.08, -TK.d / 2, TK.w / 2, TK.stand, TK.d / 2); // (the deck)
    for (const s of [-1, 1]) B.tube([V(-TK.w / 2 + 0.05, 0.15, s * (TK.d / 2 - 0.05)), V(TK.w / 2 - 0.05, TK.stand - 0.1, s * (TK.d / 2 - 0.05))], 0.02, 4); // (cross braces)
    col([0.5, 0.5, 0.5]); for (let k = 1; k <= 3; k++) B.box(-TK.w / 2 - 0.08, k * 0.26, -0.25, -TK.w / 2 - 0.02, k * 0.26 + 0.03, 0.25); // (rungs up its side)
    S.box(-TK.w / 2, 0, -TK.d / 2, TK.w / 2, TK.stand, TK.d / 2);
    reset();
    const tb = new Builder(), ts = new Builder(), tx = cx + TK.w / 2 - TK.r - 0.08, tm = place(tx, Y + TK.stand, cz);
    tb.at(tm); ts.at(tm);
    tb.colour(0.56, 0.8, 0.94).cyl(0, 0, TK.r, 0, TK.h, 16); tb.colour(0.46, 0.7, 0.86).cyl(0, 0, TK.r * 0.45, TK.h, TK.h + 0.1, 12); // (light blue)
    for (const y of [0.3, 0.65, 1.0]) tb.colour(0.42, 0.65, 0.82).cyl(0, 0, TK.r + 0.012, y, y + 0.05, 16, { open: true });
    tb.colour(0.62, 0.62, 0.6).tube([V(TK.r - 0.05, 0.1, 0), V(TK.r + 0.15, 0.1, 0), V(TK.r + 0.15, -TK.stand + 0.05, 0)], 0.03, 5); // (its feed pipe down)
    ts.cyl(0, 0, TK.r, 0, TK.h + 0.1, 8);
    const seen = seenMesh(tb, `${group.name}_tank`), solid = solidMesh(ts, `${group.name}_tank_solid`);
    group.add(seen, solid); outline.push(seen);
    units.push({ sub: 'tank', seen, solid, pos: world(tx, Y + TK.stand, cz), foot: [TK.r, TK.r, 0], h: TK.h + 0.1, r: TK.r, color: 0x8fcdee });
    F.colour(0.4, 0.41, 0.4).at(place(cx, Y + 0.004, cz)).box(-TK.w / 2 - 0.1, 0, -TK.d / 2 - 0.1, TK.w / 2 + 0.1, 0.002, TK.d / 2 + 0.1);
    paths.push([start, [cx - TK.w / 2 - 0.5, cz]]);
  }

  // ---- the raised screen: concrete block over the parapet facing the open town (the longest unbroken run) ----
  if (props && parapets.length) {
    const sides = parapets.map((p, i) => ({ p, i, len: p.u1 - p.u0 })).filter((q) => q.len > 2.4 && !(hut && overlaps(q.p.box, hut.box, 0.3)));
    const pick = sides.length ? sides[Math.floor(rnd() * sides.length)] : null;
    if (pick) {
      const P = pick.p, [x0, , z0, x1, , z1] = P.box, sb = new Builder(), ss = new Builder(), y0 = h + 0.12, y1 = h + 0.12 + K.screen.h;
      sb.colour(0.66, 0.65, 0.62);
      const ns = P.f === 'n' || P.f === 's', len = ns ? x1 - x0 : z1 - z0, nb = Math.round(len / 0.4);
      for (let r = 0; r < 5; r++) for (let k = 0; k < nb; k++) { // (blocks, every other row set over by half: some holes left open)
        const a = k / nb, c = (k + 1) / nb, ya = y0 + r * (K.screen.h / 5), yb = ya + K.screen.h / 5 - 0.012, open = r % 2 === 1 && k % 3 === 1;
        if (open) continue;
        const f = 0.9 + rnd() * 0.15; sb.colour(0.66 * f, 0.65 * f, 0.62 * f);
        if (ns) sb.box(x0 + a * len + 0.006, ya, z0 + 0.04, x0 + c * len - 0.006, yb, z1 - 0.04); else sb.box(x0 + 0.04, ya, z0 + a * len + 0.006, x1 - 0.04, yb, z0 + c * len - 0.006);
      }
      sb.colour(0.58, 0.57, 0.55).box(x0 - 0.02, y1, z0 - 0.02, x1 + 0.02, y1 + 0.06, z1 + 0.02);
      ss.box(x0 + 0.04, y0, z0 + 0.04, x1 - 0.04, y1 + 0.06, z1 - 0.04);
      const seen = seenMesh(sb, `${group.name}_screen`), solid = solidMesh(ss, `${group.name}_screen_solid`);
      group.add(seen, solid); outline.push(seen);
      const c = world((x0 + x1) / 2, y0, (z0 + z1) / 2);
      screens.push({ seen, solid, on: pick.i, pos: c, foot: [(x1 - x0) / 2, (z1 - z0) / 2, 0], h: y1 + 0.06 - y0, r: len / 2 });
    }
  }

  // ---- cover in the open: sandbags (U-shaped) or a stack of crates ----
  if (props) {
    const mid = [];
    for (let i = 0; i < 40; i++) mid.push([(rnd() - 0.5) * (ix1 - ix0) * 0.6, (rnd() - 0.5) * (iz1 - iz0) * 0.6, Math.floor(rnd() * 4) * Math.PI / 2]);
    const spot = fit(2.4, 1.6, mid, 0.5);
    if (spot) {
      const [cx, cz, yaw] = spot, m = place(cx, Y, cz, yaw);
      if (rnd() < 0.6) {
        const s = sandbags(B, m, 2.2, 5, rnd);
        for (const d of [-1, 1]) sandbags(B, m.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(d * 1.0, 0, 0.55)), 1.0, 4, rnd);
        S.at(m).box(-1.1, 0, -s[1] / 2, 1.1, s[2], s[1] / 2); for (const d of [-1, 1]) S.box(d * 1.0 - 0.16, 0, 0.05, d * 1.0 + 0.16, 0.58, 1.05);
      } else { const s = crates(B, m, rnd, 4); S.at(m).box(-s[0] / 2, 0, -s[1] / 2, s[0] / 2, s[2], s[1] / 2); }
      reset();
      paths.push([start, [cx, cz]]);
    }
  }

  // ---- along a parapet: styrofoam vegetable boxes; a plastic chair by them; vent stacks and exhausts ----
  if (props) {
    const first = fit(0.6, 0.4, along(0.4, 0.5, 1.0), 0.05);
    if (first) {
      const [x, z, yaw] = first, ux = Math.cos(yaw), uz = -Math.sin(yaw);
      for (let k = 0; k < 4; k++) {
        const px = x + ux * k * 0.66, pz = z + uz * k * 0.66;
        if (k && !free(px - 0.32, pz - 0.32, px + 0.32, pz + 0.32)) break;
        if (k) take(px - 0.32, pz - 0.32, px + 0.32, pz + 0.32);
        styroBox(B, place(px, Y, pz, yaw + (rnd() - 0.5) * 0.12), rnd); S.at(place(px, Y, pz, yaw)).box(-0.3, 0, -0.2, 0.3, 0.3, 0.2); reset();
      }
      const ch = fit(0.5, 0.5, [[x + Math.sin(yaw) * 0.9, z + Math.cos(yaw) * 0.9, yaw + Math.PI + 0.4]], 0.05);
      if (ch) { chair(B, place(ch[0], Y, ch[1], ch[2]), [0.2, 0.42, 0.7]); reset(); }
    }
    for (let k = 0; k < 3; k++) {
      const v = fit(0.3, 0.3, along(0.3, 0.7, 0.8), 0.1);
      if (!v) break;
      const [x, z] = v, hh = 0.9 + rnd() * 0.9;
      col([0.62, 0.62, 0.6]); B.cyl(x, z, 0.07, Y, Y + hh, 10); B.cyl(x, z, 0.12, Y + hh, Y + hh + 0.05, 10); B.cyl(x, z, 0.05, Y + hh + 0.05, Y + hh + 0.16, 8); B.cyl(x, z, 0.14, Y + hh + 0.16, Y + hh + 0.2, 10);
      S.cyl(x, z, 0.08, Y, Y + hh + 0.2, 6);
      if (k === 0) life.push({ kind: 'vent', at: world(x, Y + hh + 0.25, z), t: rnd() * 2 });
    }
  }

  // ---- the washing line: two T posts near one wall, the line above head height, clothes that sway ----
  if (props) {
    const spot = fit(K.line.posts, 0.5, along(0.5, 0.5, 0.8), 0.1);
    if (spot) {
      const [x, z, yaw] = spot, m = place(x, Y, z, yaw), L2 = K.line.posts / 2;
      B.at(m); col([0.55, 0.56, 0.56]);
      for (const s of [-1, 1]) { B.box(s * L2 - 0.03, 0, -0.03, s * L2 + 0.03, K.line.y + 0.1, 0.03); B.box(s * L2 - 0.03, K.line.y, -0.25, s * L2 + 0.03, K.line.y + 0.05, 0.25); B.box(s * L2 - 0.12, 0, -0.12, s * L2 + 0.12, 0.04, 0.12); }
      col([0.9, 0.9, 0.88]); for (const d of [-0.2, 0.2]) B.tube([V(-L2, K.line.y + 0.02, d), V(0, K.line.y - 0.06, d), V(L2, K.line.y + 0.02, d)], 0.006, 3);
      S.at(m); for (const s of [-1, 1]) S.box(s * L2 - 0.04, 0, -0.04, s * L2 + 0.04, K.line.y, 0.04);
      reset();
      const cloth = [[0.93, 0.93, 0.9], [0.32, 0.4, 0.62], [0.88, 0.62, 0.68], [0.55, 0.72, 0.55], [0.86, 0.76, 0.42]];
      for (const d of [-0.2, 0.2]) {
        const cb = new Builder();
        for (let i = 0; i < 5; i++) {
          const u = -L2 + 0.35 + i * (K.line.posts - 0.7) / 5 + rnd() * 0.1, w = 0.28 + rnd() * 0.14, hh = 0.32 + rnd() * 0.25, c = cloth[(i + (d > 0 ? 2 : 0)) % cloth.length];
          cb.colour(...c); cb.quad(V(u, -hh, 0), V(u + w, -hh, 0), V(u + w, 0, 0), V(u, 0, 0)); cb.quad(V(u + w, -hh, 0), V(u, -hh, 0), V(u, 0, 0), V(u + w, 0, 0));
          cb.colour(0.7, 0.6, 0.35).box(u + 0.03, -0.03, -0.012, u + 0.05, 0.02, 0.012); cb.box(u + w - 0.05, -0.03, -0.012, u + w - 0.03, 0.02, 0.012); // (pegs)
        }
        const cm = seenMesh(cb, `${group.name}_washing`, false), mm = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, K.line.y - 0.03, d));
        cm.position.setFromMatrixPosition(mm); cm.quaternion.setFromRotationMatrix(mm); cm.material = clothMat(M);
        group.add(cm);
        life.push({ kind: 'cloth', mesh: cm, q0: cm.quaternion.clone(), axis: V(Math.cos(yaw), 0, -Math.sin(yaw)), t: rnd() * 6 });
      }
    }
  }

  // ---- on each parapet section: the pipe run along its inner face, a railing on one stretch, the dish, drip stains
  // under the coping (outside), a scupper and its spout at the corners. Drawn with its section: falls with it ----
  const attached = parapets.map(() => null), runFace = props && parapets.length ? parapets[Math.floor(rnd() * parapets.length)].f : null;
  const railFace = props && parapets.length ? parapets[Math.floor(rnd() * parapets.length)].f : null;
  let dishDone = !props;
  const SB = new Builder(), stainAt = parapets.map(() => null); // (the stains and spouts: one mesh, each section's part hidden when it breaks)
  for (const [i, P] of parapets.entries()) {
    const ab = new Builder(), [x0, , z0, x1, , z1] = P.box, ns = P.f === 'n' || P.f === 's', out = P.f === 'n' || P.f === 'w' ? -1 : 1;
    const inner = ns ? (out < 0 ? z1 : z0) : (out < 0 ? x1 : x0), outer = ns ? (out < 0 ? z0 : z1) : (out < 0 ? x0 : x1);
    const a0 = ns ? x0 : z0, a1 = ns ? x1 : z1;
    const at = (u, y, d) => (ns ? V(u, y, d) : V(d, y, u)); // (u along it, d across: a z on n/s, an x on e/w)
    const face = (pa, pb, pc, pd) => ((ns ? out > 0 : out < 0) ? SB.quad(pd, pc, pb, pa) : SB.quad(pa, pb, pc, pd)); // (facing out)
    const mark = SB.mark();
    const nearHut = hut && overlaps(P.box, hut.box, 0.6);
    // the pipe run (two pipes, a lagged one and a bare one) on supports
    if (P.f === runFace && !nearHut) {
      const d1 = inner - out * K.pipe.out, d2 = inner - out * (K.pipe.out + 0.11);
      ab.colour(0.55, 0.57, 0.6).tube([at(a0, Y + K.pipe.y, d1), at(a1, Y + K.pipe.y, d1)], K.pipe.r, 8);
      ab.colour(0.78, 0.76, 0.7).tube([at(a0, Y + K.pipe.y - 0.02, d2), at(a1, Y + K.pipe.y - 0.02, d2)], K.pipe.r * 0.7, 6);
      ab.colour(0.4, 0.4, 0.42);
      for (let u = a0 + 0.3; u < a1; u += K.pipe.every) { const p = at(u, Y, d1), q = at(u + 0.05, Y + K.pipe.y + 0.05, d2); ab.box(Math.min(p.x, q.x) - 0.03, Y + 0.01, Math.min(p.z, q.z) - 0.03, Math.max(p.x, q.x) + 0.03, Y + K.pipe.y + 0.06, Math.max(p.z, q.z) + 0.03); }
    }
    // a rusty railing over the coping
    if (P.f === railFace && !nearHut) {
      const yc = h + 0.12, d = (inner + outer) / 2;
      ab.colour(0.48, 0.3, 0.2);
      ab.tube([at(a0 + 0.05, yc + 0.55, d), at(a1 - 0.05, yc + 0.55, d)], 0.022, 5); ab.tube([at(a0 + 0.05, yc + 0.28, d), at(a1 - 0.05, yc + 0.28, d)], 0.012, 4);
      for (let u = a0 + 0.1; u < a1 - 0.05; u += 0.8) { const p = at(u, yc, d); ab.colour(0.42 + rnd() * 0.1, 0.26, 0.17).box(p.x - 0.02, yc, p.z - 0.02, p.x + 0.02, yc + 0.57, p.z + 0.02); }
    }
    // the dish on its bracket, facing out
    if (!dishDone && !nearHut && a1 - a0 > 2) {
      dishDone = true;
      const u = (a0 + a1) / 2, p = at(u, h + 0.12, (inner + outer) / 2), m = new THREE.Matrix4().makeRotationY(ns ? (out < 0 ? Math.PI : 0) : (out < 0 ? -Math.PI / 2 : Math.PI / 2)).setPosition(p);
      ab.at(m).colour(0.6, 0.6, 0.6).box(-0.03, 0, -0.03, 0.03, 0.42, 0.03);
      ab.at(m.clone().multiply(new THREE.Matrix4().makeRotationX(0.6).setPosition(0, 0.48, 0.06))).colour(0.88, 0.88, 0.86).cyl(0, 0, 0.36, 0, 0.04, 14);
      ab.colour(0.3, 0.3, 0.3).box(-0.012, 0.04, -0.012, 0.012, 0.38, 0.012);
      ab.at(new THREE.Matrix4());
    }
    // drip stains down the outside under the coping, now and then
    for (let u = a0 + 0.3; u < a1 - 0.3; u += 0.9 + rnd() * 1.4) {
      const w = 0.1 + rnd() * 0.22, l = 0.4 + rnd() * 0.9, d = outer + out * 0.004;
      SB.colour(0.36, 0.33, 0.3, 1);
      const pa = at(u, h - 0.02, d), pb = at(u + w, h - 0.02, d), pc = at(u + w * 0.6, h - l, d), pd = at(u + w * 0.3, h - l * 0.8, d);
      face(pa, pb, pc, pd);
    }
    // a scupper through the parapet's foot near the section's end at a corner, a spout and the stain under it
    const atCorner = Math.abs(a0 - (ns ? -hx : -hz + T)) < 0.05 || Math.abs(a1 - (ns ? hx : hz - T)) < 0.05;
    if (atCorner && rnd() < 0.7) {
      const u = Math.abs(a0 - (ns ? -hx : -hz + T)) < 0.05 ? a0 + 0.6 : a1 - 0.6, d0 = outer, d1 = outer + out * 0.35;
      SB.colour(0.15, 0.15, 0.16); { const p = at(u - 0.12, Y + 0.02, inner - out * 0.004), q = at(u + 0.12, Y + 0.14, inner - out * 0.004); SB.box(Math.min(p.x, q.x), Y + 0.02, Math.min(p.z, q.z), Math.max(p.x, q.x) + (ns ? 0 : 0.004), Y + 0.14, Math.max(p.z, q.z) + (ns ? 0.004 : 0)); }
      SB.colour(0.5, 0.52, 0.5); { const p = at(u - 0.09, Y + 0.04, Math.min(d0, d1)), q = at(u + 0.09, Y + 0.12, Math.max(d0, d1)); SB.box(Math.min(p.x, q.x), Y + 0.04, Math.min(p.z, q.z), Math.max(p.x, q.x), Y + 0.12, Math.max(p.z, q.z)); }
      SB.colour(0.3, 0.29, 0.27); { const pa = at(u - 0.15, Y, outer + out * 0.005), pb = at(u + 0.15, Y, outer + out * 0.005), pc = at(u + 0.08, Y - 1.6, outer + out * 0.005), pd = at(u - 0.08, Y - 1.6, outer + out * 0.005); face(pa, pb, pc, pd); }
      const pz = at(u, 0, inner - out * 0.6); puddles.push([pz.x, pz.z, 0.5 + rnd() * 0.4, 0.3 + rnd() * 0.25, rnd() * 3]);
    }
    if (ab.count) { const m = seenMesh(ab, `${group.name}_parapet_${i}_on`); group.add(m); attached[i] = m; }
    if (SB.count > mark.v) stainAt[i] = SB.range(mark);
  }
  const stains = stainAt.map(() => null);
  if (SB.count) { const m = seenMesh(SB, `${group.name}_stains`, false); group.add(m); stainAt.forEach((r, i) => { if (r) stains[i] = { geo: m.geometry, range: r }; }); }

  // ---- the floor: the coat (worn off along the paths), the joints, moss in the corners, leaves at the foot of
  // the parapet; puddles (their own glossy material) ----
  const segD = (px, pz, [[ax, az], [cx, cz]]) => { const dx = cx - ax, dz = cz - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)); return Math.hypot(px - ax - t * dx, pz - az - t * dz); };
  const step = 0.5;
  for (let x = ix0; x < ix1 - 1e-6; x += step) for (let z = iz0; z < iz1 - 1e-6; z += step) {
    const cx = x + step / 2, cz = z + step / 2, d = paths.reduce((m, p) => Math.min(m, segD(cx, cz, p)), 9);
    if (hut && cx > hut.box[0] && cx < hut.box[3] && cz > hut.box[2] && cz < hut.box[5]) continue;
    const wear = d < K.worn ? 0 : d < K.worn + 0.6 ? (d - K.worn) / 0.6 : 1;
    if (wear < 0.35 && rnd() > wear) continue; // (worn through to the slab)
    const f = 0.92 + rnd() * 0.12, c = K.coat;
    F.at(new THREE.Matrix4()).colour(c[0] * f, c[1] * f, c[2] * f);
    const x1 = Math.min(x + step, ix1), z1 = Math.min(z + step, iz1);
    F.quad(V(x, Y + 0.003, z1), V(x1, Y + 0.003, z1), V(x1, Y + 0.003, z), V(x, Y + 0.003, z), V(0, 1, 0));
  }
  F.colour(0.16, 0.16, 0.17);
  for (let x = ix0 + 3; x < ix1 - 0.5; x += 3) F.quad(V(x - 0.025, Y + 0.005, iz1), V(x + 0.025, Y + 0.005, iz1), V(x + 0.025, Y + 0.005, iz0), V(x - 0.025, Y + 0.005, iz0), V(0, 1, 0));
  for (let z = iz0 + 3; z < iz1 - 0.5; z += 3) F.quad(V(ix0, Y + 0.005, z + 0.025), V(ix1, Y + 0.005, z + 0.025), V(ix1, Y + 0.005, z - 0.025), V(ix0, Y + 0.005, z - 0.025), V(0, 1, 0));
  const blob = (x, z, r, c) => { F.colour(...c); const n = 7, a0 = rnd() * 6; for (let k = 0; k < n; k++) { const a = a0 + (k / n) * 6.283, b2 = a0 + ((k + 1) / n) * 6.283, ra = r * (0.6 + rnd() * 0.5), rb = r * (0.6 + rnd() * 0.5); F.quad(V(x, Y + 0.006, z), V(x, Y + 0.006, z), V(x + Math.cos(b2) * rb, Y + 0.006, z + Math.sin(b2) * rb), V(x + Math.cos(a) * ra, Y + 0.006, z + Math.sin(a) * ra), V(0, 1, 0)); } };
  for (const [cx, cz] of [[ix0, iz0], [ix1, iz0], [ix0, iz1], [ix1, iz1]]) for (let k = 0; k < 4; k++) { const px = cx - Math.sign(cx) * (0.15 + rnd() * 0.6), pz = cz - Math.sign(cz) * (0.15 + rnd() * 0.6); if (!(hut && px > hut.box[0] - 0.1 && px < hut.box[3] + 0.1 && pz > hut.box[2] - 0.1 && pz < hut.box[5] + 0.1)) blob(px, pz, 0.18 + rnd() * 0.25, [0.27 + rnd() * 0.08, 0.38 + rnd() * 0.1, 0.18]); }
  for (let k = 0; k < 60; k++) { // (leaves against the parapet)
    const side = Math.floor(rnd() * 4), u = rnd(), px = side < 2 ? ix0 + u * (ix1 - ix0) : side === 2 ? ix0 + rnd() * 0.35 : ix1 - rnd() * 0.35, pz = side < 2 ? (side ? iz1 - rnd() * 0.35 : iz0 + rnd() * 0.35) : iz0 + u * (iz1 - iz0);
    if (hut && px > hut.box[0] - 0.1 && px < hut.box[3] + 0.1 && pz > hut.box[2] - 0.1 && pz < hut.box[5] + 0.1) continue;
    const a = rnd() * 6.28, s = 0.05 + rnd() * 0.05, c = [[0.62, 0.38, 0.16], [0.5, 0.42, 0.2], [0.42, 0.28, 0.14]][k % 3];
    const q = [V(px - Math.cos(a) * s, Y + 0.007, pz - Math.sin(a) * s * 0.5), V(px + Math.sin(a) * s * 0.5, Y + 0.007, pz - Math.cos(a) * s), V(px + Math.cos(a) * s, Y + 0.007, pz + Math.sin(a) * s * 0.5), V(px - Math.sin(a) * s * 0.5, Y + 0.007, pz + Math.cos(a) * s)];
    F.colour(...c).quad(...q, V(0, 1, 0)); F.quad(q[3], q[2], q[1], q[0], V(0, 1, 0));
  }
  if (F.count) { const m = seenMesh(F, `${group.name}_floor`, false); m.castShadow = false; group.add(m); }
  if (puddles.length) {
    const pb = new Builder();
    for (const [x, z, rx, rz, rot] of puddles) {
      if (hut && x > hut.box[0] && x < hut.box[3] && z > hut.box[2] && z < hut.box[5]) continue;
      const n = 12, c = Math.cos(rot), s = Math.sin(rot);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283, b2 = ((k + 1) / n) * 6.283, wa = 0.8 + 0.25 * Math.sin(a * 3 + rot), wb = 0.8 + 0.25 * Math.sin(b2 * 3 + rot);
        const P = (ang, w) => { const ux = Math.cos(ang) * rx * w, uz = Math.sin(ang) * rz * w; return V(x + ux * c - uz * s, Y + 0.009, z + ux * s + uz * c); };
        pb.quad(V(x, Y + 0.009, z), V(x, Y + 0.009, z), P(b2, wb), P(a, wa), V(0, 1, 0));
      }
    }
    if (pb.count) { const m = new THREE.Mesh(pb.geometry(), puddleMat()); m.name = `${group.name}_puddles`; m.userData.ghost = true; m.userData.kit = true; m.renderOrder = 1; group.add(m); }
  }

  if (B.count) { const seen = seenMesh(B, `${group.name}_seen`); group.add(seen); outline.push(seen); }
  if (S.count) group.add(solidMesh(S, `${group.name}_solid`));
  return { group, outline, units, screens, attached, stains, life };

  function overlaps(a, c, pad = 0) { return a[0] < c[3] + pad && a[3] > c[0] - pad && a[2] < c[5] + pad && a[5] > c[2] - pad; }
}
let _puddle = null, _cloth = null;
function clothMat(M) { return (_cloth ??= Object.assign(M.plain.clone(), { side: THREE.DoubleSide })); }
function puddleMat() {
  return (_puddle ??= new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
}

// The terraces' moving parts, all together (world/town.js gathers them; main.js updates them each frame): the fans
// turn, the washing sways, drips fall from the AC drains, the exhausts breathe. Only near the camera.
export function terraceLife(items, { near = 45 } = {}) {
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0xbfd6e6 }), Math.max(1, items.filter((l) => l.kind === 'drip').length));
  drops.name = 'town_terrace_drops'; drops.userData.ghost = true; drops.frustumCulled = false; drops.count = 0;
  const M4 = new THREE.Matrix4(), _q = new THREE.Quaternion();
  let t = 0;
  return {
    drops,
    update(dt, camera, effects) {
      t += dt;
      const p = camera.position;
      let nd = 0;
      for (const l of items) {
        if (l.kind === 'fan') { if (!l.unit.broken && !l.unit.stopped && l.mesh.parent && p.distanceToSquared(l.unit.pos) < near * near) l.mesh.rotation.y += l.speed * dt; continue; }
        if (l.kind === 'cloth') { l.t += dt; const a = Math.sin(l.t * 1.7) * 0.12 + Math.sin(l.t * 0.63) * 0.08; l.mesh.quaternion.copy(l.q0).premultiply(_q.setFromAxisAngle(l.axis, a)); continue; }
        if (l.kind === 'drip') {
          if (l.unit.broken || p.distanceToSquared(l.at) > 30 * 30) continue;
          l.t = (l.t + dt / 1.1) % 1; const y = l.at.y - (l.at.y - l.floor) * l.t * l.t;
          drops.setMatrixAt(nd++, M4.makeTranslation(l.at.x, y, l.at.z)); continue;
        }
        if (l.kind === 'vent' && effects?.smoke) {
          if (p.distanceToSquared(l.at) > near * near) continue;
          l.t -= dt; if (l.t > 0) continue; l.t = 1.6 + Math.random() * 1.4;
          effects.smoke.spawn({ pos: l.at.clone(), vel: new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.5, (Math.random() - 0.5) * 0.1), drag: 0.8, gravity: -0.02, size: 0.12, size1: 0.6, grow: 0.5, life: 2.2, frame0: 4, frame1: 56, color: [0.9, 0.9, 0.9], color1: [1, 1, 1], alpha: 0.12, fadeIn: 0.2, fadeOut: 0.6, wind: 0.6, spin: 0.2 });
        }
      }
      drops.count = nd; if (nd) drops.instanceMatrix.needsUpdate = true;
    },
  };
}
