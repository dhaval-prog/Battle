// The buildings' fronts at street level, the clutter on their walls, their balconies and what's on their roofs (one
// toon mesh coloured per vertex like world/street/props.js, the wall decals in one more from their own atlas):
//  - Each building its own finish (FINISHES: painted render in two colours, a bare brick shop floor, blue or green
//    glazed tile; world/kit/materials.js setKitFinishes: the wall's own shader, no more draw calls).
//  - Shop doors: a surround standing proud of the wall (so the door reads set back in it), a stone step, a small
//    canopy on brackets. Ground-floor windows: a shop-window frame and a ledge with goods or plants on it.
//  - On the walls: downpipes from the roof with hoppers, brackets and a shoe; cable bundles clipped along under the
//    roof; meter boxes and a conduit by the doors, a buzzer plate and a house number; posters, torn flyers, stickers,
//    a stencilled 주차금지, a warning sign; drip stains under every AC unit, soot over some windows.
//  - Balconies under the upper windows (the corner block's): a slab, a railing, pots (solid).
//  - On the roofs: TV aerials and satellite dishes on the stair huts, a billboard on legs over the main road (solid),
//    a corrugated shed in a free corner of one terrace (solid).
// The south and east faces of five buildings are world/wcBuilding.js's own (their clutter, signs, frames): only the
// door fronts and the drip stains go there.
//   buildFronts(scene, solids, layout, town, { lite }) -> { group, coll, outline, billboard, glow: [{ pos, col }] }
import * as THREE from 'three';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
import { propsMaterial } from './props.js';
import { decalMaterial } from './surface.js';
import { setKitFinishes } from '../kit/materials.js';
import { WALL_UNITS } from '../wallUnits.js';
import { streetZones } from './ground.js';

export const FRONTS = {
  door: { jamb: 0.2, out: 0.12, head: 0.14, step: [0.05, 0.42], canopy: { out: 0.75, t: 0.05, over: 0.35 } },
  window: { frame: 0.07, out: 0.06, ledge: [0.22, 0.05] },
  pipe: { r: 0.05, out: 0.09 },
  cable: { y: 3.7, n: 3, r: 0.014, clip: 1.6 },
  balcony: { out: 0.7, rail: 1.0, t: 0.12 },
  billboard: { w: 6.4, h: 2.6, lift: 2.2 },
};
// Each building's finish (world/kit/materials.js KIT_FINISH): 0 the cream wash, 1 salmon render, 2 mint render, 3 a
// brick shop floor under ochre render, 4 blue tiles, 5 green tiles over a stone base
export const FINISHES = { 'BLDG 4': 1, 'Corner block': 2, Garage: 0, 'Middle-left wing': 4, 'BLDG 2': 3, 'BLDG 3': 5, 'BLDG 1': 0 };
export const WALL_CELLS = { concert: 0, sale: 1, rent: 2, cat: 3, flyers: 4, drip: 5, rust: 6, number: 7, tag: 8, stickers: 9, noPark: 10, danger: 11, meter: 12, soot: 13, faded: 14, buzzer: 15 };
const cellUV = (i) => { const c = i % 4, r = Math.floor(i / 4); return [c / 4 + 0.003, 1 - (r + 1) / 4 + 0.003, (c + 1) / 4 - 0.003, 1 - r / 4 - 0.003]; };
const FONT = '"Noto Sans CJK KR", "Noto Sans KR", "WenQuanYi Zen Hei", sans-serif';

let ATLAS = null;
export function wallAtlas(lite = false) {
  if (ATLAS) return ATLAS;
  const S = lite ? 128 : 256, c = canvas(S * 4, S * 4), x = c.getContext('2d'), rnd = seeded(5), k = S / 256;
  const cell = (i, fn) => { x.save(); x.translate((i % 4) * S, Math.floor(i / 4) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); fn(); x.restore(); };
  const text = (t, px, py, size, col, weight = 900) => { x.fillStyle = col; x.font = `${weight} ${Math.round(size * k)}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, px * k, py * k); };
  const paper = (x0, y0, w, h, col, tilt = 0) => { x.save(); x.translate((x0 + w / 2) * k, (y0 + h / 2) * k); x.rotate(tilt); x.fillStyle = col; x.fillRect(-w / 2 * k, -h / 2 * k, w * k, h * k); x.restore(); };
  const age = (n = 80) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${90 + rnd() * 40},${80 + rnd() * 30},${60 + rnd() * 20},${rnd() * 0.12})`; x.fillRect(rnd() * S, rnd() * S, (4 + rnd() * 18) * k, (4 + rnd() * 18) * k); } };
  const tear = () => { x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.moveTo(S, S * 0.7); for (let i = 0; i <= 10; i++) x.lineTo(S - i * S * 0.04 - rnd() * 6 * k, S * 0.7 + i * S * 0.03); x.lineTo(S, S); x.fill(); x.globalCompositeOperation = 'source-over'; };
  cell(WALL_CELLS.concert, () => { paper(28, 10, 200, 236, '#3b1f6e'); x.fillStyle = '#f7c948'; for (let i = 0; i < 14; i++) { x.beginPath(); x.arc((40 + rnd() * 176) * k, (30 + rnd() * 90) * k, (2 + rnd() * 4) * k, 0, 7); x.fill(); } text('공연', 128, 140, 64, '#ffe9a8'); text('토요일 밤 8시', 128, 196, 22, '#f0d8ff', 700); age(); tear(); });
  cell(WALL_CELLS.sale, () => { paper(24, 16, 208, 224, '#fff3c4'); paper(24, 16, 208, 70, '#e0332b'); text('대박 세일', 128, 52, 40, '#fff'); text('50%', 128, 150, 86, '#e0332b'); text('이번 주만', 128, 212, 24, '#5a3a10', 700); age(); });
  cell(WALL_CELLS.rent, () => { paper(40, 30, 176, 196, '#f6f4ee'); text('임대', 128, 92, 70, '#c22'); text('문의', 128, 160, 34, '#222'); for (let i = 0; i < 6; i++) paper(48 + i * 28, 196, 20, 30, '#f6f4ee', (rnd() - 0.5) * 0.2); age(60); });
  cell(WALL_CELLS.cat, () => { paper(36, 14, 184, 228, '#ffffff'); text('고양이를 찾습니다', 128, 40, 20, '#222'); x.fillStyle = '#b07a3a'; x.beginPath(); x.ellipse(128 * k, 128 * k, 50 * k, 38 * k, 0, 0, 7); x.fill(); x.beginPath(); x.arc(128 * k, 86 * k, 28 * k, 0, 7); x.fill(); for (const s of [-1, 1]) { x.beginPath(); x.moveTo((128 + s * 24) * k, 70 * k); x.lineTo((128 + s * 14) * k, 50 * k); x.lineTo((128 + s * 6) * k, 66 * k); x.fill(); } text('보신 분 연락 주세요', 128, 212, 18, '#444', 700); age(50); });
  cell(WALL_CELLS.flyers, () => { for (let i = 0; i < 9; i++) { const w = 60 + rnd() * 50, h = 70 + rnd() * 50; paper(rnd() * (256 - w), rnd() * (256 - h), w, h, ['#ffffff', '#fff6a0', '#ffd6e0', '#d8f0ff', '#e8e8e0'][i % 5], (rnd() - 0.5) * 0.5); x.fillStyle = 'rgba(40,40,40,0.5)'; for (let l = 0; l < 4; l++) x.fillRect((rnd() * 200) * k, (rnd() * 230) * k, (20 + rnd() * 30) * k, 3 * k); } x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 30; i++) { x.beginPath(); x.arc(rnd() * S, rnd() * S, (4 + rnd() * 16) * k, 0, 7); x.fill(); } x.globalCompositeOperation = 'source-over'; age(); });
  const streak = (col, n, len) => { for (let i = 0; i < n; i++) { const cx = (100 + rnd() * 56) * k, w = (4 + rnd() * 16) * k, g = x.createLinearGradient(0, 0, 0, S * len); g.addColorStop(0, col.replace('A', '0.5')); g.addColorStop(1, col.replace('A', '0')); x.fillStyle = g; x.fillRect(cx - w / 2, 0, w, S * len * (0.6 + rnd() * 0.4)); } };
  cell(WALL_CELLS.drip, () => streak('rgba(40,38,34,A)', 12, 1));
  cell(WALL_CELLS.rust, () => streak('rgba(130,62,24,A)', 10, 0.9));
  cell(WALL_CELLS.number, () => { x.fillStyle = '#1f4ea0'; x.beginPath(); x.roundRect(30 * k, 70 * k, 196 * k, 116 * k, 14 * k); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 5 * k; x.beginPath(); x.roundRect(40 * k, 80 * k, 176 * k, 96 * k, 10 * k); x.stroke(); text(`${10 + Math.floor(rnd() * 80)}-${1 + Math.floor(rnd() * 9)}`, 128, 130, 56, '#fff'); });
  cell(WALL_CELLS.tag, () => { x.lineCap = 'round'; for (const [col, w] of [['#111', 22], ['#e8418c', 14], ['#38c8e8', 6]]) { x.strokeStyle = col; x.lineWidth = w * k; x.beginPath(); x.moveTo(20 * k, 160 * k); x.bezierCurveTo(60 * k, 40 * k, 110 * k, 220 * k, 140 * k, 100 * k); x.bezierCurveTo(170 * k, 30 * k, 210 * k, 200 * k, 236 * k, 90 * k); x.stroke(); } });
  cell(WALL_CELLS.stickers, () => { for (let i = 0; i < 16; i++) { x.fillStyle = ['#e33', '#fc3', '#3a6', '#36c', '#fff', '#222'][i % 6]; const s = (18 + rnd() * 30) * k; x.save(); x.translate((30 + rnd() * 196) * k, (30 + rnd() * 196) * k); x.rotate(rnd() * 6); if (i % 3) x.fillRect(-s / 2, -s / 3, s, s * 0.66); else { x.beginPath(); x.arc(0, 0, s / 2, 0, 7); x.fill(); } x.restore(); } });
  cell(WALL_CELLS.noPark, () => { text('주차금지', 128, 128, 58, 'rgba(200,30,30,0.85)'); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 120; i++) { x.fillRect(rnd() * S, rnd() * S, 3 * k, 3 * k); } x.globalCompositeOperation = 'source-over'; });
  cell(WALL_CELLS.danger, () => { x.fillStyle = '#f2c21b'; x.beginPath(); x.moveTo(128 * k, 20 * k); x.lineTo(236 * k, 210 * k); x.lineTo(20 * k, 210 * k); x.closePath(); x.fill(); x.strokeStyle = '#111'; x.lineWidth = 10 * k; x.stroke(); text('⚡', 128, 140, 90, '#111'); text('위험', 128, 236, 30, '#111'); });
  cell(WALL_CELLS.meter, () => { x.fillStyle = '#8a8f8c'; x.fillRect(20 * k, 20 * k, 216 * k, 216 * k); x.fillStyle = '#e8ecef'; x.beginPath(); x.arc(128 * k, 110 * k, 60 * k, 0, 7); x.fill(); x.fillStyle = '#222'; x.fillRect(84 * k, 96 * k, 88 * k, 22 * k); x.fillStyle = '#9f9'; x.font = `700 ${Math.round(18 * k)}px monospace`; x.textAlign = 'center'; x.fillText('04271', 128 * k, 113 * k); x.fillStyle = '#c33'; x.fillRect(100 * k, 190 * k, 56 * k, 14 * k); });
  cell(WALL_CELLS.soot, () => { const g = x.createLinearGradient(0, S, 0, 0); g.addColorStop(0, 'rgba(20,18,16,0.55)'); g.addColorStop(1, 'rgba(20,18,16,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(S / 2, S, S * 0.46, S, 0, 0, 7); x.fill(); });
  cell(WALL_CELLS.faded, () => { paper(30, 20, 196, 216, '#e9e2d2'); paper(30, 20, 196, 80, '#b9c8d8'); text('행사 안내', 128, 60, 34, '#6a7a8a'); for (let l = 0; l < 5; l++) paper(50, 120 + l * 20, 150 - l * 14, 6, '#aaa'); age(120); tear(); });
  cell(WALL_CELLS.buzzer, () => { x.fillStyle = '#d8d6d0'; x.fillRect(70 * k, 30 * k, 116 * k, 196 * k); x.fillStyle = '#333'; for (let i = 0; i < 4; i++) { x.fillRect(84 * k, (46 + i * 38) * k, 50 * k, 24 * k); x.beginPath(); x.arc(160 * k, (58 + i * 38) * k, 9 * k, 0, 7); x.fill(); } x.fillStyle = '#555'; for (let i = 0; i < 6; i++) x.fillRect(90 * k, (200 + (i % 2) * 8) * k, 76 * k, 3 * k); });
  ATLAS = canvasTex(c);
  return ATLAS;
}

// The billboard's advert (an original one): a bowl of noodles steaming, its name big
function adCanvas() {
  const c = canvas(1024, 416), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1024, 0); g.addColorStop(0, '#f4a640'); g.addColorStop(1, '#e8532c'); x.fillStyle = g; x.fillRect(0, 0, 1024, 416);
  x.fillStyle = 'rgba(255,255,255,0.15)'; for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(80 + i * 90, 60 + (i % 3) * 40, 30 + (i % 4) * 10, 0, 7); x.fill(); }
  x.fillStyle = '#fff6e0'; x.beginPath(); x.ellipse(250, 270, 190, 80, 0, 0, Math.PI); x.fill(); x.fillStyle = '#c23a1c'; x.fillRect(60, 262, 380, 18);
  x.strokeStyle = '#f7d36a'; x.lineWidth = 9; for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(120 + i * 40, 268); x.bezierCurveTo(130 + i * 40, 220, 100 + i * 40, 200, 125 + i * 40, 170); x.stroke(); }
  x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 6; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(190 + i * 50, 150); x.bezierCurveTo(170 + i * 50, 110, 220 + i * 50, 90, 200 + i * 50, 50); x.stroke(); }
  x.fillStyle = '#fff'; x.font = '900 150px "Noto Sans CJK KR", "Noto Sans KR", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('바다 라면', 720, 180);
  x.font = '700 48px "Noto Sans CJK KR", "Noto Sans KR", sans-serif'; x.fillText('얼큰하고 시원하게', 720, 320);
  return canvasTex(c);
}
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildFronts(scene, solids, layout, town, { lite = false } = {}) {
  const K = FRONTS, rnd = seeded(211);
  const group = new THREE.Group(); group.name = 'street_fronts';
  const coll = new THREE.Group(); coll.name = 'street_fronts_collision';
  const B = new Builder(), D = new Builder({ kwear: 1 }), glow = [];
  const solid = (x, y, z, w, h, d, yaw = 0, metal = false) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), HIDDEN); b.position.set(x, y + h / 2, z); b.rotation.y = yaw; b.visible = false; if (metal) b.userData.metal = true; coll.add(b); return b; };
  // the finishes, building by building
  setKitFinishes(layout.bld.filter((b) => b.name in FINISHES).map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, kind: FINISHES[b.name] })));
  // the openings in world terms (as world/street/props.js reads them)
  const ops = (town.openings ?? []).map((o) => {
    const along = o.face === 'n' || o.face === 's', wx = along ? o.x : o.x + o.out, wz = along ? o.z + o.out : o.z;
    return { face: o.face, x: along ? o.x + (o.u0 + o.u1) / 2 : wx, z: along ? wz : o.z + (o.u0 + o.u1) / 2, a0: (along ? o.x : o.z) + o.u0, a1: (along ? o.x : o.z) + o.u1, y0: o.y0 + 0.06, y1: o.y1 + 0.06, door: o.y0 < 0.3, wall: along ? wz : wx };
  });
  const faceOps = (b, f) => { const wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1; return ops.filter((o) => o.face === f && Math.abs(o.wall - wall) < 0.6 && (f === 'n' || f === 's' ? o.x > b.x0 && o.x < b.x1 : o.z > b.z0 && o.z < b.z1)); };
  const wcFace = (bi, f) => layout.runs.some((r) => r.b === bi && r.face === f && r.wc) || (['BLDG 2', 'BLDG 4', 'BLDG 1', 'Garage', 'Corner block'].includes(layout.bld[bi].name) && (f === 's' || f === 'e'));
  const wallDecal = (m, a, y, w, h, cell, out = 0.012, alpha = 1) => { D.at(m).colour(1, 1, 1, alpha).set('kwear', 99); const u = cellUV(cell); D.quad(V(a - w / 2, y, out), V(a + w / 2, y, out), V(a + w / 2, y + h, out), V(a - w / 2, y + h, out), V(0, 0, 1), [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]); };

  for (const [bi, b] of layout.bld.entries()) for (const f of ['n', 's', 'w', 'e']) {
    const wc = wcFace(bi, f), nx = f === 'e' ? 1 : f === 'w' ? -1 : 0, nz = f === 's' ? 1 : f === 'n' ? -1 : 0;
    const wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1, [a0, a1] = nx ? [b.z0, b.z1] : [b.x0, b.x1];
    // (a face's own frame: x along the face, as the a coordinate runs, y up, z out of the wall)
    const yaw = Math.atan2(nx, nz), sx = nx ? (nx > 0 ? -1 : 1) : (nz > 0 ? 1 : -1); // (+x local = +a world, or -a)
    const frame = place(nx ? wall : 0, 0, nx ? 0 : wall, yaw), L = (a) => a * sx; // (local x of world a)
    const fo = faceOps(b, f), gy = (a) => { const p = nx ? V(wall + nx * 0.4, 0, a) : V(a, 0, wall + nz * 0.4); return layout.groundY(p.x, p.z); };
    const busy = (a, y0, y1, pad) => fo.some((o) => Math.max(o.a0, a - pad) < Math.min(o.a1, a + pad) && o.y0 < y1 && o.y1 > y0);
    const open = (a) => { const p = nx ? V(wall + nx * 1.2, 0, a) : V(a, 0, wall + nz * 1.2); return !layout.inBuilding(p.x, p.z, 0.1); };
    // ---- shop doors: a surround, a step, a canopy ----
    for (const o of fo.filter((o) => o.door)) {
      const ac = L((o.a0 + o.a1) / 2), hw = (o.a1 - o.a0) / 2, Dd = K.door, g = gy((o.a0 + o.a1) / 2), top = o.y1;
      if (!open((o.a0 + o.a1) / 2)) continue;
      const stone = 0.6 + rnd() * 0.12, trim = [[0.32, 0.3, 0.3], [0.85, 0.83, 0.78], [0.42, 0.28, 0.2], [0.2, 0.32, 0.3]][Math.floor(rnd() * 4)];
      B.at(frame).colour(...trim);
      B.box(ac - hw - Dd.jamb, g, 0, ac - hw, top + Dd.head, Dd.out).box(ac + hw, g, 0, ac + hw + Dd.jamb, top + Dd.head, Dd.out).box(ac - hw - Dd.jamb, top, 0, ac + hw + Dd.jamb, top + Dd.head, Dd.out);
      B.colour(stone, stone * 0.98, stone * 0.95).box(ac - hw - 0.15, g - 0.02, 0, ac + hw + 0.15, g + Dd.step[0], Dd.step[1], { skip: 'ny' });
      if (rnd() < 0.75) {
        const C = Dd.canopy, cy = top + Dd.head + 0.02, w = hw + C.over, col = [[0.85, 0.85, 0.82], [0.25, 0.45, 0.55], [0.6, 0.18, 0.15], [0.25, 0.25, 0.27]][Math.floor(rnd() * 4)];
        B.colour(...col).box(ac - w, cy, 0, ac + w, cy + C.t, C.out);
        B.colour(col[0] * 0.7, col[1] * 0.7, col[2] * 0.7).box(ac - w, cy - 0.05, C.out - 0.03, ac + w, cy + C.t, C.out);
        B.colour(0.2, 0.2, 0.2); for (const s of [-1, 1]) B.tube([V(ac + s * (w - 0.1), cy - 0.5, 0.01), V(ac + s * (w - 0.1), cy, C.out * 0.8)], 0.012, 4);
      }
      // a meter box and its conduit by the door, a buzzer plate and the house number
      if (!wc) {
        const side = rnd() < 0.5 ? -1 : 1, am = ac + side * (hw + Dd.jamb + 0.4);
        if (!busy(L(am), 1.0, 1.8, 0.25)) {
          B.colour(0.55, 0.57, 0.55).box(am - 0.18, 1.2, 0, am + 0.18, 1.65, 0.14);
          B.colour(0.4, 0.4, 0.4).tube([V(am, 1.65, 0.05), V(am, K.cable.y, 0.05)], 0.02, 4);
          wallDecal(frame, am, 1.25, 0.3, 0.3, WALL_CELLS.meter, 0.142);
        }
        wallDecal(frame, ac - side * (hw + Dd.jamb + 0.15), 1.3, 0.16, 0.26, WALL_CELLS.buzzer, 0.015);
        wallDecal(frame, ac - side * (hw + Dd.jamb + 0.2), top - 0.2, 0.32, 0.2, WALL_CELLS.number, 0.015);
      }
    }
    if (wc) continue;
    // ---- shop windows on the ground floor: a frame, a ledge, goods or pots on it; soot over some ----
    for (const o of fo.filter((o) => !o.door && o.y0 < 2.5)) {
      const ac = L((o.a0 + o.a1) / 2), hw = (o.a1 - o.a0) / 2, W = K.window, y0 = o.y0, y1 = o.y1;
      if (!open((o.a0 + o.a1) / 2)) continue;
      const col = [[0.2, 0.2, 0.22], [0.86, 0.85, 0.8], [0.18, 0.3, 0.24], [0.45, 0.2, 0.15]][Math.floor(rnd() * 4)];
      B.at(frame).colour(...col);
      B.box(ac - hw - W.frame, y0 - W.frame, 0, ac + hw + W.frame, y0, W.out).box(ac - hw - W.frame, y1, 0, ac + hw + W.frame, y1 + W.frame, W.out);
      B.box(ac - hw - W.frame, y0, 0, ac - hw, y1, W.out).box(ac + hw, y0, 0, ac + hw + W.frame, y1, W.out);
      B.colour(0.62, 0.6, 0.56).box(ac - hw - 0.1, y0 - W.frame - W.ledge[1], 0, ac + hw + 0.1, y0 - W.frame, W.ledge[0]);
      const ly = y0 - W.frame;
      if (rnd() < 0.5) for (let x = ac - hw + 0.15; x < ac + hw - 0.1; x += 0.22 + rnd() * 0.2) {
        if (rnd() < 0.5) { B.colour(0.72, 0.4, 0.25).cyl(x, 0.11, 0.07, ly, ly + 0.12, 7); B.colour(0.25, 0.5 + rnd() * 0.2, 0.2).cyl(x, 0.11, 0.09, ly + 0.12, ly + 0.26 + rnd() * 0.12, 6); }
        else { const c = [[0.9, 0.85, 0.7], [0.3, 0.55, 0.85], [0.9, 0.3, 0.25], [0.95, 0.8, 0.2], [0.35, 0.7, 0.4]][Math.floor(rnd() * 5)]; B.colour(...c).box(x - 0.06, ly, 0.04, x + 0.06, ly + 0.08 + rnd() * 0.16, 0.18); }
      }
      if (rnd() < 0.3) wallDecal(frame, ac, y1 + W.frame, (hw + W.frame) * 2, 0.9, WALL_CELLS.soot, 0.008, 0.8);
    }
    // ---- downpipes at the face's ends ----
    for (const a of (a1 - a0 > 9 ? [a0 + 0.35, a1 - 0.35] : [rnd() < 0.5 ? a0 + 0.35 : a1 - 0.35])) {
      if (busy(a, 0, b.h, 0.2)) continue;
      const P = K.pipe, x = L(a), g = gy(a), top = b.h - 0.3, col = rnd() < 0.5 ? [0.6, 0.6, 0.58] : [0.38, 0.42, 0.4];
      B.at(frame).colour(...col);
      B.cyl(x, P.out, P.r, g + 0.25, top, 8, { open: true });
      B.box(x - 0.12, top, P.out - 0.1, x + 0.12, top + 0.22, P.out + 0.12); // (its hopper)
      B.tube([V(x, g + 0.25, P.out), V(x, g + 0.08, P.out + 0.12), V(x, g + 0.05, P.out + 0.28)], P.r, 6); // (its shoe)
      B.colour(0.2, 0.2, 0.2); for (let y = g + 1; y < top; y += 1.3) B.box(x - 0.07, y, 0, x + 0.07, y + 0.04, P.out + P.r);
      wallDecal(frame, x, g + 0.02, 0.5, Math.min(2.2, top - g), WALL_CELLS.rust, 0.006, 0.6);
    }
    // ---- a cable bundle under the roof, clipped along ----
    if (a1 - a0 > 5 && b.h > K.cable.y + 0.4) {
      const C = K.cable;
      for (let i = 0; i < C.n; i++) {
        const pts = [], y = C.y + i * 0.06, z = 0.04 + i * 0.025;
        for (let a = a0 + 0.6; a <= a1 - 0.6; a += C.clip / 4) { const t = ((a - a0 - 0.6) % C.clip) / C.clip; pts.push(V(L(a), y - 0.06 * 4 * t * (1 - t) * (1 + i * 0.3), z)); }
        if (pts.length > 1) B.at(frame).colour(0.08 + i * 0.05, 0.08, 0.09).tube(pts, C.r, 3);
      }
      B.colour(0.15, 0.15, 0.15); for (let a = a0 + 0.6; a <= a1 - 0.6; a += C.clip) B.box(L(a) - 0.03, C.y - 0.05, 0, L(a) + 0.03, C.y + C.n * 0.06, 0.12);
    }
    // ---- posters, flyers, stickers, stencils, a warning, a tag ----
    const n = Math.round((a1 - a0) / 3.5);
    for (let k = 0; k < n; k++) {
      const a = a0 + 0.8 + rnd() * (a1 - a0 - 1.6), y = 0.9 + rnd() * 1.2, pick = rnd();
      const [cell, w, h] = pick < 0.5 ? [[WALL_CELLS.concert, WALL_CELLS.sale, WALL_CELLS.rent, WALL_CELLS.cat, WALL_CELLS.faded][Math.floor(rnd() * 5)], 0.5, 0.62]
        : pick < 0.68 ? [WALL_CELLS.flyers, 0.9, 0.9] : pick < 0.8 ? [WALL_CELLS.stickers, 0.5, 0.5] : pick < 0.88 ? [WALL_CELLS.tag, 1.6, 1] : pick < 0.95 ? [WALL_CELLS.noPark, 1.2, 0.5] : [WALL_CELLS.danger, 0.32, 0.32];
      const yy = cell === WALL_CELLS.noPark ? 0.35 : cell === WALL_CELLS.tag ? 0.3 + rnd() * 0.4 : y;
      if (busy(a, yy - 0.05, yy + h + 0.05, w / 2 + 0.05) || !open(a)) continue;
      wallDecal(frame, L(a), gy(a) + yy, w, h, cell, 0.01 + k * 0.0005);
    }
    // ---- balconies under the upper windows ----
    for (const o of fo.filter((o) => o.y0 > 3.2 && o.y0 < b.h - 1)) {
      const ac = L((o.a0 + o.a1) / 2), hw = (o.a1 - o.a0) / 2 + 0.25, Bl = K.balcony, y = o.y0 - 0.05;
      if (!open((o.a0 + o.a1) / 2)) continue;
      B.at(frame).colour(0.7, 0.68, 0.64).box(ac - hw, y - Bl.t, 0, ac + hw, y, Bl.out);
      B.colour(0.18, 0.18, 0.2);
      B.box(ac - hw, y + Bl.rail - 0.04, Bl.out - 0.04, ac + hw, y + Bl.rail, Bl.out).box(ac - hw, y + Bl.rail - 0.04, 0, ac - hw + 0.04, y + Bl.rail, Bl.out).box(ac + hw - 0.04, y + Bl.rail - 0.04, 0, ac + hw, y + Bl.rail, Bl.out);
      for (let x = ac - hw; x <= ac + hw + 1e-3; x += 0.12) B.box(x - 0.01, y, Bl.out - 0.03, x + 0.01, y + Bl.rail, Bl.out - 0.01);
      for (let x = ac - hw + 0.2; x < ac + hw - 0.15; x += 0.45) if (rnd() < 0.6) { B.colour(0.7, 0.38, 0.22).cyl(x, Bl.out * 0.5, 0.09, y, y + 0.18, 7); B.colour(0.2, 0.55, 0.25).cyl(x, Bl.out * 0.5, 0.13, y + 0.18, y + 0.42, 6); }
      wallDecal(frame, ac, y - 1.4, hw * 1.2, 1.35, WALL_CELLS.rust, 0.006, 0.5);
      const w = new THREE.Vector3(ac, 0, Bl.out / 2).applyMatrix4(frame);
      solid(w.x, y - Bl.t, w.z, hw * 2, Bl.t + Bl.rail, Bl.out, yaw);
    }
  }
  // ---- drip stains under every AC unit on the walls ----
  for (const u of WALL_UNITS) {
    if (u.sub !== 'wall' || !u.pos) continue;
    const d = u.foot?.[1] ?? 0.15, wx = u.pos.x - Math.sin(u.yaw) * d, wz = u.pos.z - Math.cos(u.yaw) * d, g = layout.groundY(wx + Math.sin(u.yaw) * 0.3, wz + Math.cos(u.yaw) * 0.3);
    const m = place(wx, 0, wz, u.yaw), h = u.pos.y - g;
    if (h > 0.3) wallDecal(m, 0, g + 0.02, 0.55, h - 0.02, WALL_CELLS.drip, 0.007, 0.75);
  }
  // ---- on the roofs: aerials and dishes on the stair huts ----
  for (const h of town.roofs?.huts ?? []) {
    const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
    B.at(new THREE.Matrix4()).colour(0.55, 0.55, 0.55).cyl(cx + 0.3, cz, 0.025, h.y, h.y + 2.4, 5);
    for (let i = 0; i < 5; i++) B.colour(0.4, 0.4, 0.4).box(cx + 0.3 - 0.5 + i * 0.05, h.y + 1.6 + i * 0.12, cz - 0.01, cx + 0.3 + 0.5 - i * 0.05, h.y + 1.62 + i * 0.12, cz + 0.01);
    if (rnd() < 0.7) { const dx = h.x1 - 0.4, dz = cz + (rnd() - 0.5); const m = place(dx, h.y, dz, rnd() * 6.28); B.at(m).colour(0.9, 0.9, 0.88); B.cyl(0, 0, 0.03, 0, 0.5, 5); B.at(m.clone().multiply(new THREE.Matrix4().makeRotationX(-1.0)).setPosition(dx, h.y + 0.62, dz)).cyl(0, 0, 0.32, -0.04, 0.02, 12); }
  }
  // ---- a billboard over the main road; a corrugated shed on a terrace ----
  let billboard = null, boardFace = null;
  {
    const Z = layout.zones ?? (layout.zones = streetZones(layout, town)), R = Z.mainRoad;
    const units = (town.roofs?.units ?? []).map((u) => u.pos).filter(Boolean);
    const roofTop = (b) => (town.roofs?.huts ?? []).find((h) => h.name === b.name)?.top;
    const clearRoof = (x, z, r) => !units.some((p) => Math.hypot(p.x - x, p.z - z) < r) && !(town.roofs?.huts ?? []).some((h) => x > h.x0 - r && x < h.x1 + r && z > h.z0 - r && z < h.z1 + r);
    if (R) {
      // the building along the main road with the most frontage: its roof edge facing the road
      let best = null;
      for (const b of layout.bld) {
        const facing = R.axis === 'x' ? [['s', b.z1, R.mid - R.w / 2], ['n', b.z0, R.mid + R.w / 2]] : [['e', b.x1, R.mid - R.w / 2], ['w', b.x0, R.mid + R.w / 2]];
        for (const [f, edge, road] of facing) {
          const gap = Math.abs(edge - road), span = R.axis === 'x' ? Math.min(b.x1, R.u1) - Math.max(b.x0, R.u0) : Math.min(b.z1, R.u1) - Math.max(b.z0, R.u0);
          if (gap < 4 && span > K.billboard.w + 1 && (!best || span > best.span)) best = { b, f, edge, span };
        }
      }
      if (best) {
        const { b, f } = best, Bb = K.billboard, nx = f === 'e' ? 1 : f === 'w' ? -1 : 0, nz = f === 's' ? 1 : f === 'n' ? -1 : 0;
        const along = nx ? (Math.max(b.z0, R.u0) + Math.min(b.z1, R.u1)) / 2 : (Math.max(b.x0, R.u0) + Math.min(b.x1, R.u1)) / 2;
        const inset = 1.2, x = nx ? (nx > 0 ? b.x1 - inset : b.x0 + inset) : along, z = nx ? along : (nz > 0 ? b.z1 - inset : b.z0 + inset), y = roofTop(b);
        if (y && b.name !== 'Middle-left wing' && clearRoof(x, z, 1.2)) {
          const yaw = Math.atan2(nx, nz), m = place(x, y, z, yaw), y0 = Bb.lift, y1 = Bb.lift + Bb.h;
          B.at(m).colour(0.3, 0.3, 0.32);
          for (const s of [-1, 1]) { B.box(s * Bb.w * 0.35 - 0.08, 0, -0.3, s * Bb.w * 0.35 + 0.08, y1, -0.14); B.tube([V(s * Bb.w * 0.35, 0, -1.2), V(s * Bb.w * 0.35, y0, -0.25)], 0.05, 4); solid(...new THREE.Vector3(s * Bb.w * 0.35, 0, -0.22).applyMatrix4(m).toArray(), 0.2, y1, 0.2, yaw, true); }
          B.colour(0.22, 0.22, 0.24).box(-Bb.w / 2 - 0.1, y0 - 0.1, -0.12, Bb.w / 2 + 0.1, y1 + 0.1, 0);
          B.colour(0.18, 0.18, 0.2).box(-Bb.w / 2, y0 - 0.2, 0, Bb.w / 2, y0 - 0.16, 0.6); // (its catwalk)
          for (let i = 0; i < 4; i++) { const lx = -Bb.w / 2 + 0.8 + i * (Bb.w - 1.6) / 3; B.tube([V(lx, y1 + 0.1, 0.02), V(lx, y1 + 0.35, 0.5)], 0.025, 4); B.box(lx - 0.12, y1 + 0.28, 0.42, lx + 0.12, y1 + 0.38, 0.6); }
          const c = new THREE.Vector3(0, (y0 + y1) / 2, -0.06).applyMatrix4(m); solid(c.x, y0 - 0.1, c.z, Bb.w + 0.2, Bb.h + 0.2, 0.14, yaw, true);
          billboard = { m: m.clone(), w: Bb.w, h: Bb.h, y0, y1, pos: c };
          const face = new THREE.Mesh(new THREE.PlaneGeometry(Bb.w, Bb.h), new THREE.MeshBasicMaterial({ map: adCanvas() }));
          face.applyMatrix4(new THREE.Matrix4().makeTranslation(0, (y0 + y1) / 2, 0.005).premultiply(m)); face.name = 'street_billboard'; group.add(face); boardFace = face;
          glow.push({ pos: c.clone().add(V(nx * 0.4, 0, nz * 0.4)), col: [1, 0.85, 0.6] });
        }
      }
    }
    // the shed: on the first terrace with a clear 2.6 x 2 m corner (its sides ribbed metal, a sloping roof)
    for (const b of layout.bld) {
      if (b.name === 'Middle-left wing') continue;
      const y = roofTop(b), cs = [[b.x0 + 1.9, b.z0 + 1.6], [b.x1 - 1.9, b.z0 + 1.6], [b.x0 + 1.9, b.z1 - 1.6], [b.x1 - 1.9, b.z1 - 1.6]];
      const spot = cs.find(([x, z]) => clearRoof(x, z, 2.2));
      if (!spot || !y) continue;
      const [x, z] = spot, m = place(x, y, z, 0), W = 1.3, Dp = 1.0, Hh = 2.1;
      B.at(m);
      for (let i = 0; i <= 26; i++) { const t = -W + i * (2 * W / 26), c = i % 2 ? 0.58 : 0.66; B.colour(c, c * 0.96, c * 0.9).box(t - 0.05, 0, -Dp, t + 0.05, Hh - (t + W) * 0.12, -Dp + 0.03).box(t - 0.05, 0, Dp - 0.03, t + 0.05, Hh - (t + W) * 0.12, Dp); }
      B.colour(0.6, 0.58, 0.54).box(-W, 0, -Dp, -W + 0.03, Hh, Dp).box(W - 0.03, 0, -Dp, W, Hh - 2 * W * 0.12, Dp);
      B.colour(0.45, 0.35, 0.28).box(W - 0.04, 0, -0.4, W + 0.01, 1.8, 0.4); // (its door)
      B.at(m.clone().multiply(new THREE.Matrix4().makeRotationZ(-Math.atan(0.12)))).colour(0.5, 0.48, 0.45).box(-W - 0.15, Hh, -Dp - 0.15, W + 0.35, Hh + 0.05, Dp + 0.15);
      solid(x, y, z, W * 2, Hh - 0.1, Dp * 2);
      break;
    }
  }

  const out = { group, coll, outline: [], billboard, glow, fronts: null, decals: null, board: boardFace };
  if (B.count) { out.fronts = new THREE.Mesh(B.geometry(), propsMaterial()); out.fronts.name = 'street_fronts'; out.fronts.castShadow = out.fronts.receiveShadow = true; group.add(out.fronts); out.outline.push(out.fronts); }
  if (D.count) { out.decals = new THREE.Mesh(D.geometry(), decalMaterial(wallAtlas(lite), 'street-wall')); out.decals.name = 'street_wall_decals'; out.decals.receiveShadow = true; out.decals.renderOrder = 1; group.add(out.decals); }
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  if (coll.children.length) { scene.add(coll); coll.updateMatrixWorld(true); solids.add(coll); }
  return out;
}
