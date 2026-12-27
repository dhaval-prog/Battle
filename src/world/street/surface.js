// The street's ground (world/street/layout.js says where): seen only, apart from the raised pavements' kerbs.
//  - Kerbs: concrete stones a metre long with hairline joints, each a shade of its own, chamfered on the road side,
//    grimy at the foot. Raised pavements (STREET.raise) where nothing stands on the pad, flush ones with a low kerb
//    stone where the watercolour dressing stands its props (world/wcBuilding.js): a few kerb heights. The raised ones
//    are solid (one hidden box a run: stepped up onto, world/controller.js STEP_UP).
//  - Pavements: square paving slabs, worn and a little uneven in colour, from the wall to the kerb.
//  - Gutters along the kerbs on the road side, drain grates in them; manhole covers, cracks, patched asphalt, oil
//    stains: one decal mesh from one atlas (DECAL_CELLS), one draw call.
//  - Road markings: a dashed line down the middle of each road, a zebra crossing on the longer ones, 천천히 ("slowly")
//    painted before it; worn away where wheels run (two tracks each side of the middle) and in patches.
//  - Puddles: still water reflecting the sky and a glint of the low sun, with a dark wet ring round each.
//   buildSurface(scene, solids, layout, { lite }) -> { group, update(camera, sun) }
import * as THREE from 'three';
import { toonRamp } from '../look.js';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
const I4 = new THREE.Matrix4();
import { STREET } from './layout.js';

export const SURFACE = {
  kerbW: 0.2, stone: 1.0, joint: 0.008,
  gutter: 0.34, grateEvery: 9,
  dash: [1.6, 1.4], lineW: 0.12, zebra: { bar: 0.5, gap: 0.5, len: 2.2 },
  tracks: [0.65, 0.85], // wheel tracks: their middle, m either side of a lane's middle; their half width
  puddles: 4,
  y: 0.0025, // decals over what they lie on (m)
};
// The decal atlas: 4 x 4 cells of 512 px
export const DECAL_CELLS = { grate: 0, manhole: 1, crack: 2, crack2: 3, patch: 4, oil: 5, oil2: 6, sand: 7, leaves: 8, paper: 9, gutter: 10, drain: 11, dash: 12, zebra: 13, slow: 14, arrow: 15 };
const cellRect = (i) => { const c = i % 4, r = Math.floor(i / 4); return [c / 4 + 0.002, 1 - (r + 1) / 4 + 0.002, (c + 1) / 4 - 0.002, 1 - r / 4 - 0.002]; };
export const cellUV = cellRect;

let ATLAS = null;
export function decalAtlas() {
  if (ATLAS) return ATLAS;
  const S = 512, c = canvas(S * 4, S * 4), x = c.getContext('2d'), rnd = seeded(41);
  x.clearRect(0, 0, S * 4, S * 4);
  const cell = (i, fn) => { x.save(); x.translate((i % 4) * S, Math.floor(i / 4) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); fn(x, S); x.restore(); };
  const blob = (cx, cy, r, col, n = 14, j = 0.35) => { x.fillStyle = col; x.beginPath(); for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, rr = r * (1 - j / 2 + rnd() * j); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); };
  const soft = (cx, cy, r, rgba0, rgba1) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, rgba0); g.addColorStop(1, rgba1); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  // a drain grate: cast iron, slots, a rim, rust in the slots
  cell(DECAL_CELLS.grate, (x, S) => {
    x.fillStyle = '#2a2b2d'; x.fillRect(12, 12, S - 24, S - 24);
    x.fillStyle = '#0a0a0b'; for (let i = 0; i < 9; i++) x.fillRect(48 + i * 47, 50, 24, S - 100);
    x.strokeStyle = '#4b4c4f'; x.lineWidth = 16; x.strokeRect(20, 20, S - 40, S - 40);
    for (let i = 0; i < 40; i++) soft(rnd() * S, rnd() * S, 20 + rnd() * 30, 'rgba(110,60,30,0.35)', 'rgba(110,60,30,0)');
  });
  // a manhole cover: round, a raised pattern, a ring
  cell(DECAL_CELLS.manhole, (x, S) => {
    const c = S / 2;
    x.fillStyle = '#3b3c3e'; x.beginPath(); x.arc(c, c, S * 0.47, 0, 7); x.fill();
    x.strokeStyle = '#252627'; x.lineWidth = 10; x.beginPath(); x.arc(c, c, S * 0.47, 0, 7); x.stroke();
    x.strokeStyle = '#55565a'; x.lineWidth = 6;
    for (let r = 40; r < S * 0.42; r += 34) { x.beginPath(); x.arc(c, c, r, 0, 7); x.stroke(); }
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; x.beginPath(); x.moveTo(c + Math.cos(a) * 40, c + Math.sin(a) * 40); x.lineTo(c + Math.cos(a) * S * 0.42, c + Math.sin(a) * S * 0.42); x.stroke(); }
    x.fillStyle = '#6a6b6f'; x.font = 'bold 44px "DejaVu Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('하수', c, c);
    soft(c, c, S * 0.5, 'rgba(0,0,0,0)', 'rgba(0,0,0,0)');
  });
  // cracks: branching dark lines
  const crack = (x, S, seed) => {
    const r = seeded(seed);
    const branch = (px, py, a, len, w) => { if (len < 14 || w < 0.6) return; x.lineWidth = w; x.strokeStyle = 'rgba(18,16,14,0.85)'; x.beginPath(); x.moveTo(px, py); let qx = px, qy = py; for (let i = 0; i < 6; i++) { a += (r() - 0.5) * 0.9; qx += Math.cos(a) * len / 6; qy += Math.sin(a) * len / 6; x.lineTo(qx, qy); if (r() < 0.25) branch(qx, qy, a + (r() - 0.5) * 2.2, len * 0.45, w * 0.6); } x.stroke(); };
    branch(S * 0.1, S * (0.3 + r() * 0.4), (r() - 0.5) * 0.6, S * 0.9, 6);
  };
  cell(DECAL_CELLS.crack, (x, S) => crack(x, S, 5));
  cell(DECAL_CELLS.crack2, (x, S) => crack(x, S, 9));
  // a patch of newer, darker asphalt with a sealed edge
  cell(DECAL_CELLS.patch, (x, S) => {
    // (only a little darker than the road, soft at its edge: not a black hole in it)
    x.filter = 'blur(6px)'; x.fillStyle = 'rgba(70,70,76,0.28)'; x.beginPath(); x.moveTo(30, 40); x.lineTo(S - 50, 26); x.lineTo(S - 24, S - 60); x.lineTo(60, S - 30); x.closePath(); x.fill();
    x.filter = 'none'; x.strokeStyle = 'rgba(40,40,44,0.3)'; x.lineWidth = 5; x.stroke();
    for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${110 + rnd() * 50},${110 + rnd() * 50},${110 + rnd() * 50},0.25)`; x.fillRect(40 + rnd() * (S - 90), 40 + rnd() * (S - 90), 2, 2); }
  });
  // oil stains: dark soft blots, a faint sheen
  cell(DECAL_CELLS.oil, (x, S) => { for (let i = 0; i < 6; i++) soft(S * (0.3 + rnd() * 0.4), S * (0.3 + rnd() * 0.4), S * (0.12 + rnd() * 0.25), 'rgba(12,10,8,0.38)', 'rgba(12,10,8,0)'); soft(S * 0.5, S * 0.5, S * 0.18, 'rgba(70,60,90,0.15)', 'rgba(70,60,90,0)'); });
  cell(DECAL_CELLS.oil2, (x, S) => { for (let i = 0; i < 14; i++) soft(S * (0.15 + rnd() * 0.7), S * (0.4 + rnd() * 0.2), S * (0.05 + rnd() * 0.12), 'rgba(15,12,10,0.35)', 'rgba(15,12,10,0)'); });
  // sand drifted into a corner (fading out from one edge: the cell's bottom against the wall)
  cell(DECAL_CELLS.sand, (x, S) => {
    const g = x.createLinearGradient(0, S, 0, 0); g.addColorStop(0, 'rgba(176,150,112,0.85)'); g.addColorStop(0.45, 'rgba(176,150,112,0.35)'); g.addColorStop(1, 'rgba(176,150,112,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, S); for (let k = 0; k <= 16; k++) x.lineTo((k / 16) * S, S - S * (0.35 + 0.4 * Math.sin(k * 0.7 + 1) * rnd())); x.lineTo(S, S); x.fill();
    for (let i = 0; i < 900; i++) { const py = S - Math.pow(rnd(), 2) * S * 0.6; x.fillStyle = `rgba(${120 + rnd() * 80},${100 + rnd() * 70},${70 + rnd() * 50},0.6)`; x.fillRect(rnd() * S, py, 2, 2); }
  });
  // dead leaves
  cell(DECAL_CELLS.leaves, (x, S) => {
    const cols = ['#8a5a2a', '#a8742e', '#6e4a22', '#b8903e', '#5a6a2a'];
    for (let i = 0; i < 70; i++) {
      const py = S - Math.pow(rnd(), 1.6) * S, px = rnd() * S, s = 10 + rnd() * 16;
      x.save(); x.translate(px, py); x.rotate(rnd() * 7); x.fillStyle = cols[i % cols.length];
      x.beginPath(); x.moveTo(0, -s); x.quadraticCurveTo(s * 0.7, 0, 0, s); x.quadraticCurveTo(-s * 0.7, 0, 0, -s); x.fill();
      x.strokeStyle = 'rgba(40,25,10,0.6)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -s); x.lineTo(0, s); x.stroke(); x.restore();
    }
  });
  // litter: paper, a flattened can, a receipt
  cell(DECAL_CELLS.paper, (x, S) => {
    for (let i = 0; i < 9; i++) {
      x.save(); x.translate(40 + rnd() * (S - 80), S * 0.45 + rnd() * S * 0.5); x.rotate(rnd() * 7);
      const w = 30 + rnd() * 50, h = 20 + rnd() * 40;
      x.fillStyle = ['#e8e2d2', '#d8d0bc', '#f0ece0', '#c8b898', '#b03a2a'][i % 5]; x.fillRect(-w / 2, -h / 2, w, h);
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2; x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(w / 2, -3); x.stroke();
      if (i % 3 === 0) { x.fillStyle = 'rgba(40,40,60,0.6)'; for (let k = 0; k < 4; k++) x.fillRect(-w / 2 + 5, -h / 2 + 6 + k * 6, w * 0.6, 2); }
      x.restore();
    }
  });
  // the gutter: grime gathered against the kerb (its dark edge along the cell's bottom), streaky along it
  cell(DECAL_CELLS.gutter, (x, S) => {
    const g = x.createLinearGradient(0, S, 0, 0); g.addColorStop(0, 'rgba(30,28,24,0.7)'); g.addColorStop(0.5, 'rgba(45,40,34,0.35)'); g.addColorStop(1, 'rgba(45,40,34,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) soft(rnd() * S, S - rnd() * S * 0.5, 12 + rnd() * 30, 'rgba(25,22,18,0.25)', 'rgba(25,22,18,0)');
  });
  // a small square drain cover
  cell(DECAL_CELLS.drain, (x, S) => { x.fillStyle = '#333436'; x.fillRect(60, 60, S - 120, S - 120); x.strokeStyle = '#4c4d50'; x.lineWidth = 14; x.strokeRect(66, 66, S - 132, S - 132); x.fillStyle = '#121213'; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) x.fillRect(100 + i * 52, 100 + j * 52, 30, 30); });
  // road paint: a dash, a zebra bar (worn edges drawn in; the wheel wear is the shader's)
  const paint = (x, S, w, h) => {
    x.fillStyle = '#f2efe6'; x.fillRect((S - w) / 2, (S - h) / 2, w, h);
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.6})`; const r = 2 + rnd() * 9; x.beginPath(); x.arc((S - w) / 2 + rnd() * w, (S - h) / 2 + rnd() * h, r, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-over';
  };
  cell(DECAL_CELLS.dash, (x, S) => paint(x, S, S * 0.98, S * 0.98));
  cell(DECAL_CELLS.zebra, (x, S) => paint(x, S, S * 0.98, S * 0.98));
  cell(DECAL_CELLS.slow, (x, S) => {
    x.fillStyle = '#f2efe6'; x.font = `900 ${S * 0.36}px "Noto Sans CJK KR", "Noto Sans KR", "WenQuanYi Zen Hei", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.save(); x.translate(S / 2, S / 2); x.scale(1, 1.6); x.fillText('천천히', 0, 0); x.restore();
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.6})`; x.beginPath(); x.arc(rnd() * S, rnd() * S, 2 + rnd() * 7, 0, 7); x.fill(); } x.globalCompositeOperation = 'source-over';
  });
  cell(DECAL_CELLS.arrow, (x, S) => { x.fillStyle = '#f2efe6'; x.beginPath(); x.moveTo(S * 0.5, 20); x.lineTo(S * 0.85, S * 0.42); x.lineTo(S * 0.6, S * 0.42); x.lineTo(S * 0.6, S - 20); x.lineTo(S * 0.4, S - 20); x.lineTo(S * 0.4, S * 0.42); x.lineTo(S * 0.15, S * 0.42); x.closePath(); x.fill(); });
  ATLAS = canvasTex(c);
  return ATLAS;
}

// The decals' material: toon (lit and shadowed like the ground), the atlas, each vertex's colour and alpha; road paint
// worn by wheels: kwear (its distance across from its lane's middle, m; 99: no wear) and world-space noise.
const DECAL_MATS = new Map();
export function decalMaterial(map = null, key = 'street-decal') {
  if (DECAL_MATS.has(key)) return DECAL_MATS.get(key);
  const m = new THREE.MeshToonMaterial({ map: map ?? decalAtlas(), vertexColors: true, transparent: true, depthWrite: false, gradientMap: toonRamp(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float kwear;\nvarying float vKW; varying vec2 vKP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvKW = kwear; vKP = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vKW; varying vec2 vKP;
float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sH(i), sH(i + vec2(1.0, 0.0)), f.x), mix(sH(i + vec2(0.0, 1.0)), sH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
if (vKW < 50.0) {
  float a = abs(vKW), tr = 1.0 - smoothstep(0.0, ${SURFACE.tracks[1].toFixed(2)}, abs(a - ${SURFACE.tracks[0].toFixed(2)}));
  float n = sN(vKP * 3.1) * 0.6 + sN(vKP * 9.0) * 0.4;
  diffuseColor.a *= 1.0 - clamp(tr * (0.55 + n * 0.6) + smoothstep(0.62, 0.9, n) * 0.5, 0.0, 0.92);
}`);
  };
  m.customProgramCacheKey = () => key;
  DECAL_MATS.set(key, m);
  return m;
}

// The paving: square slabs (0.4 m), a tile of 2 m, warm grey, each slab its own shade, joints dark, worn
function pavingTex() {
  const S = 512, c = canvas(S, S), x = c.getContext('2d'), rnd = seeded(17), n = 5, s = S / n;
  x.fillStyle = '#4c4944'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 168 + rnd() * 34, w = rnd() * 10;
    x.fillStyle = `rgb(${v + w},${v - 2},${v - 10 - w})`; x.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
    for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(${rnd() < 0.5 ? 255 : 40},${rnd() < 0.5 ? 250 : 40},${rnd() < 0.5 ? 240 : 30},0.06)`; x.fillRect(i * s + rnd() * s, j * s + rnd() * s, 4 + rnd() * 10, 2 + rnd() * 6); }
    if (rnd() < 0.15) { x.strokeStyle = 'rgba(40,36,30,0.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(i * s + rnd() * s, j * s); x.lineTo(i * s + rnd() * s, j * s + s); x.stroke(); }
  }
  return canvasTex(c, { repeat: true });
}

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
export function buildSurface(scene, solids, layout, { lite = false } = {}) {
  const S = STREET, U = SURFACE, rnd = seeded(23);
  const group = new THREE.Group(); group.name = 'street_surface';
  const kerb = new Builder(), pave = new Builder(), dec = new Builder({ kwear: 1 }), coll = new THREE.Group(), grates = [];
  coll.name = 'street_kerb_collision';
  const decal = (x, z, w, d, yaw, y, cell, a = 1, wear = 99, col = [1, 1, 1]) => { dec.colour(col[0], col[1], col[2], a).set('kwear', wear); dec.ground(x, z, w, d, yaw, y + U.y, cellRect(cell)); };
  const runs = layout.runs;
  // ---- kerbs and pavements ----
  for (const r of runs) {
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az), ux = (r.bx - r.ax) / (len || 1), uz = (r.bz - r.az) / (len || 1);
    const kh = r.top > S.pad ? S.raise + 0.015 : S.lowKerb; // (a raised pavement's kerb a little proud of it)
    // the stones: from the kerb line back towards the wall, kerbW deep
    const n = Math.max(1, Math.round(len / U.stone));
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * len + U.joint, t1 = ((i + 1) / n) * len - U.joint, sh = 0.62 + rnd() * 0.1;
      const a = [r.ax + ux * t0, r.az + uz * t0], b = [r.ax + ux * t1, r.az + uz * t1];
      // in the run's own frame: along (u), out to the road (n), up
      const P = (t, out, y) => new THREE.Vector3(r.ax + ux * t + r.nx * out, y, r.az + uz * t + r.nz * out);
      const y0 = S.pad - 0.02, y1 = S.pad + kh, ch = 0.025;
      kerb.colour(sh * 0.62, sh * 0.6, sh * 0.57); // (its foot: grime)
      const faces = [
        [P(t0, 0, y0), P(t1, 0, y0), P(t1, 0, y1 - ch), P(t0, 0, y1 - ch)], // the road face
        [P(t0, 0, y1 - ch), P(t1, 0, y1 - ch), P(t1, -ch, y1), P(t0, -ch, y1)], // the chamfer
        [P(t0, -ch, y1), P(t1, -ch, y1), P(t1, -U.kerbW, y1), P(t0, -U.kerbW, y1)], // the top
      ];
      for (const [k, q] of faces.entries()) {
        const c = k === 0 ? sh * 0.82 : sh;
        const f = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0]));
        const wantOut = k === 0 ? new THREE.Vector3(r.nx, 0, r.nz) : new THREE.Vector3(0, 1, 0);
        const order = f.dot(wantOut) >= 0 ? q : [q[1], q[0], q[3], q[2]];
        // (the road face darker at its foot)
        const s = kerb.count;
        kerb.colour(c, c * 0.98, c * 0.94); kerb.quad(...order);
        if (k === 0) { const C = kerb.C; for (let v = 0; v < 4; v++) if (order[v].y < (y0 + y1) / 2) { C[(s + v) * 4] *= 0.55; C[(s + v) * 4 + 1] *= 0.53; C[(s + v) * 4 + 2] *= 0.5; } }
      }
      // the stone's ends (seen at the run's ends)
      if (i === 0 || i === n - 1) {
        const t = i === 0 ? t0 : t1, q = [P(t, 0, y0), P(t, -U.kerbW, y0), P(t, -U.kerbW, y1), P(t, 0, y1)];
        const f = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])), want = new THREE.Vector3(ux, 0, uz).multiplyScalar(i === 0 ? -1 : 1);
        kerb.colour(sh * 0.8, sh * 0.78, sh * 0.74); kerb.quad(...(f.dot(want) >= 0 ? q : [q[1], q[0], q[3], q[2]]));
      }
    }
    // the pavement: slabs from the wall (a little inside it) to the kerb's back; its edge on the road side if raised
    {
      const out0 = -r.P - 0.02, out1 = -U.kerbW, y = r.top + (r.top > S.pad ? 0 : 0.003);
      const P = (t, out) => new THREE.Vector3(r.ax + ux * t + r.nx * out, y, r.az + uz * t + r.nz * out);
      pave.uvFn = (p) => [p.x / 2, p.z / 2];
      const q = [P(0, out0), P(len, out0), P(len, out1), P(0, out1)];
      const f = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0]));
      pave.colour(1, 1, 1); // (the same everywhere: where two runs meet round a corner they lie over each other)
      pave.quad(...(f.y >= 0 ? q : [q[1], q[0], q[3], q[2]]), new THREE.Vector3(0, 1, 0));
      if (r.top > S.pad) {
        // its ends, where the run stops (a step down onto the pad)
        for (const t of [0, len]) {
          const e = [new THREE.Vector3(r.ax + ux * t + r.nx * out0, S.pad, r.az + uz * t + r.nz * out0), new THREE.Vector3(r.ax + ux * t + r.nx * out1, S.pad, r.az + uz * t + r.nz * out1)];
          const qq = [e[0], e[1], e[1].clone().setY(y), e[0].clone().setY(y)], want = new THREE.Vector3(ux, 0, uz).multiplyScalar(t === 0 ? -1 : 1);
          const ff = new THREE.Vector3().subVectors(qq[1], qq[0]).cross(new THREE.Vector3().subVectors(qq[3], qq[0]));
          pave.colour(0.7, 0.68, 0.64); pave.quad(...(ff.dot(want) >= 0 ? qq : [qq[1], qq[0], qq[3], qq[2]]));
        }
        // solid: one box from the wall to the kerb, along the run
        const cxm = (r.ax + r.bx) / 2 + r.nx * (-r.P / 2), czm = (r.az + r.bz) / 2 + r.nz * (-r.P / 2);
        const w = r.nx ? r.P : len + 0.02, d = r.nx ? len + 0.02 : r.P;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, S.raise + 0.015, d), HIDDEN);
        b.position.set(cxm, S.pad + (S.raise + 0.015) / 2, czm); b.visible = false; coll.add(b);
      }
    }
    // ---- the gutter on the road side, grates in it ----
    if (!lite) {
      const gy = S.pad, gw = U.gutter;
      for (let t = 0; t < len; t += 2) {
        const seg = Math.min(2, len - t), cx = r.ax + ux * (t + seg / 2) + r.nx * gw / 2, cz = r.az + uz * (t + seg / 2) + r.nz * gw / 2;
        const yaw = Math.atan2(-uz, ux); // (the cell's x along the run; its bottom edge, the dark one, against the kerb)
        decal(cx, cz, seg, gw, yaw + (uz * r.nx - ux * r.nz < 0 ? Math.PI : 0), gy, DECAL_CELLS.gutter, 0.85);
      }
      for (let t = U.grateEvery * (0.4 + rnd() * 0.3); t < len - 0.6; t += U.grateEvery * (0.8 + rnd() * 0.4)) {
        const cx = r.ax + ux * t + r.nx * 0.24, cz = r.az + uz * t + r.nz * 0.24;
        decal(cx, cz, 0.9, 0.42, Math.atan2(-uz, ux), gy + 0.0005, DECAL_CELLS.grate, 1); grates.push([cx, cz]);
        // (and the grate itself standing a little proud: a cast-iron frame and its bars, catching the low sun)
        kerb.at(place(cx, gy, cz, Math.atan2(-uz, ux))).colour(0.2, 0.2, 0.21);
        kerb.box(-0.45, 0, -0.21, 0.45, 0.012, -0.18).box(-0.45, 0, 0.18, 0.45, 0.012, 0.21).box(-0.45, 0, -0.18, -0.42, 0.012, 0.18).box(0.42, 0, -0.18, 0.45, 0.012, 0.18);
        kerb.colour(0.16, 0.16, 0.17);
        for (let k = 0; k < 8; k++) { const x0 = -0.38 + k * 0.1; kerb.box(x0, 0, -0.18, x0 + 0.03, 0.009, 0.18, { skip: 'ny' }); }
        kerb.at(I4);
      }
    }
  }
  // ---- the roads: markings, a crossing, cracks, patches, manholes, oil ----
  for (const [ri, R] of layout.roads.entries()) {
    const along = R.axis === 'x' ? [1, 0] : [0, 1]; // (the road runs along x or z)
    const P = (u, a) => (R.axis === 'x' ? [u, R.mid + a] : [R.mid + a, u]);
    const yaw = R.axis === 'x' ? 0 : -Math.PI / 2, len = R.u1 - R.u0, half = R.w / 2;
    const lane = half / 2; // (each lane's middle, m from the road's)
    // the dashed middle line (worn least: few wheels on it)
    for (let u = R.u0 + 0.6; u < R.u1 - 0.6 - U.dash[0]; u += U.dash[0] + U.dash[1]) {
      const [x, z] = P(u + U.dash[0] / 2, 0);
      if (!layout.free(x, z, 0.2)) continue;
      decal(x, z, U.dash[0], U.lineW, yaw, S.pad, DECAL_CELLS.dash, 0.9, R.w > 5 ? lane : 99);
    }
    // a crossing on a road long enough, and 천천히 before it
    if (len > 8 && R.w >= 3) {
      const uc = R.u0 + len * (ri % 2 ? 0.35 : 0.6), Z = U.zebra;
      for (let a = -half + 0.35; a < half - 0.35 - Z.bar * 0.5; a += Z.bar + Z.gap) {
        const [x, z] = P(uc, a + Z.bar / 2);
        if (!layout.free(x, z, 0.1)) continue;
        // (a bar across the road: wheels cross it at every lane's tracks)
        const off = a + Z.bar / 2; // (its distance across from its lane's middle: the wheels' tracks wear it)
        decal(x, z, Z.len, Z.bar, yaw, S.pad, DECAL_CELLS.zebra, 0.92, Math.abs(off) - lane);
      }
      if (R.w > 4.5) { const [x, z] = P(uc - Z.len / 2 - 2.6, -lane); if (layout.free(x, z, 0.4)) decal(x, z, 2.2, 1.6, yaw + Math.PI / 2, S.pad, DECAL_CELLS.slow, 0.85, 99); }
    }
    // cracks and patches, oil where cars stood, a manhole in the middle
    for (let k = 0; k < Math.round(len / 5); k++) {
      const u = R.u0 + rnd() * len, a = (rnd() - 0.5) * (R.w - 0.8), [x, z] = P(u, a);
      if (!layout.free(x, z, 0.3)) continue;
      const pick = rnd(), s = 1.2 + rnd() * 1.6;
      if (pick < 0.35) decal(x, z, s, s * 0.6, rnd() * 6.28, S.pad, rnd() < 0.5 ? DECAL_CELLS.crack : DECAL_CELLS.crack2, 0.8);
      else if (pick < 0.55) decal(x, z, s, s * 0.8, rnd() * 6.28, S.pad, DECAL_CELLS.patch, 0.9);
      else if (pick < 0.8) decal(x, z, s * 0.9, s * 0.7, rnd() * 6.28, S.pad, rnd() < 0.5 ? DECAL_CELLS.oil : DECAL_CELLS.oil2, 0.75);
    }
    { const [x, z] = P(R.u0 + len * 0.5 + (ri % 2 ? 2 : -2), lane * (ri % 2 ? 1 : -1) * 0.4); if (layout.free(x, z, 0.5)) decal(x, z, 0.75, 0.75, rnd() * 6.28, S.pad + 0.0005, DECAL_CELLS.manhole, 1); }
  }
  // ---- over the open pad as well: a few cracks, stains, drains ----
  for (let k = 0; k < 40; k++) {
    const x = -32 + rnd() * 76, z = -26 + rnd() * 53;
    if (!layout.free(x, z, 0.6) || layout.groundY(x, z) > S.pad) continue;
    const pick = rnd(), s = 0.9 + rnd() * 1.8;
    if (pick < 0.45) decal(x, z, s, s * 0.6, rnd() * 6.28, S.pad, rnd() < 0.5 ? DECAL_CELLS.crack : DECAL_CELLS.crack2, 0.7);
    else if (pick < 0.75) decal(x, z, s, s * 0.8, rnd() * 6.28, S.pad, DECAL_CELLS.oil2, 0.6);
    else if (pick < 0.88) decal(x, z, 0.6, 0.6, 0, S.pad, DECAL_CELLS.drain, 1);
    else decal(x, z, 0.75, 0.75, rnd() * 6.28, S.pad, DECAL_CELLS.manhole, 1);
  }
  // ---- meshes ----
  const kerbMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  kerbMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.2;'); };
  kerbMat.customProgramCacheKey = () => 'street-kerb';
  const paveMat = new THREE.MeshToonMaterial({ map: pavingTex(), vertexColors: true, gradientMap: toonRamp(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  paveMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.18;'); };
  paveMat.customProgramCacheKey = () => 'street-pave';
  const out = { group, kerb: null, pave: null, decals: null, puddles: null, coll, grates };
  if (kerb.count) { out.kerb = new THREE.Mesh(kerb.geometry(), kerbMat); out.kerb.name = 'street_kerbs'; out.kerb.receiveShadow = true; out.kerb.castShadow = false; group.add(out.kerb); }
  if (pave.count) { out.pave = new THREE.Mesh(pave.geometry(), paveMat); out.pave.name = 'street_pavements'; out.pave.receiveShadow = true; group.add(out.pave); }
  if (dec.count) { out.decals = new THREE.Mesh(dec.geometry(), decalMaterial()); out.decals.name = 'street_decals'; out.decals.receiveShadow = true; out.decals.renderOrder = 1; group.add(out.decals); }
  // ---- puddles ----
  out.puddles = lite ? null : buildPuddles(group, layout, rnd);
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  if (coll.children.length) { scene.add(coll); coll.updateMatrixWorld(true); solids.add(coll); }
  out.update = (camera, sun) => { if (out.puddles && sun) out.puddles.material.uniforms.sunDir.value.copy(sun.position).sub(sun.target.position).normalize(); };
  return out;
}

// Puddles: still water (the sky in it, the sun's glint, a little of the ground through it at a steep look), a darker
// wet rim round each. One mesh: each a quad, its shape from noise in the shader.
export const PUDDLE = { sky: [0.52, 0.62, 0.74], horizon: [0.98, 0.8, 0.6], wet: [0.07, 0.07, 0.075], sun: [1.6, 1.15, 0.7] };
function buildPuddles(group, layout, rnd) {
  const B = new Builder({ kseed: 1, kscol: 3, kspos: 3 }), spots = [];
  // in the roads (where water lies: near the gutters, low spots), then the open pad
  for (const R of layout.roads) for (let k = 0; k < 2 && spots.length < SURFACE.puddles; k++) {
    const u = R.u0 + (0.2 + rnd() * 0.6) * (R.u1 - R.u0), a = (rnd() - 0.5) * (R.w - 1.4);
    const [x, z] = R.axis === 'x' ? [u, R.mid + a] : [R.mid + a, u];
    if (layout.free(x, z, 1.2) && !spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 6)) spots.push([x, z]);
  }
  for (let k = 0; k < 40 && spots.length < SURFACE.puddles + 2; k++) {
    const x = -30 + rnd() * 70, z = -24 + rnd() * 48;
    if (layout.free(x, z, 1.5) && layout.groundY(x, z) <= STREET.pad && !spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 8)) spots.push([x, z]);
  }
  // (and in the alleys: water lies longer where the sun hardly reaches)
  for (let k = 0; k < 60 && spots.length < SURFACE.puddles + 6; k++) {
    const x = -30 + rnd() * 70, z = -24 + rnd() * 48;
    if (!layout.free(x, z, 0.8) || layout.groundY(x, z) > STREET.pad || spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) continue;
    const narrow = Math.min(layout.lane(x, z, 1, 0) + layout.lane(x, z, -1, 0), layout.lane(x, z, 0, 1) + layout.lane(x, z, 0, -1));
    if (narrow < STREET.alley) spots.push([x, z]);
  }
  for (const [x, z] of spots) { const w = 1.6 + rnd() * 1.6, d = w * (0.5 + rnd() * 0.4); B.set('kseed', rnd() * 100); B.ground(x, z, w, d, rnd() * 3.14, STREET.pad + 0.004, [0, 0, 1, 1]); }
  if (!B.count) return null;
  const P = PUDDLE, v3 = (a) => new THREE.Vector3(...a);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
    uniforms: { ...THREE.UniformsLib.fog, signK: { value: 1.4 }, sunDir: { value: new THREE.Vector3(0.4, 0.3, 0.5).normalize() }, sky: { value: v3(P.sky) }, horizon: { value: v3(P.horizon) }, wet: { value: v3(P.wet) }, sunCol: { value: v3(P.sun) } },
    vertexShader: `attribute float kseed; attribute vec3 kscol; attribute vec3 kspos; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec3 vSC; varying vec3 vSP;
#include <fog_pars_vertex>
void main() { vUv = uv; vS = kseed; vSC = kscol; vSP = kspos; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform vec3 sunDir, sky, horizon, wet, sunCol; uniform float signK; varying vec2 vUv; varying vec3 vW; varying float vS; varying vec3 vSC; varying vec3 vSP;
#include <fog_pars_fragment>
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q) + (n(vUv * 4.0 + vS) - 0.5) * 0.55 + (n(vUv * 11.0 - vS) - 0.5) * 0.18;
  float water = 1.0 - smoothstep(0.55, 0.62, r), rim = (1.0 - smoothstep(0.62, 0.95, r)) * (1.0 - water);
  if (water + rim < 0.01) discard;
  vec3 V = normalize(cameraPosition - vW), R = reflect(-V, vec3(0.0, 1.0, 0.0));
  float fres = 0.04 + 0.96 * pow(1.0 - max(V.y, 0.0), 5.0);
  vec3 env = mix(horizon, sky, pow(clamp(R.y, 0.0, 1.0), 0.6));
  float s = max(dot(R, normalize(sunDir)), 0.0);
  // (the sky in it, darker than the sky itself and broken by faint ripples; the low sun's glint)
  float rip = n(vW.xz * 6.0 + vS) * 0.5 + n(vW.xz * 17.0) * 0.5;
  vec3 col = mix(wet, env * (0.55 + 0.2 * rip), 0.08 + 0.55 * fres) + sunCol * (pow(s, 400.0) * 6.0 + pow(s, 24.0) * 0.2 * fres);
  // the nearest lit sign in it: its mirror image under the ground, drawn out long and broken by the ripples
  if (dot(vSC, vSC) > 0.0) {
    vec3 a = normalize(vW - cameraPosition), b = normalize(vec3(vSP.x, 2.0 * ${STREET.pad.toFixed(3)} - vSP.y, vSP.z) - cameraPosition);
    vec3 side = normalize(cross(b, vec3(0.0, 1.0, 0.0)));
    float hx = abs(dot(a - b, side)), vy = abs(dot(a - b, cross(side, b)));
    float img = (1.0 - smoothstep(0.012, 0.05, hx + (rip - 0.5) * 0.02)) * (1.0 - smoothstep(0.05, 0.22, vy));
    col += vSC * img * signK * (0.35 + 0.65 * fres);
  }
  gl_FragColor = vec4(col, water * 0.92 + rim * 0.35);
  if (water < 0.5) gl_FragColor = vec4(wet, rim * 0.35 + water * 0.92);
  #include <fog_fragment>
}`,
  });
  const m = new THREE.Mesh(B.geometry(), mat); m.name = 'street_puddles'; m.renderOrder = 2;
  // (the signs are made after the ground: given here once they are, street/index.js)
  m.userData.spots = spots.map(([x, z], i) => [x, z, 0.9]); // (where they are, about how big: the footsteps' splash)
  m.userData.reflect = (signs) => {
    const g = m.geometry, C = g.attributes.kscol, Pp = g.attributes.kspos;
    spots.forEach(([x, z], i) => {
      let best = null, bd = 11;
      for (const s of signs) { const d = Math.hypot(s.pos.x - x, s.pos.z - z); if (d < bd) { bd = d; best = s; } }
      for (let v = i * 4; v < i * 4 + 4; v++) { if (best) { C.setXYZ(v, ...best.col); Pp.setXYZ(v, best.pos.x, best.pos.y, best.pos.z); } }
    });
    C.needsUpdate = Pp.needsUpdate = true;
  };
  group.add(m);
  return m;
}
