// The street's furniture and the things left about (world/street/layout.js's pavements; clear of world/street/props.js's
// poles, scooters and crates, and of the doors):
//  - Vending machines by the shop doors, their fronts lit (shot: the front cracks and goes dark, cans spill out and
//    roll; solid, metal).
//  - Plastic tables and stools outside the food shops, bottle crates stacked by the doors, rubbish bags heaped by
//    the poles and corners, big plant pots, bicycles leaning on the walls (the tables, stools, bags, bicycles and
//    cones tip and slide when run into: world/kickables.js).
//  - A bus shelter on the main road (a bench, a lit advert, a timetable; solid), roadworks with cones and a barrier,
//    blue water barrels (shot: a jet of water out of the hole and a puddle spreading under it; solid).
//  - Market stalls down the market lane: a table of goods under a tarp on poles (world/street/fabric.js; the table
//    solid).
//  - A gantry crane over the port yard on its rails, a spreader hanging on its cables (its legs solid).
// What's shot comes back on a new round (reset).
//   buildFurniture(scene, solids, layout, town, { lite, fabric, taken, on }) -> { group, coll, outline, shot(from, dir, t),
//   blast(at, r), update(dt), reset(), glow: [{ pos, col }], zonesUsed }
import * as THREE from 'three';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
import { STREET } from './layout.js';
import { propsMaterial } from './props.js';
import { KICK } from '../kickables.js';
import { streetZones, zoneAt } from './ground.js';

export const FURNITURE = {
  vending: { n: 5, w: 0.95, d: 0.75, h: 1.8, hp: 3, cans: 9 },
  cafe: { n: 4 }, crates: 10, bags: 8, pots: 8, bikes: 4, barrels: 6,
  barrel: { r: 0.29, h: 0.9, leak: 9 }, // m; s a hole runs for
  stalls: 5, cones: 7,
  crane: { h: 13, span: 0, leg: 0.5 },
};

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function hitBox(o, d, c, h, far) {
  let t0 = 0, t1 = far;
  for (const a of ['x', 'y', 'z']) {
    const lo = c[a] - h[a], hi = c[a] + h[a];
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return Infinity; continue; }
    let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a]; if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return Infinity;
  }
  return t0;
}

// The vending machines' fronts: rows of drinks behind glass, a lit panel, a coin slot
let VEND = null;
function vendAtlas() {
  if (VEND) return VEND;
  const c = canvas(256, 512), x = c.getContext('2d'), rnd = seeded(9);
  x.fillStyle = '#e9f2f8'; x.fillRect(0, 0, 256, 512);
  for (let r = 0; r < 5; r++) {
    x.fillStyle = '#c8d6e0'; x.fillRect(10, 30 + r * 64 + 52, 236, 6);
    for (let i = 0; i < 7; i++) { x.fillStyle = ['#e33', '#fb2', '#3a6', '#36c', '#f80', '#fff', '#a3c'][Math.floor(rnd() * 7)]; x.fillRect(16 + i * 33, 30 + r * 64 + 8, 22, 44); x.fillStyle = 'rgba(255,255,255,0.4)'; x.fillRect(18 + i * 33, 30 + r * 64 + 12, 5, 36); x.fillStyle = '#222'; x.fillRect(18 + i * 33, 30 + r * 64 + 60 - 2, 18, 4); }
  }
  x.fillStyle = '#2a6fd0'; x.fillRect(0, 360, 256, 152); x.fillStyle = '#fff'; x.font = '900 34px "Noto Sans CJK KR", "Noto Sans KR", sans-serif'; x.textAlign = 'center'; x.fillText('시원한 음료', 128, 410);
  x.fillStyle = '#111'; x.fillRect(150, 430, 70, 60); x.fillStyle = '#9f9'; x.fillRect(158, 438, 54, 14);
  VEND = canvasTex(c);
  return VEND;
}
let ADV = null;
function adAtlas() {
  if (ADV) return ADV;
  const c = canvas(256, 512), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#7ec8f0'); g.addColorStop(1, '#f0f6ff'); x.fillStyle = g; x.fillRect(0, 0, 256, 512);
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(128, 300, 60, 110, 0, 0, 7); x.fill(); x.fillStyle = '#3a8ad8'; x.fillRect(88, 250, 80, 60);
  x.fillStyle = '#1a3a6a'; x.font = '900 52px "Noto Sans CJK KR", "Noto Sans KR", sans-serif'; x.textAlign = 'center'; x.fillText('하늘 우유', 128, 100); x.font = '700 24px "Noto Sans CJK KR", sans-serif'; x.fillText('아침을 맑게', 128, 140);
  ADV = canvasTex(c);
  return ADV;
}

export function buildFurniture(scene, solids, layout, town, { lite = false, fabric = null, taken = [], on = {} } = {}) {
  const K = FURNITURE, S = STREET, rnd = seeded(401);
  const group = new THREE.Group(); group.name = 'street_furniture';
  const coll = new THREE.Group(); coll.name = 'street_furniture_collision';
  const B = new Builder(), G = new Builder(), mat = propsMaterial(), glow = [], items = [];
  const solid = (x, y, z, w, h, d, yaw = 0, metal = false) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), HIDDEN); b.position.set(x, y + h / 2, z); b.rotation.y = yaw; b.visible = false; if (metal) b.userData.metal = true; coll.add(b); return b; };
  const used = taken.map((f) => [f.x, f.z, f.r ?? Math.max(f.w ?? 0.5, f.d ?? 0.5) / 2]);
  const clear = (x, z, r) => !used.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r);
  const take = (x, z, r) => used.push([x, z, r]);
  const doors = (town.openings ?? []).filter((o) => o.y0 < 0.3).map((o) => { const along = o.face === 'n' || o.face === 's'; return along ? [o.x + (o.u0 + o.u1) / 2, o.z + o.out] : [o.x + o.out, o.z + (o.u0 + o.u1) / 2]; });
  const nearDoor = (x, z, r) => doors.some(([a, b]) => Math.hypot(a - x, b - z) < r);
  const Z = layout.zones ?? (layout.zones = streetZones(layout, town));
  // a kickable piece: its own small mesh (shared material), its foot at its origin
  const kick = (x, y, z, yaw, build, opts) => {
    if (lite) return null;
    const b = new Builder(); build(b);
    const m = new THREE.Mesh(b.geometry(), mat); m.castShadow = true; m.position.set(x, y, z); m.rotation.y = yaw; group.add(m);
    KICK.add(m, opts); return m;
  };
  // a spot on a pavement: off m out from the wall, clear by r; filter(run, x, z) -> ok
  const spot = (r, off, filter = () => true, tries = 60, rr = rnd) => {
    for (let k = 0; k < tries; k++) {
      const run = layout.runs[Math.floor(rr() * layout.runs.length)]; if (!run || run.P < off + r * 0.6) continue;
      const len = Math.hypot(run.bx - run.ax, run.bz - run.az); if (len < 2 * r + 1) continue;
      const t = r + 0.4 + rr() * (len - 2 * r - 0.8), ux = (run.bx - run.ax) / len, uz = (run.bz - run.az) / len;
      const x = run.ax + ux * t - run.nx * (run.P - off), z = run.az + uz * t - run.nz * (run.P - off);
      if (!clear(x, z, r) || nearDoor(x, z, r + 0.7) || layout.inBuilding(x, z, 0.05) || !filter(run, x, z)) continue;
      take(x, z, r);
      return { x, z, y: run.top ?? layout.groundY(x, z), yaw: Math.atan2(run.nx, run.nz), run, ux, uz };
    }
    return null;
  };
  // ---- vending machines: backs to the wall near the shop doors ----
  const vRuns = new Set();
  for (let i = 0; i < K.vending.n; i++) {
    const V0 = K.vending, s = spot(0.7, V0.d / 2 + 0.05, (run, x, z) => !vRuns.has(run) && doors.some(([a, b]) => Math.hypot(a - x, b - z) < 4.5)); if (!s) continue;
    vRuns.add(s.run); // (one to a stretch of pavement)
    const m = place(s.x, s.y, s.z, s.yaw), col = [[0.85, 0.15, 0.15], [0.15, 0.35, 0.75], [0.95, 0.95, 0.92], [0.2, 0.55, 0.3]][i % 4];
    B.at(m).colour(...col).box(-V0.w / 2, 0, -V0.d / 2, V0.w / 2, V0.h, V0.d / 2);
    B.colour(col[0] * 0.5, col[1] * 0.5, col[2] * 0.5).box(-V0.w / 2 + 0.06, 0.12, V0.d / 2, V0.w / 2 - 0.06, 0.36, V0.d / 2 + 0.03); // (the tray the cans come out into)
    B.colour(0.15, 0.15, 0.17).box(-V0.w / 2 - 0.01, V0.h - 0.08, -V0.d / 2 - 0.01, V0.w / 2 + 0.01, V0.h, V0.d / 2 + 0.01);
    const g0 = G.mark();
    G.at(m).colour(1.5, 1.5, 1.5).quad(V(-V0.w / 2 + 0.07, 0.42, V0.d / 2 + 0.006), V(V0.w / 2 - 0.07, 0.42, V0.d / 2 + 0.006), V(V0.w / 2 - 0.07, V0.h - 0.12, V0.d / 2 + 0.006), V(-V0.w / 2 + 0.07, V0.h - 0.12, V0.d / 2 + 0.006), V(0, 0, 1), [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]);
    solid(s.x, s.y, s.z, V0.w, V0.h, V0.d, s.yaw, true);
    const out = V(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    items.push({ kind: 'vending', m: m.clone(), inv: m.clone().invert(), centre: V(0, V0.h / 2, 0), half: V(V0.w / 2, V0.h / 2, V0.d / 2), hp: V0.hp, hp0: V0.hp, faces: G.range(g0), tray: V(s.x, s.y + 0.3, s.z).addScaledVector(out, V0.d / 2 + 0.05), out });
    glow.push({ pos: V(s.x, s.y + 1.1, s.z).addScaledVector(out, 0.6), col: [0.8, 0.9, 1.0] });
  }
  // ---- tables and stools outside the food shops ----
  for (let i = 0; i < K.cafe.n; i++) {
    const s = spot(1.0, 1.0, (run, x, z) => run.P >= 1.6 && doors.some(([a, b]) => Math.hypot(a - x, b - z) < 6)); if (!s) continue;
    const tc = [[0.2, 0.45, 0.8], [0.9, 0.3, 0.2], [0.95, 0.75, 0.2], [0.25, 0.6, 0.35]][i % 4];
    kick(s.x, s.y, s.z, s.yaw + rnd(), (b) => { b.colour(...tc).box(-0.38, 0.68, -0.38, 0.38, 0.72, 0.38); for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(a * 0.32 - 0.02, 0, c * 0.32 - 0.02, a * 0.32 + 0.02, 0.68, c * 0.32 + 0.02); }, { r: 0.4, h: 0.72, mode: 'slide', mass: 1.2 });
    for (let k = 0; k < 3; k++) {
      const a = rnd() * 6.28, x = s.x + Math.cos(a) * 0.62, z = s.z + Math.sin(a) * 0.62;
      if (layout.inBuilding(x, z, 0.1)) continue;
      kick(x, s.y, z, rnd() * 6.28, (b) => { b.colour(tc[0] * 0.9, tc[1] * 0.9, tc[2] * 0.9).cyl(0, 0, 0.16, 0.4, 0.44, 10); for (const [a2, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(a2 * 0.1 - 0.015, 0, c * 0.1 - 0.015, a2 * 0.1 + 0.015, 0.4, c * 0.1 + 0.015); }, { r: 0.18, h: 0.44, mode: rnd() < 0.5 ? 'tip' : 'slide', mass: 0.4 });
    }
  }
  // ---- bottle crates stacked by doors, plant pots ----
  for (let i = 0; i < K.crates; i++) {
    const s = spot(0.35, 0.3); if (!s) continue;
    const n = 1 + Math.floor(rnd() * 4), col = rnd() < 0.6 ? [0.2, 0.5, 0.3] : [0.8, 0.6, 0.15], m = place(s.x, s.y, s.z, s.yaw + (rnd() - 0.5) * 0.4);
    B.at(m);
    for (let k = 0; k < n; k++) { const y = k * 0.27, tw = (rnd() - 0.5) * 0.06; B.colour(...col).box(-0.24 + tw, y, -0.17, 0.24 + tw, y + 0.26, 0.17); B.colour(col[0] * 0.6, col[1] * 0.6, col[2] * 0.6).box(-0.245 + tw, y + 0.17, -0.175, 0.245 + tw, y + 0.21, 0.175); for (let b = 0; b < 6; b++) B.colour(0.25, 0.45, 0.2).cyl(-0.16 + (b % 3) * 0.16 + tw, -0.07 + Math.floor(b / 3) * 0.14, 0.03, y + 0.26, y + 0.36, 5); }
  }
  for (let i = 0; i < K.pots; i++) {
    const s = spot(0.35, 0.35, (run, x, z) => doors.some(([a, b]) => Math.hypot(a - x, b - z) < 3)); if (!s) continue;
    B.at(place(s.x, s.y, s.z, 0)).colour(0.55 + rnd() * 0.2, 0.3, 0.2).cyl(0, 0, 0.28, 0, 0.5, 10).colour(0.3, 0.25, 0.2).cyl(0, 0, 0.25, 0.5, 0.52, 10);
    const leaves = rnd() < 0.5 ? [0.2, 0.5, 0.22] : [0.3, 0.55, 0.25];
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + rnd(), r = 0.1 + rnd() * 0.12; B.colour(...leaves.map((c) => c * (0.8 + rnd() * 0.3))).cyl(Math.cos(a) * r, Math.sin(a) * r, 0.14 + rnd() * 0.06, 0.5, 0.95 + rnd() * 0.5, 6); }
  }
  // ---- rubbish bags heaped by the poles and corners ----
  for (let i = 0; i < K.bags; i++) {
    const s = spot(0.5, 0.45); if (!s) continue;
    for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) {
      const a = rnd() * 6.28, x = s.x + Math.cos(a) * rnd() * 0.35, z = s.z + Math.sin(a) * rnd() * 0.35, w = rnd() < 0.7, sz = 0.22 + rnd() * 0.1;
      const c = w ? [0.12, 0.12, 0.13] : [0.88, 0.88, 0.86];
      const build = (b) => { b.colour(...c); b.cyl(0, 0, sz, 0, sz * 1.5, 7); b.colour(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8).cyl(0, 0, sz * 0.75, sz * 1.5, sz * 1.9, 6).cyl(0, 0, 0.04, sz * 1.9, sz * 2.1, 4); };
      if (k < 2 && !lite) kick(x, s.y, z, rnd() * 6.28, build, { r: sz, h: sz * 2, mode: 'slide', mass: 0.5 });
      else { B.at(place(x, s.y, z, rnd() * 6.28)); build(B); }
    }
  }
  // ---- bicycles leaning on the walls ----
  for (let i = 0; i < K.bikes; i++) {
    const s = spot(0.9, 0.3); if (!s) continue;
    const col = [[0.85, 0.2, 0.2], [0.2, 0.2, 0.22], [0.2, 0.5, 0.8], [0.95, 0.85, 0.75]][i % 4], lean = 0.18;
    kick(s.x, s.y, s.z, s.yaw + Math.PI / 2, (b) => {
      b.at(new THREE.Matrix4().makeRotationZ(lean));
      for (const wx of [-0.5, 0.5]) { const pts = []; for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI * 2; pts.push(V(wx + Math.cos(a) * 0.33, 0.34 + Math.sin(a) * 0.33, 0)); } b.colour(0.1, 0.1, 0.1).tube(pts, 0.02, 4); b.colour(0.6, 0.6, 0.6).box(wx - 0.02, 0.32, -0.02, wx + 0.02, 0.36, 0.02); }
      b.colour(...col).tube([V(-0.5, 0.34, 0), V(-0.05, 0.36, 0), V(0.38, 0.8, 0), V(-0.15, 0.82, 0), V(-0.05, 0.36, 0)], 0.022, 4).tube([V(0.5, 0.34, 0), V(0.38, 0.8, 0), V(0.34, 0.98, 0)], 0.022, 4).tube([V(-0.5, 0.34, 0), V(-0.15, 0.82, 0)], 0.018, 4);
      b.colour(0.12, 0.12, 0.12).box(-0.26, 0.85, -0.06, -0.06, 0.9, 0.06).box(0.32, 0.98, -0.25, 0.36, 1.01, 0.25);
    }, { r: 0.3, h: 1, mode: 'tip', mass: 0.8 });
  }
  // ---- blue water barrels (solid; shot: a jet of water and a puddle) ----
  const leaks = [];
  for (let i = 0; i < K.barrels; i++) {
    const R = K.barrel, s = spot(R.r + 0.1, R.r + 0.08, (run, x, z) => zoneAt(layout, town, x, z) !== 'main'); if (!s) continue;
    const m = place(s.x, s.y, s.z, rnd() * 6.28);
    B.at(m).colour(0.16, 0.38, 0.72).cyl(0, 0, R.r, 0, R.h, 14).colour(0.12, 0.3, 0.6);
    for (const y of [0.28, 0.6]) B.cyl(0, 0, R.r + 0.012, y, y + 0.04, 14, { open: true });
    B.colour(0.85, 0.85, 0.85).cyl(0.12, 0.08, 0.04, R.h, R.h + 0.02, 6);
    solid(s.x, s.y, s.z, R.r * 1.7, R.h, R.r * 1.7);
    items.push({ kind: 'barrel', m: m.clone(), inv: m.clone().invert(), centre: V(0, R.h / 2, 0), half: V(R.r, R.h / 2, R.r), pos: V(s.x, s.y, s.z), y: s.y, holes: 0 });
  }
  // ---- the bus shelter on the main road ----
  {
    const rS = seeded(409), R = Z.mainRoad;
    const s = spot(1.8, 0.75, (run, x, z) => run.P >= 1.4 && zoneAt(layout, town, x + run.nx * (run.P + 1), z + run.nz * (run.P + 1)) === 'main' && layout.lane(x, z, run.nx, run.nz) > S.busy, 120, rS)
      ?? spot(1.8, 0.75, (run) => run.P >= 1.5, 120, rS);
    if (s) {
      // (back to the wall side, open to the road: its local +z towards the road)
      const m = place(s.x, s.y, s.z, s.yaw), W = 3.2, Dd = 1.3, H = 2.4;
      B.at(m).colour(0.32, 0.34, 0.38);
      for (const x of [-W / 2, W / 2]) { B.box(x - 0.05, 0, -Dd / 2, x + 0.05, H, -Dd / 2 + 0.1); B.box(x - 0.04, H - 0.1, -Dd / 2, x + 0.04, H, Dd / 2); }
      B.colour(0.75, 0.82, 0.86).box(-W / 2, 0.3, -Dd / 2 + 0.02, W / 2, H - 0.1, -Dd / 2 + 0.06); // (its back: glass, pale)
      B.colour(0.85, 0.85, 0.85).box(-W / 2 - 0.15, H, -Dd / 2 - 0.1, W / 2 + 0.15, H + 0.08, Dd / 2 + 0.2);
      B.colour(0.55, 0.42, 0.3).box(-W / 2 + 0.3, 0.42, -Dd / 2 + 0.12, W / 2 - 1.0, 0.47, -Dd / 2 + 0.5);
      for (const x of [-W / 2 + 0.4, W / 2 - 1.1]) B.colour(0.3, 0.3, 0.32).box(x - 0.03, 0, -Dd / 2 + 0.25, x + 0.03, 0.42, -Dd / 2 + 0.35);
      B.colour(0.25, 0.25, 0.27).box(W / 2 - 0.8, 0.2, -Dd / 2 + 0.06, W / 2 - 0.05, 2.1, -Dd / 2 + 0.16); // (the advert's case)
      B.colour(0.9, 0.9, 0.88).box(-W / 2 + 0.05, 1.3, -Dd / 2 + 0.06, -W / 2 + 0.55, 1.9, -Dd / 2 + 0.08); // (a timetable)
      const g0 = G.mark();
      G.at(m).colour(1.4, 1.4, 1.4).quad(V(W / 2 - 0.75, 0.3, -Dd / 2 + 0.165), V(W / 2 - 0.1, 0.3, -Dd / 2 + 0.165), V(W / 2 - 0.1, 2.0, -Dd / 2 + 0.165), V(W / 2 - 0.75, 2.0, -Dd / 2 + 0.165), V(0, 0, 1), [[0.5, 0], [1, 0], [1, 1], [0.5, 1]]);
      G.range(g0);
      // a sign on a pole by the kerb: the stop's name
      const sp = V(-W / 2 - 0.4, 0, Dd / 2 + 0.1);
      B.colour(0.4, 0.4, 0.42).box(sp.x - 0.04, 0, sp.z - 0.04, sp.x + 0.04, 2.6, sp.z + 0.04).colour(0.15, 0.4, 0.75).box(sp.x - 0.3, 2.2, sp.z - 0.02, sp.x + 0.3, 2.6, sp.z + 0.02);
      const back = V(0, 0, -Dd / 2 + 0.05).applyMatrix4(m), roof = V(0, 0, 0.05).applyMatrix4(m);
      solid(back.x, s.y + 0.3, back.z, W, H - 0.4, 0.12, s.yaw);
      for (const x of [-W / 2, W / 2]) { const p = V(x, 0, -Dd / 2 + 0.05).applyMatrix4(m); solid(p.x, s.y, p.z, 0.12, H, 0.12, s.yaw, true); }
      solid(roof.x, s.y + H, roof.z, W + 0.3, 0.08, Dd + 0.3, s.yaw);
      glow.push({ pos: V(W / 2 - 0.4, 1.2, 0).applyMatrix4(m), col: [0.85, 0.95, 1] });
    }
  }
  // ---- roadworks: a dug patch, cones round it, a barrier across ----
  {
    const R = Z.mainRoad ?? layout.roads[0];
    if (R) {
      const rW = seeded(419);
      for (let k = 0; k < 30; k++) {
        const u = R.u0 + 3 + rW() * (R.u1 - R.u0 - 6), a = (R.w / 2 - 1.2) * (rW() < 0.5 ? -1 : 1);
        const [x, z] = R.axis === 'x' ? [u, R.mid + a] : [R.mid + a, u];
        if (!layout.free(x, z, 1.6) || !clear(x, z, 1.6)) continue;
        take(x, z, 1.6);
        const yaw = R.axis === 'x' ? 0 : Math.PI / 2, m = place(x, S.pad, z, yaw);
        B.at(m).colour(0.32, 0.28, 0.24).box(-1, 0, -0.6, 1, 0.012, 0.6, { skip: 'ny' }); // (the dug patch: dark earth and gravel)
        for (let i = 0; i < 18; i++) B.colour(0.45, 0.4, 0.35).box(-0.9 + rW() * 1.8 - 0.05, 0.012, -0.5 + rW() * 1.0 - 0.05, -0.9 + rW() * 1.8 + 0.05, 0.04, -0.5 + rW() * 1.0 + 0.05);
        // the barrier: red and white striped boards on feet, across its road side (solid)
        const bz = a > 0 ? -0.85 : 0.85;
        for (let i = 0; i < 8; i++) B.colour(...(i % 2 ? [0.95, 0.95, 0.92] : [0.85, 0.15, 0.12])).box(-1.2 + i * 0.3, 0.55, bz - 0.03, -1.2 + (i + 1) * 0.3, 0.85, bz + 0.03);
        for (const sx of [-1.1, 1.1]) B.colour(0.95, 0.95, 0.92).box(sx - 0.04, 0, bz - 0.3, sx + 0.04, 0.9, bz + 0.3);
        const bw = V(0, 0, bz).applyMatrix4(m); solid(bw.x, S.pad, bw.z, 2.4, 0.9, 0.12, yaw);
        for (let i = 0; i < K.cones; i++) {
          const t = i / K.cones * Math.PI * 2, p = V(Math.cos(t) * 1.4, 0, Math.sin(t) * 0.95).applyMatrix4(m);
          kick(p.x, S.pad, p.z, rW() * 6, (b) => { b.colour(0.95, 0.4, 0.1).box(-0.17, 0, -0.17, 0.17, 0.04, 0.17); b.cyl(0, 0, 0.12, 0.04, 0.25, 8); b.colour(0.95, 0.95, 0.92).cyl(0, 0, 0.095, 0.25, 0.38, 8); b.colour(0.95, 0.4, 0.1).cyl(0, 0, 0.06, 0.38, 0.55, 8); }, { r: 0.15, h: 0.55, mode: 'tip', mass: 0.3 });
        }
        break;
      }
    }
  }
  // ---- market stalls down the market lane: a table of goods under a tarp ----
  if (Z.marketRoad && fabric) {
    const R = Z.marketRoad, rM = seeded(431);
    let n = 0;
    for (let u = R.u0 + 2; u < R.u1 - 2 && n < K.stalls; u += 3.6 + rM() * 1.5) {
      for (const side of [-1, 1]) {
        if (n >= K.stalls) break;
        const [qx, qz] = R.axis === 'x' ? [0, side] : [side, 0], [mx, mz] = R.axis === 'x' ? [u, R.mid] : [R.mid, u];
        const toWall = layout.lane(mx, mz, qx, qz); if (toWall > 9) continue;
        const off = toWall - 0.9, x = mx + qx * off, z = mz + qz * off;
        if (!layout.free(x, z, 0.3) || !clear(x, z, 1.1) || nearDoor(x, z, 1.4)) continue;
        take(x, z, 1.1);
        const yaw = Math.atan2(-qx, -qz), y = layout.groundY(x, z), m = place(x, y, z, yaw), W = 1.8, Dd = 0.9;
        B.at(m).colour(0.6, 0.46, 0.3).box(-W / 2, 0.72, -Dd / 2, W / 2, 0.78, Dd / 2);
        for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.colour(0.35, 0.35, 0.37).box(a * (W / 2 - 0.05) - 0.025, 0, c * (Dd / 2) - 0.025, a * (W / 2 - 0.05) + 0.025, c > 0 ? 2.05 : 2.25, c * (Dd / 2) + 0.025);
        const goods = [[0.9, 0.3, 0.2], [0.95, 0.65, 0.15], [0.35, 0.65, 0.25], [0.85, 0.8, 0.3], [0.55, 0.25, 0.45]];
        for (let i = 0; i < 5; i++) { const gx = -W / 2 + 0.2 + i * 0.36, c = goods[(i + n) % goods.length]; B.colour(0.7, 0.55, 0.35).box(gx - 0.15, 0.78, -0.3, gx + 0.15, 0.88, 0.3); for (let j = 0; j < 6; j++) B.colour(...c.map((q) => q * (0.85 + rM() * 0.3))).cyl(gx - 0.08 + (j % 3) * 0.08, -0.15 + Math.floor(j / 3) * 0.3, 0.045, 0.88, 0.96, 6); }
        B.colour(0.45, 0.35, 0.25).box(-0.3, 0, -Dd / 2 - 0.5, 0.3, 0.35, -Dd / 2 - 0.1); // (a crate behind)
        fabric.sheet(place(...V(0, 2.25, -Dd / 2 - 0.05).applyMatrix4(m).toArray(), yaw), W + 0.3, Dd + 0.4, { drop: 0.2, sag: 0.1, colours: [[0.2, 0.45, 0.8], [0.95, 0.95, 0.92]], stripe: 6, seed: rM(), held: 'all', valance: 0.12 });
        solid(x, y, z, W, 0.9, Dd, yaw);
        items.push({ kind: 'stall', pos: V(x, y + 1, z) });
        n++;
      }
    }
  }
  // ---- the gantry crane over the port yard ----
  if (Z.yard) {
    const [x0, z0, x1, z1] = Z.yard, boxes = town.yard?.boxes ?? [], C = K.crane;
    const alongX = x1 - x0 > z1 - z0, span = alongX ? z1 - z0 + 1 : x1 - x0 + 1, len = alongX ? x1 - x0 : z1 - z0;
    const legFree = (x, z) => layout.free(x, z, 0.8) && !boxes.some((b) => x > b.min.x - 0.8 && x < b.max.x + 0.8 && z > b.min.z - 0.8 && z < b.max.z + 0.8);
    for (let t = 0.3; t < 0.75; t += 0.05) {
      const u = (alongX ? x0 : z0) + len * t, legs = [];
      for (const s of [-1, 1]) for (const e of [-1.6, 1.6]) { const a = (alongX ? (z0 + z1) / 2 : (x0 + x1) / 2) + s * span / 2; legs.push(alongX ? [u + e, a] : [a, u + e]); }
      if (!legs.every(([x, z]) => legFree(x, z))) continue;
      const yaw = alongX ? 0 : Math.PI / 2, cx = alongX ? u : (x0 + x1) / 2, cz = alongX ? (z0 + z1) / 2 : u, m = place(cx, S.pad, cz, yaw), H = C.h;
      B.at(m).colour(0.92, 0.7, 0.12);
      // (local: x along the yard, z across it; legs at z = +-span/2)
      for (const s of [-1, 1]) {
        const zl = s * span / 2;
        for (const e of [-1.6, 1.6]) { B.tube([V(e, 0, zl), V(e * 0.3, H, zl)], C.leg / 2, 6); }
        B.box(-1.8, H - 0.6, zl - 0.35, 1.8, H, zl + 0.35); B.box(-1.8, 0, zl - 0.4, 1.8, 0.5, zl + 0.4);
        B.colour(0.25, 0.25, 0.27).box(-len * 0.45, 0, zl - 0.12, len * 0.45, 0.08, zl + 0.12).colour(0.92, 0.7, 0.12); // (its rail)
        for (const e of [-1.6, 1.6]) { const p = V(e, 0, zl).applyMatrix4(m); solid(p.x, S.pad, p.z, C.leg + 0.2, 4, C.leg + 0.2, yaw, true); }
      }
      // the beam across, the trolley, the cables, the spreader
      B.box(-0.6, H, -span / 2 - 0.6, 0.6, H + 1.1, span / 2 + 0.6);
      B.colour(0.85, 0.85, 0.82).box(-0.9, H + 1.1, -1.2, 0.9, H + 2.2, 1.6); B.colour(0.3, 0.5, 0.75).box(-0.5, H + 1.4, 1.6, 0.5, H + 2.1, 1.62); // (its cab's window)
      const sy = H - 5.5 - rnd() * 2;
      B.colour(0.15, 0.15, 0.15); for (const [a, c] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) B.tube([V(a * 0.6, H, c), V(a * 2, sy + 0.4, c * 2)], 0.02, 3);
      B.colour(0.92, 0.7, 0.12).box(-3, sy, -1.2, 3, sy + 0.4, 1.2).colour(0.2, 0.2, 0.2).box(-3.05, sy - 0.15, -1.25, -2.85, sy, -1.05).box(2.85, sy - 0.15, -1.25, 3.05, sy, -1.05).box(-3.05, sy - 0.15, 1.05, -2.85, sy, 1.25).box(2.85, sy - 0.15, 1.05, 3.05, sy, 1.25);
      glow.push({ pos: V(0, H + 2.4, 0).applyMatrix4(m), col: [1, 0.3, 0.2], blink: true });
      break;
    }
  }

  const out = { group, coll, outline: [], glow, items };
  if (B.count) { const mesh = new THREE.Mesh(B.geometry(), mat); mesh.name = 'street_furniture'; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); out.outline.push(mesh); out.mesh = mesh; }
  if (G.count) {
    // (the lit faces: the vending fronts on the left half of the atlas, the advert on the right)
    const c = canvas(512, 512), x = c.getContext('2d'); x.drawImage(vendAtlas().image, 0, 0); x.drawImage(adAtlas().image, 256, 0);
    out.faces = new THREE.Mesh(G.geometry(), new THREE.MeshBasicMaterial({ map: canvasTex(c), vertexColors: true })); out.faces.name = 'street_lit_faces'; group.add(out.faces);
    out.col0 = out.faces.geometry.attributes.color.array.slice();
  }
  // the cans that spill, the water from the barrels (one instanced mesh each)
  const cans = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 8), new THREE.MeshToonMaterial({ color: 0xffffff }), 60);
  cans.count = 0; cans.name = 'street_cans'; cans.castShadow = true; cans.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cans.frustumCulled = false; group.add(cans);
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 5, 4), new THREE.MeshBasicMaterial({ color: 0xbfd8f0, transparent: true, opacity: 0.75 }), 240);
  drops.count = 0; drops.name = 'street_water'; drops.frustumCulled = false; drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(drops);
  const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a2028, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 12);
  pools.count = 0; pools.name = 'street_barrel_pools'; pools.frustumCulled = false; pools.renderOrder = 2; group.add(pools);
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  if (coll.children.length) { scene.add(coll); coll.updateMatrixWorld(true); solids.add(coll); }

  const loose = [], jets = [], water = [], wet = [], M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3(1, 1, 1), CAN = [0xd83a2a, 0x2a6fd0, 0xf2c21b, 0x3aa055, 0xeeeeee];
  const dim = (it, k) => { const C = out.faces?.geometry.attributes.color; if (!C) return; for (let i = it.faces[0]; i < it.faces[1]; i++) for (let c = 0; c < 3; c++) C.setComponent(i, c, out.col0[i * 4 + c] * k); C.needsUpdate = true; };
  const hit = (it, at, dir, power) => {
    if (it.kind === 'vending') {
      it.hp -= power; on.glass?.(new THREE.Box3().setFromCenterAndSize(at, V(0.3, 0.3, 0.3)), at, dir, 4);
      dim(it, Math.max(0.12, it.hp / it.hp0) * (Math.random() < 0.5 ? 0.6 : 1));
      const n = it.hp <= 0 && !it.spilt ? K.vending.cans : 1 + Math.floor(Math.random() * 2);
      if (it.hp <= 0) it.spilt = true;
      for (let i = 0; i < n && loose.length < 60; i++) {
        const v = it.out.clone().multiplyScalar(1 + Math.random() * 2.2).add(V((Math.random() - 0.5) * 1.6, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 1.6));
        loose.push({ p: it.tray.clone(), v, q: new THREE.Quaternion().random(), w: V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14), col: CAN[Math.floor(Math.random() * CAN.length)], rest: false, y0: it.tray.y - 0.3 });
        cans.setColorAt(loose.length - 1, new THREE.Color(loose[loose.length - 1].col));
      }
      if (cans.instanceColor) cans.instanceColor.needsUpdate = true;
      on.clang?.(it.tray);
    } else if (it.kind === 'barrel') {
      if (it.holes >= 4) return;
      it.holes++; on.metal?.(at, dir);
      const out2 = at.clone().sub(V(it.pos.x, at.y, it.pos.z)).normalize();
      jets.push({ at: at.clone(), out: out2, t: K.barrel.leak * (0.8 + Math.random() * 0.4), y0: it.y, bar: it });
      on.spray?.(at);
    }
  };
  out.shot = (from, dir, t) => {
    let best = null, bt = Math.min(t + 0.05, 300);
    for (const it of items) {
      if (!it.inv) continue;
      _o.copy(from).applyMatrix4(it.inv); _d.copy(dir).transformDirection(it.inv);
      const k = hitBox(_o, _d, it.centre, it.half, bt);
      if (k < bt) { bt = k; best = it; }
    }
    if (!best) return false;
    hit(best, from.clone().addScaledVector(dir, bt), dir, 1);
    return true;
  };
  out.blast = (at, r = 5) => {
    for (const it of items) {
      if (!it.inv) continue;
      const c = it.centre.clone().applyMatrix4(it.m), d = c.distanceTo(at);
      if (d < r) for (let k = 0; k < (it.kind === 'barrel' ? 2 : 1); k++) hit(it, c.clone().add(V((Math.random() - 0.5) * 0.4, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.4)), c.clone().sub(at).normalize(), 3);
    }
  };
  out.update = (dt) => {
    dt = Math.min(dt, 1 / 20);
    // cans: thrown, bouncing, rolling to a stop
    for (const c of loose) {
      if (c.rest) continue;
      c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt);
      const ang = c.w.length(); if (ang > 1e-3) c.q.premultiply(Q.setFromAxisAngle(_o.copy(c.w).normalize(), ang * dt));
      const g = layout.groundY(c.p.x, c.p.z) + 0.033;
      if (c.p.y < g) { c.p.y = g; if (c.v.y < -1) { c.v.y *= -0.3; c.v.x *= 0.7; c.v.z *= 0.7; c.w.multiplyScalar(0.6); } else { c.v.y = 0; c.v.x *= 1 - 2 * dt; c.v.z *= 1 - 2 * dt; if (c.v.lengthSq() < 0.01) { c.rest = true; c.q.setFromEuler(new THREE.Euler(Math.PI / 2, Math.random() * 6, 0)); } } }
    }
    loose.forEach((c, i) => { M4.compose(c.p, c.q, SC); cans.setMatrixAt(i, M4); });
    cans.count = loose.length; if (loose.length) cans.instanceMatrix.needsUpdate = true;
    // water: each hole a jet, weaker as the barrel empties; drops arcing down; a pool spreading under it
    for (const j of jets) {
      if (j.t <= 0) continue;
      j.t -= dt; const k = Math.max(0, j.t / K.barrel.leak), sp = 0.6 + 1.6 * k;
      for (let n = 0; n < 3 && water.length < 240; n++) water.push({ p: j.at.clone(), v: j.out.clone().multiplyScalar(sp * (0.9 + Math.random() * 0.2)).add(V((Math.random() - 0.5) * 0.15, 0.1, (Math.random() - 0.5) * 0.15)), y0: j.y0 });
      let pool = wet.find((w) => w.bar === j.bar);
      if (!pool && wet.length < 12) { pool = { bar: j.bar, c: V(j.bar.pos.x, j.y0 + 0.006, j.bar.pos.z).addScaledVector(j.out, 0.45), r: 0.1 }; wet.push(pool); }
      if (pool) pool.r = Math.min(1.4, pool.r + dt * 0.12 * (0.5 + k));
    }
    for (let i = water.length - 1; i >= 0; i--) { const w = water[i]; w.v.y -= 9.8 * dt; w.p.addScaledVector(w.v, dt); if (w.p.y < w.y0) water.splice(i, 1); }
    water.forEach((w, i) => { M4.makeTranslation(w.p.x, w.p.y, w.p.z); drops.setMatrixAt(i, M4); });
    drops.count = water.length; if (water.length) drops.instanceMatrix.needsUpdate = true;
    wet.forEach((w, i) => { M4.makeScale(w.r, 1, w.r).setPosition(w.c); pools.setMatrixAt(i, M4); });
    pools.count = wet.length; if (wet.length) pools.instanceMatrix.needsUpdate = true;
  };
  out.reset = () => {
    loose.length = 0; jets.length = 0; water.length = 0; wet.length = 0; cans.count = drops.count = pools.count = 0;
    for (const it of items) { if (it.kind === 'vending') { it.hp = it.hp0; it.spilt = false; } if (it.kind === 'barrel') it.holes = 0; }
    if (out.col0) { const C = out.faces.geometry.attributes.color; C.array.set(out.col0); C.needsUpdate = true; }
  };
  // a splash out of a puddle where a shot went in
  out.splash = (at) => { for (let n = 0; n < 14 && water.length < 240; n++) { const a = Math.random() * 6.28, r = 0.4 + Math.random() * 1.2; water.push({ p: at.clone(), v: V(Math.cos(a) * r, 1.6 + Math.random() * 1.8, Math.sin(a) * r), y0: at.y - 0.005 }); } };
  out.leaking = () => jets.filter((j) => j.t > 0).map((j) => j.at);
  return out;
}
