// Dessert, Phase 3: the buildings. Each building in the masterplan is built from its design (architecture.js)
// as its own object, named by its id, in BUILDINGS > LABELLED_BUILDINGS or UNLABELLED_BUILDINGS, at its fitted
// place and turn. Inside it, each part is its own component (a mesh per material):
//   WALLS (thick masonry with real openings), ROOF (slabs), PARAPET (parapets, copings, crenellations, ledges),
//   DOORS, WINDOWS (recessed shutters and dark glass, sills and lintels), STAIRS, DETAILS (balconies, awnings,
//   canopies, spouts, rooftop jars and vents).
// Walls, roofs, parapets, doors, windows, stairs, balconies and canopies are solid (collision); the small
// trims (sills, lintels, spouts, awnings, brackets) are seen only (userData.ghost).
//
// The walls lean in a little as they rise (batter) and their faces are gently uneven: a smooth displacement
// field over the building, so pieces that meet still meet. Plaster is painted at load (canvas), tinted per
// building, darker near the ground.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as P from './masterplan.js';
import { design, sideLine, SIDES } from './architecture.js';

const GRID = 1.4; // wall faces are also cut every GRID metres along, so the unevenness shows
// The hand-built look (estimates): outside corners worn round (a radius per building between these, m), parapets and
// copings sagging up to `sag` m, and the walls' faces bulging up to `bulge` m.
export const FORM = { corner: [0.17, 0.32], sag: 0.06, bulge: 0.065 };
const COMPONENTS = ['WALLS', 'ROOF', 'PARAPET', 'DOORS', 'WINDOWS', 'STAIRS', 'DETAILS', 'INTERIOR'];

function hash(ix, iy, iz, seed) {
  let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise3(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash(ix + i, iy + j, iz + k, seed);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), sx), L(c(0, 1, 0), c(1, 1, 0), sx), sy), L(L(c(0, 0, 1), c(1, 0, 1), sx), L(c(0, 1, 1), c(1, 1, 1), sx), sy), sz);
}

// ---- Materials (shared by every building; textures painted once) --------------------------------------------

function canvasTex(size, draw) {
  if (typeof document === 'undefined') return null; // (built outside a browser, for the tests: no textures)
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function grain(x, S, amt, seed) {
  const img = x.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const p = i / 4, px = p % S, py = (p / S) | 0;
    const n = (hash(px, py, 0, seed) - 0.5) * amt + (noise3(px / 24, py / 24, 0, seed + 1) - 0.5) * amt * 0.6;
    d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.85;
  }
  x.putImageData(img, 0, 0);
}
// Mud plaster: light (the building's tint colours it), trowel sweeps, hairline cracks, stains and grit.
function plasterTexture() {
  return canvasTex(512, (x, S) => {
    x.fillStyle = '#f1e4cc'; x.fillRect(0, 0, S, S);
    grain(x, S, 16, 11);
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const wrap = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) fn(ox, oy); };
    for (let k = 0; k < 70; k++) { // trowel sweeps
      const cx = rnd() * S, cy = rnd() * S, r = 20 + rnd() * 50, a0 = rnd() * 6, light = rnd() < 0.5;
      wrap((ox, oy) => { x.strokeStyle = light ? 'rgba(255,250,240,0.06)' : 'rgba(120,95,60,0.035)'; x.lineWidth = 10 + rnd() * 14; x.beginPath(); x.arc(cx + ox, cy + oy, r * 2, a0, a0 + 0.35 + rnd() * 0.4); x.stroke(); });
    }
    for (let k = 0; k < 18; k++) { // stains
      const cx = rnd() * S, cy = rnd() * S, r = 18 + rnd() * 60;
      wrap((ox, oy) => { const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r); g.addColorStop(0, 'rgba(130,100,60,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2); });
    }
    x.strokeStyle = 'rgba(90,65,40,0.22)'; x.lineWidth = 1;
    for (let k = 0; k < 5; k++) { // hairline cracks
      let px = rnd() * S, py = rnd() * S;
      x.beginPath(); x.moveTo(px, py);
      for (let s = 0; s < 8; s++) { px += (rnd() - 0.5) * 18; py += 4 + rnd() * 10; x.lineTo(px, py); }
      x.stroke();
    }
    for (let k = 0; k < 500; k++) { const v = 150 + rnd() * 60; x.fillStyle = `rgba(${v},${v * 0.82},${v * 0.6},0.5)`; x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2); }
  });
}
// Roof: packed mud, smoother and darker, with a few cracks and patches.
function roofTexture() {
  return canvasTex(256, (x, S) => {
    x.fillStyle = '#dcc7a2'; x.fillRect(0, 0, S, S);
    grain(x, S, 20, 21);
    let seed = 9;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.strokeStyle = 'rgba(95,70,45,0.3)'; x.lineWidth = 1;
    for (let k = 0; k < 14; k++) { let px = rnd() * S, py = rnd() * S; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 5; s++) { px += (rnd() - 0.5) * 30; py += (rnd() - 0.5) * 30; x.lineTo(px, py); } x.stroke(); }
    for (let k = 0; k < 10; k++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,245,225' : '120,95,60'},0.08)`; x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 10 + rnd() * 30, 8 + rnd() * 20, rnd() * 3, 0, Math.PI * 2); x.fill(); }
  });
}
// Wood: weathered vertical planks with grain and nail heads.
function woodTexture() {
  return canvasTex(256, (x, S) => {
    x.fillStyle = '#8c5e3a'; x.fillRect(0, 0, S, S);
    const planks = 5, pw = S / planks;
    let seed = 13;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < planks; i++) { const v = (rnd() - 0.5) * 34; x.fillStyle = `rgba(${v > 0 ? '255,230,200' : '40,22,10'},${Math.abs(v) / 120})`; x.fillRect(i * pw, 0, pw, S); }
    x.strokeStyle = 'rgba(50,30,15,0.25)'; x.lineWidth = 1;
    for (let k = 0; k < 60; k++) { const px = rnd() * S; x.beginPath(); for (let py = 0; py <= S; py += 16) x.lineTo(px + Math.sin(py / 40 + k) * 2, py); x.stroke(); }
    x.strokeStyle = 'rgba(30,16,6,0.7)'; x.lineWidth = 3;
    for (let i = 0; i <= planks; i++) { x.beginPath(); x.moveTo(i * pw, 0); x.lineTo(i * pw, S); x.stroke(); }
    x.fillStyle = 'rgba(40,30,25,0.8)';
    for (let i = 0; i < planks; i++) for (const py of [S * 0.12, S * 0.88]) { x.beginPath(); x.arc(i * pw + pw / 2, py, 2, 0, Math.PI * 2); x.fill(); }
  });
}

let _mats = null;
export function materials() {
  if (_mats) return _mats;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true, ...o });
  const plaster = plasterTexture(), roof = roofTexture(), wood = woodTexture();
  _mats = {
    plaster: { mat: std({ map: plaster }), tile: 2.5 },
    roof: { mat: std({ map: roof }), tile: 3 },
    wood: { mat: std({ map: wood, roughness: 0.9 }), tile: 1.1 },
    shutter: { mat: std({ map: wood, color: 0x9a8a7a, roughness: 0.9 }), tile: 0.8 },
    glass: { mat: std({ color: 0x2a1e16, roughness: 0.55 }), tile: 1 },
    clay: { mat: std({ color: 0xb87a52, roughness: 0.85 }), tile: 1 },
    cloth0: { mat: std({ color: 0xd9c8a6, side: THREE.DoubleSide }), tile: 1 },
    cloth1: { mat: std({ color: 0xa6533a, side: THREE.DoubleSide }), tile: 1 },
    cloth2: { mat: std({ color: 0x5b7a8c, side: THREE.DoubleSide }), tile: 1 },
  };
  return _mats;
}

// The building's tint (plaster colour): sandstone and mud-plaster tones, seeded by id.
function tintOf(id) {
  const k = [...id].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5);
  const tones = [[0.93, 0.83, 0.64], [0.9, 0.78, 0.58], [0.95, 0.87, 0.7], [0.88, 0.74, 0.55], [0.92, 0.8, 0.62], [0.86, 0.72, 0.52], [0.94, 0.85, 0.68]];
  const t = tones[k % tones.length], j = ((k >>> 4) % 100) / 100 * 0.04 - 0.02;
  return t.map((v) => v + j);
}

// ---- Geometry helpers (in the building's plan frame: x, y on the ground, z up) -------------------------------

function boxGeo(x0, x1, y0, y1, z0, z1) {
  const w = x1 - x0, d = y1 - y0, h = z1 - z0;
  if (w < 0.005 || d < 0.005 || h < 0.005) return null;
  const g = new THREE.BoxGeometry(w, d, h);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g.toNonIndexed();
}
// A wall (or parapet) in a side's frame: cells between the cuts `tc` (along) and `zc` (up), from w0 to w1
// through it; `solid(t, z)` says whether the cell round a point is wall (else an opening). Its outer and inner
// faces (the inner one only between `inner`'s ends), and the faces round its ends and openings (reveals). Corners shared exactly between cells. Faces
// buried in other masonry (an end against another wall: `hideEnd(end, z)`; a top under a parapet:
// `hideTop(t)`) are left out: they would share an edge with the face you see and show along it.
function gridWall(F, tc, zc, w0, w1, solid, { bottom = true, hideEnd = () => false, hideTop = () => false, inner = [-Infinity, Infinity], ws = [] } = {}) {
  // (ws: cuts through the thickness, for the faces across it: a corner rounded through them keeps its shape)
  const WS = [w0, ...ws.filter((w) => w > w0 + 1e-4 && w < w1 - 1e-4), w1];
  const pos = [], nor = [];
  const o = F(0, 0, 0), et = F(1, 0, 0).map((v, i) => v - o[i]), eo = F(0, -1, 0).map((v, i) => v - o[i]);
  const quad = (a, b, c, d, n) => {
    const u = b.map((v, i) => v - a[i]), v = c.map((x, i) => x - a[i]);
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const tri = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const p of tri) { pos.push(...p); nor.push(...n); }
  };
  const nt = tc.length - 1, nz = zc.length - 1, S = [];
  for (let i = 0; i < nt; i++) { S.push([]); for (let j = 0; j < nz; j++) S[i].push(solid((tc[i] + tc[i + 1]) / 2, (zc[j] + zc[j + 1]) / 2)); }
  const neg = (n) => n.map((v) => -v);
  for (let i = 0; i < nt; i++) for (let j = 0; j < nz; j++) {
    if (!S[i][j]) continue;
    const t0 = tc[i], t1 = tc[i + 1], z0 = zc[j], z1 = zc[j + 1];
    quad(F(t0, w0, z0), F(t1, w0, z0), F(t1, w0, z1), F(t0, w0, z1), eo); // outer face
    if (t0 >= inner[0] - 1e-6 && t1 <= inner[1] + 1e-6) quad(F(t0, w1, z0), F(t1, w1, z0), F(t1, w1, z1), F(t0, w1, z1), neg(eo)); // inner face (not where it runs into a side wall)
    const zm = (z0 + z1) / 2;
    for (let k = 0; k < WS.length - 1; k++) {
      const a = WS[k], b = WS[k + 1];
      if ((i === 0 && !hideEnd(0, zm)) || (i > 0 && !S[i - 1][j])) quad(F(t0, a, z0), F(t0, b, z0), F(t0, b, z1), F(t0, a, z1), neg(et));
      if ((i === nt - 1 && !hideEnd(1, zm)) || (i < nt - 1 && !S[i + 1][j])) quad(F(t1, a, z0), F(t1, b, z0), F(t1, b, z1), F(t1, a, z1), et);
      if ((j === 0 && bottom && z0 > 1e-6) || (j > 0 && !S[i][j - 1])) quad(F(t0, a, z0), F(t1, a, z0), F(t1, b, z0), F(t0, b, z0), [0, 0, -1]);
      if ((j === nz - 1 && !hideTop((t0 + t1) / 2)) || (j < nz - 1 && !S[i][j + 1])) quad(F(t0, a, z1), F(t1, a, z1), F(t1, b, z1), F(t0, b, z1), [0, 0, 1]);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
// The frame of a block's side: (t along it, w inward from its outer face, z) -> plan (x, y, z).
function sideFrame(bl, side) {
  if (side === 'S') return (t, w, z) => [t, bl.y0 + w, z];
  if (side === 'N') return (t, w, z) => [t, bl.y1 - w, z];
  if (side === 'W') return (t, w, z) => [bl.x0 + w, t, z];
  return (t, w, z) => [bl.x1 - w, t, z];
}
// How far a plan point is out beyond a block's side.
const outward = (bl, side, x, y) => Math.max(0, side === 'S' ? bl.y0 - y : side === 'N' ? y - bl.y1 : side === 'W' ? bl.x0 - x : x - bl.x1);
// A box given in a side's frame.
function sideBox(F, t0, t1, w0, w1, z0, z1, seg = 0) {
  const a = F(t0, w0, z0), b = F(t1, w1, z1);
  return boxGeo(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), z0, z1, seg);
}
// A flat shape (in t, z) pushed through from w0 to w1 in a side's frame (arches).
function sideExtrude(F, shape, w0, w1, curveSegments = 8) {
  let g = new THREE.ExtrudeGeometry(shape, { depth: w1 - w0, bevelEnabled: false, curveSegments });
  if (g.index) g = g.toNonIndexed();
  const Pp = g.attributes.position, N = g.attributes.normal;
  const o = F(0, 0, 0), et = F(1, 0, 0), ez = F(0, 0, 1), ew = F(0, 1, 0);
  const lin = [et, ez, ew].map((v) => v.map((c, i) => c - o[i])); // images of shape x (t), shape y (z), depth (w)
  const det = lin[0][0] * (lin[1][1] * lin[2][2] - lin[1][2] * lin[2][1]) - lin[0][1] * (lin[1][0] * lin[2][2] - lin[1][2] * lin[2][0]) + lin[0][2] * (lin[1][0] * lin[2][1] - lin[1][1] * lin[2][0]);
  for (let i = 0; i < Pp.count; i++) {
    const p = F(Pp.getX(i), w0 + Pp.getZ(i), Pp.getY(i));
    Pp.setXYZ(i, p[0], p[1], p[2]);
    const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
    N.setXYZ(i, lin[0][0] * nx + lin[1][0] * ny + lin[2][0] * nz, lin[0][1] * nx + lin[1][1] * ny + lin[2][1] * nz, lin[0][2] * nx + lin[1][2] * ny + lin[2][2] * nz);
  }
  if (det < 0) { // mirrored: turn each triangle back round
    for (const name of ['position', 'normal', 'uv']) {
      const A = g.attributes[name], k = A.itemSize;
      for (let i = 0; i < A.count; i += 3) for (let c = 0; c < k; c++) { const t = A.array[(i + 1) * k + c]; A.array[(i + 1) * k + c] = A.array[(i + 2) * k + c]; A.array[(i + 2) * k + c] = t; }
    }
  }
  g.deleteAttribute('uv');
  return g;
}
// The part of an opening's top above an arch: a rectangle with a half disc cut out (t0..t1, zs..zs + r).
function spandrelShape(t0, t1, zs) {
  const r = (t1 - t0) / 2, c = (t0 + t1) / 2, s = new THREE.Shape();
  s.moveTo(t0, zs); s.lineTo(t0, zs + r); s.lineTo(t1, zs + r); s.lineTo(t1, zs);
  s.absarc(c, zs, r, 0, Math.PI, false);
  return s;
}
// An opening's outline (for doors and glass): a rectangle, topped with a half disc when arched.
function openingShape(t0, t1, z0, z1, arch) {
  const s = new THREE.Shape(), r = (t1 - t0) / 2;
  s.moveTo(t0, z0); s.lineTo(t1, z0);
  if (arch) { s.lineTo(t1, z1 - r); s.absarc((t0 + t1) / 2, z1 - r, r, 0, Math.PI, false); } else { s.lineTo(t1, z1); s.lineTo(t0, z1); }
  s.lineTo(t0, z0);
  return s;
}
function lathe(points, segs, x, y, z) {
  let g = new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), segs);
  if (g.index) g = g.toNonIndexed();
  g.rotateX(Math.PI / 2); // (lathe's axis is y: stand it on z)
  g.translate(x, y, z);
  return g;
}

// A slab (rect [x0, x1, y0, y1], from z0 to z1) with rectangular holes cut out: boxes in strips between the holes'
// edges.
function slabBoxes(rect, holes, z0, z1) {
  const hs = holes.map((h) => [Math.max(h[0], rect[0]), Math.min(h[1], rect[1]), Math.max(h[2], rect[2]), Math.min(h[3], rect[3])]).filter((h) => h[1] > h[0] + 1e-3 && h[3] > h[2] + 1e-3);
  if (!hs.length) return [boxGeo(rect[0], rect[1], rect[2], rect[3], z0, z1)].filter(Boolean);
  const ys = [...new Set([rect[2], rect[3], ...hs.flatMap((h) => [h[2], h[3]])])].sort((a, c) => a - c);
  const xs = [...new Set([rect[0], rect[1], ...hs.flatMap((h) => [h[0], h[1]])])].sort((a, c) => a - c);
  const out = [];
  for (let j = 0; j < ys.length - 1; j++) {
    const ym = (ys[j] + ys[j + 1]) / 2;
    let run = null;
    for (let i = 0; i < xs.length - 1; i++) {
      const xm = (xs[i] + xs[i + 1]) / 2, solid = !hs.some((h) => xm > h[0] && xm < h[1] && ym > h[2] && ym < h[3]);
      if (solid && run === null) run = xs[i];
      if ((!solid || i === xs.length - 2) && run !== null) { out.push(boxGeo(run, solid ? xs[i + 1] : xs[i], ys[j], ys[j + 1], z0, z1)); run = null; }
    }
  }
  return out.filter(Boolean);
}

// ---- Building one building -----------------------------------------------------------------------------------

// Builds building b (a masterplan entry) and returns its group (plan frame turned into place).
export function buildBuilding(b, { scaleName = P.SITE.use, weather = true } = {}) {
  const M = materials(), D = design(b), hw = b.w / 2, hd = b.d / 2;
  const parts = {}; // component -> key ('mat' or 'mat~' for seen-only) -> [geometry]
  const add = (comp, mat, g, ghost = false) => { if (g) ((parts[comp] ??= {})[mat + (ghost ? '~' : '')] ??= []).push(g); };

  // Which sides of which blocks have walls: a side is left out when another block of the building stands
  // against all of it and is higher (or as high and listed first): that block's wall is the wall there.
  const covers = (bi, side, minH, strict) => {
    const bl = D.blocks[bi], L = sideLine(bl, side), F = sideFrame(bl, side);
    const pts = []; for (let t = L.a0 + 0.12; t < L.a1 - 0.1; t += 0.25) pts.push(t);
    return pts.map((t) => {
      const [x, y] = F(t, -0.05, 0);
      return D.blocks.some((o, oi) => oi !== bi && !o.open && (o.zb ?? 0) <= (bl.zb ?? 0) + 1e-6 && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1 && (strict ? (o.h > minH + 1e-6 || (Math.abs(o.h - minH) < 1e-6 && oi < bi)) : o.h >= minH - 1e-6));
    });
  };
  const hasWall = D.blocks.map((bl, bi) => Object.fromEntries(SIDES.map((s) => [s, !covers(bi, s, bl.h, true).every(Boolean)])));

  // Rounded corners (no two buildings alike: a radius of their own): each outside corner of a block where both its
  // walls stand and no other block of the building butts against it is worn round, through its walls, parapet,
  // coping and roof edge (in the merge below). The walls are cut at the curve, along and through.
  const R0 = FORM.corner[0] + (noise3(b.w * 3.1, b.d * 2.3, b.h, [...b.id].reduce((a, c) => a + c.charCodeAt(0), 0)) * (FORM.corner[1] - FORM.corner[0]));
  const inOther = (bi, x, y) => D.blocks.some((o, oi) => oi !== bi && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1);
  const corners = []; // { cx, cy, sx, sy, R, z0, z1 }
  const roundAt = {}; // block+side -> [round at its a0 end, at its a1 end]
  D.blocks.forEach((bl, bi) => {
    const R = Math.min(R0, bl.T - 0.05);
    if (R < 0.08 || bl.slope) return;
    for (const [cx, cy, sx, sy, s1, s2] of [[bl.x0, bl.y0, 1, 1, 'W', 'S'], [bl.x1, bl.y0, -1, 1, 'E', 'S'], [bl.x0, bl.y1, 1, -1, 'W', 'N'], [bl.x1, bl.y1, -1, -1, 'E', 'N']]) {
      if (!hasWall[bi][s1] || !hasWall[bi][s2] || inOther(bi, cx - sx * 0.1, cy + sy * 0.3) || inOther(bi, cx + sx * 0.3, cy - sy * 0.1)) continue;
      corners.push({ cx, cy, sx, sy, R, z0: (bl.zb ?? 0) - 0.01, z1: bl.h + (bl.parapet || 0) + 0.7 });
      ((roundAt[`${bi}${s2}`] ??= [0, 0])[sx > 0 ? 0 : 1] = R);
    }
  });
  const roundCuts = (bi, side, a0, a1) => {
    const r = roundAt[`${bi}${side}`];
    if (!r) return [];
    const out = [];
    for (const k of [1, 2, 3]) { if (r[0]) out.push(key(a0 + (r[0] * k) / 3)); if (r[1]) out.push(key(a1 - (r[1] * k) / 3)); }
    return out;
  };
  const roundWs = (bi, side) => { const r = roundAt[`${bi}${side}`]; const R = r ? Math.max(r[0], r[1]) : 0; return R ? [R / 3, (2 * R) / 3, R].map(key) : []; };

  // Every wall and parapet face is one grid of cells, cut at heights the whole building shares (each floor,
  // sill, lintel, arch spring, roof and parapet height) and, along it, at its openings' edges, its parapet's
  // ends and every GRID metres. Faces that meet then share their corners exactly (no T-junctions, which
  // show as hairline cracks), and the unevenness below never opens them.
  const key = (v) => Math.round(v * 1e4) / 1e4;
  const wallTopOf = (bl) => (bl.eave ? bl.h - bl.slab : bl.slope ? bl.h - 0.5 : bl.h);
  const ZG = new Set([0]);
  for (const bl of D.blocks) { ZG.add(key(bl.zb ?? 0)); ZG.add(key(wallTopOf(bl))); ZG.add(key(bl.h)); if (bl.parapet && !bl.open) ZG.add(key(bl.h + bl.parapet)); }
  for (const o of D.openings) { ZG.add(key(o.z0)); ZG.add(key(o.z1)); if (o.arch) ZG.add(key(o.z1 - o.w / 2)); }
  const zCuts = (lo, hi) => [lo, ...[...ZG].filter((z) => z > lo + 1e-4 && z < hi - 1e-4).sort((p, q) => p - q), hi];

  // Parapet runs of each block side (where no neighbour at least as high stands against it, and not where an
  // outside stair comes up), worked out first: the wall below is cut at their ends too.
  const runsOf = (bi, side) => {
    const bl = D.blocks[bi], L = sideLine(bl, side), cov = covers(bi, side, bl.h, false);
    const gaps = D.extras.filter((e) => e.kind === 'stair' && e.b === bi && e.side === side).map((e) => {
      const top = side === 'W' || side === 'E' ? (e.up > 0 ? e.y1 : e.y0) : (e.up > 0 ? e.x1 : e.x0);
      return e.up > 0 ? [top - 1.1, top + 1] : [top - 1, top + 1.1];
    });
    let runs = [], start = null;
    const ts = []; for (let t = L.a0 + 0.12, k = 0; t < L.a1 - 0.1; t += 0.25, k++) ts.push([t, cov[k]]);
    const free = (t, c) => !c && !gaps.some(([g0, g1]) => t > g0 && t < g1);
    for (const [t, c] of ts) { if (free(t, c)) { if (start === null) start = t; } else if (start !== null) { runs.push([start, t]); start = null; } }
    if (start !== null) runs.push([start, L.a1]);
    runs = runs.map(([r0, r1]) => [Math.abs(r0 - (L.a0 + 0.12)) < 0.01 ? L.a0 : key(r0 - 0.12), r1 >= L.a1 - 1e-6 ? L.a1 : key(r1 - 0.13)]);
    // (W and E runs stop at the S and N walls' inner faces, as the walls do)
    if (side === 'W' || side === 'E') runs = runs.map(([r0, r1]) => [Math.max(r0, L.a0 + bl.T), Math.min(r1, L.a1 - bl.T)]).filter(([r0, r1]) => r1 - r0 > 0.05);
    return runs;
  };
  const runs = D.blocks.map((bl, bi) => Object.fromEntries(SIDES.map((s) => [s, (bl.parapet > 0 && !bl.open) || bl.crenel ? runsOf(bi, s) : []])));

  const wallCuts = {}; // block+side -> the cuts along its wall (its parapet shares them)
  D.blocks.forEach((bl, bi) => {
    const zb = bl.zb ?? 0, T = bl.T, wallTop = wallTopOf(bl);
    for (const side of SIDES) {
      if (!hasWall[bi][side]) continue;
      const L = sideLine(bl, side), F = sideFrame(bl, side);
      // W and E walls run between the S and N walls (where those stand)
      let a0 = L.a0, a1 = L.a1;
      if (side === 'W' || side === 'E') { if (hasWall[bi].S) a0 += T; if (hasWall[bi].N) a1 -= T; }
      const holes = D.openings.filter((o) => o.b === bi && o.side === side).map((o) => ({ ...o, t0: key(o.at - o.w / 2), t1: key(o.at + o.w / 2) }));
      const top = side === 'N' && bl.slope ? bl.h : wallTop;
      const inArch = (t) => holes.some((h) => h.arch && t > h.t0 - 1e-4 && t < h.t1 + 1e-4);
      // (an S or N wall's inner face starts where the W and E walls' inner faces are)
      const inner = side === 'S' || side === 'N' ? [key(a0 + (hasWall[bi].W ? T : 0)), key(a1 - (hasWall[bi].E ? T : 0))] : [a0, a1];
      const tc = [...new Set([a0, a1, ...inner, ...holes.flatMap((h) => [h.t0, h.t1]), ...runs[bi][side].flat()].map(key))].filter((t) => t >= a0 - 1e-6 && t <= a1 + 1e-6);
      for (let k = Math.ceil(a0 / GRID + 1e-6); k * GRID < a1 - 1e-6; k++) if (!inArch(k * GRID)) tc.push(key(k * GRID));
      tc.push(...roundCuts(bi, side, a0, a1));
      const T_ = [...new Set(tc)].sort((p, q) => p - q), Z_ = zCuts(zb, top);
      wallCuts[`${bi}${side}`] = T_;
      // (an end is buried when it runs into this block's S or N wall, or into another block's masonry)
      const we = side === 'W' || side === 'E';
      const hideEnd = (end, zm) => {
        if (we && (end === 0 ? hasWall[bi].S : hasWall[bi].N)) return true;
        const [x, y] = F(end === 0 ? a0 - 0.03 : a1 + 0.03, T / 2, zm);
        return D.blocks.some((o, oi) => oi !== bi && !o.open && (o.zb ?? 0) <= zm && o.h >= zm && x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1);
      };
      const hideTop = (tm) => runs[bi][side].some(([r0, r1]) => tm > r0 && tm < r1) && !bl.open && bl.parapet > 0;
      add('WALLS', 'plaster', gridWall(F, T_, Z_, 0, T, (tm, zm) => !holes.some((h) => tm > h.t0 && tm < h.t1 && zm > h.z0 && zm < h.z1), { hideEnd, hideTop, inner, ws: roundWs(bi, side) }));
      for (const h of holes) {
        const r = (h.t1 - h.t0) / 2, inner = h.kind === 'door' || h.kind === 'gate' ? T * 0.45 : T * 0.6;
        if (h.arch) add('WALLS', 'plaster', sideExtrude(F, spandrelShape(h.t0, h.t1, h.z1 - r), 0, T, 10));
        if (h.open && !h.leaf) continue;
        if (h.leaf) {
          // an open door: its leaves swung back into the room against the reveal (seen only: you walk past
          // them), with the step and the lintel
          const leaves = h.leaves ?? 1, lw = (h.t1 - h.t0) / leaves, top = h.arch ? h.z1 - (h.t1 - h.t0) / 2 : h.z1;
          for (let k = 0; k < leaves; k++) {
            const tt = k === 0 ? h.t0 + 0.01 : h.t1 - 0.08;
            add('DOORS', 'wood', sideBox(F, tt, tt + 0.07, inner, inner + lw - 0.02, h.z0 + 0.02, top - 0.02), true);
          }
          if (h.z0 === zb) add('DOORS', 'plaster', sideBox(F, h.t0 - 0.12, h.t1 + 0.12, -0.22, inner, zb, zb + 0.07), true);
          if (!h.arch) add('DOORS', 'wood', sideBox(F, h.t0 - 0.18, h.t1 + 0.18, -0.04, T * 0.5, h.z1, h.z1 + 0.16), true);
          continue;
        }
        if (h.kind === 'door' || h.kind === 'gate') {
          // the door: planks set back in the opening (two leaves for a wide one), a stone step, a lintel
          const leaves = h.leaves ?? 1, lw = (h.t1 - h.t0) / leaves;
          for (let k = 0; k < leaves; k++) {
            const s0 = h.t0 + k * lw + (leaves > 1 ? 0.01 : 0), s1 = h.t0 + (k + 1) * lw - (leaves > 1 ? 0.01 : 0);
            if (h.arch) {
              // an arched door: the leaves cut from the arched outline (one piece; a dark seam between leaves)
              if (k === 0) add('DOORS', 'wood', sideExtrude(F, openingShape(h.t0, h.t1, h.z0, h.z1, true), inner, inner + 0.07, 10));
              if (k > 0) add('DOORS', 'shutter', sideBox(F, s0 - 0.03, s0 + 0.01, inner - 0.01, inner, h.z0, h.z1 - (h.t1 - h.t0) / 2), true);
            } else add('DOORS', 'wood', sideBox(F, s0, s1, inner, inner + 0.07, h.z0, h.z1));
            add('DOORS', 'shutter', sideBox(F, s0 + 0.08, s1 - 0.08, inner - 0.02, inner, h.z0 + 0.9, h.z0 + 1.0), true); // a rail
          }
          if (h.z0 === zb) add('DOORS', 'plaster', sideBox(F, h.t0 - 0.12, h.t1 + 0.12, -0.22, inner, zb, zb + 0.07), true);
          if (!h.arch) add('DOORS', 'wood', sideBox(F, h.t0 - 0.18, h.t1 + 0.18, -0.04, T * 0.5, h.z1, h.z1 + 0.16), true);
        } else {
          // a window or slit: dark glass or a shutter set back, a sill, and a lintel over square ones
          const mat = h.kind === 'slit' || D.windowStyle === 'void' ? 'glass' : 'shutter';
          add('WINDOWS', mat, sideExtrude(F, openingShape(h.t0, h.t1, h.z0, h.z1, h.arch), inner, inner + 0.04, 10));
          if (h.kind !== 'slit') add('WINDOWS', 'plaster', sideBox(F, h.t0 - 0.06, h.t1 + 0.06, -0.05, T * 0.6, h.z0 - 0.06, h.z0), true);
          if (D.lintels && !h.arch && h.kind !== 'slit') add('WINDOWS', 'wood', sideBox(F, h.t0 - 0.12, h.t1 + 0.12, -0.03, T * 0.4, h.z1, h.z1 + 0.12), true);
        }
      }
    }

    // The roof: a slab over the walls' tops inside the parapets (run under them, and out to the block's edge
    // where no parapet stands, 1 cm above the walls so it never shares a face with them), or one that overhangs
    // a little, or boards sloping down to the south.
    if (!bl.open) {
      const W = hasWall[bi];
      if (bl.slope) {
        const g = boxGeo(bl.x0 - 0.15, bl.x1 + 0.15, bl.y0 - 0.25, bl.y1 + 0.1, 0, 0.08);
        const Pp = g.attributes.position;
        for (let i = 0; i < Pp.count; i++) Pp.setZ(i, Pp.getZ(i) + bl.h - 0.5 + ((Pp.getY(i) - bl.y0) / (bl.y1 - bl.y0)) * 0.5);
        g.computeVertexNormals();
        add('ROOF', 'wood', g);
      } else if (bl.eave) {
        const o = 0.08;
        for (const g of slabBoxes([bl.x0 - (W.W ? o : 0), bl.x1 + (W.E ? o : 0), bl.y0 - (W.S ? o : 0), bl.y1 + (W.N ? o : 0)], D.roofHoles?.[bi] ?? [], bl.h - bl.slab, bl.h)) add('ROOF', 'roof', g);
      } else {
        const inset = (s) => (W[s] && runs[bi][s].length ? T - 0.06 : 0);
        for (const g of slabBoxes([bl.x0 + inset('W'), bl.x1 - inset('E'), bl.y0 + inset('S'), bl.y1 - inset('N')], D.roofHoles?.[bi] ?? [], bl.h - bl.slab, bl.h + 0.012)) add('ROOF', 'roof', g);
      }
    }

    // Parapets (the walls carried up, as thick), a coping along their tops (W and E copings between the S and
    // N ones), and crenellations (merlons) where the building has them; a walled yard's stand on a coping on
    // its walls.
    const p = bl.open ? 0 : bl.parapet;
    for (const side of SIDES) {
      const F = sideFrame(bl, side), we = side === 'W' || side === 'E';
      for (const [r0, r1] of runs[bi][side]) {
        if (bl.open && !hasWall[bi][side]) continue;
        const z0 = bl.h + p;
        if (p > 0) {
          const tc = [r0, r1, ...(wallCuts[`${bi}${side}`] ?? []).filter((t) => t > r0 + 1e-6 && t < r1 - 1e-6)];
          for (let k = Math.ceil(r0 / GRID + 1e-6); k * GRID < r1 - 1e-6; k++) tc.push(key(k * GRID));
          const runOn = (s2, t) => runs[bi][s2].some(([q0, q1]) => t >= q0 - 1e-6 && t <= q1 + 1e-6);
          const L = sideLine(bl, side);
          // (a W or E parapet's ends meet the S and N parapets' inner faces where those stand)
          const hideEnd = (end) => we && runOn(end === 0 ? 'S' : 'N', side === 'W' ? L.fixed + T / 2 : L.fixed - T / 2) && Math.abs((end === 0 ? r0 : r1) - (end === 0 ? L.a0 + T : L.a1 - T)) < 1e-6;
          add('PARAPET', 'plaster', gridWall(F, [...new Set(tc)].sort((a, c) => a - c), zCuts(bl.h, z0), 0, T, () => true, { bottom: false, hideEnd, ws: roundWs(bi, side) }));
        }
        // the coping, cut where the parapet is (so it follows a rounded corner)
        const c0 = r0 - (we ? -0.03 : 0.03), c1 = r1 + (we ? -0.03 : 0.03);
        const ctc = [c0, c1, ...(wallCuts[`${bi}${side}`] ?? []).filter((t) => t > c0 + 1e-3 && t < c1 - 1e-3)];
        add('PARAPET', 'plaster', gridWall(F, [...new Set(ctc)].sort((a, c) => a - c), [z0, z0 + 0.06], -0.03, T + 0.03, () => true, { ws: roundWs(bi, side) }));
        if (bl.crenel) {
          const zc = z0 + 0.06, mw = 0.45, gap = 0.4, len = r1 - r0, n = Math.max(1, Math.floor((len + gap) / (mw + gap)));
          const used = n * mw + (n - 1) * gap, s0 = r0 + (len - used) / 2;
          for (let k = 0; k < n; k++) add('PARAPET', 'plaster', sideBox(F, s0 + k * (mw + gap), s0 + k * (mw + gap) + mw, 0, T, zc, zc + 0.42));
        }
      }
    }
    // A ledge between the floors, round the outside.
    if (bl.band && bl.floors > 1) {
      const z = zb + (bl.h - zb) / bl.floors;
      for (const side of SIDES) {
        if (!hasWall[bi][side]) continue;
        const L = sideLine(bl, side), F = sideFrame(bl, side), cov = covers(bi, side, z + 0.2, false);
        if (cov.every(Boolean)) continue;
        add('PARAPET', 'plaster', sideBox(F, L.a0 - (side === 'S' || side === 'N' ? 0.07 : 0), L.a1 + (side === 'S' || side === 'N' ? 0.07 : 0), -0.07, 0.02, z - 0.07, z + 0.07), true);
      }
    }
  });

  // ---- Extras ----
  for (const e of D.extras) {
    if (e.kind === 'stair') {
      // masonry steps up a strip beside the wall, from one end to the roof at the other
      const alongY = e.side === 'W' || e.side === 'E', len = alongY ? e.y1 - e.y0 : e.x1 - e.x0;
      const n = Math.ceil(e.h / 0.22), rise = e.h / n, tread = (len - 0.15) / n;
      for (let i = 0; i < n; i++) {
        const s0 = (e.up > 0 ? 0.15 + i * tread : len - 0.15 - (i + 1) * tread), s1 = s0 + tread, top = (i + 1) * rise;
        const g = alongY ? boxGeo(e.x0, e.x1, e.y0 + s0, e.y0 + (i === n - 1 && e.up > 0 ? len : s1), 0, top) : boxGeo(e.x0 + s0, e.x0 + s1, e.y0, e.y1, 0, top);
        add('STAIRS', 'plaster', g);
      }
      // a low wall along the outer edge
      const ow = 0.16;
      if (alongY) { const x = e.side === 'E' ? e.x1 - ow : e.x0; for (let i = 2; i < n; i += 1) add('STAIRS', 'plaster', boxGeo(x, x + ow, e.y0 + 0.15 + i * tread, e.y0 + 0.15 + (i + 1) * tread, (i + 1) * rise, (i + 1) * rise + 0.55), true); }
    } else if (e.kind === 'balcony') {
      const bl = D.blocks[e.b], F = sideFrame(bl, e.side), t0 = e.at - e.len / 2, t1 = e.at + e.len / 2, dp = e.depth;
      add('DETAILS', 'wood', sideBox(F, t0, t1, -dp, 0, e.z - 0.14, e.z)); // floor
      add('DETAILS', 'wood', sideBox(F, t0, t1, -dp, -dp + 0.05, e.z, e.z + 0.95)); // front panel
      for (const t of [t0, t1 - 0.05]) add('DETAILS', 'wood', sideBox(F, t, t + 0.05, -dp, 0, e.z, e.z + 0.95)); // ends
      for (const t of [t0, t1 - 0.14]) add('DETAILS', 'wood', sideBox(F, t, t + 0.14, -dp, -dp + 0.14, 0, e.z + (e.roof ? 2.3 : 1.05))); // posts
      for (let t = t0 + 0.4; t < t1 - 0.3; t += 0.45) add('DETAILS', 'shutter', sideBox(F, t, t + 0.05, -dp - 0.02, -dp, e.z + 0.1, e.z + 0.9), true); // slats
      for (let t = t0 + 0.3; t < t1; t += 1.1) add('DETAILS', 'wood', sideBox(F, t, t + 0.1, -dp + 0.05, 0, e.z - 0.34, e.z - 0.14), true); // joists
      if (e.roof) {
        add('DETAILS', 'wood', sideBox(F, t0 - 0.1, t1 + 0.1, -dp - 0.1, 0, e.z + 2.3, e.z + 2.4));
        for (const t of [t0, t1 - 0.12]) add('DETAILS', 'wood', sideBox(F, t, t + 0.12, -dp, -dp + 0.12, e.z + 0.95, e.z + 2.3));
      }
    } else if (e.kind === 'awning') {
      // a sloping cloth or plank awning over a door, on thin poles (seen only: you walk under it)
      const bl = D.blocks[e.b], F = sideFrame(bl, e.side), t0 = e.at - e.len / 2, t1 = e.at + e.len / 2;
      const g = sideBox(F, t0, t1, -e.depth, 0, 0, 0.04), Pp = g.attributes.position;
      for (let i = 0; i < Pp.count; i++) Pp.setZ(i, Pp.getZ(i) + e.z - outward(bl, e.side, Pp.getX(i), Pp.getY(i)) * 0.35);
      g.computeVertexNormals();
      add('DETAILS', e.cloth ? `cloth${e.color ?? 0}` : 'wood', g, true);
      if (e.cloth) for (const t of [t0 + 0.05, t1 - 0.09]) add('DETAILS', 'wood', sideBox(F, t, t + 0.05, -e.depth, -e.depth + 0.05, 0, e.z - e.depth * 0.35), true);
      else for (const t of [t0 + 0.2, t1 - 0.3]) add('DETAILS', 'wood', sideBox(F, t, t + 0.1, -e.depth + 0.1, 0, e.z - 0.5, e.z - 0.38), true);
    } else if (e.kind === 'canopy') {
      add('DETAILS', 'wood', boxGeo(e.x0, e.x1, e.y0, e.y1, e.z, e.z + 0.12));
      for (let x = e.x0 + 0.3; x < e.x1; x += 0.55) add('DETAILS', 'wood', boxGeo(x, x + 0.1, e.y0, e.y1, e.z - 0.14, e.z), true);
      for (const [x, y] of [[e.x0 + 0.1, e.y0 + 0.1], [e.x1 - 0.25, e.y0 + 0.1], [e.x1 - 0.25, e.y1 - 0.25]]) add('DETAILS', 'wood', boxGeo(x, x + 0.15, y, y + 0.15, 0, e.z));
    } else if (e.kind === 'spout') {
      const bl = D.blocks[e.b], F = sideFrame(bl, e.side);
      add('DETAILS', 'wood', sideBox(F, e.at - 0.07, e.at + 0.07, -0.45, bl.T * 0.7, e.z, e.z + 0.12), true);
    } else if (e.kind === 'vent') {
      add('DETAILS', 'plaster', boxGeo(e.x - 0.3, e.x + 0.3, e.y - 0.3, e.y + 0.3, e.z - 0.2, e.z + 0.5));
      add('DETAILS', 'roof', boxGeo(e.x - 0.4, e.x + 0.4, e.y - 0.4, e.y + 0.4, e.z + 0.5, e.z + 0.6));
    } else if (e.kind === 'jars') {
      e.pts.forEach(([x, y], i) => {
        const s = 0.8 + ((i * 37) % 5) * 0.08;
        add('DETAILS', 'clay', lathe([[0.001, 0], [0.18 * s, 0.02], [0.27 * s, 0.22 * s], [0.25 * s, 0.42 * s], [0.13 * s, 0.56 * s], [0.12 * s, 0.62 * s], [0.14 * s, 0.64 * s]], 10, x, y, e.z ?? 0));
      });
    }
  }

  // ---- Inside: the upper floors, stairs and ladders (interior.js) ----
  const ladders = [];
  for (const s of D.slabs ?? []) for (const g of slabBoxes(s.rect, s.holes, s.z - s.th, s.z)) add('INTERIOR', 'roof', g);
  for (const a of D.access ?? []) {
    const bl = D.blocks[a.b], F = sideFrame(bl, a.side), T = bl.T;
    if (a.kind === 'stair') {
      // solid steps from the floor, each a block up to its tread, along the wall
      for (let i = 0; i < a.n; i++) {
        // (each step runs 3 cm on under the next, and the top one 6 cm under the slab's edge: no seam to drop through)
        const s0 = a.dir > 0 ? a.lo + i * a.tread : a.hi - (i + 1) * a.tread, more = i === a.n - 1 ? 0.06 : 0.03;
        add('INTERIOR', 'plaster', sideBox(F, s0 - (a.dir < 0 ? more : 0), s0 + a.tread + (a.dir > 0 ? more : 0), T, T + a.width, a.zf, a.zf + (i + 1) * a.rise));
      }
      // a rail on the open side, from the third step up (seen only)
      for (let i = 2; i < a.n; i++) {
        const s0 = a.dir > 0 ? a.lo + i * a.tread : a.hi - (i + 1) * a.tread, z = a.zf + (i + 1) * a.rise;
        add('INTERIOR', 'wood', sideBox(F, s0, s0 + a.tread, T + a.width - 0.06, T + a.width, z + 0.8, z + 0.86), true);
        if (i % 3 === 2) add('INTERIOR', 'wood', sideBox(F, s0 + 0.1, s0 + 0.15, T + a.width - 0.06, T + a.width - 0.01, z, z + 0.8), true);
      }
    } else {
      // a wooden ladder up the wall, its rails standing 0.9 m above the hatch (seen only: climbed, not walked into)
      const half = a.width / 2, w0 = T + 0.04, w1 = T + a.off, top = a.zt + 0.9;
      for (const t of [a.t - half, a.t + half - 0.05]) add('INTERIOR', 'wood', sideBox(F, t, t + 0.05, w0, w1, a.zf, top), true);
      for (let z = a.zf + a.rung; z < top - 0.1; z += a.rung) add('INTERIOR', 'wood', sideBox(F, a.t - half + 0.05, a.t + half - 0.05, w1 - 0.05, w1, z - 0.02, z + 0.02), true);
      // for the controller (world/ladder.js ladderEntry), in the group's own three.js frame (x, z up, -y)
      const th = (p, z) => [p[0], z, -p[1]];
      const front = F(a.t, w1), stand = F(a.t, w1 + 0.38), into = F(a.t, w1 - 1).map((v, i) => i < 2 ? v - front[i] : 0);
      ladders.push({ front: [[0, front[0], -front[1]]], dir: [into[0], 0, -into[1]], y0: a.zf, rung: a.rung, top: a.zt, via: [th(stand, a.zt + 0.95)], exit: th(F(a.exit[0], a.exit[1]), a.zt) });
    }
  }

  // ---- Merge, weather and place ----
  const group = new THREE.Group();
  group.name = b.id;
  group.userData = { id: b.id, name: b.name, labelled: b.id.startsWith('B'), w: b.w, d: b.d, h: b.h, measured: b.measured, type: b.type, building: true, ladders };
  const tint = tintOf(b.id);
  const batter = Math.max(...D.blocks.map((q) => q.batter ?? 0));
  const seed = [...b.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  for (const comp of COMPONENTS) {
    if (!parts[comp]) continue;
    const cg = new THREE.Group();
    cg.name = `${b.id}_${comp}`;
    cg.userData = { component: comp, building: b.id };
    for (const [key, list] of Object.entries(parts[comp])) {
      const ghost = key.endsWith('~'), mat = ghost ? key.slice(0, -1) : key;
      const g = mergeGeometries(list.map((q) => { for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); return q; }));
      const Pp = g.attributes.position, N = g.attributes.normal, n = Pp.count;
      const uv = new Float32Array(n * 2), col = new Float32Array(n * 3), tile = M[mat].tile;
      const stone = weather && (mat === 'plaster' || mat === 'roof');
      // (the walls: how far each point is above the floor and below the top of its wall, for the fallen plaster
      // and the rain streaks: scans.js)
      const wall = mat === 'plaster' ? new Float32Array(n * 2) : null;
      for (let i = 0; i < n; i++) {
        let x = Pp.getX(i), y = Pp.getY(i);
        const z = Pp.getZ(i);
        if (wall) {
          let top = 0, base = 0;
          for (const bl of D.blocks) if (x >= bl.x0 - 0.15 && x <= bl.x1 + 0.15 && y >= bl.y0 - 0.15 && y <= bl.y1 + 0.15) { const t = bl.h + (bl.parapet || 0); if (t > top) { top = t; base = bl.zb || 0; } }
          if (!top) top = Math.max(...D.blocks.map((bl) => bl.h + (bl.parapet || 0)));
          wall[i * 2] = Math.max(0, z - base); wall[i * 2 + 1] = Math.max(0, top - z);
        }
        // UVs from position (so the texture is even whatever a piece's size)
        const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
        if (az > 0.6) { uv[i * 2] = x / tile; uv[i * 2 + 1] = y / tile; } else if (ax > ay) { uv[i * 2] = y / tile; uv[i * 2 + 1] = z / tile; } else { uv[i * 2] = x / tile; uv[i * 2 + 1] = z / tile; }
        // the walls lean in as they rise, and bulge a little here and there (masonry, plaster)
        if (stone) {
          // rounded corners: a point near a corner, on or just outside its faces, onto the quarter circle
          for (const C of corners) {
            if (z < C.z0 || z > C.z1) continue;
            const a = (x - C.cx) * C.sx, c = (y - C.cy) * C.sy, o = Math.min(a, c);
            if (o < -0.12 || o > 0.06 || a > C.R + 1e-6 || c > C.R + 1e-6) continue;
            const p = c <= a ? C.R - a : C.R - o + (c - o), th = (p / (2 * (C.R - o))) * (Math.PI / 2);
            x = C.cx + C.sx * (C.R - (C.R - o) * Math.sin(th)); y = C.cy + C.sy * (C.R - (C.R - o) * Math.cos(th));
            break;
          }
          // parapets and copings sag a little here and there (hand-laid mud), lowest mid-run
          for (const bl of D.blocks) {
            const top = bl.h + (bl.parapet || 0);
            if (z < bl.h + 0.04 || z > top + 0.7 || x < bl.x0 - 0.12 || x > bl.x1 + 0.12 || y < bl.y0 - 0.12 || y > bl.y1 + 0.12) continue;
            if (x > bl.x0 + bl.T + 0.05 && x < bl.x1 - bl.T - 0.05 && y > bl.y0 + bl.T + 0.05 && y < bl.y1 - bl.T - 0.05) continue; // (inside the ring: a hut, jars)
            const k = Math.min(1, (z - bl.h) / Math.max(0.1, bl.parapet || 0.1));
            Pp.setZ(i, z - k * FORM.sag * noise3(x * 0.55, y * 0.55, 0.5, seed + 11));
            break;
          }
          const k = batter * Math.max(0, z), ox = x, oy = y;
          x -= (ox / hw) * k; y -= (oy / hd) * k;
          x += (noise3(ox * 0.6, oy * 0.6, z * 0.6, seed) - 0.5) * FORM.bulge;
          y += (noise3(ox * 0.6 + 9, oy * 0.6, z * 0.6, seed + 3) - 0.5) * FORM.bulge;
          Pp.setXY(i, x, y);
        }
        // colour: the building's tint for plaster, darker near the ground, patchy
        const patch = 0.94 + 0.06 * noise3(x * 0.3, y * 0.3, z * 0.3, seed + 7);
        const low = z < 0.9 ? 0.8 + 0.2 * Math.pow(Math.max(0, z) / 0.9, 0.7) : 1;
        const c = mat === 'plaster' ? tint : mat === 'roof' ? tint.map((v) => v * 0.97) : [1, 1, 1];
        col[i * 3] = c[0] * patch * low; col[i * 3 + 1] = c[1] * patch * low; col[i * 3 + 2] = c[2] * patch * low;
      }
      if (stone) g.computeVertexNormals(); // (each face's own, now the walls are uneven)
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (wall) g.setAttribute('scanWall', new THREE.BufferAttribute(wall, 2));
      g.rotateX(-Math.PI / 2); // plan (x, y, z up) -> three.js (x, y up, -z north)
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, M[mat].mat);
      mesh.name = `${b.id}_${comp}_${mat}${ghost ? '_trim' : ''}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (ghost) mesh.userData.ghost = true;
      cg.add(mesh);
    }
    group.add(cg);
  }
  const [cx, cy] = P.placed(b, scaleName);
  group.position.set(cx, 0, -cy);
  group.rotation.y = (b.rot * Math.PI) / 180;
  return group;
}

// Builds every building into BUILDINGS' two groups. Returns { groups: { id: group }, rebuild(id),
// inFootprint(x, y, pad) (plan metres: inside a building's footprint grown by pad) }.
export function buildBuildings(buildingsGroup, { scaleName = P.SITE.use } = {}) {
  const labelled = buildingsGroup.getObjectByName('LABELLED_BUILDINGS'), unlabelled = buildingsGroup.getObjectByName('UNLABELLED_BUILDINGS');
  const groups = {};
  const build = (b) => {
    const old = groups[b.id];
    if (old) { old.parent.remove(old); old.traverse((m) => m.geometry?.dispose()); }
    const g = buildBuilding(b, { scaleName });
    (b.id.startsWith('B') ? labelled : unlabelled).add(g);
    groups[b.id] = g;
  };
  for (const b of P.BUILDINGS) build(b);
  const rects = P.BUILDINGS.map((b) => {
    const [cx, cy] = P.placed(b, scaleName), a = (b.rot * Math.PI) / 180;
    return { cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2 };
  });
  return {
    groups,
    rebuild: (id) => build(P.BUILDINGS.find((b) => b.id === id)),
    inFootprint: (x, y, pad = 0) => rects.some((r) => {
      const dx = x - r.cx, dy = y - r.cy, u = dx * r.c + dy * r.s, v = -dx * r.s + dy * r.c;
      return Math.abs(u) < r.hw + pad && Math.abs(v) < r.hd + pad;
    }),
  };
}
