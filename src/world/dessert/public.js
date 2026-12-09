// Dessert, Phase 4: the public spaces. Builds what publicplan.js lays out:
//   MARKET > MARKET_SQUARE (12.5 x 11.2), MARKET_WEST (the west cluster): a group per stall, table, crate stack
//     and so on, each with its parts as components (COUNTER, CANOPY, GOODS, SEAT, ...);
//   COURTYARDS > COURT_C (the Central Courtyard), COURT_B05 (the Courtyard House's court): ground, worn tracks,
//     dry plants, stones and a few small things;
//   WELLS > WELL01, WELL02: a ring of stone courses (each stone its own shape), a raised rim of cap stones, an
//     open shaft going down 3 m to dark water, a ring of paving stones round it, a bucket and rope.
// Counters, posts, seats, crates, sacks, barrels, jars, benches, boulders and the wells' walls are solid; cloth,
// goods, plants, small stones and ground marks are seen only (userData.ghost). Each well has an unseen solid lid
// at its rim so nobody falls in. The ground and lanes are cut open over the shafts (holes.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as P from './masterplan.js';
import { MARKET_ITEMS, COURT_ITEMS, WELL_DESIGN as WD } from './publicplan.js';
import { materials as buildingMaterials } from './buildings.js';

// ---- Random numbers (seeded per object, so a rebuild is the same) -------------------------------------------
function rng(seedText) {
  let s = [...seedText].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// ---- Materials ------------------------------------------------------------------------------------------------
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
// Rough sandstone: mottled, gritty, with a few pits.
function stoneTexture() {
  return canvasTex(256, (x, S) => {
    let seed = 29;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.fillStyle = '#c9b796'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) { const v = r(); x.fillStyle = `rgba(${v > 0.5 ? '255,245,225' : '110,90,62'},${0.03 + r() * 0.05})`; x.beginPath(); x.arc(r() * S, r() * S, 8 + r() * 30, 0, Math.PI * 2); x.fill(); }
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '80,62,42' : '255,250,235'},${0.05 + r() * 0.09})`; x.fillRect(r() * S, r() * S, 1 + r(), 1 + r()); }
    // faint bedding lines, as in sandstone
    x.strokeStyle = 'rgba(120,95,60,0.08)'; x.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const y = r() * S; x.beginPath(); for (let px = 0; px <= S; px += 16) x.lineTo(px, y + Math.sin(px / 30 + i) * 3); x.stroke(); }
  });
}
// The shaft's lining: courses of rough blocks with dark joints (4 courses, 3 blocks a course, staggered).
function liningTexture() {
  return canvasTex(256, (x, S) => {
    let seed = 41;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.fillStyle = '#4a3f33'; x.fillRect(0, 0, S, S);
    const rows = 4, h = S / rows;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) {
      const x0 = i * (S / 3) + (j % 2) * (S / 6) + 3, w = S / 3 - 6, v = 150 + r() * 50;
      x.fillStyle = `rgb(${v},${v * 0.88},${v * 0.7})`;
      x.beginPath(); x.roundRect(x0, j * h + 3, w, h - 6, 6); x.fill();
    }
    for (let i = 0; i < 1800; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '40,30,20' : '255,245,225'},${0.1 + r() * 0.15})`; x.fillRect(r() * S, r() * S, 1.5, 1.5); }
  });
}
// Bark: rough vertical fissures (light ridges, dark furrows), tiled round a trunk.
function barkTexture() {
  return canvasTex(256, (x, S) => {
    let seed = 53;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.fillStyle = '#9a8770'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) {
      const px = r() * S, w = 1 + r() * 3, dark = r() > 0.45;
      x.strokeStyle = dark ? `rgba(60,45,32,${0.25 + r() * 0.3})` : `rgba(235,220,195,${0.12 + r() * 0.15})`; x.lineWidth = w;
      x.beginPath(); let cx = px; x.moveTo(cx, -10);
      for (let y = 0; y <= S + 10; y += 12) { cx += (r() - 0.5) * 5; x.lineTo(cx, y); }
      x.stroke();
    }
    for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '50,38,28' : '240,228,205'},${0.06 + r() * 0.1})`; x.fillRect(r() * S, r() * S, 1.5, 1.5); }
  });
}
// Weathered pole timber: grey, sun-split along the grain, with a few knots.
function poleTexture() {
  return canvasTex(256, (x, S) => {
    let seed = 71;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.fillStyle = '#8d8172'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${r() > 0.5 ? '70,60,50' : '200,190,175'},${0.08 + r() * 0.14})`; x.lineWidth = 1 + r() * 2; const px = r() * S; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + (r() - 0.5) * 8, S * 0.3, px + (r() - 0.5) * 8, S * 0.7, px + (r() - 0.5) * 6, S); x.stroke(); }
    for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(35,28,22,0.55)'; x.lineWidth = 1.5; const px = r() * S, y0 = r() * S; x.beginPath(); x.moveTo(px, y0); x.lineTo(px + (r() - 0.5) * 3, y0 + 30 + r() * 60); x.stroke(); }
    for (let i = 0; i < 4; i++) { const cx = r() * S, cy = r() * S; x.fillStyle = 'rgba(60,45,35,0.5)'; x.beginPath(); x.ellipse(cx, cy, 3 + r() * 3, 6 + r() * 5, 0, 0, 6.3); x.fill(); }
  });
}
let _mats = null;
function mats() {
  if (_mats) return _mats;
  const B = buildingMaterials();
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, vertexColors: true, ...o });
  _mats = {
    wood: B.wood.mat, clay: std({ color: 0xb87a52, roughness: 0.85, side: THREE.DoubleSide }), cloth0: B.cloth0.mat, cloth1: B.cloth1.mat, cloth2: B.cloth2.mat,
    stone: std({ map: stoneTexture() }),
    lining: std({ map: liningTexture() }),
    plain: std({ side: THREE.DoubleSide }),
    mortar: std({ side: THREE.DoubleSide, roughness: 1 }),
    leaf: std({ side: THREE.DoubleSide, roughness: 0.85 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1b2723, roughness: 0.12, metalness: 0.1 }),
    mark: std({ side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    // (phase 5: trees and poles)
    bark: std({ map: barkTexture(), roughness: 0.95 }),
    frond: std({ side: THREE.DoubleSide, roughness: 0.75 }),
    pole: std({ map: poleTexture(), roughness: 0.97 }),
    ceramic: std({ roughness: 0.35 }),
    wire: std({ color: 0x2a2622, roughness: 0.6, metalness: 0.3 }),
  };
  return _mats;
}

// ---- Geometry, built in an object's plan frame (x right, y back, z up), turned to three.js at the end -------

const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
// Gives a geometry what every merged mesh needs (non-indexed; normal, uv, color) and turns it to three.js axes.
function fin(g, color = [1, 1, 1], vary = 0, rand = Math.random) {
  if (g.index) g = g.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + p.getY(i) * 0.37; uv[i * 2 + 1] = p.getZ(i) + p.getY(i) * 0.63; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  if (typeof color === 'function') for (let i = 0; i < n; i++) col.set(color(g.attributes.position, i), i * 3);
  else { const k = 1 + (rand() - 0.5) * vary; for (let i = 0; i < n; i++) col.set(color.map((c) => c * k), i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
  g.rotateX(-Math.PI / 2);
  return g;
}
function box(x0, x1, y0, y1, z0, z1) { return new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
function cyl(r0, r1, h, seg, x = 0, y = 0, z0 = 0) { return new THREE.CylinderGeometry(r1, r0, h, seg).rotateX(Math.PI / 2).translate(x, y, z0 + h / 2); }
function lathe(profile, seg, x = 0, y = 0, z0 = 0) { return new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), seg).rotateX(Math.PI / 2).translate(x, y, z0); }
function blob(rx, ry, rz, x, y, z, detail = 1) { return new THREE.IcosahedronGeometry(1, detail).scale(rx, ry, rz).translate(x, y, z); }
// A triangle soup from quads [p0, p1, p2, p3] (any order round the quad), each wound to face `out`.
function quads(list) {
  const pos = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [q, out] of list) {
    const [p0, p1, p2, p3] = q;
    a.subVectors(new THREE.Vector3(...p1), new THREE.Vector3(...p0)); b.subVectors(new THREE.Vector3(...p2), new THREE.Vector3(...p0));
    n.crossVectors(a, b);
    const flip = n.x * out[0] + n.y * out[1] + n.z * out[2] < 0;
    const tri = flip ? [p0, p2, p1, p0, p3, p2] : [p0, p1, p2, p0, p2, p3];
    for (const p of tri) pos.push(...p);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// The parts of one object, merged at the end into a mesh per component and material.
class Parts {
  constructor(id) { this.id = id; this.list = []; }
  add(comp, mat, g, { ghost = false } = {}) { this.list.push({ comp, mat, g, ghost }); return this; }
  into(group) {
    const M = mats(), by = new Map();
    for (const p of this.list) { const k = `${p.comp}|${p.mat}|${p.ghost}`; if (!by.has(k)) by.set(k, []); by.get(k).push(p.g); }
    for (const [k, gs] of by) {
      const [comp, mat, ghost] = k.split('|');
      let cg = group.getObjectByName(`${this.id}_${comp}`);
      if (!cg) { cg = new THREE.Group(); cg.name = `${this.id}_${comp}`; cg.userData.component = comp; group.add(cg); }
      const m = new THREE.Mesh(mergeGeometries(gs), M[mat]);
      m.name = `${this.id}_${comp}_${mat}${ghost === 'true' ? '_trim' : ''}`;
      m.castShadow = mat !== 'mark'; m.receiveShadow = true;
      if (mat === 'mark') m.renderOrder = 1;
      if (ghost === 'true') m.userData.ghost = true;
      cg.add(m);
      for (const g of gs) if (g !== m.geometry) g.dispose();
    }
  }
}

// ---- Small things ----------------------------------------------------------------------------------------------

const WOOD = [1, 1, 1], DARKWOOD = [0.62, 0.55, 0.5], BURLAP = rgb(0xc9b08a);
const GOODS = { orange: rgb(0xd9822b), yellow: rgb(0xd8b43a), green: rgb(0x7d9a3a), red: rgb(0xa83a2a), brown: rgb(0x7a4a2a), ochre: rgb(0xc08a3a), cream: rgb(0xe8dcc0), blue: rgb(0x3f6a8a), wheat: rgb(0xd2b27a) };

function stool(p, x, y, comp = 'SEAT', r = Math.random) {
  p.add(comp, 'wood', fin(cyl(0.16, 0.16, 0.04, 10, x, y, 0.41), WOOD, 0.1, r));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.3; p.add(comp, 'wood', fin(box(x + Math.cos(a) * 0.1 - 0.018, x + Math.cos(a) * 0.1 + 0.018, y + Math.sin(a) * 0.1 - 0.018, y + Math.sin(a) * 0.1 + 0.018, 0, 0.41), DARKWOOD)); }
}
function pot(p, x, y, z, h, r, kind, comp = 'GOODS', ghost = true) {
  const prof = kind % 3 === 0 ? [[0, 0], [r * 0.6, 0], [r, h * 0.35], [r * 0.85, h * 0.75], [r * 0.45, h * 0.9], [r * 0.55, h], [r * 0.45, h]]
    : kind % 3 === 1 ? [[0, 0], [r * 0.7, 0], [r, h * 0.5], [r * 0.7, h * 0.85], [r * 0.75, h], [r * 0.65, h]]
      : [[0, 0], [r * 0.5, 0], [r * 0.9, h * 0.25], [r, h * 0.6], [r * 0.4, h * 0.88], [r * 0.3, h], [r * 0.24, h]];
  p.add(comp, 'clay', fin(lathe(prof, 12, x, y, z), [1, 0.95 - (kind % 4) * 0.06, 0.9 - (kind % 4) * 0.08]), { ghost });
}
function basket(p, x, y, z, r, fill, rand, comp = 'GOODS') {
  p.add(comp, 'plain', fin(lathe([[0, 0], [r * 0.75, 0], [r, r * 0.45], [r * 0.96, r * 0.5]], 14, x, y, z), rgb(0xb58e5a), 0.12, rand), { ghost: true });
  if (fill) p.add(comp, 'plain', fin(lathe([[r * 0.93, 0], [r * 0.6, r * 0.18], [0, r * 0.28]], 12, x, y, z + r * 0.42), fill, 0.08, rand), { ghost: true });
}
function crate(p, x, y, z, rot, rand, comp = 'CRATES') {
  const g = mergeGeometries([box(-0.25, 0.25, -0.19, 0.19, 0, 0.34), ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => box(sx * 0.25 - 0.025, sx * 0.25 + 0.025, sy * 0.19 - 0.025, sy * 0.19 + 0.025, 0, 0.34)))].map((q) => q.toNonIndexed()));
  g.rotateZ((rot * Math.PI) / 180).translate(x, y, z);
  p.add(comp, 'wood', fin(g, WOOD, 0.25, rand));
}
function sack(p, x, y, rand, comp = 'SACKS') {
  const h = 0.4 + rand() * 0.12;
  p.add(comp, 'plain', fin(blob(0.2 + rand() * 0.04, 0.16 + rand() * 0.03, h / 2, x, y, h / 2), BURLAP, 0.15, rand));
  p.add(comp, 'plain', fin(cyl(0.06, 0.02, 0.1, 6, x, y, h - 0.03), BURLAP, 0.1, rand), { ghost: true });
}
function barrel(p, x, y, rand, comp = 'BARRELS') {
  p.add(comp, 'wood', fin(lathe([[0, 0], [0.24, 0], [0.28, 0.2], [0.29, 0.42], [0.28, 0.64], [0.24, 0.85], [0, 0.85]], 16, x, y, 0), WOOD, 0.2, rand));
  for (const z of [0.1, 0.7]) p.add(comp, 'plain', fin(cyl(0.285, 0.285, 0.035, 16, x, y, z), rgb(0x3a2c22)), { ghost: true });
}
function jar(p, x, y, rand, comp = 'JARS') {
  p.add(comp, 'clay', fin(lathe([[0, 0], [0.14, 0], [0.24, 0.12], [0.28, 0.35], [0.25, 0.58], [0.14, 0.72], [0.11, 0.76], [0.13, 0.8], [0.1, 0.8], [0, 0.72]], 14, x, y, 0), [1, 0.93, 0.86], 0.15, rand));
}

// ---- Market objects --------------------------------------------------------------------------------------------

function stallParts(o, p, r) {
  const w = o.w ?? 1.7, D = o.depth ?? 1.4, cd = 0.55, fy = -D / 2, hf = 2.05, hb = o.lean ? 2.5 : 2.25;
  // the counter: a plank top, a boarded front, ends and a low shelf (the seller's side is open)
  p.add('COUNTER', 'wood', fin(box(-w / 2 + 0.02, w / 2 - 0.02, fy, fy + cd, 0.82, 0.87), WOOD, 0.15, r));
  p.add('COUNTER', 'wood', fin(box(-w / 2 + 0.05, w / 2 - 0.05, fy + 0.01, fy + 0.05, 0.06, 0.82), [0.85, 0.8, 0.75]));
  for (const s of [-1, 1]) p.add('COUNTER', 'wood', fin(box(s * (w / 2 - 0.05) - 0.025, s * (w / 2 - 0.05) + 0.025, fy + 0.01, fy + cd - 0.02, 0.06, 0.82), [0.8, 0.75, 0.7]));
  p.add('COUNTER', 'wood', fin(box(-w / 2 + 0.07, w / 2 - 0.07, fy + 0.05, fy + cd - 0.03, 0.18, 0.21), DARKWOOD));
  // four posts, taller at the back, and the frame the cloth lies on
  const posts = [[-w / 2, fy + 0.03, hf], [w / 2, fy + 0.03, hf], [-w / 2, D / 2 - 0.04, hb], [w / 2, D / 2 - 0.04, hb]];
  for (const [x, y, h] of posts) p.add('CANOPY', 'wood', fin(box(x - 0.035, x + 0.035, y - 0.035, y + 0.035, 0, h + 0.04), DARKWOOD, 0.1, r));
  for (const s of [-1, 1]) {
    const g = box(-0.025, 0.025, -D / 2, D / 2, -0.025, 0.025), k = (hb - hf) / D;
    g.rotateX(Math.atan(k)).translate(s * w / 2, 0, (hf + hb) / 2 - 0.02);
    p.add('CANOPY', 'wood', fin(g, DARKWOOD), { ghost: true });
  }
  p.add('CANOPY', 'wood', fin(box(-w / 2 - 0.05, w / 2 + 0.05, fy, fy + 0.05, hf - 0.02, hf + 0.03), DARKWOOD), { ghost: true });
  // the cloth: sagging between the frame, over the front a little, with a scalloped valance hanging at the front
  const nx = 8, ny = 5, X0 = -w / 2 - 0.12, X1 = w / 2 + 0.12, Y0 = fy - 0.18, Y1 = D / 2 + 0.04, list = [];
  const cz = (s, t) => hf + 0.1 + (hb - hf) * ((Y0 + t * (Y1 - Y0) - fy) / D) - 0.07 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t);
  const pt = (s, t) => [X0 + s * (X1 - X0), Y0 + t * (Y1 - Y0), cz(s, t)];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) list.push([[pt(i / nx, j / ny), pt((i + 1) / nx, j / ny), pt((i + 1) / nx, (j + 1) / ny), pt(i / nx, (j + 1) / ny)], [0, 0, 1]]);
  for (let i = 0; i < nx; i++) {
    const a = pt(i / nx, 0), b = pt((i + 1) / nx, 0), da = 0.2 + (i % 2 ? 0.05 : 0), db = 0.2 + ((i + 1) % 2 ? 0.05 : 0);
    list.push([[a, b, [b[0], b[1], b[2] - db], [a[0], a[1], a[2] - da]], [0, -1, 0]]);
  }
  p.add('CANOPY', `cloth${o.cloth ?? 0}`, fin(quads(list), [1, 1, 1], 0.08, r), { ghost: true });
  // the seller's stool behind the counter
  stool(p, w * 0.18, D / 2 - 0.38, 'SEAT', r);
  // goods on the counter
  const z = 0.87, gy = fy + cd / 2 - 0.02, xs = (n) => Array.from({ length: n }, (_, i) => -w / 2 + 0.16 + (i + 0.5) * ((w - 0.32) / n));
  const g = o.goods;
  if (g === 'fruit') xs(3).forEach((x, i) => { const c = [GOODS.orange, GOODS.yellow, GOODS.green][i]; basket(p, x, gy, z, 0.19, null, r); for (let k = 0; k < 13; k++) { const a = r() * 6.28, d = r() * 0.12; p.add('GOODS', 'plain', fin(blob(0.045, 0.045, 0.045, x + Math.cos(a) * d, gy + Math.sin(a) * d, z + 0.1 + (0.12 - d) * 0.5, 0), c, 0.15, r), { ghost: true }); } });
  if (g === 'pots') xs(4).forEach((x, i) => pot(p, x, gy + (i % 2 ? 0.06 : -0.05), z, 0.18 + r() * 0.16, 0.08 + r() * 0.04, i + (o.id.length % 3)));
  if (g === 'cloth') for (let i = 0; i < 7; i++) { const lay = i < 4 ? 0 : 1, x = -w / 2 + 0.25 + (lay ? i - 3.5 : i) * 0.14 + lay * 0.07, c = [GOODS.red, GOODS.blue, GOODS.cream, GOODS.ochre, GOODS.green, GOODS.red, GOODS.blue][i]; p.add('GOODS', 'plain', fin(cyl(0.06, 0.06, 0.42, 10, 0, 0, -0.21).rotateX(Math.PI / 2).translate(x, gy, z + 0.06 + lay * 0.11), c, 0.1, r), { ghost: true }); }
  if (g === 'cloth') p.add('GOODS', 'plain', fin(box(w / 2 - 0.5, w / 2 - 0.14, gy - 0.16, gy + 0.16, z, z + 0.12), GOODS.cream), { ghost: true });
  if (g === 'baskets') xs(3).forEach((x, i) => basket(p, x, gy, z, 0.17 + r() * 0.03, [GOODS.wheat, GOODS.brown, GOODS.ochre][i], r));
  if (g === 'spice') xs(6).forEach((x, i) => basket(p, x, gy + (i % 2 ? 0.08 : -0.08), z, 0.1, [GOODS.red, GOODS.ochre, GOODS.yellow, GOODS.brown, GOODS.green, GOODS.orange][i], r));
  if (g === 'bread') xs(2).forEach((x) => { basket(p, x, gy, z, 0.22, null, r); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28, d = k ? 0.11 : 0; p.add('GOODS', 'plain', fin(cyl(0.07, 0.065, 0.035, 10, x + Math.cos(a) * d, gy + Math.sin(a) * d, z + 0.07 + (k ? 0 : 0.03)), rgb(0xc8955a), 0.12, r), { ghost: true }); } });
  // under the counter and by the stall: a jar or a crate of stock
  if (g === 'pots' || g === 'spice') jar(p, w / 2 + 0.3, D / 2 - 0.3, r, 'GOODS');
  else crate(p, -w / 2 + 0.3, D / 2 - 0.3, 0, 8, r, 'GOODS');
}

function tableParts(o, p, r) {
  p.add('TABLE', 'wood', fin(box(-0.43, 0.43, -0.31, 0.31, 0.7, 0.74), WOOD, 0.15, r));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) p.add('TABLE', 'wood', fin(box(sx * 0.36 - 0.025, sx * 0.36 + 0.025, sy * 0.24 - 0.025, sy * 0.24 + 0.025, 0, 0.7), DARKWOOD));
  for (const [x, y] of o.stools) stool(p, x, y, 'SEAT', r);
  // a tray with a teapot and cups
  p.add('GOODS', 'plain', fin(cyl(0.16, 0.16, 0.015, 16, 0.05, 0, 0.74), rgb(0xa88a4a)), { ghost: true });
  p.add('GOODS', 'plain', fin(lathe([[0, 0], [0.06, 0], [0.075, 0.05], [0.05, 0.1], [0.02, 0.12], [0, 0.13]], 10, 0.05, 0.02, 0.755), rgb(0xb8b0a0)), { ghost: true });
  for (const [x, y] of [[-0.06, -0.07], [0.15, -0.06], [-0.2, 0.12]]) p.add('GOODS', 'plain', fin(cyl(0.025, 0.03, 0.05, 8, x, y, 0.74), GOODS.cream), { ghost: true });
}

function itemParts(o, p, r) {
  switch (o.kind) {
    case 'stall': return stallParts(o, p, r);
    case 'table': return tableParts(o, p, r);
    case 'crates': for (const [x, y, lv, rot] of o.stack) crate(p, x, y, lv * 0.34, rot, r); return;
    case 'sacks': for (let i = 0; i < o.n; i++) { const a = (i / o.n) * 6.28 + r(); sack(p, Math.cos(a) * 0.28 * (i ? 1 : 0), Math.sin(a) * 0.24 * (i ? 1 : 0), r); } return;
    case 'barrels': for (const [x, y] of o.pts) barrel(p, x, y, r); return;
    case 'jars': for (const [x, y] of o.pts) jar(p, x, y, r); return;
    case 'bench':
      p.add('BENCH', 'wood', fin(box(-o.w / 2, o.w / 2, -0.18, 0.18, 0.42, 0.47), WOOD, 0.15, r));
      for (const s of [-1, 1]) p.add('BENCH', 'wood', fin(box(s * (o.w / 2 - 0.15) - 0.03, s * (o.w / 2 - 0.15) + 0.03, -0.16, 0.16, 0, 0.42), DARKWOOD));
      return;
    case 'rug': {
      // a striped rug laid on the sand, with pots and baskets set out on it
      const list = [], n = 10, base = [rgb(0xb0553a), rgb(0x8a3d2c), rgb(0xd8c39a)];
      for (let i = 0; i < n; i++) list.push({ g: box(-o.w / 2 + (i * o.w) / n, -o.w / 2 + ((i + 1) * o.w) / n, -o.d / 2, o.d / 2, 0.008, 0.016), c: base[i === 0 || i === n - 1 ? 2 : i % 2] });
      for (const { g, c } of list) p.add('RUG', 'plain', fin(g, c, 0.05, r), { ghost: true });
      pot(p, -o.w / 2 + 0.3, 0.2, 0.016, 0.3, 0.12, 0, 'GOODS'); pot(p, -o.w / 2 + 0.55, -0.22, 0.016, 0.22, 0.1, 1, 'GOODS'); pot(p, 0.05, 0.25, 0.016, 0.26, 0.11, 2, 'GOODS');
      basket(p, 0.35, -0.2, 0.016, 0.16, GOODS.wheat, r, 'GOODS'); basket(p, o.w / 2 - 0.3, 0.15, 0.016, 0.15, GOODS.red, r, 'GOODS');
      return;
    }
    case 'plant':
      pot(p, 0, 0, 0, 0.36, 0.2, 1, 'POT', false);
      for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r() * 0.13; p.add('PLANT', 'leaf', fin(blob(0.1, 0.1, 0.08, Math.cos(a) * d, Math.sin(a) * d, 0.42 + r() * 0.2), rgb(0x6f8040), 0.25, r), { ghost: true }); }
      return;
    case 'basin':
      p.add('BASIN', 'stone', fin(lathe([[0, 0], [0.3, 0], [0.33, 0.24], [0.27, 0.26], [0.24, 0.08], [0, 0.08]], 16), [0.95, 0.9, 0.82], 0.1, r));
      p.add('BASIN', 'plain', fin(cyl(0.255, 0.255, 0.01, 16, 0, 0, 0.19), rgb(0x5d7f7a)), { ghost: true });
      return;
    case 'stool': return stool(p, 0, 0, 'SEAT', r);
    case 'bucket':
      p.add('BUCKET', 'wood', fin(lathe([[0, 0], [0.11, 0], [0.13, 0.24], [0.115, 0.24], [0.1, 0.03], [0, 0.03]], 12), DARKWOOD), { ghost: true });
      return;
    case 'rock':
      p.add('ROCK', 'stone', fin(rockGeo(o.r, r), [0.92, 0.86, 0.76], 0.15, r));
      return;
    case 'shrub': {
      // a dry desert shrub: woody twigs fanning up from the root, grey-green leaf clumps at their ends
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + r() * 0.5, lean = 0.35 + r() * 0.6, L = o.r * (0.9 + r() * 0.6);
        const g = cyl(0.016, 0.008, L, 4).rotateY(lean).rotateZ(a).translate(0, 0, 0);
        p.add('SHRUB', 'wood', fin(g, DARKWOOD), { ghost: true });
        const tx = Math.cos(a) * Math.sin(lean) * L, ty = Math.sin(a) * Math.sin(lean) * L, tz = Math.cos(lean) * L;
        for (let k = 0; k < 2; k++) p.add('SHRUB', 'leaf', fin(blob(0.07 + r() * 0.05, 0.07 + r() * 0.05, 0.05 + r() * 0.03, tx * (0.7 + k * 0.3), ty * (0.7 + k * 0.3), tz * (0.75 + k * 0.25), 0), r() > 0.4 ? rgb(0x7f7d55) : rgb(0x9c8c5a), 0.2, r), { ghost: true });
      }
      return;
    }
    case 'tufts':
      for (const [x, y] of o.pts) tuft(p, x, y, r);
      return;
    case 'stones': {
      for (let i = 0; i < o.n; i++) {
        const a = r() * 6.28, d = o.r * (0.55 + r() * 0.45), s = 0.035 + r() * 0.06;
        p.add('STONES', 'stone', fin(new THREE.DodecahedronGeometry(1, 0).scale(s * (1 + r() * 0.5), s, s * 0.55).rotateZ(r() * 6.28).translate(Math.cos(a) * d, Math.sin(a) * d * 0.92, s * 0.25), [0.9, 0.85, 0.76], 0.25, r), { ghost: true });
      }
      return;
    }
    default: throw new Error(`unknown public-space object kind ${o.kind}`);
  }
}
function tuft(p, x, y, r) {
  const list = [], n = 7 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, h = 0.14 + r() * 0.16, lean = 0.15 + r() * 0.45, bw = 0.012;
    const dx = Math.cos(a), dy = Math.sin(a), px = -dy * bw, py = dx * bw, tx = x + dx * lean * h, ty = y + dy * lean * h;
    list.push([[[x - px, y - py, 0], [x + px, y + py, 0], [tx + px * 0.2, ty + py * 0.2, h], [tx - px * 0.2, ty - py * 0.2, h]], [-dy, dx, 0]]);
  }
  p.add('TUFTS', 'leaf', fin(quads(list), r() > 0.5 ? rgb(0xb8a468) : rgb(0x93905a), 0.2, r), { ghost: true });
}
function rockGeo(s, r) {
  // (every corner pushed in or out by a hash of where it is, so faces that share it still meet)
  const g = new THREE.DodecahedronGeometry(1, 1), q = g.attributes.position, seed = r() * 100;
  for (let i = 0; i < q.count; i++) {
    const x = Math.round(q.getX(i) * 1e4) / 1e4, y = Math.round(q.getY(i) * 1e4) / 1e4, z = Math.round(q.getZ(i) * 1e4) / 1e4;
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453, k = 0.82 + 0.3 * (h - Math.floor(h));
    q.setXYZ(i, x * k, y * k, z * k);
  }
  return g.scale(s * 1.2, s, s * 0.7).translate(0, 0, s * 0.35);
}

// A ground mark (a lighter or darker patch, a worn track): vertex alpha fading out at its edges.
function patchGeo(R, r, tint = [1, 0.97, 0.9], alpha = 0.42) {
  const seg = 40, rings = 5, pos = [], col = [];
  const ph = r() * 6, rad = (a) => R * (0.85 + 0.09 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 5 + ph));
  const pt = (j, i) => { const a = (i / seg) * 6.28, d = rad(a) * (j / rings); return [Math.cos(a) * d, Math.sin(a) * d, 0.012]; };
  const al = (j) => (j < rings - 1 ? alpha : 0);
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const q = [pt(j, i), pt(j, i + 1), pt(j + 1, i + 1), pt(j + 1, i)], A = [al(j), al(j), al(j + 1), al(j + 1)];
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(...q[k]); col.push(...tint, A[k]); } // (wound to face up)
  }
  return markGeo(pos, col);
}
function trackGeo(pts, width, heightAt) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const n = Math.ceil(c.getLength() / 0.25), pos = [], col = [], rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = c.getPointAt(t), d = c.getTangentAt(t), nx = -d.y, ny = d.x, fade = Math.min(1, t * 6, (1 - t) * 6);
    rows.push([[-width / 2 - 0.25, 0], [-width / 2, 0.5], [width / 2, 0.5], [width / 2 + 0.25, 0]].map(([o, a]) => [p.x + nx * o, p.y + ny * o, a * fade]));
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const q = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]];
    for (const j of [0, 2, 1, 0, 3, 2]) { const [x, y, a] = q[j]; pos.push(x, y, heightAt(x, y) + 0.016); col.push(0.72, 0.6, 0.45, a); }
  }
  return markGeo(pos, col);
}
function markGeo(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const n = new Float32Array(pos.length); for (let i = 0; i < n.length; i += 3) n[i + 2] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  const uv = new Float32Array((pos.length / 3) * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// (a ground mark keeps its own four-channel colour: added straight, not through fin)
function addMark(p, comp, g) { const t = g.rotateX(-Math.PI / 2); p.add(comp, 'mark', t, { ghost: true }); }

// ---- Wells -----------------------------------------------------------------------------------------------------

// One stone of a ring: an arc between angles a0..a1, radii r0..r1 (outer leaning in to r1t at the top), z0..z1,
// its top edges bevelled, every corner nudged a little (no two alike).
function ringStone(a0, a1, r0, r1, r1t, z0, z1, rand, bevel = 0.015) {
  const k = 3, list = [], j = () => (rand() - 0.5) * 0.012;
  const P3 = (a, r, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
  const A = Array.from({ length: k + 1 }, (_, i) => a0 + ((a1 - a0) * i) / k);
  const jz = A.map(() => j()), jr = A.map(() => j());
  const ro = (z) => r1 + (r1t - r1) * ((z - z0) / (z1 - z0));
  for (let i = 0; i < k; i++) {
    const [aa, ab] = [A[i], A[i + 1]], m = (aa + ab) / 2, out = [Math.cos(m), Math.sin(m), 0], inn = [-out[0], -out[1], 0];
    const zt = (q) => z1 + jz[q], rO = (q, z) => ro(z) + jr[q];
    list.push([[P3(aa, rO(i, z0), z0), P3(ab, rO(i + 1, z0), z0), P3(ab, rO(i + 1, zt(i + 1) - bevel), zt(i + 1) - bevel), P3(aa, rO(i, zt(i) - bevel), zt(i) - bevel)], out]);
    list.push([[P3(aa, rO(i, zt(i) - bevel), zt(i) - bevel), P3(ab, rO(i + 1, zt(i + 1) - bevel), zt(i + 1) - bevel), P3(ab, rO(i + 1, zt(i + 1)) - bevel, zt(i + 1)), P3(aa, rO(i, zt(i)) - bevel, zt(i))], [out[0], out[1], 1]]);
    list.push([[P3(aa, rO(i, zt(i)) - bevel, zt(i)), P3(ab, rO(i + 1, zt(i + 1)) - bevel, zt(i + 1)), P3(ab, r0 + bevel, zt(i + 1)), P3(aa, r0 + bevel, zt(i))], [0, 0, 1]]);
    list.push([[P3(aa, r0 + bevel, zt(i)), P3(ab, r0 + bevel, zt(i + 1)), P3(ab, r0, zt(i + 1) - bevel), P3(aa, r0, zt(i) - bevel)], [inn[0], inn[1], 1]]);
    list.push([[P3(aa, r0, zt(i) - bevel), P3(ab, r0, zt(i + 1) - bevel), P3(ab, r0, z0), P3(aa, r0, z0)], inn]);
    list.push([[P3(aa, r0, z0), P3(ab, r0, z0), P3(ab, rO(i + 1, z0), z0), P3(aa, rO(i, z0), z0)], [0, 0, -1]]);
  }
  for (const [a, q, s] of [[a0, 0, -1], [a1, k, 1]]) {
    const n = [-Math.sin(a) * s, Math.cos(a) * s, 0], zt = z1 + jz[q];
    list.push([[P3(a, r0, z0), P3(a, ro(z0) + jr[q], z0), P3(a, ro(zt) + jr[q] - bevel, zt), P3(a, r0 + bevel, zt)], n]);
  }
  return quads(list);
}
function stoneColour(rand) { const v = 0.82 + rand() * 0.22, w = rand() * 0.06; return [v + w, v * 0.94, v * 0.82 - w]; }

function wellParts(w, p, r) {
  const R = w.dia / 2, top = WD.courses * WD.course, rOt = R - 0.03;
  let stones = 0;
  // the wall: courses of stones (with a dark band of mortar behind them, seen in the joints), each course offset by half a stone, every joint a little uneven
  for (let c = 0; c < WD.courses; c++) {
    const n = 12, z0 = c * WD.course, z1 = z0 + WD.course - 0.012, off = (c % 2) * 0.5 + r() * 0.1;
    const ro0 = R + (rOt - R) * (z0 / top), ro1 = R + (rOt - R) * (z1 / top);
    const cuts = Array.from({ length: n + 1 }, (_, i) => ((i + off + (i && i < n ? (r() - 0.5) * 0.3 : 0)) / n) * Math.PI * 2);
    for (let i = 0; i < n; i++, stones++) p.add('WALL', 'stone', fin(ringStone(cuts[i] + 0.008, cuts[i + 1] - 0.008, WD.rIn, ro0, ro1, z0, z1, r), stoneColour(r)));
  }
  p.add('WALL', 'mortar', fin(lathe([[WD.rIn + 0.02, 0], [rOt - 0.02, 0], [rOt - 0.04, top], [WD.rIn + 0.02, top], [WD.rIn + 0.02, 0]], 24), [0.22, 0.19, 0.16]));
  // the rim: cap stones, a little proud of the wall both sides
  const n = 10, off = r();
  for (let i = 0; i < n; i++, stones++) {
    const a0 = ((i + off) / n) * Math.PI * 2 + 0.01, a1 = ((i + 1 + off) / n) * Math.PI * 2 - 0.01;
    p.add('RIM', 'stone', fin(ringStone(a0, a1, WD.rIn - 0.04, R, R, top, top + WD.rim, r, 0.022), stoneColour(r)));
  }
  // the shaft: lined with blocks, darker the deeper it goes, down to still dark water
  const sh = new THREE.CylinderGeometry(WD.rIn, WD.rIn, WD.shaft, 28, 12, true).rotateX(Math.PI / 2).translate(0, 0, -WD.shaft / 2 + 0.01);
  { // face inwards, and wrap the lining round three times
    const q = sh.attributes.position, uv = sh.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, q.getZ(i) / 0.56);
    const idx = sh.index.array; for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    sh.deleteAttribute('normal');
  }
  p.add('SHAFT', 'lining', fin(sh, (q, i) => { const d = Math.min(1, -q.getZ(i) / WD.water); const v = 0.75 * (1 - d) ** 1.6 + 0.06; return [v, v * 0.95, v * 0.88]; }), { ghost: true });
  p.add('SHAFT', 'water', fin(new THREE.CircleGeometry(WD.rIn + 0.01, 28).translate(0, 0, -WD.water)), { ghost: true });
  // round it: a bed of packed earth (covering the cut in the ground, fading into the sand) and paving stones
  const bed = [], bc = [], seg = 48, ringsR = [R - 0.05, 1.2, 1.55, 2.05], alpha = [1, 1, 1, 0];
  for (let j = 0; j < 3; j++) for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.28, b = ((i + 1) / seg) * 6.28, q = [[a, j], [b, j], [b, j + 1], [a, j + 1]];
    for (const k of [0, 2, 1, 0, 3, 2]) { const [t, jj] = q[k]; bed.push(Math.cos(t) * ringsR[jj], Math.sin(t) * ringsR[jj], 0.004); bc.push(0.8, 0.7, 0.54, alpha[jj]); }
  }
  addMark(p, 'PAVING', markGeo(bed, bc));
  for (const [rr, size] of [[1.04, 0.12], [1.3, 0.13], [1.56, 0.12], [1.76, 0.08]]) {
    const m = Math.floor((2 * Math.PI * rr) / (size * 2 + 0.02));
    for (let i = 0; i < m; i++) {
      if (r() < (rr > 1.7 ? 0.45 : 0.06)) continue; // (a few missing, more at the ragged outer edge)
      const a = ((i + (r() - 0.5) * 0.25) / m) * Math.PI * 2, s = size * (0.85 + r() * 0.3), h = 0.022 + r() * 0.018, sides = 5 + Math.floor(r() * 3);
      const g = new THREE.CylinderGeometry(s * 0.9, s, h, sides).rotateX(Math.PI / 2), q = g.attributes.position;
      for (let v = 0; v < q.count; v++) { const k = 0.85 + ((Math.round(Math.atan2(q.getY(v), q.getX(v)) * 10) * 7919) % 100) / 100 * 0.3; q.setXY(v, q.getX(v) * k, q.getY(v) * k); }
      g.scale(1, 0.75 + r() * 0.3, 1).rotateZ(a + (r() - 0.5) * 0.6).translate(Math.cos(a) * (rr + (r() - 0.5) * 0.06), Math.sin(a) * (rr + (r() - 0.5) * 0.06), h / 2);
      p.add('PAVING', 'stone', fin(g, stoneColour(r), 0.05, r), { ghost: true });
    }
  }
  // a wooden bucket on the rim and a coil of rope by it
  const ba = 0.7 + r() * 2;
  p.add('DETAILS', 'wood', fin(lathe([[0, 0], [0.09, 0], [0.105, 0.18], [0.093, 0.18], [0.08, 0.025], [0, 0.025]], 12, Math.cos(ba) * (R - 0.17), Math.sin(ba) * (R - 0.17), top + WD.rim), DARKWOOD), { ghost: true });
  p.add('DETAILS', 'plain', fin(new THREE.TorusGeometry(0.1, 0.018, 6, 16).translate(Math.cos(ba + 0.45) * (R - 0.18), Math.sin(ba + 0.45) * (R - 0.18), top + WD.rim + 0.018), rgb(0xa58a5c)), { ghost: true });
  return { top: top + WD.rim, stones };
}

// ---- Building it all -----------------------------------------------------------------------------------------

// Builds the public spaces into root's MARKET, COURTYARDS and WELLS groups. terrain: buildTerrain()'s result.
// Returns { groups: { id: group } (spaces, objects and wells), rebuild(id) (an object or a well), blocks(x, y,
// pad) (plan metres: on a solid market object or a well, grown by pad) }.
export function buildPublic(root, terrain, { scaleName = P.SITE.use } = {}) {
  const groups = {}, owners = {}, spots = [];
  const frame = (name, parent, [x, y], rot, data) => {
    const g = new THREE.Group(); g.name = name; g.position.set(x, 0, -y); g.rotation.y = (rot * Math.PI) / 180;
    g.userData = data; parent.add(g); groups[name] = g; return g;
  };
  const spaceAt = (id) => {
    if (id === 'COURT_B05') { const b = P.BUILDINGS.find((q) => q.id === 'B05'); return { at: P.placed(b, scaleName), rot: b.rot, w: 4.2, d: 2.4 }; }
    const s = P.SPACES.find((q) => q.id === id); return { at: P.placed(s, scaleName), rot: s.rot, w: s.w, d: s.d };
  };
  const names = { MARKET: 'MARKET_SQUARE', MARKET_W: 'MARKET_WEST', COURT_C: 'COURT_C', COURT_B05: 'COURT_B05' };
  const parents = { MARKET: 'MARKET', MARKET_W: 'MARKET', COURT_C: 'COURTYARDS', COURT_B05: 'COURTYARDS' };
  const spaceGroups = {};
  for (const [sid, items] of [...Object.entries(MARKET_ITEMS), ...Object.entries(COURT_ITEMS)]) {
    const s = spaceAt(sid), sp = P.SPACES.find((q) => q.id === sid);
    spaceGroups[sid] = frame(names[sid], root.getObjectByName(parents[sid]), s.at, s.rot, { id: sid, name: sp?.name ?? sid, w: s.w, d: s.d, measured: sp?.measured ?? false, space: true });
    for (const o of items) owners[o.id] = { sid, o };
  }
  const buildItem = (id) => {
    const { sid, o } = owners[id], sg = spaceGroups[sid];
    if (groups[id]) { sg.remove(groups[id]); groups[id].traverse((m) => m.geometry?.dispose()); }
    const r = rng(id), p = new Parts(id);
    let g;
    if (o.kind === 'track') {
      // laid in world plan metres, then brought into the space's frame
      g = frame(id, sg, [0, 0], 0, { id, kind: o.kind, space: sid });
      const geo = trackGeo(o.pts, 0.9, terrain.heightAt).rotateX(-Math.PI / 2);
      sg.updateMatrix(); geo.applyMatrix4(sg.matrix.clone().invert()); // (the space's parent group sits at the village's origin)
      p.add('GROUND', 'mark', geo, { ghost: true });
    } else {
      g = frame(id, sg, o.at ?? [0, 0], o.rot ?? 0, { id, kind: o.kind, space: sid });
      if (o.kind === 'patch') addMark(p, 'GROUND', patchGeo(o.r, r)); else itemParts(o, p, r);
    }
    p.into(g);
    return g;
  };
  for (const id of Object.keys(owners)) buildItem(id);

  const wellsGroup = root.getObjectByName('WELLS'), lids = {};
  const buildWell = (w) => {
    if (groups[w.id]) { wellsGroup.remove(groups[w.id]); groups[w.id].traverse((m) => m.geometry?.dispose()); }
    const g = frame(w.id, wellsGroup, P.toWorld(w.px, P.SCALES[scaleName]), 0, { id: w.id, name: w.name, dia: w.dia, measured: w.measured, well: true });
    const p = new Parts(w.id), { top, stones } = wellParts(w, p, rng(w.id));
    p.into(g);
    // the unseen lid: solid, at the rim, so the shaft can't be fallen into
    const lid = new THREE.Mesh(new THREE.CircleGeometry(WD.rIn + 0.02, 20).rotateX(-Math.PI / 2).translate(0, top, 0), mats().plain);
    lid.name = `${w.id}_LID`; lid.visible = false; lid.userData.lid = true;
    g.add(lid); lids[w.id] = top;
    g.userData.top = top; g.userData.stones = stones;
    return g;
  };
  for (const w of P.WELLS) buildWell(w);

  // Where solid things stand (for loot and landings): circles round each solid object and each well.
  root.updateMatrixWorld(true);
  const circles = [];
  const box = new THREE.Box3(), tmp = new THREE.Box3();
  for (const id of Object.keys(owners)) {
    box.makeEmpty();
    groups[id].traverse((m) => { if (m.isMesh && !m.userData.ghost) box.union(tmp.setFromObject(m)); });
    if (!box.isEmpty()) circles.push({ x: (box.min.x + box.max.x) / 2, y: -(box.min.z + box.max.z) / 2, r: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2 });
  }
  for (const w of P.WELLS) { const [x, y] = P.toWorld(w.px, P.SCALES[scaleName]); circles.push({ x, y, r: w.dia / 2 }); }
  return {
    groups,
    rebuild: (id) => (owners[id] ? buildItem(id) : buildWell(P.WELLS.find((w) => w.id === id))),
    blocks: (x, y, pad = 0) => circles.some((c) => Math.hypot(x - c.x, y - c.y) < c.r + pad),
  };
}

// (shared with phase 5's landscape.js)
export { rng, mats, rgb, fin, box, cyl, lathe, blob, quads, Parts, itemParts, tuft, rockGeo, patchGeo, markGeo, addMark, crate, barrel, jar, pot, stool, WOOD, DARKWOOD };
