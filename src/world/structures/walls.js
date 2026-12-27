// Standalone walls from a kit, built in code (the courtyard's: world/structures/courtyard.js; they were four wall
// models). Four kinds, each laid along an "arm" (a straight run of wall) in pieces about 1.5 m long that break one
// by one (world/townBreak.js `wall`), every piece its own mesh:
//  - ashlar: dressed stone blocks in courses of varying height, each block its own shade and a little proud of the
//    dark mortar behind it, a wider plinth course, heavy chamfered capstones; in two rows of pieces (the upper
//    stands on the lower and falls with it).
//  - brick: brick (the atlas texture) between brick piers that stand proud both sides, a concrete-block plinth and a
//    saddleback stone coping.
//  - render: rendered blockwork, patches fallen off down to the brick; a barred window in the middle piece (shots
//    and the view pass the bars); a clay-tile coping.
//  - ruin: brick broken down to a ragged top (each column of it its own height, loose bricks sticking out), a hole
//    knocked through low down; its rubble lies at its foot (courtyard.js).
// The arm's open end (onto a gateway) ends in a square pier with a cap, for every kind but the ruin.
//   buildArm({ M, kind, origin, dir, len, h, seed, gatePier }) -> { panels, rubble: [[x, z, along, across]] }
// origin: the arm's centre line at its closed end (world, on the ground); dir: along it (unit, level).
import * as THREE from 'three';
import { Builder, seeded } from '../street/build.js';
import { ATLAS, atlasUv } from './mats.js';

export const WALL_KIT = {
  piece: 1.5,
  ashlar: { t: 0.5, course: [0.34, 0.46], block: [0.45, 0.95], gap: 0.018, proud: 0.012, plinth: [0.42, 0.06], cap: [0.2, 0.07], row: 1.5 },
  brick: { t: 0.34, pier: [0.5, 0.08], plinth: 0.45, cap: [0.16, 0.06] },
  render: { t: 0.3, window: [0.9, 0.8, 1.35], bars: 5, cap: [0.12, 0.05] },
  ruin: { t: 0.34, top: [1.1, 2.95], col: 0.24 },
  pier: { w: 0.66, cap: 0.14 },
  colours: {
    stone: [0.6, 0.55, 0.47], mortar: [0.34, 0.32, 0.29], brick: [1, 1, 1], render: [1, 1, 1], plinth: [0.82, 0.8, 0.76],
    cap: [0.74, 0.72, 0.68], tile: [0.62, 0.32, 0.22], bars: [0.16, 0.17, 0.17], moss: [0.42, 0.48, 0.3],
  },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildArm({ M, kind, origin, dir, len, h, seed = 1, gatePier = true }) {
  const K = WALL_KIT, C = K.colours, rnd = seeded(seed);
  const up = V(0, 1, 0), z = new THREE.Vector3().crossVectors(dir, up).normalize(); // (x along, y up, z = x × y: a rotation)
  const m = new THREE.Matrix4().makeBasis(dir, up, z).setPosition(origin);
  const n = Math.max(2, Math.round(len / K.piece)), pl = len / n;
  const T = kind === 'ashlar' ? K.ashlar.t : kind === 'brick' ? K.brick.t : kind === 'render' ? K.render.t : K.ruin.t;
  const panels = [], rubble = [];
  const yaw = Math.atan2(-dir.z, dir.x); // (as townBreak reads a piece's foot: its length along this)
  const toWorld = (u, y, v) => V(u, y, v).applyMatrix4(m);
  const finish = (B, solids, u0, u1, y0, y1) => {
    const seen = new THREE.Mesh(B.geometry(), M.textured);
    seen.userData.ghost = true; seen.userData.kit = true; seen.castShadow = seen.receiveShadow = true; seen.name = 'town_wall_piece';
    const solid = new THREE.Group(); solid.name = 'town_wall_solid';
    for (const [S, see] of solids) { const o = new THREE.Mesh(S.geometry(), M.hidden); o.visible = false; if (see) o.userData.see = true; solid.add(o); }
    const c = toWorld((u0 + u1) / 2, 0, 0);
    panels.push({ seen, solid, x: c.x, y: origin.y + y0, z: c.z, len: u1 - u0, h: y1 - y0, thick: T, yaw, file: kind });
  };
  const newB = (cell) => { const B = new Builder(); B.at(m); B.uvFn = atlasUv(cell); return B; };
  const col = (B, c, f = 1) => B.colour(c[0] * f, c[1] * f, c[2] * f);
  const solidBox = (u0, y0, u1, y1, t = T) => { const S = new Builder(); S.at(m).box(u0, y0, -t / 2, u1, y1, t / 2); return S; };
  const pierHere = (i) => gatePier && kind !== 'ruin' && i === n - 1;
  const PW = K.pier.w;

  for (let i = 0; i < n; i++) {
    const u0 = i * pl, u1 = (i + 1) * pl, uw = pierHere(i) ? u1 - PW : u1; // (uw: where the wall stops for the gate pier)
    if (kind === 'ashlar') {
      const A = K.ashlar;
      for (const [y0, y1] of [[0, A.row], [A.row, h]]) {
        const B = newB(ATLAS.plain);
        col(B, C.mortar).box(u0 + 0.001, y0, -T / 2 + A.gap, uw - 0.001, Math.min(y1, h), T / 2 - A.gap);
        let y = y0;
        while (y < y1 - 0.05) {
          const ch = Math.min(y1 - y, A.course[0] + rnd() * (A.course[1] - A.course[0])), first = y < 0.01;
          let u = u0 + (rnd() * 0.3);
          if (u > u0 + 0.01) { blockBox(B, u0, u, y, ch, T, A, C, rnd, first); }
          while (u < uw - 0.01) {
            const bl = Math.min(uw - u, A.block[0] + rnd() * (A.block[1] - A.block[0]));
            blockBox(B, u, u + (uw - u - bl < 0.25 ? uw - u : bl), y, ch, T, A, C, rnd, first);
            u += uw - u - bl < 0.25 ? uw - u : bl;
          }
          y += ch;
        }
        if (y1 >= h - 0.01) { // capstones
          for (let u = u0; u < uw - 0.01; u += 0.6) { const ue = Math.min(uw, u + 0.6); col(B, C.cap, 0.9 + rnd() * 0.15).box(u + 0.005, h, -T / 2 - A.cap[1], ue - 0.005, h + A.cap[0] * 0.6, T / 2 + A.cap[1]); col(B, C.cap, 0.95).box(u + 0.005, h + A.cap[0] * 0.6, -T / 2 + 0.02, ue - 0.005, h + A.cap[0], T / 2 - 0.02); }
        }
        if (pierHere(i)) gatePierAt(B, uw, u1, y0, Math.min(y1, h), y1 >= h - 0.01, T, C, rnd, 'stone');
        const top = y1 >= h - 0.01 ? h + A.cap[0] : y1;
        finish(B, [[solidBox(u0, y0, u1, top, Math.max(T, pierHere(i) ? PW : T)), false]], u0, u1, y0, top);
      }
    } else if (kind === 'brick') {
      const Kb = K.brick, B = newB(ATLAS.brick);
      col(B, C.brick, 0.92 + rnd() * 0.12).box(u0, Kb.plinth, -T / 2, uw, h, T / 2, { skip: '' });
      B.uvFn = atlasUv(ATLAS.block); col(B, C.plinth).box(u0, 0, -T / 2 - 0.03, uw, Kb.plinth, T / 2 + 0.03);
      // the pier at its closed end (the bay's start), proud both sides
      { B.uvFn = atlasUv(ATLAS.brick); const pw = Kb.pier[0] / 2, pp = T / 2 + Kb.pier[1]; col(B, C.brick, 0.95).box(u0, 0, -pp, u0 + pw * 2 * 0.6, h + 0.08, pp); B.uvFn = atlasUv(ATLAS.plain); col(B, C.cap).box(u0 - 0.03, h + 0.08, -pp - 0.04, u0 + pw * 1.2 + 0.03, h + 0.18, pp + 0.04); }
      // saddleback coping: two sloped faces over a flat course
      B.uvFn = atlasUv(ATLAS.plain);
      col(B, C.cap, 0.95).box(u0, h, -T / 2 - Kb.cap[1], uw, h + 0.05, T / 2 + Kb.cap[1]);
      saddle(B, u0, uw, h + 0.05, T / 2 + Kb.cap[1], Kb.cap[0], C.cap);
      if (pierHere(i)) { B.uvFn = atlasUv(ATLAS.brick); gatePierAt(B, uw, u1, 0, h, true, T, C, rnd, 'brick'); }
      finish(B, [[solidBox(u0, 0, u1, h + 0.2, pierHere(i) ? PW : T + 2 * Kb.pier[1]), false]], u0, u1, 0, h + 0.2);
    } else if (kind === 'render') {
      const R = K.render, B = newB(ATLAS.render), mid = i === Math.floor(n / 2) && !pierHere(i);
      const [ww, wh, wy] = R.window, wu0 = (u0 + uw) / 2 - ww / 2, wu1 = wu0 + ww;
      const parts = mid ? [[u0, 0, wu0, h], [wu1, 0, uw, h], [wu0, 0, wu1, wy], [wu0, wy + wh, wu1, h]] : [[u0, 0, uw, h]];
      for (const [a, y0, b, y1] of parts) col(B, C.render, 0.95 + rnd() * 0.08).box(a, y0, -T / 2, b, y1, T / 2);
      const solids = [];
      if (mid) {
        // reveals (plain), a sill, bars
        B.uvFn = atlasUv(ATLAS.plain);
        col(B, C.plinth, 0.9).box(wu0 - 0.06, wy - 0.06, -T / 2 - 0.04, wu1 + 0.06, wy, T / 2 + 0.04);
        for (let k = 1; k <= R.bars; k++) { const u = wu0 + (ww * k) / (R.bars + 1); col(B, C.bars).box(u - 0.012, wy, -0.012, u + 0.012, wy + wh, 0.012); }
        col(B, C.bars).box(wu0, wy + wh * 0.5 - 0.015, -0.015, wu1, wy + wh * 0.5 + 0.015, 0.015);
        // rust from the bars
        col(B, [0.45, 0.28, 0.16]).box(wu0 + 0.1, wy - 0.4, -T / 2 - 0.003, wu0 + 0.16, wy - 0.06, -T / 2 - 0.001);
        for (const [a, y0, b, y1] of parts) solids.push([solidBox(a, y0, b, y1), false]);
        solids.push([solidBox(wu0, wy, wu1, wy + wh), true]);
      } else solids.push([solidBox(u0, 0, uw, h), false]);
      // the coping: clay tiles over a drip course
      B.uvFn = atlasUv(ATLAS.plain);
      col(B, C.plinth, 0.85).box(u0, h, -T / 2 - R.cap[1], uw, h + 0.04, T / 2 + R.cap[1]);
      for (let u = u0; u < uw - 0.01; u += 0.22) { const f = 0.85 + rnd() * 0.3; saddle(B, u, Math.min(uw, u + 0.2), h + 0.04, T / 2 + R.cap[1] + 0.02, R.cap[0], C.tile.map((c) => c * f)); }
      // a damp band at its foot (darker render)
      col(B, [0.62, 0.6, 0.55]).box(u0, 0, -T / 2 - 0.004, uw, 0.35, T / 2 + 0.004, { skip: 'pyny' });
      if (pierHere(i)) { B.uvFn = atlasUv(ATLAS.render); gatePierAt(B, uw, u1, 0, h, true, T, C, rnd, 'render'); solids.push([solidBox(uw, 0, u1, h + 0.2, PW), false]); }
      finish(B, solids, u0, u1, 0, h + 0.2);
    } else { // ruin
      const Rn = K.ruin, B = newB(ATLAS.brick), solids = [];
      const hole = i === 1 ? [u0 + pl * 0.3, u0 + pl * 0.75, 0.35, 1.05] : null;
      for (let u = u0; u < u1 - 0.01; u += Rn.col) {
        const ue = Math.min(u1, u + Rn.col), e = (u - u0) / len + i / n;
        const top = Math.max(Rn.top[0], Math.min(Rn.top[1], Rn.top[1] - Math.abs(Math.sin(e * 5.3 + seed)) * 1.4 - rnd() * 0.5));
        if (hole && ue > hole[0] && u < hole[1]) { col(B, C.brick, 0.9).box(u, 0, -T / 2, ue, hole[2], T / 2); col(B, C.brick, 0.9).box(u, hole[3], -T / 2, ue, top, T / 2); }
        else col(B, C.brick, 0.88 + rnd() * 0.12).box(u, 0, -T / 2, ue, top, T / 2);
        // loose bricks sticking up and out at the broken top
        if (rnd() < 0.6) col(B, [0.75, 0.42, 0.32], 0.9 + rnd() * 0.2).box(u + 0.02, top, -T / 2 + rnd() * 0.1, u + 0.02 + 0.2, top + 0.065, T / 2 - rnd() * 0.1);
      }
      // collision: three columns at their mean heights (the low parts can be climbed)
      const k = 3;
      for (let c = 0; c < k; c++) { const a = u0 + (pl * c) / k, b = u0 + (pl * (c + 1)) / k, e = ((a + b) / 2 - u0) / len + i / n; const top = Math.max(Rn.top[0], Rn.top[1] - Math.abs(Math.sin(e * 5.3 + seed)) * 1.4 - 0.25); solids.push([solidBox(a, 0, b, top), false]); }
      for (let r = 0; r < 4; r++) { const u = u0 + rnd() * pl, s = rnd() < 0.5 ? -1 : 1, p = toWorld(u, 0, s * (T / 2 + 0.3 + rnd() * 0.6)); rubble.push([p.x, p.z, 0.6 + rnd() * 0.5, 0.4 + rnd() * 0.4]); }
      finish(B, solids, u0, u1, 0, Rn.top[1]);
    }
  }
  return { panels, rubble };
}

// one ashlar block: its face a touch proud of the mortar and each its own shade (some mossy, low down)
function blockBox(B, u0, u1, y, ch, T, A, C, rnd, first) {
  const f = 0.86 + rnd() * 0.24, moss = y < 0.5 && rnd() < 0.35;
  const c = moss ? C.stone.map((v, k) => v * 0.7 + C.moss[k] * 0.3) : C.stone;
  B.colour(c[0] * f, c[1] * f * (0.98 + rnd() * 0.04), c[2] * f);
  const g = A.gap / 2, o = first ? A.plinth[1] : 0;
  B.box(u0 + g, y + g, -T / 2 - A.proud - o, u1 - g, y + ch - g, T / 2 + A.proud + o);
}
// a saddleback (two sloping faces meeting in a ridge along u), from u0 to u1, at y, half-width hw, rise r
function saddle(B, u0, u1, y, hw, r, c) {
  B.colour(...c);
  B.quad(V(u0, y, hw), V(u1, y, hw), V(u1, y + r, 0), V(u0, y + r, 0));
  B.quad(V(u1, y, -hw), V(u0, y, -hw), V(u0, y + r, 0), V(u1, y + r, 0));
  B.quad(V(u0, y, -hw), V(u0, y, hw), V(u0, y + r, 0), V(u0, y + r, 0));
  B.quad(V(u1, y, hw), V(u1, y, -hw), V(u1, y + r, 0), V(u1, y + r, 0));
}
// a gate pier at the arm's open end, from u0 to u1, a cap on top
function gatePierAt(B, u0, u1, y0, y1, capIt, T, C, rnd, kind) {
  const K = WALL_KIT.pier, hw = K.w / 2;
  if (kind === 'stone') {
    for (let y = y0; y < y1 - 0.01; y += 0.42) { const f = 0.86 + rnd() * 0.22; B.colour(C.stone[0] * f, C.stone[1] * f, C.stone[2] * f).box(u0 + 0.01, y + 0.01, -hw, u1, Math.min(y1, y + 0.42) - 0.01, hw); }
  } else B.colour(...(kind === 'brick' ? C.brick : C.render)).box(u0, y0, -hw, u1, y1, hw);
  if (!capIt) return;
  B.uvFn = atlasUv(ATLAS.plain);
  B.colour(...C.cap).box(u0 - 0.06, y1, -hw - 0.06, u1 + 0.06, y1 + K.cap * 0.5, hw + 0.06);
  B.colour(...C.cap.map((c) => c * 0.94)).box(u0 - 0.02, y1 + K.cap * 0.5, -hw - 0.02, u1 + 0.02, y1 + K.cap, hw + 0.02);
}
