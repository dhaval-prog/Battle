// More of the street's ground (world/street/surface.js has the first layer: kerbs, slabs, gutters, markings, puddles),
// from a second decal atlas (GROUND_CELLS), one more draw call:
//  - Asphalt laid at different times: big panels of older, greyer asphalt with the stones showing, and newer, darker
//    patches with a crisp sealed seam, a lane wide across the roads and in slabs over the open pad.
//  - Cracks sealed with tar: branching glossy black lines; long grey wheel tracks of grime down each lane; tyre arcs
//    where the roads end (a turn), skid streaks before the crossings, and a stop line before each crossing.
//  - The port yard (round the containers): parking bays and loading boxes painted on the open ground, a yellow
//    hatched box no one may stand in (정차금지), forklift tyre arcs.
//  - The alleys (lanes narrower than STREET.alley): darker, damp ground along their walls, wet streaks.
// And what the fight leaves (createStreetMarks): bullet pocks and scorch marks on the town's ground and walls that
// stay for the whole match (one pool, the oldest going when it's full), put back for the next.
//   buildGroundDetail(scene, layout, town, { lite }) -> { group, decals, zones }
//   createStreetMarks(scene, { lite }) -> { add(at, normal, kind), scorch(at), reset(), mesh }
//   zoneAt(layout, town, x, z) -> 'alley' | 'yard' | 'market' | 'main' | 'street' (the street's character there)
import * as THREE from 'three';
import { Builder, seeded, canvas, canvasTex } from './build.js';
import { STREET } from './layout.js';
import { SURFACE, decalMaterial } from './surface.js';

export const GROUND = {
  oldPanels: 26, newPatches: 22, seals: 34, // over the whole pad (roads included)
  bay: { w: 2.6, d: 5.2, line: 0.1 }, // a parking bay in the yard (m)
  marks: { max: 600, hole: 0.09, scorch: [2.2, 3.2], wallHole: 0.07 }, // persistent marks: how many kept; their sizes
};
export const GROUND_CELLS = { tar: 0, tyre: 1, skid: 2, hatch: 3, bay: 4, box: 5, old: 6, fresh: 7, damp: 8, track: 9, scorch: 10, pock: 11, streak: 12, stop: 13, pock2: 14, wet: 15 };
const cellRect = (i) => { const c = i % 4, r = Math.floor(i / 4); return [c / 4 + 0.002, 1 - (r + 1) / 4 + 0.002, (c + 1) / 4 - 0.002, 1 - r / 4 - 0.002]; };
export const groundUV = cellRect;

let ATLAS = null;
export function groundAtlas(lite = false) {
  if (ATLAS) return ATLAS;
  const S = lite ? 256 : 512, c = canvas(S * 4, S * 4), x = c.getContext('2d'), rnd = seeded(77);
  const cell = (i, fn) => { x.save(); x.translate((i % 4) * S, Math.floor(i / 4) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); fn(x, S); x.restore(); };
  const soft = (cx, cy, r, a, b) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  const k = S / 512;
  // sealed cracks: branching glossy tar lines, a lighter sheen down their middle
  cell(GROUND_CELLS.tar, (x, S) => {
    const r = seeded(13);
    const br = (px, py, a, len, w) => {
      if (len < 20 * k || w < 2 * k) return;
      let qx = px, qy = py; const pts = [[qx, qy]];
      for (let i = 0; i < 7; i++) { a += (r() - 0.5) * 0.8; qx += Math.cos(a) * len / 7; qy += Math.sin(a) * len / 7; pts.push([qx, qy]); if (r() < 0.25) br(qx, qy, a + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.6), len * 0.5, w * 0.7); }
      for (const [lw, col] of [[w, 'rgba(14,13,14,0.92)'], [w * 0.3, 'rgba(90,90,100,0.45)']]) { x.lineWidth = lw; x.strokeStyle = col; x.lineJoin = x.lineCap = 'round'; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); }
    };
    br(S * 0.05, S * 0.5, 0, S * 0.95, 14 * k); br(S * 0.3, S * 0.1, 1.3, S * 0.6, 10 * k);
  });
  // tyre arcs: two dark rubber bands in a curve, faded at their ends
  cell(GROUND_CELLS.tyre, (x, S) => {
    for (const off of [0, 0.22]) for (let i = 0; i < 6; i++) {
      x.strokeStyle = `rgba(16,15,15,${0.08 + rnd() * 0.08})`; x.lineWidth = (18 + rnd() * 10) * k;
      x.beginPath(); x.arc(S * 1.05, S * 1.05, S * (0.62 + off) + (rnd() - 0.5) * 6 * k, Math.PI * 1.02, Math.PI * 1.48); x.stroke();
    }
  });
  // a skid: two straight streaks, darkest where the wheels locked
  cell(GROUND_CELLS.skid, (x, S) => {
    for (const cy of [0.38, 0.62]) for (let i = 0; i < 5; i++) {
      const g = x.createLinearGradient(0, 0, S, 0); g.addColorStop(0, 'rgba(10,10,10,0)'); g.addColorStop(0.3, `rgba(10,10,10,${0.12 + rnd() * 0.1})`); g.addColorStop(1, 'rgba(10,10,10,0.3)');
      x.fillStyle = g; x.fillRect(S * 0.02, S * cy + (rnd() - 0.5) * 10 * k, S * 0.96, (16 + rnd() * 8) * k);
    }
  });
  // worn paint: lines with chips knocked out
  const chip = (n = 300) => { x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { x.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.6})`; x.beginPath(); x.arc(rnd() * S, rnd() * S, (2 + rnd() * 8) * k, 0, 7); x.fill(); } x.globalCompositeOperation = 'source-over'; };
  // a yellow hatched box (no stopping), 정차금지 in its middle
  cell(GROUND_CELLS.hatch, (x, S) => {
    x.strokeStyle = '#e8c23a'; x.lineWidth = 16 * k; x.strokeRect(14 * k, 14 * k, S - 28 * k, S - 28 * k);
    x.save(); x.beginPath(); x.rect(14 * k, 14 * k, S - 28 * k, S - 28 * k); x.clip(); x.lineWidth = 12 * k;
    for (let u = -S; u < S * 2; u += 56 * k) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u + S, S); x.stroke(); }
    x.restore(); x.fillStyle = 'rgba(40,36,30,0.85)'; x.fillRect(S * 0.2, S * 0.4, S * 0.6, S * 0.2);
    x.fillStyle = '#e8c23a'; x.font = `900 ${Math.round(70 * k)}px "Noto Sans CJK KR", "Noto Sans KR", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('정차금지', S / 2, S / 2);
    chip(260);
  });
  // a parking bay: a white U (open to the road), a number
  cell(GROUND_CELLS.bay, (x, S) => {
    x.fillStyle = '#efece2'; const w = 14 * k; x.fillRect(8 * k, 8 * k, w, S - 16 * k); x.fillRect(S - 8 * k - w, 8 * k, w, S - 16 * k); x.fillRect(8 * k, 8 * k, S - 16 * k, w);
    x.font = `900 ${Math.round(80 * k)}px "DejaVu Sans", sans-serif`; x.textAlign = 'center'; x.fillText(String(10 + Math.floor(rnd() * 80)), S / 2, S * 0.3);
    chip(220);
  });
  // a loading box: a white rectangle, 하역 (unloading) written in it
  cell(GROUND_CELLS.box, (x, S) => {
    x.strokeStyle = '#efece2'; x.lineWidth = 14 * k; x.strokeRect(12 * k, 12 * k, S - 24 * k, S - 24 * k);
    x.fillStyle = '#efece2'; x.font = `900 ${Math.round(110 * k)}px "Noto Sans CJK KR", "Noto Sans KR", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('하역', S / 2, S / 2);
    chip(260);
  });
  // older asphalt: paler, greyer, the stones showing through, a ragged soft edge
  cell(GROUND_CELLS.old, (x, S) => {
    x.filter = `blur(${10 * k}px)`; x.fillStyle = 'rgba(150,146,140,0.3)'; x.beginPath();
    for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2, rr = S * (0.4 + rnd() * 0.08); x.lineTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr); }
    x.fill(); x.filter = 'none';
    for (let i = 0; i < 1600; i++) { const a = rnd() * 7, rr = Math.sqrt(rnd()) * S * 0.4; x.fillStyle = `rgba(${150 + rnd() * 70},${145 + rnd() * 65},${135 + rnd() * 60},${0.25 + rnd() * 0.3})`; x.fillRect(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr, (1 + rnd() * 3) * k, (1 + rnd() * 3) * k); }
  });
  // newer asphalt: darker, smooth, a crisp sealed seam round it (cut square)
  cell(GROUND_CELLS.fresh, (x, S) => {
    x.fillStyle = 'rgba(32,32,36,0.42)'; x.fillRect(16 * k, 16 * k, S - 32 * k, S - 32 * k);
    x.strokeStyle = 'rgba(12,12,14,0.75)'; x.lineWidth = 9 * k; x.strokeRect(16 * k, 16 * k, S - 32 * k, S - 32 * k);
    x.strokeStyle = 'rgba(120,118,112,0.25)'; x.lineWidth = 3 * k; x.strokeRect(24 * k, 24 * k, S - 48 * k, S - 48 * k);
    for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${70 + rnd() * 40},${70 + rnd() * 40},${74 + rnd() * 40},0.3)`; x.fillRect(20 * k + rnd() * (S - 40 * k), 20 * k + rnd() * (S - 40 * k), 2 * k, 2 * k); }
  });
  // damp: a dark soft blot, darker at its edge (the tide line of drying water)
  cell(GROUND_CELLS.damp, (x, S) => { soft(S / 2, S / 2, S * 0.46, 'rgba(20,22,26,0.42)', 'rgba(20,22,26,0)'); x.strokeStyle = 'rgba(20,20,24,0.18)'; x.lineWidth = 6 * k; x.beginPath(); for (let i = 0; i <= 24; i++) { const a = (i / 24) * 7, rr = S * (0.34 + rnd() * 0.06); x.lineTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr); } x.stroke(); });
  // a wheel track: a long soft grey band of grime and rubber, streaky along it
  cell(GROUND_CELLS.track, (x, S) => {
    const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(25,24,24,0)'); g.addColorStop(0.5, 'rgba(25,24,24,0.24)'); g.addColorStop(1, 'rgba(25,24,24,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(20,20,20,${0.04 + rnd() * 0.05})`; x.fillRect(0, S * (0.3 + rnd() * 0.4), S, (2 + rnd() * 5) * k); }
  });
  // a scorch: a black burst, rays out of it, soot fading
  cell(GROUND_CELLS.scorch, (x, S) => {
    soft(S / 2, S / 2, S * 0.48, 'rgba(10,8,6,0.85)', 'rgba(20,16,12,0)');
    x.strokeStyle = 'rgba(8,6,4,0.5)'; x.lineCap = 'round';
    for (let i = 0; i < 36; i++) { const a = rnd() * 7, r0 = S * 0.12, r1 = S * (0.3 + rnd() * 0.18); x.lineWidth = (3 + rnd() * 8) * k; x.beginPath(); x.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0); x.lineTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1); x.stroke(); }
    soft(S / 2, S / 2, S * 0.14, 'rgba(0,0,0,0.9)', 'rgba(0,0,0,0)');
  });
  // a bullet pock: a dark hole, a pale crushed ring, chips out round it
  const pock = (x, S, seed) => {
    const r = seeded(seed);
    soft(S / 2, S / 2, S * 0.45, 'rgba(225,220,210,0.55)', 'rgba(225,220,210,0)');
    x.fillStyle = 'rgba(200,196,188,0.6)'; for (let i = 0; i < 10; i++) { const a = r() * 7, d = S * (0.15 + r() * 0.2); x.beginPath(); x.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, S * (0.03 + r() * 0.05), 0, 7); x.fill(); }
    soft(S / 2, S / 2, S * 0.2, 'rgba(12,10,9,0.95)', 'rgba(30,26,22,0)');
    x.fillStyle = 'rgba(5,5,5,0.95)'; x.beginPath(); for (let i = 0; i <= 10; i++) { const a = (i / 10) * 7, rr = S * (0.07 + r() * 0.04); x.lineTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr); } x.fill();
  };
  cell(GROUND_CELLS.pock, (x, S) => pock(x, S, 3));
  cell(GROUND_CELLS.pock2, (x, S) => pock(x, S, 8));
  // a wet streak down a wall (or a run of water on the ground): dark, long, ragged at its foot
  cell(GROUND_CELLS.streak, (x, S) => {
    for (let i = 0; i < 9; i++) { const cx = S * (0.3 + rnd() * 0.4), w = (10 + rnd() * 22) * k, g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(30,28,26,0.4)'); g.addColorStop(0.7, 'rgba(30,28,26,0.18)'); g.addColorStop(1, 'rgba(30,28,26,0)'); x.fillStyle = g; x.fillRect(cx - w / 2, 0, w, S * (0.6 + rnd() * 0.4)); }
  });
  // a stop line: a thick white bar, worn
  cell(GROUND_CELLS.stop, (x, S) => { x.fillStyle = '#f2efe6'; x.fillRect(4 * k, S * 0.3, S - 8 * k, S * 0.4); chip(300); });
  // wet ground: a dark sheen, soft, irregular
  cell(GROUND_CELLS.wet, (x, S) => { for (let i = 0; i < 8; i++) soft(S * (0.25 + rnd() * 0.5), S * (0.25 + rnd() * 0.5), S * (0.15 + rnd() * 0.2), 'rgba(16,18,22,0.3)', 'rgba(16,18,22,0)'); });
  ATLAS = canvasTex(c);
  return ATLAS;
}
export function groundMaterial(lite = false) { return decalMaterial(groundAtlas(lite), 'street-ground2'); }

// The street's character where (x, z) is: a narrow alley, the port yard by the containers, the market lane, the main
// road (the widest), or plain street.
export function zoneAt(layout, town, x, z) {
  const Z = layout.zones ?? (layout.zones = streetZones(layout, town));
  if (Z.market && x > Z.market[0] && x < Z.market[2] && z > Z.market[1] && z < Z.market[3]) return 'market';
  if (Z.yard && x > Z.yard[0] && x < Z.yard[2] && z > Z.yard[1] && z < Z.yard[3]) return 'yard';
  if (Z.main && x > Z.main[0] && x < Z.main[2] && z > Z.main[1] && z < Z.main[3]) return 'main';
  const across = Math.min(layout.lane(x, z, 1, 0) + layout.lane(x, z, -1, 0), layout.lane(x, z, 0, 1) + layout.lane(x, z, 0, -1));
  return across < STREET.alley ? 'alley' : 'street';
}
// Where each character is: the yard round the containers; the main road (the widest, longest road); the market lane
// (the next longest road that isn't the main one).
export function streetZones(layout, town) {
  // the yard: the containers on the town's pad, the densest cluster of them (grown out from the one with the most
  // neighbours: others in the forest and the corners don't count)
  const inPad = (x, z) => x > -33.5 && x < 45.6 && z > -27 && z < 35;
  const cs = (town.yard?.boxes ?? []).map((b) => ({ b, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 })).filter((c) => inPad(c.x, c.z));
  let yard = null;
  if (cs.length) {
    const seed = cs.reduce((best, c) => { const n = cs.filter((d) => Math.hypot(d.x - c.x, d.z - c.z) < 12).length; return n > best.n ? { c, n } : best; }, { c: cs[0], n: 0 }).c;
    const keep = new Set([seed]);
    for (let grew = true; grew;) { grew = false; for (const c of cs) if (!keep.has(c) && [...keep].some((k) => Math.hypot(k.x - c.x, k.z - c.z) < 10)) { keep.add(c); grew = true; } }
    yard = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { b } of keep) { yard[0] = Math.min(yard[0], b.min.x - 3); yard[1] = Math.min(yard[1], b.min.z - 3); yard[2] = Math.max(yard[2], b.max.x + 3); yard[3] = Math.max(yard[3], b.max.z + 3); }
  }
  // the roads joined where one carries on another (the same line, a short gap)
  const roads = [];
  for (const R of [...layout.roads].sort((a, b) => a.u0 - b.u0)) {
    const prev = roads.find((q) => q.axis === R.axis && Math.abs(q.mid - R.mid) < 1.2 && R.u0 - q.u1 < 3 && R.u0 > q.u0);
    if (prev) { prev.u1 = Math.max(prev.u1, R.u1); prev.w = Math.min(prev.w, R.w); } else roads.push({ ...R });
  }
  const rect = (R) => (R.axis === 'x' ? [R.u0, R.mid - R.w / 2, R.u1, R.mid + R.w / 2] : [R.mid - R.w / 2, R.u0, R.mid + R.w / 2, R.u1]);
  roads.sort((a, b) => b.u1 - b.u0 - (a.u1 - a.u0));
  const main = roads[0] ? rect(roads[0]) : null;
  const overlaps = (a, b) => a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const mk = roads.slice(1).find((R) => !overlaps(rect(R), main) && !overlaps(rect(R), yard) && R.u1 - R.u0 > 6);
  return { yard, main, market: mk ? rect(mk) : null, marketRoad: mk ?? null, mainRoad: roads[0] ?? null, roads };
}

export function buildGroundDetail(scene, layout, town, { lite = false } = {}) {
  const G = GROUND, rnd = seeded(97), S = STREET;
  const group = new THREE.Group(); group.name = 'street_ground2';
  const B = new Builder({ kwear: 1 });
  const d = (x, z, w, dd, yaw, cell, a = 1, wear = 99, y = S.pad) => { B.colour(1, 1, 1, a).set('kwear', wear); B.ground(x, z, w, dd, yaw, y + SURFACE.y * 0.6, cellRect(cell)); };
  const zones = layout.zones ?? (layout.zones = streetZones(layout, town));
  const flat = (x, z, pad) => layout.free(x, z, pad) && layout.groundY(x, z) <= S.pad;
  // ---- asphalt laid at different times, sealed cracks ----
  for (let k = 0; k < G.oldPanels * 3 && k < 200; k++) {
    const x = -32 + rnd() * 76, z = -26 + rnd() * 53, w = 3 + rnd() * 5;
    if (flat(x, z, 0.4)) d(x, z, w, w * (0.6 + rnd() * 0.5), rnd() * 6.28, GROUND_CELLS.old, 0.85);
    if (k > G.oldPanels) break;
  }
  for (let k = 0; k < G.newPatches; k++) {
    const x = -32 + rnd() * 76, z = -26 + rnd() * 53, w = 1.6 + rnd() * 3.2;
    if (flat(x, z, 0.4)) d(x, z, w, w * (0.5 + rnd() * 0.7), Math.round(rnd() * 4) * Math.PI / 2 + (rnd() - 0.5) * 0.08, GROUND_CELLS.fresh, 0.9);
  }
  for (let k = 0; k < G.seals; k++) {
    const x = -32 + rnd() * 76, z = -26 + rnd() * 53, w = 1.8 + rnd() * 3;
    if (flat(x, z, 0.3)) d(x, z, w, w * 0.7, rnd() * 6.28, GROUND_CELLS.tar, 0.85);
  }
  // ---- the roads: a lane-wide new strip now and then, wheel tracks, tyre arcs at the ends, skids and stop lines ----
  for (const [ri, R] of layout.roads.entries()) {
    const P = (u, a) => (R.axis === 'x' ? [u, R.mid + a] : [R.mid + a, u]);
    const yaw = R.axis === 'x' ? 0 : -Math.PI / 2, len = R.u1 - R.u0, half = R.w / 2, lane = half / 2;
    // wheel tracks: long soft bands, a pair each lane (the middle line's wear: surface.js)
    for (const side of R.w > 5 ? [-1, 1] : [0]) for (const t of [-1, 1]) {
      const a = side * lane + t * SURFACE.tracks[0] * (R.w > 5 ? 1 : 0.8);
      for (let u = R.u0 + 1; u < R.u1 - 1; u += 3) { const [x, z] = P(u + 1.5, a); if (layout.free(x, z, 0.15)) d(x, z, 3.1, 0.5, yaw, GROUND_CELLS.track, 0.8); }
    }
    // a lane-wide resurfaced strip
    if (len > 10) { const u = R.u0 + len * (0.2 + rnd() * 0.6), [x, z] = P(u, (rnd() < 0.5 ? -1 : 1) * lane * (R.w > 5 ? 1 : 0)); if (layout.free(x, z, 0.3)) d(x, z, 3 + rnd() * 4, R.w > 5 ? half : R.w * 0.8, yaw, GROUND_CELLS.fresh, 0.8); }
    // tyre arcs where the road ends (a turn off it), skids
    for (const end of [R.u0 + 1.4, R.u1 - 1.4]) { const [x, z] = P(end, (rnd() - 0.5) * half); if (layout.free(x, z, 0.3)) d(x, z, 3.2, 3.2, yaw + (end > R.u0 + len / 2 ? 0 : Math.PI) + (rnd() < 0.5 ? Math.PI / 2 : 0), GROUND_CELLS.tyre, 0.85); }
    if (len > 8 && R.w >= 3) {
      const uc = R.u0 + len * (ri % 2 ? 0.35 : 0.6), Z = SURFACE.zebra;
      // a stop line across each lane before the crossing (both ways on a two-lane road)
      for (const s of R.w > 5 ? [-1, 1] : [1]) { const [x, z] = P(uc - s * (Z.len / 2 + 0.9), s * (R.w > 5 ? lane : 0)); if (layout.free(x, z, 0.1)) d(x, z, 0.4, R.w > 5 ? half - 0.2 : R.w - 0.6, yaw, GROUND_CELLS.stop, 0.9, 99, S.pad + 0.0004); }
      const [x, z] = P(uc - Z.len / 2 - 4.5, -lane * 0.6); if (layout.free(x, z, 0.2)) d(x, z, 4, 1.4, yaw, GROUND_CELLS.skid, 0.7);
    }
  }
  // ---- the port yard: bays, loading boxes, a hatched box, forklift arcs ----
  if (zones.yard) {
    const [x0, z0, x1, z1] = zones.yard, Bay = G.bay;
    let bays = 0;
    for (let x = x0 + 1; x < x1 - Bay.w && bays < 14; x += Bay.w) for (const z of [z0 + 1 + Bay.d / 2, z1 - 1 - Bay.d / 2]) {
      const ok = [[0, 0], [-Bay.w / 2, -Bay.d / 2], [Bay.w / 2, Bay.d / 2], [-Bay.w / 2, Bay.d / 2], [Bay.w / 2, -Bay.d / 2]].every(([a, b]) => flat(x + Bay.w / 2 + a, z + b, 0.05));
      if (ok) { d(x + Bay.w / 2, z, Bay.d, Bay.w, Math.PI / 2 + (z > (z0 + z1) / 2 ? Math.PI : 0), GROUND_CELLS.bay, 0.85); bays++; }
    }
    for (let k = 0, n = 0; k < 60 && n < 4; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (flat(x, z, 2.2)) { d(x, z, 4, 3, Math.round(rnd() * 2) * Math.PI / 2, n % 2 ? GROUND_CELLS.box : GROUND_CELLS.hatch, 0.85); n++; } }
    for (let k = 0; k < 10; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (flat(x, z, 1)) d(x, z, 3.5, 3.5, rnd() * 6.28, GROUND_CELLS.tyre, 0.7); }
  }
  // ---- the alleys: damp along the walls, wet streaks, darker ground ----
  for (let k = 0; k < 220; k++) {
    const x = -32 + rnd() * 76, z = -26 + rnd() * 53;
    if (!flat(x, z, 0.15) || zoneAt(layout, town, x, z) !== 'alley') continue;
    const pick = rnd();
    d(x, z, 1.6 + rnd() * 2.2, 1.2 + rnd() * 1.6, rnd() * 6.28, pick < 0.45 ? GROUND_CELLS.damp : pick < 0.8 ? GROUND_CELLS.wet : GROUND_CELLS.streak, 0.85);
  }
  if (B.count) { const m = new THREE.Mesh(B.geometry(), groundMaterial(lite)); m.name = 'street_ground2'; m.receiveShadow = true; m.renderOrder = 1; group.add(m); }
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  return { group, decals: group.children[0] ?? null, zones };
}

// ---- what the fight leaves: pocks and scorch marks that stay all match ----
export function createStreetMarks(scene, { lite = false } = {}) {
  const M = GROUND.marks, N = lite ? M.max / 3 : M.max;
  const g = new THREE.BufferGeometry(), pos = new Float32Array(N * 12), nrm = new Float32Array(N * 12), uv = new Float32Array(N * 8), col = new Float32Array(N * 16), kw = new Float32Array(N * 4).fill(99), idx = new Uint16Array(N * 6);
  for (let i = 0; i < N; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('kwear', new THREE.BufferAttribute(kw, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(g, groundMaterial(lite)); mesh.name = 'street_marks'; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.receiveShadow = true;
  mesh.userData.ghost = true; mesh.userData.kit = true;
  scene.add(mesh);
  let next = 0, used = 0;
  const t = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3();
  function quad(at, n, w, h, cell, a = 1) {
    const i = next; next = (next + 1) % N; used = Math.min(N, used + 1);
    t.crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up, n).normalize(); b.crossVectors(n, t).normalize();
    const turn = Math.random() * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
    const tt = t.clone().multiplyScalar(c).addScaledVector(b, s), bb = b.clone().multiplyScalar(c).addScaledVector(t, -s);
    const r = cellRect(cell), corners = [[-1, -1, r[0], r[1]], [1, -1, r[2], r[1]], [1, 1, r[2], r[3]], [-1, 1, r[0], r[3]]];
    corners.forEach(([u, v, cu, cv], k) => {
      p.copy(at).addScaledVector(n, 0.006).addScaledVector(tt, u * w / 2).addScaledVector(bb, v * h / 2);
      pos.set([p.x, p.y, p.z], (i * 4 + k) * 3); nrm.set([n.x, n.y, n.z], (i * 4 + k) * 3); uv.set([cu, cv], (i * 4 + k) * 2); col.set([1, 1, 1, a], (i * 4 + k) * 4);
    });
    for (const a2 of ['position', 'normal', 'uv', 'color']) g.attributes[a2].needsUpdate = true;
    g.setDrawRange(0, used * 6);
  }
  return {
    mesh,
    // a bullet's pock where it hit the town's ground or a wall (normal: the surface's)
    add(at, normal, kind = 'stone') { if (!normal) return; const s = (Math.abs(normal.y) > 0.7 ? M.hole : M.wallHole) * (0.8 + Math.random() * 0.5) * (kind === 'metal' ? 0.6 : 1); quad(at, normal, s * 2, s * 2, Math.random() < 0.5 ? GROUND_CELLS.pock : GROUND_CELLS.pock2, 0.95); },
    // a grenade's scorch on the ground under it
    scorch(at, ground = STREET.pad) { const s = M.scorch[0] + Math.random() * (M.scorch[1] - M.scorch[0]); quad(new THREE.Vector3(at.x, ground, at.z), up, s, s, GROUND_CELLS.scorch, 0.9); },
    reset() { next = 0; used = 0; g.setDrawRange(0, 0); },
  };
}
