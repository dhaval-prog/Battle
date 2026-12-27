// The room lived in (main.js, once the room's solids are in): the things people leave about a living room, at the
// room's giant scale (a real centimetre is about a quarter of a game metre), mostly in the free corner between the
// back sofa's end, the balcony door and the TV unit, and on the sofas.
//  - Soft things over the furniture: a knitted throw draped over the back sofa's backrest onto its seat, a
//    cushion leaning on the backrest, a jacket over the left sofa's front arm with a sleeve hanging down (each
//    shaped to the sofa under it by reading the solids' heights: world/solids.js ground).
//  - On the floor: a stack of paperbacks, a hardback left open face down, a mug with coffee rings round it, a phone
//    on its charger, its cable to a socket low on the back wall; a plug and cable from the right wall into the TV
//    unit; a floor lamp in the corner, lit (its warm light pooled on the floor, the walls and the ceiling); a
//    rug in front of the balcony door with fringed ends, one corner folded back; socks, a pen, coins, dust
//    bunnies and hairs along the skirting and under the furniture; a soft shadow under everything that stands.
//  - On the sofas: crumbs and a crisp on the back sofa's seat, the TV remote, a hair tie.
//  - Loose light things (socks, the pen, coins, dust bunnies) jump, tumble and settle somewhere new when a grenade
//    goes off near them (blast), and are put back for a new round (reset).
// Solid (stops you and shots, in the multiplayer server's map too): the cushion, the books, the mug, the phone,
// the remote, the lamp's base and pole. The rest is only seen.
//   buildRoomClutter({ K, groundAt }) -> { group, outline, boxes (Box3s: kept clear of by spawns and loot), update(dt), blast(at), reset() }
import * as THREE from 'three';
import { Builder, canvas, canvasTex, place, seeded } from './street/build.js';
import { structMaterials } from './structures/mats.js';
import { toonRamp } from './look.js';
import { ball } from './structures/furniture.js';

// Where (game metres) and what. Sizes in real centimetres (× cm).
export const CLUTTER = {
  books: { at: [13.5, -40], yaw: 0.25, list: [[11, 17.8, 2.4, '#b8452f'], [12.7, 19.8, 2.8, '#2e5e7e'], [10.8, 17.5, 2.2, '#e0b44a']] },
  hardback: { at: [24, -37.5], yaw: 0.6, page: [15.5, 23.5], peak: 7, colour: '#3f6b4a' },
  mug: { at: [36, -37], r: 4.1, h: 9.5, colour: [0.32, 0.55, 0.58], rings: [[38.3, -34.6, 1.05], [33.8, -39.5, 1.0], [37.1, -40.1, 0.95]] },
  phone: { at: [9.8, -49], yaw: 1.1, size: [7.15, 14.7, 0.78] },
  sockets: [{ at: [16, -58.9], n: [0, 1], plug: 'charger' }, { at: [58.9, -36.5], n: [-1, 0], plug: 'tv' }],
  socketY: 30, // (cm up the wall)
  lamp: { at: [52.5, -52.5], base: [14, 2], pole: 1.3, shade: { r0: 22, r1: 15, y0: 130, y1: 163 } },
  rug: { at: [30, -51.2], size: [22, 11.5], fold: 3.2, fringe: 1.0 },
  socks: [[42.3, -41.5, 0.4], [44.1, -39.4, 2.1]],
  pen: [19.5, -35, 0.4],
  coins: [[12.1, -45.5], [12.8, -44.7], [11.4, -44.1]],
  bunnies: [[57.2, -57.2], [7.4, -57.4], [46.6, -34.4], [6.7, -30.6], [57.6, -38.2], [30, -58.2]],
  seat: { crumbs: [-20, -32], remote: [-23, -34.5, 0.35], tie: [-15.5, -31.2] },
  cushion: { x: -33.5, size: [45, 45, 14], lean: 0.3, colour: [0.78, 0.55, 0.22] },
  throw: { x: [-27, -16], z: [-51, -34.5], colour: [0.66, 0.31, 0.24], stripe: [0.93, 0.86, 0.72] },
  jacket: { x: [-47, -40.5], z: [41.2, 52], yEnd: 3.5, colour: [0.33, 0.37, 0.27] },
  blast: { r: 9, up: 7, out: 9, gravity: 22 },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// The atlas for what's laid flat on the floor: a soft shadow, a coffee ring, a glow (each a quarter of the width).
function flatAtlas() {
  const c = canvas(1024, 256), x = c.getContext('2d');
  const radial = (cx, stops) => { const g = x.createRadialGradient(cx, 128, 0, cx, 128, 120); for (const [k, s] of stops) g.addColorStop(k, s); x.fillStyle = g; x.fillRect(cx - 128, 0, 256, 256); };
  radial(128, [[0, 'rgba(25,18,12,0.75)'], [0.55, 'rgba(25,18,12,0.45)'], [1, 'rgba(25,18,12,0)']]);
  // a coffee ring: a thin dark rim, a pale fill, a gap where it was lifted
  x.save(); x.translate(384, 128);
  x.fillStyle = 'rgba(110,64,30,0.12)'; x.beginPath(); x.arc(0, 0, 104, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(80,44,18,0.6)'; x.lineWidth = 7; x.beginPath(); x.arc(0, 0, 104, 0.4, Math.PI * 2 - 0.2); x.stroke();
  x.strokeStyle = 'rgba(80,44,18,0.25)'; x.lineWidth = 3; x.beginPath(); x.arc(2, 3, 96, 1.2, 4.6); x.stroke();
  x.restore();
  radial(640, [[0, 'rgba(255,214,150,0.9)'], [0.35, 'rgba(255,190,120,0.45)'], [1, 'rgba(255,170,90,0)']]);
  // a spill: an irregular blotch with a darker edge
  x.save(); x.translate(896, 128); x.fillStyle = 'rgba(105,60,26,0.22)'; x.strokeStyle = 'rgba(80,44,18,0.45)'; x.lineWidth = 4;
  x.beginPath(); for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = 82 + 10 * Math.sin(a * 2 + 1) + 6 * Math.sin(a * 5); x.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8); } x.closePath(); x.fill(); x.stroke();
  x.restore();
  return canvasTex(c);
}
const CELL = { shadow: [0, 0, 0.25, 1], ring: [0.25, 0, 0.5, 1], glow: [0.5, 0, 0.75, 1], spill: [0.75, 0, 1, 1] };

// The rug's weave: a made-up pattern (a border of small diamonds round an indigo field with a medallion).
function rugTexture() {
  const c = canvas(1024, 512), x = c.getContext('2d'), rnd = seeded(41);
  x.fillStyle = '#8c2f2a'; x.fillRect(0, 0, 1024, 512);
  x.fillStyle = '#e8d7b0'; x.fillRect(28, 28, 968, 456);
  x.fillStyle = '#273a5c'; x.fillRect(60, 60, 904, 392);
  x.strokeStyle = '#e8d7b0'; x.lineWidth = 6; x.strokeRect(84, 84, 856, 344);
  x.fillStyle = '#8c2f2a';
  for (let i = 0; i < 40; i++) for (const [y0, h] of [[30, 26], [456, 26]]) { const cx = 40 + i * 24.3; x.beginPath(); x.moveTo(cx, y0); x.lineTo(cx + 9, y0 + h / 2); x.lineTo(cx, y0 + h); x.lineTo(cx - 9, y0 + h / 2); x.fill(); }
  for (let i = 0; i < 18; i++) for (const x0 of [30, 968]) { const cy = 52 + i * 23.5; x.beginPath(); x.moveTo(x0 + 13, cy); x.lineTo(x0 + 26, cy + 9); x.lineTo(x0 + 13, cy + 18); x.lineTo(x0, cy + 9); x.fill(); }
  // the medallion and corner pieces
  const med = (cx, cy, r) => { for (const [k, col] of [[1, '#c9873e'], [0.72, '#8c2f2a'], [0.45, '#e8d7b0'], [0.22, '#273a5c']]) { x.fillStyle = col; x.beginPath(); for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2, rr = r * k * (i % 2 ? 0.78 : 1); x.lineTo(cx + Math.cos(a) * rr * 1.6, cy + Math.sin(a) * rr); } x.fill(); } };
  med(512, 256, 120);
  for (const [cx, cy] of [[150, 140], [874, 140], [150, 372], [874, 372]]) med(cx, cy, 34);
  // wear: the pile thinned where it's walked (lighter in the middle), and a fine speckle of fibres
  const g = x.createRadialGradient(512, 256, 30, 512, 256, 420); g.addColorStop(0, 'rgba(240,225,200,0.22)'); g.addColorStop(1, 'rgba(240,225,200,0)'); x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 9000; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)'; x.fillRect(rnd() * 1024, rnd() * 512, 2, 2); }
  return canvasTex(c);
}

// A rounded, puffed box (a cushion): w h d, its edges pinched thin, a piped seam round it.
function cushion(B, m, w, h, d, col, rnd) {
  const nu = 18, nv = 18, P = [], e = 0.28;
  const sg = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const th = -Math.PI / 2 + (j / nv) * Math.PI, ph = -Math.PI + (i / nu) * Math.PI * 2;
    let x = sg(Math.cos(th), e) * sg(Math.cos(ph), e), y = sg(Math.sin(th), e), z = sg(Math.cos(th), e) * sg(Math.sin(ph), e);
    // (x, y the face; z the thickness: thinned towards the edges, more at the corners)
    const edge = Math.max(Math.abs(x), Math.abs(y));
    const fz = (1 - 0.75 * Math.pow(edge, 5)) * (1 - 0.2 * Math.pow(Math.abs(x * y), 2));
    P.push(V(x * w / 2, y * h / 2, z * d / 2 * fz));
  }
  B.at(m);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = P[j * (nu + 1) + i], b = P[j * (nu + 1) + i + 1], c = P[(j + 1) * (nu + 1) + i + 1], d2 = P[(j + 1) * (nu + 1) + i];
    const mid = a.clone().add(c).multiplyScalar(0.5), seam = Math.abs(mid.z) < d * 0.04 && Math.max(Math.abs(mid.x) / w, Math.abs(mid.y) / h) > 0.46;
    const stripe = Math.floor((mid.x + mid.y) / (w * 0.09)) % 2 === 0; // (a woven diagonal stripe)
    const k = (seam ? 0.9 : 1) * (stripe ? 1 : 0.9) * (0.96 + rnd() * 0.06);
    B.colour(col[0] * k, col[1] * k, col[2] * k).dq(a, d2, c, b);
  }
  B.at(new THREE.Matrix4());
}

// A soft thing draped over the furniture: columns across x from x0 to x1, each a profile along z read from the
// heights under it (ground), from z0 towards z1, smoothed, laid `off` over the surface and cut off where it
// hangs below yEnd. colourAt(u 0..1 across, s metres along) -> [r, g, b].
function drape(B, groundAt, { x0, x1, z0, z1, yTop, off = 0.14, yEnd = -1, nx = 22, step = 0.3, wrinkle = 0.12, colourAt }) {
  const dirZ = Math.sign(z1 - z0), cols = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx, raw = [];
    for (let z = z0; dirZ > 0 ? z <= z1 : z >= z1; z += 0.1 * dirZ) raw.push([z, groundAt(x, z, yTop)]);
    // (a vertical drop between two readings filled in, so the cloth hangs down the face)
    const pts = [raw[0]];
    for (let k = 1; k < raw.length; k++) { const [za, ya] = pts[pts.length - 1], [zb, yb] = raw[k]; const n = Math.ceil(Math.abs(yb - ya) / 0.2); for (let t = 1; t < n; t++) pts.push([za + ((zb - za) * t) / n, ya + ((yb - ya) * t) / n]); pts.push([zb, yb]); }
    // smoothed (a few passes of averaging), then resampled every `step` metres of its length
    let s = pts.map((p) => p.slice());
    for (let it = 0; it < 6; it++) s = s.map((p, k) => (k === 0 || k === s.length - 1 ? p : [(s[k - 1][0] + p[0] * 2 + s[k + 1][0]) / 4, (s[k - 1][1] + p[1] * 2 + s[k + 1][1]) / 4]));
    const out = []; let acc = 0;
    out.push(s[0]);
    for (let k = 1; k < s.length; k++) {
      const [za, ya] = s[k - 1], [zb, yb] = s[k], L = Math.hypot(zb - za, yb - ya);
      while (acc + L >= step * out.length) { const t = (step * out.length - acc) / L; out.push([za + (zb - za) * t, ya + (yb - ya) * t]); }
      acc += L;
    }
    cols.push({ x, pts: out });
  }
  const n = Math.min(...cols.map((c) => c.pts.length));
  const grid = cols.map((c, i) => {
    const u = i / nx, row = [];
    for (let k = 0; k < n; k++) {
      const [z, y] = c.pts[k], [za, ya] = c.pts[Math.max(0, k - 1)], [zb, yb] = c.pts[Math.min(n - 1, k + 1)];
      let tz = zb - za, ty = yb - ya; const L = Math.hypot(tz, ty) || 1; tz /= L; ty /= L;
      const nz = -ty * dirZ, ny = tz * dirZ; // (the profile's normal: up on the flat, outwards on a face)
      const w = off + wrinkle * (Math.sin(c.x * 1.7 + k * step * 0.9) * 0.6 + Math.sin(c.x * 0.6 - k * step * 0.35) * 0.4);
      const sway = Math.sin(c.x * 0.9 + k * 0.2) * wrinkle * 0.5 * Math.abs(nz); // (folds on the hanging part)
      if (yEnd >= 0 && y < yEnd) { row.push(null); continue; }
      row.push({ p: V(c.x + sway, y + ny * w, z + nz * w), s: k * step, u });
    }
    return row;
  });
  for (let i = 0; i < nx; i++) for (let k = 0; k < n - 1; k++) {
    const a = grid[i][k], b = grid[i + 1][k], c = grid[i + 1][k + 1], d = grid[i][k + 1];
    if (!a || !b || !c || !d) continue;
    const [r, g, bl] = colourAt((a.u + b.u) / 2, (a.s + d.s) / 2);
    B.colour(r, g, bl);
    if (dirZ > 0) { B.quad(a, d, c, b); B.quad(a, b, c, d); } else { B.quad(a, b, c, d); B.quad(a, d, c, b); }
  }
  return grid;
}
// (Builder.quad takes Vector3s: the grid's points give theirs)
function q(B) { const quad = B.quad.bind(B); B.quad = (a, b, c, d, n, uv) => quad(a.p ?? a, b.p ?? b, c.p ?? c, d.p ?? d, n, uv); B.dq = (a, b, c, d) => { B.quad(a, b, c, d); B.quad(d, c, b, a); return B; }; return B; }

export function buildRoomClutter({ K, groundAt }) {
  const C = CLUTTER, cm = K / 100, M = structMaterials(), rnd = seeded(67);
  const shade = new Builder(), walls = new Builder(), B = q(new Builder()), S = new Builder(), F = new Builder(), Fg = new Builder(), R = new Builder(), glow = new Builder();
  const col = (c, k = 1) => B.colour(c[0] * k, c[1] * k, c[2] * k);
  const id = () => { B.at(new THREE.Matrix4()); S.at(new THREE.Matrix4()); };
  const boxes = [], shadow = (x, z, w, d, yaw = 0, y = 0.02) => F.ground(x, z, w, d, yaw, y, CELL.shadow);
  const solidBox = (m, x0, y0, z0, x1, y1, z1) => { S.at(m).box(x0, y0, z0, x1, y1, z1); const b = new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)).applyMatrix4(m); boxes.push(b); S.at(new THREE.Matrix4()); };

  // ---- the books ----
  {
    const [bx, bz] = C.books.at; let y = 0;
    C.books.list.forEach(([w, d, t, cover], i) => {
      const W = w * cm, D = d * cm, T = t * cm, m = place(bx + (rnd() - 0.5) * 0.5, y, bz + (rnd() - 0.5) * 0.5, C.books.yaw + (rnd() - 0.5) * 0.35);
      B.at(m);
      const cv = hex(cover);
      col(cv).box(-W / 2, 0, -D / 2, W / 2, 0.05, D / 2); col(cv).box(-W / 2, T - 0.05, -D / 2, W / 2, T, D / 2); // (the covers)
      col(cv, 0.85).box(-W / 2 - 0.02, 0, -D / 2, -W / 2 + 0.06, T, D / 2); // (the spine)
      col([0.93, 0.89, 0.8]).box(-W / 2 + 0.06, 0.05, -D / 2 + 0.06, W / 2 - 0.08, T - 0.05, D / 2 - 0.06); // (the pages)
      for (let k = 1; k < 6; k++) col([0.82, 0.77, 0.66]).box(W / 2 - 0.079, 0.05 + ((T - 0.1) * k) / 6, -D / 2 + 0.1, W / 2 - 0.078, 0.06 + ((T - 0.1) * k) / 6, D / 2 - 0.1);
      col([0.96, 0.93, 0.85]).box(-W / 2 - 0.021, T * 0.3, -D * 0.3, -W / 2 - 0.02, T * 0.7, D * 0.25); // (the title on the spine)
      solidBox(m, -W / 2, 0, -D / 2, W / 2, T, D / 2);
      if (i === 0) shadow(bx, bz, W * 1.3, D * 1.2, -C.books.yaw);
      y += T;
    });
    id();
  }
  // ---- the hardback, open face down: a tent of its two halves ----
  {
    const H = C.hardback, [hx, hz] = H.at, half = H.page[0] * cm, len = H.page[1] * cm, peak = H.peak * cm, a = Math.sqrt(half * half - peak * peak);
    const m = place(hx, 0, hz, H.yaw), cv = hex(H.colour);
    B.at(m); S.at(m);
    const t = 0.09, pg = 0.35;
    for (const s of [-1, 1]) {
      // the cover (its outside up), the block of pages under it
      const A = V(0, peak, -len / 2), Bb = V(s * a, 0, -len / 2), Cc = V(s * a, 0, len / 2), D = V(0, peak, len / 2);
      const up = V(s * peak, a, 0).normalize(), o = (p, k) => p.clone().addScaledVector(up, k), P = (p) => o(p, -pg).add(V(-s * 0.15, 0, 0));
      col(cv).dq(o(A, t), o(Bb, t), o(Cc, t), o(D, t));
      col(cv, 0.8).dq(Bb, Cc, o(Cc, t), o(Bb, t));
      col([0.92, 0.88, 0.78]).dq(P(A), P(Bb), P(Cc), P(D)).dq(A, Bb, P(Bb), P(A)).dq(D, Cc, P(Cc), P(D)).dq(Bb, Cc, P(Cc), P(Bb));
    }
    col(cv, 0.7).box(-0.12, peak, -len / 2 - 0.03, 0.12, peak + 0.14, len / 2 + 0.03); // (the spine)
    // (solid: a prism)
    const p = (x, y, z) => V(x, y, z);
    S.quad(p(0, peak + 0.1, -len / 2), p(0, peak + 0.1, len / 2), p(a, 0, len / 2), p(a, 0, -len / 2));
    S.quad(p(0, peak + 0.1, len / 2), p(0, peak + 0.1, -len / 2), p(-a, 0, -len / 2), p(-a, 0, len / 2));
    S.quad(p(-a, 0, len / 2), p(a, 0, len / 2), p(0, peak + 0.1, len / 2), p(0, peak + 0.1, len / 2));
    S.quad(p(a, 0, -len / 2), p(-a, 0, -len / 2), p(0, peak + 0.1, -len / 2), p(0, peak + 0.1, -len / 2));
    boxes.push(new THREE.Box3(V(-a, 0, -len / 2), V(a, peak, len / 2)).applyMatrix4(m));
    shadow(hx, hz, a * 2.6, len * 1.15, -H.yaw);
    id();
  }
  // ---- the mug, its rings ----
  {
    const G = C.mug, [mx, mz] = G.at, r = G.r * cm, h = G.h * cm, wall = 0.13;
    col(G.colour); B.cyl(mx, mz, r, 0, h, 24, { open: true });
    col(G.colour, 0.9); B.cyl(mx, mz, r * 0.96, 0, 0.06, 24); // (the foot)
    col([0.94, 0.92, 0.86]); B.cyl(mx, mz, r + 0.006, h * 0.72, h * 0.8, 24, { open: true }); // (a white band)
    // the inside (faces turned in), the rim, the coffee
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2, ri = r - wall;
      const P = (a, rr, y) => V(mx + Math.cos(a) * rr, y, mz + Math.sin(a) * rr);
      col([0.9, 0.88, 0.82]).quad(P(a0, ri, h * 0.15), P(a1, ri, h * 0.15), P(a1, ri, h), P(a0, ri, h));
      col(G.colour, 1.05).quad(P(a0, ri, h), P(a1, ri, h), P(a1, r, h), P(a0, r, h));
      col([0.22, 0.12, 0.06]).quad(V(mx, h * 0.78, mz), V(mx, h * 0.78, mz), P(a1, ri, h * 0.78), P(a0, ri, h * 0.78), V(0, 1, 0));
    }
    const hp = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI; hp.push(V(mx + r + Math.cos(a) * h * 0.26, h * 0.52 + Math.sin(a) * h * 0.26, mz)); }
    col(G.colour).tube(hp, 0.15, 8);
    S.cyl(mx, mz, r, 0, h, 10); S.box(mx + r - 0.1, h * 0.25, mz - 0.18, mx + r + h * 0.26 + 0.15, h * 0.8, mz + 0.18);
    boxes.push(new THREE.Box3(V(mx - r, 0, mz - r), V(mx + r + h * 0.3, h, mz + r)));
    shadow(mx, mz, r * 3, r * 3);
    for (const [x, z, s] of G.rings) Fg.ground(x, z, r * 2.25 * s, r * 2.25 * s, rnd() * 6, 0.022, CELL.ring);
    Fg.ground(39.8, -33.4, 3.2, 2.4, 0.7, 0.021, CELL.spill);
  }
  // ---- the phone ----
  const P = C.phone, [px, pz] = P.at, pw = P.size[0] * cm, pl = P.size[1] * cm, pt = P.size[2] * cm, pm = place(px, 0, pz, P.yaw);
  {
    B.at(pm);
    col([0.15, 0.15, 0.17]).box(-pw / 2, 0, -pl / 2, pw / 2, pt * 0.85, pl / 2);
    col([0.06, 0.08, 0.12]).box(-pw / 2 + 0.06, pt * 0.85, -pl / 2 + 0.06, pw / 2 - 0.06, pt, pl / 2 - 0.06); // (the screen)
    col([0.2, 0.26, 0.36]).box(-pw / 2 + 0.2, pt + 0.001, -pl / 2 + 0.5, -pw / 2 + 0.55, pt + 0.002, pl / 2 - 0.4); // (a gleam on the glass)
    col([0.32, 0.32, 0.34]).box(-0.25, pt * 0.3, pl / 2, 0.25, pt * 0.6, pl / 2 + 0.02); // (its port)
    solidBox(pm, -pw / 2, 0, -pl / 2, pw / 2, pt, pl / 2);
    shadow(px, pz, pw * 1.5, pl * 1.2, -P.yaw);
    id();
  }
  // ---- the sockets, plugs and cables ----
  const sy = C.socketY * cm;
  for (const s of C.sockets) {
    const [x, z] = s.at, [nx, nz] = s.n, side = V(-nz, 0, nx), out = V(nx, 0, nz), o = V(x, sy, z).addScaledVector(out, 0.02);
    const m = new THREE.Matrix4().makeBasis(side, V(0, 1, 0), out).setPosition(o);
    B.at(m);
    const w = 8.6 * cm;
    col([0.95, 0.94, 0.9]).box(-w, -w / 2, 0, w, w / 2, 0.24); // (a double socket plate)
    col([0.85, 0.84, 0.8]).box(-w + 0.08, -w / 2 + 0.08, 0.24, w - 0.08, w / 2 - 0.08, 0.27);
    for (const sx of [-w / 2, w / 2]) { col([0.12, 0.12, 0.12]); for (const dx of [-0.22, 0.22]) B.box(sx + dx - 0.05, -0.1, 0.27, sx + dx + 0.05, 0.1, 0.275); }
    col([0.92, 0.25, 0.2]).box(w * 0.85 - 0.12, w / 2 - 0.35, 0.27, w * 0.85, w / 2 - 0.22, 0.29); // (a switch's red mark)
    // the plug in the left one: a charger brick, or a fat black TV plug
    const charger = s.plug === 'charger';
    col(charger ? [0.96, 0.96, 0.95] : [0.1, 0.1, 0.11]).box(-w / 2 - 0.5, -0.5, 0.27, -w / 2 + 0.5, 0.5, charger ? 0.95 : 0.8);
    B.at(new THREE.Matrix4());
    // the cable: down from the plug's foot, out along the floor
    const foot = V(0, 0, 0).applyMatrix4(new THREE.Matrix4().makeBasis(side, V(0, 1, 0), out).setPosition(o)).addScaledVector(side, -w / 2).addScaledVector(out, 0.55);
    const r = charger ? 0.05 : 0.08, pts = [foot.clone().setY(sy - 0.5), foot.clone().setY(sy - 1.6), foot.clone().setY(0.35).addScaledVector(out, 0.15), foot.clone().setY(r).addScaledVector(out, 1.1)];
    if (charger) {
      const end = V(0, pt / 2, pl / 2 + 0.05).applyMatrix4(pm), a = pts[pts.length - 1];
      for (let k = 1; k <= 10; k++) { const t = k / 10; pts.push(V(a.x + (end.x - a.x) * t + Math.sin(t * 6) * 1.6 * (1 - t) * t * 3, r, a.z + (end.z - a.z) * t + Math.cos(t * 5) * 1.1 * (1 - t) * t * 3)); }
      pts[pts.length - 1].y = pt / 2;
      col([0.95, 0.95, 0.94]);
    } else { const a = pts[pts.length - 1]; for (const [dx, dz] of [[-0.4, 1.2], [-0.9, 2.3], [-1.1, 3.3]]) pts.push(V(a.x + dx, r, a.z + dz)); col([0.08, 0.08, 0.09]); }
    B.tube(pts, r, 5);
  }
  // ---- the lamp ----
  {
    const L = C.lamp, [lx, lz] = L.at, br = L.base[0] * cm, bh = L.base[1] * cm, pr = L.pole * cm, S0 = L.shade, y0 = S0.y0 * cm, y1 = S0.y1 * cm;
    col([0.18, 0.18, 0.19]); B.cyl(lx, lz, br, 0, bh * 0.6, 32); B.cyl(lx, lz, br * 0.85, bh * 0.6, bh, 32);
    col([0.72, 0.6, 0.4]); B.cyl(lx, lz, pr, bh, y0 + 2, 10, { open: true }); // (a brass pole)
    col([0.62, 0.5, 0.32]); for (const y of [y0 * 0.5, y0 - 1]) B.cyl(lx, lz, pr * 1.6, y - 0.3, y + 0.3, 10); // (its joints)
    col([0.18, 0.18, 0.19]).cyl(lx + br * 0.55, lz, 0.45, bh, bh + 0.45, 10); // (the foot switch)
    // the shade: a linen drum, lit from inside (paler, warm), seen dimmer from outside
    const n = 28, r0 = S0.r0 * cm, r1 = S0.r1 * cm;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const p = (a, r, y) => V(lx + Math.cos(a) * r, y, lz + Math.sin(a) * r);
      shade.quad(p(a1, r0, y0), p(a0, r0, y0), p(a0, r1, y1), p(a1, r1, y1));
      glow.quad(p(a0, r0 - 0.03, y0), p(a1, r0 - 0.03, y0), p(a1, r1 - 0.03, y1), p(a0, r1 - 0.03, y1));
      col([0.62, 0.5, 0.32]); B.quad(p(a1, r0 + 0.02, y0 - 0.12), p(a0, r0 + 0.02, y0 - 0.12), p(a0, r0 + 0.02, y0 + 0.25), p(a1, r0 + 0.02, y0 + 0.25));
    }
    glow.cyl(lx, lz, 1.3, y0 + 3, y0 + 6.5, 12); // (the bulb)
    S.cyl(lx, lz, br, 0, bh, 12); S.cyl(lx, lz, pr * 1.3, bh, y0, 6);
    boxes.push(new THREE.Box3(V(lx - br, 0, lz - br), V(lx + br, y0, lz + br)));
    shadow(lx, lz, br * 2.8, br * 2.8);
    // its light: pooled on the floor round the base, washed up and down the two walls, a circle on the ceiling
    const wash = (o, side, up, w, h) => { const c = (k, l) => o.clone().addScaledVector(side, k * w / 2).addScaledVector(up, l * h / 2); const [u0, v0, u1, v1] = CELL.glow; walls.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1), null, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); };
    wash(V(58.85, (y0 + y1) / 2, lz), V(0, 0, 1), V(0, 1, 0), 34, 44);
    wash(V(lx, (y0 + y1) / 2, -58.85), V(1, 0, 0), V(0, 1, 0), 34, 44);
    wash(V(lx, 68.6, lz), V(1, 0, 0), V(0, 0, 1), 34, 34);
  }
  // ---- the rug ----
  {
    const G = C.rug, [rx, rz] = G.at, [w, d] = G.size, hw = w / 2, hd = d / 2, f = G.fold, t = 0.12;
    const uv = (x, z) => [(x - (rx - hw)) / w, (z - (rz - hd)) / d];
    // its top (the folded corner, +x +z, cut away), its sides
    const c0 = V(rx - hw, t, rz - hd), c1 = V(rx + hw, t, rz - hd), c2a = V(rx + hw, t, rz + hd - f), c2b = V(rx + hw - f, t, rz + hd), c3 = V(rx - hw, t, rz + hd);
    const tri = (a, b, c) => R.quad(a, b, c, c, V(0, 1, 0), [uv(a.x, a.z), uv(b.x, b.z), uv(c.x, c.z), uv(c.x, c.z)]);
    tri(c0, c3, c2b); tri(c0, c2b, c2a); tri(c0, c2a, c1);
    col([0.42, 0.16, 0.14]);
    for (const [a, b] of [[c0, c1], [c1, c2a], [c2a, c2b], [c2b, c3], [c3, c0]]) { B.quad(a.clone().setY(0.005), b.clone().setY(0.005), b, a); B.quad(b.clone().setY(0.005), a.clone().setY(0.005), a, b); }
    // the folded flap: the cut corner turned back over the rug, its backing up (a pale hessian grid)
    const fa = c2a.clone(), fb = c2b.clone(), tip = V(rx + hw - f, t * 2.2, rz + hd - f);
    col([0.83, 0.75, 0.6]).quad(fa.clone().setY(t + 0.02), tip, tip, fb.clone().setY(t + 0.02));
    col([0.7, 0.62, 0.48]).quad(fa.clone().setY(t + 0.02), fb.clone().setY(t + 0.02), tip, tip);
    col([0.6, 0.5, 0.38]).tube([fa.clone().setY(t + 0.06), V((fa.x + fb.x) / 2 + 0.1, t + 0.35, (fa.z + fb.z) / 2 + 0.1), fb.clone().setY(t + 0.06)], 0.08, 6); // (the roll of the fold)
    // the fringe on its two short ends (not the folded bit), each tassel a few strands
    for (const s of [-1, 1]) for (let i = 0; i < 26; i++) {
      const z = rz - hd + 0.3 + (i / 25) * (d - 0.6);
      if (s > 0 && z > rz + hd - f - 0.2) continue;
      const x = rx + s * hw, len = G.fringe * (0.85 + rnd() * 0.3), bend = (rnd() - 0.5) * 0.5;
      col([0.93, 0.88, 0.76], 0.9 + rnd() * 0.12);
      B.tube([V(x, 0.05, z), V(x + s * len * 0.5, 0.04, z + bend * 0.4), V(x + s * len, 0.03, z + bend)], 0.04, 3);
    }
    F.ground(rx, rz, w + 1.6, d + 1.6, 0, 0.01, CELL.shadow);
  }
  // ---- socks, the pen, coins, dust bunnies: loose things (each its own piece, moved by a blast) ----
  const loose = [];
  const looseItem = (x, z, yaw, build, { flat = true } = {}) => { const L = new Builder(); build(L); loose.push({ L, home: { x, y: groundAt(x, z, 2), z, yaw }, flat }); };
  for (const [x, z, yaw] of C.socks) looseItem(x, z, yaw, (L) => {
    const pts = [V(-2.2, 0.25, 0), V(-0.8, 0.27, 0.1), V(0.6, 0.27, 0), V(1.6, 0.27, 0.5), V(2.1, 0.26, 1.4)];
    L.colour(0.86, 0.86, 0.84).tube(pts, 0.85, 10);
    L.colour(0.3, 0.42, 0.62).tube(pts.slice(0, 2), 0.87, 10); // (the cuff's stripe)
    const p = L.P; for (let i = 1; i < p.length; i += 3) p[i] = Math.max(0.02, 0.27 + (p[i] - 0.27) * 0.28); // (lying flat)
  });
  looseItem(C.pen[0], C.pen[1], C.pen[2], (L) => {
    const r = 0.45 * cm, len = 14 * cm;
    L.colour(0.18, 0.32, 0.7).tube([V(-len / 2, r, 0), V(len * 0.3, r, 0)], r, 8);
    L.colour(0.85, 0.85, 0.86).tube([V(len * 0.3, r, 0), V(len / 2 - 0.25, r, 0)], r * 0.9, 8);
    L.colour(0.1, 0.1, 0.1).tube([V(len / 2 - 0.25, r, 0), V(len / 2, r, 0)], r * 0.4, 6);
    L.colour(0.18, 0.32, 0.7).box(-len / 2 + 0.2, r * 1.5, -0.04, -len / 2 + 1.1, r * 1.9, 0.04); // (the clip)
  });
  C.coins.forEach(([x, z], i) => looseItem(x, z, rnd() * 6, (L) => {
    const r = 1.2 * cm, c = i === 1 ? [0.78, 0.78, 0.8] : [0.8, 0.62, 0.3];
    L.colour(...c).cyl(0, 0, r, 0, 0.06, 16); L.colour(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8).cyl(0, 0, r * 0.7, 0.06, 0.065, 16);
  }));
  for (const [x, z] of C.bunnies) looseItem(x, z, rnd() * 6, (L) => {
    const r = 0.3 + rnd() * 0.35;
    for (let k = 0; k < 6; k++) { const f = 0.55 + rnd() * 0.25; L.colour(f, f * 0.97, f * 0.92); ball(L, (rnd() - 0.5) * r * 1.6, r * 0.55, (rnd() - 0.5) * r * 1.6, r * (0.4 + rnd() * 0.5), 6, 0.7); }
    L.colour(0.2, 0.16, 0.12).tube([V(-r * 1.4, 0.05, 0), V(-r * 0.3, 0.06, r * 0.9), V(r * 0.8, 0.05, r * 0.4), V(r * 1.8, 0.04, r * 1.4)], 0.025, 3); // (a hair)
  });
  // hairs and lint along the skirting (still)
  for (let i = 0; i < 14; i++) {
    const along = rnd(), wall = rnd() < 0.5;
    const x = wall ? 8 + along * 48 : 58.4 - rnd() * 0.8, z = wall ? -58.4 + rnd() * 0.8 : -57 + along * 22;
    col([0.22, 0.17, 0.13]).tube([V(x, 0.03, z), V(x + (rnd() - 0.5) * 1.4, 0.04, z + (rnd() - 0.5) * 1.4), V(x + (rnd() - 0.5) * 2.6, 0.03, z + (rnd() - 0.5) * 2.6)], 0.022, 3);
  }
  // ---- on the back sofa's seat: crumbs and a crisp, the remote, a hair tie ----
  {
    const [cx, cz] = C.seat.crumbs, top = groundAt(cx, cz, 13);
    for (let i = 0; i < 26; i++) {
      const x = cx + (rnd() - 0.5) * 4, z = cz + (rnd() - 0.5) * 3, y = groundAt(x, z, 13), s = 0.05 + rnd() * 0.12, f = 0.85 + rnd() * 0.3;
      B.at(place(x, y, z, rnd() * 6)); B.colour(0.82 * f, 0.62 * f, 0.34 * f).box(-s, 0, -s * 0.7, s, s * 0.8, s * 0.7);
    }
    // a crisp: a curled oval
    B.at(place(cx + 1.6, top + 0.15, cz - 0.6, 0.8));
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, P2 = (a, r) => V(Math.cos(a) * r * 1.3, Math.sin(a * 2) * 0.18 * r + r * 0.1, Math.sin(a) * r);
      B.colour(0.93, 0.76, 0.36); B.quad(V(0, 0.08, 0), P2(a0, 0.01), P2(a0, 0.9), P2(a1, 0.9)); B.quad(V(0, 0.08, 0), P2(a1, 0.9), P2(a0, 0.9), P2(a0, 0.01));
    }
    id();
    const [rx, rz, ryaw] = C.seat.remote, ry = groundAt(rx, rz, 13), w = 4.5 * cm, l = 17 * cm, h = 1.8 * cm, m = place(rx, ry, rz, ryaw);
    B.at(m); col([0.16, 0.16, 0.18]).box(-w / 2, 0, -l / 2, w / 2, h, l / 2);
    col([0.85, 0.2, 0.18]).box(-0.15, h, -l / 2 + 0.35, 0.15, h + 0.07, -l / 2 + 0.6);
    for (let r = 0; r < 6; r++) for (const c of [-1, 0, 1]) col(r === 2 && c === 0 ? [0.5, 0.52, 0.56] : [0.32, 0.33, 0.36]).box(c * 0.32 - 0.1, h, -l / 2 + 1.0 + r * 0.42, c * 0.32 + 0.1, h + 0.06, -l / 2 + 1.2 + r * 0.42);
    solidBox(m, -w / 2, 0, -l / 2, w / 2, h, l / 2);
    id();
    const [tx, tz] = C.seat.tie, ty = groundAt(tx, tz, 13), ring = [];
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2; ring.push(V(tx + Math.cos(a) * 0.42, ty + 0.1, tz + Math.sin(a) * 0.36)); }
    col([0.1, 0.1, 0.12]).tube(ring, 0.09, 5);
  }
  // ---- the cushion leaning on the back sofa's backrest ----
  {
    const Cu = C.cushion, x = Cu.x, seatY = groundAt(x, -36, 13);
    let back = -40; for (let z = -36; z > -52; z -= 0.1) if (groundAt(x, z, 30) > seatY + 4) { back = z; break; }
    const [w, h, d] = Cu.size.map((v) => v * cm);
    const m = new THREE.Matrix4().makeRotationX(-Cu.lean).setPosition(x, seatY + Math.cos(Cu.lean) * h / 2 - 0.25, back + d / 2 + Math.sin(Cu.lean) * h / 2 - 0.3);
    cushion(B, m, w, h, d, Cu.colour, rnd);
    solidBox(m, -w / 2 + 0.3, -h / 2 + 0.3, -d / 2 + 0.2, w / 2 - 0.3, h / 2 - 0.3, d / 2 - 0.2);
  }
  // ---- the throw over the back sofa, the jacket over the left sofa's arm ----
  {
    const T = C.throw;
    drape(B, groundAt, { x0: T.x[0], x1: T.x[1], z0: T.z[0], z1: T.z[1], yTop: 30, off: 0.16, wrinkle: 0.28, nx: 34, colourAt: (u, s) => {
      const band = (s % 3.2) > 2.85; // (thin stripes across it)
      const knit = 0.9 + 0.1 * Math.abs(Math.sin(u * 140)) * (0.7 + 0.3 * Math.sin(s * 11)); // (the knit's ribs)
      const c = band ? T.stripe : T.colour; return [c[0] * knit, c[1] * knit, c[2] * knit];
    } });
    // its fringe on the seat
    for (let i = 0; i <= 30; i++) {
      const x = T.x[0] + ((T.x[1] - T.x[0]) * i) / 30, z = T.z[1] + 0.15, y = groundAt(x, z, 13) + 0.08;
      col(T.stripe, 0.95).tube([V(x, y, z), V(x + (rnd() - 0.5) * 0.2, y - 0.02, z + 0.7 + rnd() * 0.25)], 0.04, 3);
    }
    const J = C.jacket;
    drape(B, groundAt, { x0: J.x[0], x1: J.x[1], z0: J.z[0], z1: J.z[1], yTop: 18, off: 0.2, yEnd: J.yEnd, wrinkle: 0.2, colourAt: (u, s) => {
      const collar = s < 1.2, seam = Math.abs(u - 0.5) < 0.02, k = (collar ? 0.75 : 1) * (seam ? 0.8 : 1) * (0.95 + 0.05 * Math.sin(u * 40));
      return [J.colour[0] * k, J.colour[1] * k, J.colour[2] * k];
    } });
    // a sleeve hanging down the arm's outside, its cuff
    const sx = J.x[1] - 0.8, top = groundAt(sx, 45.5, 18);
    let edge = 47.3; for (let z = 45; z < 50; z += 0.05) if (groundAt(sx, z, 18) < top - 2) { edge = z; break; }
    const sl = [V(sx, top + 0.45, edge - 1.2), V(sx + 0.2, top + 0.2, edge + 0.6), V(sx + 0.5, top - 3, edge + 1.0), V(sx + 0.6, top - 7, edge + 0.95), V(sx + 0.7, top - 9.6, edge + 0.85)];
    col(J.colour, 0.92).tube(sl, 0.95, 10);
    col(J.colour, 0.7).tube([sl[3].clone().add(V(0.05, -2.5, 0)), sl[4]], 1.0, 10);
    // and a pocket's zip on the hanging front
    const zy = top - 4.5;
    col([0.75, 0.72, 0.62]).box(J.x[0] + 1.2, zy, edge + 0.26, J.x[0] + 3.4, zy + 0.07, edge + 0.32);
  }

  // ---- meshes ----
  const group = new THREE.Group(); group.name = 'room_clutter';
  const add = (o, { shadowCast = false } = {}) => { o.userData.ghost = true; o.userData.kit = true; o.castShadow = shadowCast; o.receiveShadow = true; group.add(o); return o; };
  const seen = add(new THREE.Mesh(B.geometry(), M.plain), { shadowCast: true }); seen.name = 'room_clutter_seen';
  const atlas = flatAtlas();
  add(new THREE.Mesh(F.geometry(), new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
  const stains = add(new THREE.Mesh(Fg.geometry(), new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })));
  // (the lamp's light on the floor and walls: added, warm)
  const lightMat = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -4 });
  const pool = new Builder(); { const [lx, lz] = C.lamp.at; pool.ground(lx, lz, 30, 30, 0, 0.035, CELL.glow); }
  add(new THREE.Mesh(pool.geometry(), lightMat)); add(new THREE.Mesh(walls.geometry(), lightMat));
  const lit = add(new THREE.Mesh(glow.geometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.86, 0.6).multiplyScalar(1.5), side: THREE.DoubleSide }))); lit.name = 'room_lamp_glow';
  const shadeMesh = add(new THREE.Mesh(shade.geometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.84, 0.6) }))); shadeMesh.name = 'room_lamp_shade'; // (lit through from inside)
  const rugMat = new THREE.MeshToonMaterial({ map: rugTexture(), gradientMap: toonRamp() });
  const rug = add(new THREE.Mesh(R.geometry(), rugMat)); rug.name = 'room_rug';
  const solid = new THREE.Mesh(S.geometry(), M.hidden); solid.visible = false; solid.name = 'room_clutter_solid'; group.add(solid);

  // ---- the loose things: one mesh, each thing's vertices moved where it is ----
  const LG = new Builder(), items = [];
  for (const it of loose) {
    const g = it.L, start = LG.count;
    for (let i = 0; i < g.count; i++) { LG.P.push(g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]); LG.N.push(g.N[i * 3], g.N[i * 3 + 1], g.N[i * 3 + 2]); LG.U.push(0, 0); LG.C.push(g.C[i * 4], g.C[i * 4 + 1], g.C[i * 4 + 2], g.C[i * 4 + 3]); }
    for (const i of g.I) LG.I.push(i + start);
    items.push({ start, n: g.count, P: Float32Array.from(g.P), N: Float32Array.from(g.N), home: it.home, pos: V(it.home.x, it.home.y, it.home.z), yaw: it.home.yaw, axis: V(1, 0, 0), tumble: 0, vel: V(), spin: 0, yawSpin: 0, rest: it.home.y, moving: false });
  }
  const looseMesh = add(new THREE.Mesh(LG.geometry(), M.plain), { shadowCast: true }); looseMesh.name = 'room_clutter_loose'; looseMesh.frustumCulled = false;
  const pa = looseMesh.geometry.attributes.position, na = looseMesh.geometry.attributes.normal;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _v = V(), _n3 = new THREE.Matrix3(), up = V(0, 1, 0), one = V(1, 1, 1);
  const write = (it) => {
    _qy.setFromAxisAngle(up, it.yaw); _q.setFromAxisAngle(it.axis, it.tumble); _qy.multiply(_q);
    _m.compose(it.pos, _qy, one); _n3.getNormalMatrix(_m);
    for (let i = 0; i < it.n; i++) {
      _v.fromArray(it.P, i * 3).applyMatrix4(_m); pa.setXYZ(it.start + i, _v.x, _v.y, _v.z);
      _v.fromArray(it.N, i * 3).applyMatrix3(_n3).normalize(); na.setXYZ(it.start + i, _v.x, _v.y, _v.z);
    }
    pa.needsUpdate = na.needsUpdate = true;
  };
  items.forEach(write);
  const B2 = C.blast;
  return {
    group, outline: [seen, looseMesh], boxes,
    blast(at) {
      for (const it of items) {
        const dx = it.pos.x - at.x, dz = it.pos.z - at.z, d = Math.hypot(dx, dz);
        if (d > B2.r || Math.abs(at.y - it.pos.y) > 6) continue;
        const k = 1 - d / B2.r, s = 0.7 + Math.random() * 0.6;
        it.vel.set((dx / (d || 1)) * B2.out * k * s, B2.up * k * s, (dz / (d || 1)) * B2.out * k * s);
        it.axis.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
        it.spin = (Math.random() - 0.5) * 30 * k; it.yawSpin = (Math.random() - 0.5) * 10 * k; it.moving = true;
      }
    },
    update(dt) {
      for (const it of items) {
        if (!it.moving) continue;
        it.vel.y -= B2.gravity * dt;
        it.pos.addScaledVector(it.vel, dt);
        it.tumble += it.spin * dt; it.yaw += it.yawSpin * dt;
        it.pos.x = THREE.MathUtils.clamp(it.pos.x, -58, 58); it.pos.z = THREE.MathUtils.clamp(it.pos.z, -58, 78);
        const floor = groundAt(it.pos.x, it.pos.z, it.pos.y + 0.5);
        if (it.pos.y <= floor) {
          it.pos.y = floor;
          if (Math.abs(it.vel.y) > 1.5) { it.vel.y *= -0.3; it.vel.x *= 0.55; it.vel.z *= 0.55; it.spin *= 0.5; it.yawSpin *= 0.6; }
          else {
            it.vel.set(0, 0, 0);
            const flat = Math.round(it.tumble / Math.PI) * Math.PI; // (settling flat, either way up)
            it.tumble += (flat - it.tumble) * Math.min(1, dt * 12); it.spin = 0; it.yawSpin = 0;
            if (Math.abs(flat - it.tumble) < 0.01) { it.tumble = flat; it.moving = false; }
          }
        }
        write(it);
      }
    },
    reset() { for (const it of items) { it.pos.set(it.home.x, it.home.y, it.home.z); it.yaw = it.home.yaw; it.tumble = 0; it.vel.set(0, 0, 0); it.moving = false; write(it); } },
  };
}
