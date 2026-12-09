// The desert town (Settings > Map: "Desert town"): an original walled market town, built here from boxes, so it
// needs no model file. About 64 m square inside tall town walls: a market square in the middle (a fountain,
// canopied stalls, low walls for cover), flat-roofed plaster houses round it with parapets, arches where the
// four streets come into the square, narrow alleys, crates and barrels, sheds low enough to climb onto (the
// mantle), a watchtower with an ascender up the side, and palms. Every building is open inside: doorways and
// windows, furnished rooms, stairs inside up to the upper floor and through a hatch onto the roof (some houses
// have stairs up the outside too), and in the watchtower a stair winding up round a stone core to the top.
//
// Everything is merged into one mesh per material (a dozen draw calls), with textures painted here on canvases
// and laid on by world position (so they tile evenly whatever a box's size). The solid parts go to the game's
// solids (walls stop you and shots, floors and roofs are walked on, steps are climbed); what's only seen
// (canopies, palm leaves, trims, rugs and blankets) is marked ghost.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The town's size and the heights it's built to (m). A storey 3.4 m (so a roof is out of the mantle's reach and
// is got onto by the stairs); a shed 2.2 m (climbed onto: the wall climb); steps 0.2 m up and 0.3 m deep.
export const TOWN = { half: 32, wall: 7, wallThick: 0.8, storey: 3.4, shed: 2.2, parapet: 0.85, rise: 0.2, tread: 0.3, stairW: 1.3 };

// Painted textures (canvas): a base colour with noise, blotches and, for some, lines (bricks, planks).
function paint({ base, spread = 18, blot = 0.25, lines = null, size = 256 }) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const x = cv.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size), d = img.data;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * spread; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.9; }
  x.putImageData(img, 0, 0);
  // Soft blotches (weathering), drawn wrapping round so the texture tiles.
  for (let k = 0; k < 26; k++) {
    const cx = rnd() * size, cy = rnd() * size, r = (0.06 + rnd() * 0.18) * size, dark = rnd() < 0.5;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
      g.addColorStop(0, dark ? `rgba(60,40,20,${0.12 * blot})` : `rgba(255,250,235,${0.16 * blot})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
    }
  }
  if (lines === 'brick') {
    x.strokeStyle = 'rgba(70,50,30,0.35)'; x.lineWidth = 2;
    const rows = 8, h = size / rows;
    for (let r = 0; r < rows; r++) {
      x.beginPath(); x.moveTo(0, r * h); x.lineTo(size, r * h); x.stroke();
      for (let c = 0; c < 4; c++) { const px = (c + (r % 2) * 0.5) * size / 4; x.beginPath(); x.moveTo(px, r * h); x.lineTo(px, r * h + h); x.stroke(); }
    }
  } else if (lines === 'plank') {
    x.strokeStyle = 'rgba(40,24,12,0.45)'; x.lineWidth = 3;
    for (let r = 0; r <= 6; r++) { x.beginPath(); x.moveTo(0, r * size / 6); x.lineTo(size, r * size / 6); x.stroke(); }
  } else if (lines === 'ripple') {
    x.strokeStyle = 'rgba(120,90,50,0.10)'; x.lineWidth = 3;
    for (let r = 0; r < 10; r++) { x.beginPath(); for (let px = 0; px <= size; px += 8) x.lineTo(px, r * size / 10 + Math.sin(px / size * Math.PI * 4 + r) * 4); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The materials: name -> { mat, tile (m a texture repeat covers), ghost (seen only) }.
function materials() {
  const std = (map, o = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, ...o });
  const plain = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...o });
  return {
    sand: { mat: std(paint({ base: '#d9bf8f', spread: 22, blot: 0.6, lines: 'ripple' })), tile: 6 },
    plasterA: { mat: std(paint({ base: '#e6cfa6', spread: 14 })), tile: 3 },
    plasterB: { mat: std(paint({ base: '#dcb488', spread: 14 })), tile: 3 },
    plasterC: { mat: std(paint({ base: '#eee0c4', spread: 12 })), tile: 3 },
    plasterD: { mat: std(paint({ base: '#cf9f74', spread: 14 })), tile: 3 },
    stone: { mat: std(paint({ base: '#bfa073', spread: 20, lines: 'brick' })), tile: 2 },
    wood: { mat: std(paint({ base: '#8b5d38', spread: 26, lines: 'plank' })), tile: 1.2 },
    metal: { mat: plain(0x55606a, { roughness: 0.6, metalness: 0.4 }), tile: 1 },
    water: { mat: plain(0x3f8aa6, { roughness: 0.15, metalness: 0.1 }), tile: 1, ghost: true },
    clothRed: { mat: plain(0xb0432f, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothBlue: { mat: plain(0x2f5f8e, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothSand: { mat: plain(0xd8c49a, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    dark: { mat: plain(0x2e2119), tile: 1, ghost: true },
    trim: { mat: std(paint({ base: '#b38f62', spread: 16 })), tile: 2, ghost: true },
    trunk: { mat: plain(0x7a5a3a), tile: 1 },
    leaf: { mat: plain(0x55803c, { side: THREE.DoubleSide }), tile: 1, ghost: true },
  };
}

// World UVs: each face's texture coordinates from its position (the two axes across it), in tiles.
function worldUV(g, tile) {
  const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) {
    const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i));
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    let u, v;
    if (ny > 0.5) { u = x; v = z; } else if (nx > 0.5) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Builds the town into `scene`. Returns what the game needs to play it (see the end).
export function buildTown(scene) {
  const M = materials();
  const parts = {}; // material -> [geometry in world space]
  const foot = []; // footprints [x0, z0, x1, z1] (loot and the soldiers' landings keep clear of them)
  const add = (mat, g) => (parts[mat] ??= []).push(g);
  // A box from (x0, y0, z0) to (x1, y1, z1).
  const box = (mat, x0, y0, z0, x1, y1, z1, { solidFoot = true } = {}) => {
    if (Math.abs(x1 - x0) < 0.005 || Math.abs(y1 - y0) < 0.005 || Math.abs(z1 - z0) < 0.005) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    add(mat, g.index ? g.toNonIndexed() : g);
    if (solidFoot && !M[mat].ghost && y0 < 1.5) foot.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
  };
  const cyl = (mat, x, z, r, y0, y1, seg = 16, { tilt = null, rTop = r } = {}) => {
    const g = new THREE.CylinderGeometry(rTop, r, y1 - y0, seg);
    if (tilt) { g.translate(0, (y1 - y0) / 2, 0); g.rotateZ(tilt[0]); g.rotateX(tilt[1]); g.translate(x, y0, z); } else g.translate(x, (y0 + y1) / 2, z);
    add(mat, g.index ? g.toNonIndexed() : g);
    if (!M[mat].ghost && y0 < 1.5) foot.push([x - r, z - r, x + r, z + r]);
  };

  const T = TOWN, H = T.half;
  // The ground inside the walls (solid), and the town walls all round with walkways' worth of thickness and
  // crenellations along the top (seen only). Corner towers.
  box('sand', -H - 1, -0.3, -H - 1, H + 1, 0, H + 1, { solidFoot: false });
  for (const [x0, z0, x1, z1] of [[-H - T.wallThick, -H - T.wallThick, H + T.wallThick, -H], [-H - T.wallThick, H, H + T.wallThick, H + T.wallThick], [-H - T.wallThick, -H, -H, H], [H, -H, H + T.wallThick, H]]) {
    box('stone', x0, 0, z0, x1, T.wall, z1);
    const along = x1 - x0 > z1 - z0, len = along ? x1 - x0 : z1 - z0;
    for (let s = 0; s < len; s += 2) {
      if (along) box('trim', x0 + s, T.wall, z0, Math.min(x1, x0 + s + 1), T.wall + 0.8, z1);
      else box('trim', x0, T.wall, z0 + s, x1, T.wall + 0.8, Math.min(z1, z0 + s + 1));
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('stone', sx * H - 2, 0, sz * H - 2, sx * H + 2, T.wall + 2, sz * H + 2);

  // A wall with openings along x (at z, from a0 to a1) or along z (at x, from a0 to a1), from yb to yt: the solid
  // pieces round each opening ({ at: its middle along the wall, w, y0, y1 }), a wooden lintel over each.
  const wallRun = (mat, axis, c, a0, a1, yb, yt, thick, openings = []) => {
    const ops = [...openings].sort((p, q) => p.at - q.at);
    const piece = (b0, b1, y0, y1) => {
      if (b1 - b0 < 0.01 || y1 - y0 < 0.01) return;
      if (axis === 'x') box(mat, b0, y0, c - thick / 2, b1, y1, c + thick / 2);
      else box(mat, c - thick / 2, y0, b0, c + thick / 2, y1, b1);
    };
    let at = a0;
    for (const o of ops) {
      const l = o.at - o.w / 2, r = o.at + o.w / 2;
      piece(at, l, yb, yt);
      piece(l, r, yb, o.y0);
      piece(l, r, o.y1, yt);
      if (axis === 'x') box('wood', l - 0.1, o.y1, c - thick / 2 - 0.04, r + 0.1, o.y1 + 0.16, c + thick / 2 + 0.04);
      else box('wood', c - thick / 2 - 0.04, o.y1, l - 0.1, c + thick / 2 + 0.04, o.y1 + 0.16, r + 0.1);
      at = r;
    }
    piece(at, a1, yb, yt);
  };

  // ---- furnishing a room ----
  let fseed = 11;
  const frnd = () => ((fseed = (fseed * 16807) % 2147483647) / 2147483647);
  const overlaps = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
  const inside = []; // spots on the floors inside, [x, z, height to look down from] (loot)
  // Furniture in a room (its inside faces rx0..rx1, rz0..rz1, its floor at y), kept off `keep` (the stairs and
  // the ways to them, the doorways): a rug, a table and stools, then a few of a cabinet, a bed, a shelf with
  // jars, crates, a big jar. Each piece is placed at random (seeded: the town is the same every time) where it
  // fits with room to walk round it.
  const furnish = (rx0, rz0, rx1, rz1, y, keep, { small = false } = {}) => {
    const placed = [...keep];
    const fits = (r, m) => r[0] >= rx0 - 1e-6 && r[2] <= rx1 + 1e-6 && r[1] >= rz0 - 1e-6 && r[3] <= rz1 + 1e-6 && placed.every((q) => !overlaps(r, q, m));
    const put = (w, d, wall, m, make) => {
      for (let k = 0; k < 40; k++) {
        let r;
        if (wall) { // (w along the wall, d out from it)
          const s = Math.floor(frnd() * 4), u = frnd();
          if (s < 2) { const cx = rx0 + w / 2 + u * Math.max(0, rx1 - rx0 - w), cz = s ? rz1 - d / 2 : rz0 + d / 2; r = [cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2]; }
          else { const cz = rz0 + w / 2 + u * Math.max(0, rz1 - rz0 - w), cx = s === 3 ? rx1 - d / 2 : rx0 + d / 2; r = [cx - d / 2, cz - w / 2, cx + d / 2, cz + w / 2]; }
        } else {
          const [a, b] = frnd() < 0.5 ? [w, d] : [d, w];
          const cx = rx0 + 0.9 + a / 2 + frnd() * Math.max(0, rx1 - rx0 - a - 1.8), cz = rz0 + 0.9 + b / 2 + frnd() * Math.max(0, rz1 - rz0 - b - 1.8);
          r = [cx - a / 2, cz - b / 2, cx + a / 2, cz + b / 2];
        }
        if (fits(r, m)) { placed.push(r); make(r); return r; }
      }
      return null;
    };
    const B = (m, r, y0, y1, o) => box(m, r[0], y + y0, r[1], r[2], y + y1, r[3], o);
    const mid = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
    const seen = { solidFoot: false };
    const cloth = () => (frnd() < 0.5 ? 'clothRed' : 'clothBlue');
    if (!small) {
      // A rug in the middle (seen only), and a table with a stool each side and a jug on it.
      const [cx, cz] = [(rx0 + rx1) / 2, (rz0 + rz1) / 2], rug = [cx - 1.3, cz - 0.9, cx + 1.3, cz + 0.9];
      if (keep.every((q) => !overlaps(rug, q, 0))) B(cloth(), rug, 0.006, 0.016, seen);
      put(1.4, 0.8, false, 1.0, (r) => {
        B('wood', r, 0.7, 0.77);
        for (const [px, pz] of [[r[0] + 0.08, r[1] + 0.08], [r[2] - 0.08, r[1] + 0.08], [r[0] + 0.08, r[3] - 0.08], [r[2] - 0.08, r[3] - 0.08]]) box('wood', px - 0.04, y, pz - 0.04, px + 0.04, y + 0.7, pz + 0.04);
        const long = r[2] - r[0] > r[3] - r[1], [mx, mz] = mid(r);
        for (const s of [-1, 1]) cyl('wood', long ? mx : s < 0 ? r[0] - 0.38 : r[2] + 0.38, long ? (s < 0 ? r[1] - 0.38 : r[3] + 0.38) : mz, 0.18, y, y + 0.46, 8);
        cyl('plasterD', mx + 0.25, mz, 0.09, y + 0.77, y + 1.02, 8, { rTop: 0.06 });
      });
    }
    const extras = [
      () => put(1.4, 0.45, true, 0.5, (r) => { B('wood', r, 0, 1.85); }), // a cabinet
      () => put(2.0, 0.95, true, 0.5, (r) => { B('plasterC', r, 0, 0.42); B(cloth(), [r[0] + 0.05, r[1] + 0.05, r[2] - 0.05, r[3] - 0.05], 0.42, 0.48, seen); }), // a bed
      () => put(1.3, 0.35, true, 0.5, (r) => { B('wood', r, 0, 1.1); const [mx, mz] = mid(r); for (const o of [-0.4, 0, 0.4]) { const along = r[2] - r[0] > r[3] - r[1]; cyl(o ? 'plasterD' : 'plasterB', along ? mx + o : mx, along ? mz : mz + o, 0.1, y + 1.1, y + 1.38, 8, { rTop: 0.07 }); } }), // a shelf with jars
      () => put(0.8, 0.8, false, 0.6, (r) => { B('wood', r, 0, 0.8); if (frnd() < 0.5) B('wood', [r[0] + 0.1, r[1] + 0.1, r[2] - 0.1, r[3] - 0.1], 0.8, 1.4); }), // crates
      () => put(0.55, 0.55, true, 0.3, (r) => { const [mx, mz] = mid(r); cyl('plasterD', mx, mz, 0.27, y, y + 0.7, 10, { rTop: 0.16 }); }), // a big jar
    ];
    for (let i = extras.length - 1; i > 0; i--) { const j = Math.floor(frnd() * (i + 1)); [extras[i], extras[j]] = [extras[j], extras[i]]; }
    for (const f of extras.slice(0, small ? 2 : 3)) f();
    // Somewhere clear on the floor (loot).
    for (let k = 0; k < 40; k++) {
      const px = rx0 + 0.6 + frnd() * Math.max(0, rx1 - rx0 - 1.2), pz = rz0 + 0.6 + frnd() * Math.max(0, rz1 - rz0 - 1.2);
      if (placed.every((q) => !overlaps([px, pz, px, pz], q, 0.5))) { inside.push([px, pz, y + 1.5]); break; }
    }
  };

  // A house, open inside: x, z its middle, w (along x), d (along z), `levels` storeys (3.4 m each) and a flat roof
  // with a parapet. doors: [[side, at]] on the ground floor (sides 'n' (-z), 's' (+z), 'w' (-x), 'e' (+x); at:
  // from the side's middle); windows along every wall on every floor (not where stairs run against it). inner:
  // a stair inside for each storey, from its floor up to the next (the top one through a hatch onto the roof),
  // along the inside of a wall ({ side, up: rising towards +1 / -1 along it }), with a rail round the hole it
  // comes up through. stair: a flight up the outside of a side to the roof, its parapet open at the top.
  const houses = [];
  const DOOR = { w: 1.4, h: 2.3 }, WIN = { w: 1.0, y0: 1.2, y1: 2.1 };
  const house = ({ x, z, w, d, levels = 1, mat, doors = [], stair = null, inner = [] }) => {
    const S = T.storey, h = levels * S, t = 0.3;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t; // (the inside faces)
    houses.push({ x0, z0, x1, z1, h });
    foot.push([x0, z0, x1, z1]);
    // The inside flights: 17 steps of 0.2 x 0.3 m, 1.1 m wide, starting 1 m from the wall behind (room to step on).
    const flights = inner.map((f, L) => {
      const n = Math.round(S / T.rise), len = n * T.tread, sw = 1.1;
      const along = f.side === 'n' || f.side === 's';
      const a0 = along ? ix0 : iz0, a1 = along ? ix1 : iz1;
      const start = f.up > 0 ? a0 + 1.0 : a1 - 1.0, end = start + f.up * len;
      const c0 = f.side === 'n' ? iz0 : f.side === 's' ? iz1 - sw : f.side === 'w' ? ix0 : ix1 - sw;
      const s0 = Math.min(start, end), s1 = Math.max(start, end);
      const rect = along ? [s0, c0, s1, c0 + sw] : [c0, s0, c0 + sw, s1];
      // (the open side, away from the wall, and which way is into the room from it)
      const out = f.side === 'n' || f.side === 'w' ? 1 : -1, openC = out > 0 ? c0 + sw : c0;
      return { ...f, L, n, sw, along, start, end, c0, s0, s1, rect, out, openC, yb: L * S };
    });
    // A rectangle from along / across coordinates of a flight.
    const R = (f, a0, a1, b0, b1) => (f.along ? [Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)] : [Math.min(b0, b1), Math.min(a0, a1), Math.max(b0, b1), Math.max(a0, a1)]);
    const boxR = (m, r, y0, y1, o) => box(m, r[0], y0, r[1], r[2], y1, r[3], o);
    for (const f of flights) for (let i = 0; i < f.n; i++) {
      const b0 = f.start + f.up * i * T.tread, b1 = b0 + f.up * (T.tread + 0.02);
      boxR('stone', R(f, b0, b1, f.c0, f.c0 + f.sw), f.yb, f.yb + (i + 1) * T.rise);
    }
    // The ground floor, and the floors over each storey (planks; the top one the roof), each with the hole its
    // stair comes up through and a rail along the hole (its open side, all but the top metre, and its foot).
    box('stone', ix0, 0, iz0, ix1, 0.04, iz1, { solidFoot: false });
    const over = { solidFoot: false };
    for (let L = 1; L <= levels; L++) {
      const y = L * S, f = flights[L - 1], m = L === levels ? mat : 'wood';
      if (!f) { box(m, ix0, y - 0.3, iz0, ix1, y, iz1, over); continue; }
      const [ha, hb, hc, he] = f.rect;
      box(m, ix0, y - 0.3, iz0, ix1, y, hb, over); box(m, ix0, y - 0.3, he, ix1, y, iz1, over);
      box(m, ix0, y - 0.3, hb, ha, y, he, over); box(m, hc, y - 0.3, hb, ix1, y, he, over);
      boxR('wood', R(f, f.start, f.end - f.up * 1.0, f.openC, f.openC + f.out * 0.1), y, y + 1.0, over);
      boxR('wood', R(f, f.start, f.start - f.up * 0.1, f.c0, f.c0 + f.sw), y, y + 1.0, over);
    }
    // The walls, a storey at a time: doorways on the ground floor, windows about every 3 m.
    const sides = {
      n: { axis: 'x', c: z0 + t / 2, a0: x0, a1: x1, mid: x },
      s: { axis: 'x', c: z1 - t / 2, a0: x0, a1: x1, mid: x },
      w: { axis: 'z', c: x0 + t / 2, a0: z0 + t, a1: z1 - t, mid: z },
      e: { axis: 'z', c: x1 - t / 2, a0: z0 + t, a1: z1 - t, mid: z },
    };
    for (const [side, si] of Object.entries(sides)) {
      for (let L = 0; L < levels; L++) {
        const yb = L * S, ops = [];
        if (L === 0) for (const [ds, at] of doors) if (ds === side) ops.push({ at: si.mid + at, w: DOOR.w, y0: yb, y1: yb + DOOR.h });
        if (!stair || stair.side !== side) {
          const len = si.a1 - si.a0, k = Math.max(1, Math.floor(len / 3.2));
          for (let i = 0; i < k; i++) {
            const at = si.a0 + (i + 0.5) * len / k;
            if (ops.some((o) => Math.abs(o.at - at) < 1.7)) continue;
            if (flights.some((f) => f.side === side && f.L === L && at > f.s0 - 0.8 && at < f.s1 + 0.8)) continue;
            ops.push({ at, w: WIN.w, y0: yb + WIN.y0, y1: yb + WIN.y1 });
          }
        }
        wallRun(mat, si.axis, si.c, si.a0, si.a1, yb, yb + S, t, ops);
      }
    }
    // Each floor furnished, clear of its stair (and the way onto it), the hole up from below (and the way off
    // it at the top) and, on the ground floor, the doorways.
    for (let L = 0; L < levels; L++) {
      const keep = [], f = flights[L], g = flights[L - 1];
      if (f) keep.push(R(f, f.start - f.up * 1.0, f.end, f.c0, f.c0 + f.sw));
      if (g) keep.push(R(g, g.start - g.up * 0.2, g.end + g.up * 1.3, g.c0, g.c0 + g.sw));
      if (L === 0) for (const [ds, at] of doors) {
        const m = sides[ds].mid + at;
        keep.push(ds === 'n' ? [m - 1, iz0, m + 1, iz0 + 1.8] : ds === 's' ? [m - 1, iz1 - 1.8, m + 1, iz1] : ds === 'w' ? [ix0, m - 1, ix0 + 1.8, m + 1] : [ix1 - 1.8, m - 1, ix1, m + 1]);
      }
      furnish(ix0, iz0, ix1, iz1, L === 0 ? 0.04 : L * S, keep);
    }
    // The parapet round the roof (open where an outside stair comes up), a stone trim under it.
    const p = T.parapet, pt = 0.25;
    let gap = null;
    if (stair) {
      const { side, up } = stair, n = Math.round(h / T.rise), len = n * T.tread, sw = T.stairW;
      const along = side === 'n' || side === 's', a0 = along ? x0 : z0, a1 = along ? x1 : z1;
      const start = up > 0 ? a0 + 0.4 : a1 - 0.4; // the foot of the flight
      const out = side === 'n' ? z0 : side === 's' ? z1 : side === 'w' ? x0 : x1, dirOut = side === 'n' || side === 'w' ? -1 : 1;
      const c0 = Math.min(out, out + dirOut * sw), c1 = Math.max(out, out + dirOut * sw);
      for (let i = 0; i < n; i++) {
        const b0 = start + up * i * T.tread, b1 = b0 + up * (T.tread + 0.02), y = (i + 1) * T.rise;
        const s0 = Math.min(b0, b1), s1 = Math.max(b0, b1);
        if (along) box('stone', s0, 0, c0, s1, y, c1); else box('stone', c0, 0, s0, c1, y, s1);
      }
      // A low kerb along the open side of the flight (seen only).
      const r0 = Math.min(start, start + up * len), r1 = Math.max(start, start + up * len), ro = out + dirOut * sw;
      if (along) box('trim', r0, 0, Math.min(ro, ro + dirOut * 0.12), r1, 0.2, Math.max(ro, ro + dirOut * 0.12), { solidFoot: false });
      else box('trim', Math.min(ro, ro + dirOut * 0.12), 0, r0, Math.max(ro, ro + dirOut * 0.12), 0.2, r1, { solidFoot: false });
      // A landing at the top, level with the roof, and the parapet open beside it (and the last steps).
      const top = start + up * len, land = top + up * 1.2;
      { const s0 = Math.min(top - up * 0.03, land), s1 = Math.max(top - up * 0.03, land);
        if (along) box('stone', s0, 0, c0, s1, h, c1); else box('stone', c0, 0, s0, c1, h, s1); }
      gap = { side, from: Math.min(top - up * 0.6, land), to: Math.max(top - up * 0.6, land) };
    }
    const para = (side, a0, a1, c, axisX) => {
      const segs = gap && gap.side === side ? [[a0, gap.from], [gap.to, a1]] : [[a0, a1]];
      for (const [s0, s1] of segs) {
        if (s1 - s0 < 0.05) continue;
        if (axisX) box('stone', s0, h, c - pt / 2, s1, h + p, c + pt / 2, { solidFoot: false });
        else box('stone', c - pt / 2, h, s0, c + pt / 2, h + p, s1, { solidFoot: false });
      }
    };
    para('n', x0, x1, z0 + pt / 2, true); para('s', x0, x1, z1 - pt / 2, true);
    para('w', z0 + pt, z1 - pt, x0 + pt / 2, false); para('e', z0 + pt, z1 - pt, x1 - pt / 2, false);
    box('trim', x0 - 0.06, h - 0.5, z0 - 0.06, x1 + 0.06, h - 0.32, z1 + 0.06, { solidFoot: false });
    // A water tank on a two-storey roof, clear of the hatch.
    const tank = [x + w * 0.2 - 0.7, z - d * 0.2 - 0.7, x + w * 0.2 + 0.7, z - d * 0.2 + 0.7];
    if (levels > 1 && !flights.some((f) => overlaps(tank, f.rect, 0.8))) cyl('metal', x + w * 0.2, z - d * 0.2, 0.6, h, h + 1.2, 12);
  };

  // A shed (2.2 m: climbed onto from outside), open inside through a low doorway ([side, at]), a few things in it.
  const shed = (x0, z0, x1, z1, mat, [ds, at]) => {
    const t = 0.25, h = T.shed;
    foot.push([x0, z0, x1, z1]);
    const sides = { n: ['x', z0 + t / 2, x0, x1, (x0 + x1) / 2], s: ['x', z1 - t / 2, x0, x1, (x0 + x1) / 2], w: ['z', x0 + t / 2, z0 + t, z1 - t, (z0 + z1) / 2], e: ['z', x1 - t / 2, z0 + t, z1 - t, (z0 + z1) / 2] };
    for (const [side, [axis, c, a0, a1, m]] of Object.entries(sides)) wallRun(mat, axis, c, a0, a1, 0, h, t, side === ds ? [{ at: m + at, w: 1.1, y0: 0, y1: 1.85 }] : []);
    box(mat, x0 + t, h - 0.2, z0 + t, x1 - t, h, z1 - t, { solidFoot: false });
    const [axis, c, , , m] = sides[ds], dm = m + at;
    const keep = axis === 'x' ? [[dm - 0.8, Math.min(c, c + (ds === 'n' ? 1.4 : -1.4)), dm + 0.8, Math.max(c, c + (ds === 'n' ? 1.4 : -1.4))]] : [[Math.min(c, c + (ds === 'w' ? 1.4 : -1.4)), dm - 0.8, Math.max(c, c + (ds === 'w' ? 1.4 : -1.4)), dm + 0.8]];
    furnish(x0 + t, z0 + t, x1 - t, z1 - t, 0, keep, { small: true });
  };

  // A tower, open inside: a doorway at the foot of the east side, and a stair winding up round a stone core
  // (flights of 5 steps along each wall, a landing in each corner, 1 m a side) to the top, where it comes out
  // beside the core; the top: the core's and the west side's floor, the rest open down the stairwell.
  const tower = ({ x, z, half, h }) => {
    const t = 0.3, x0 = x - half, x1 = x + half, z0 = z - half, z1 = z + half, cw = 0.9;
    const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t;
    foot.push([x0, z0, x1, z1]);
    wallRun('stone', 'x', z0 + t / 2, x0, x1, 0, h, t);
    wallRun('stone', 'x', z1 - t / 2, x0, x1, 0, h, t, [{ at: x, w: 0.5, y0: 5.2, y1: 6.2 }]);
    wallRun('stone', 'z', x0 + t / 2, z0 + t, z1 - t, 0, h, t, [{ at: z, w: 0.5, y0: 2.6, y1: 3.6 }]);
    wallRun('stone', 'z', x1 - t / 2, z0 + t, z1 - t, 0, h, t, [{ at: z, w: 1.1, y0: 0, y1: 2.3 }, { at: z - 1.2, w: 0.5, y0: 7.4, y1: 8.2 }]);
    box('stone', ix0, 0, iz0, ix1, 0.04, iz1, { solidFoot: false });
    box('stone', ix0 + cw, 0, iz0 + cw, ix1 - cw, h, iz1 - cw); // the core
    const corner = { nw: [ix0, iz0, ix0 + cw, iz0 + cw], sw: [ix0, iz1 - cw, ix0 + cw, iz1], se: [ix1 - cw, iz1 - cw, ix1, iz1], ne: [ix1 - cw, iz0, ix1, iz0 + cw] };
    const SEG = [ // (north wall westwards, west southwards, south eastwards, east northwards: from the north-east corner)
      { a: ix1 - cw, b: ix0 + cw, along: true, c: [iz0, iz0 + cw], to: 'nw' },
      { a: iz0 + cw, b: iz1 - cw, along: false, c: [ix0, ix0 + cw], to: 'sw' },
      { a: ix0 + cw, b: ix1 - cw, along: true, c: [iz1 - cw, iz1], to: 'se' },
      { a: iz1 - cw, b: iz0 + cw, along: false, c: [ix1 - cw, ix1], to: 'ne' },
    ];
    const k = 5, nseg = Math.round(h / (k * T.rise)), thick = 0.5;
    for (let j = 0; j < nseg; j++) {
      const sg = SEG[j % 4], yS = j * k * T.rise, tr = (sg.b - sg.a) / k;
      // (the first three flights solid to the ground; above, slabs, with room to walk under them to the stair)
      const low = (top) => (j <= 2 ? 0 : top - thick);
      for (let i = 0; i < k; i++) {
        const top = yS + (i + 1) * T.rise, p0 = sg.a + i * tr, p1 = sg.a + (i + 1) * tr + Math.sign(tr) * 0.02;
        const lo = Math.min(p0, p1), hi = Math.max(p0, p1);
        if (sg.along) box('stone', lo, low(top), sg.c[0], hi, top, sg.c[1]); else box('stone', sg.c[0], low(top), lo, sg.c[1], top, hi);
      }
      const top = (j + 1) * k * T.rise;
      if (top < h - 0.01) { const r = corner[sg.to]; box('stone', r[0], low(top), r[1], r[2], top, r[3]); }
    }
    box('stone', ix0, h - 0.3, iz0, ix0 + cw, h, iz1, { solidFoot: false }); // the top's floor along the west side
    // Battlements round the top (open over the ascender on the south side).
    for (const [a, b, c, e] of [[-1, -1, 1, -0.85], [-1, 0.85, -0.4, 1], [0.4, 0.85, 1, 1], [-1, -0.85, -0.85, 0.85], [0.85, -0.85, 1, 0.85]])
      box('stone', x + a * half, h, z + b * half, x + c * half, h + 1, z + e * half, { solidFoot: false });
  };

  // An arch over a street: two pillars and a block across them; `axis`: the way the street goes through it.
  const arch = (x, z, axis, opening, h = 3.6, mat = 'stone') => {
    const pw = 0.9, half = opening / 2;
    if (axis === 'z') {
      box(mat, x - half - pw, 0, z - 0.6, x - half, h + 1.2, z + 0.6);
      box(mat, x + half, 0, z - 0.6, x + half + pw, h + 1.2, z + 0.6);
      box(mat, x - half, h, z - 0.6, x + half, h + 1.2, z + 0.6, { solidFoot: false });
      for (let k = 0; k < 5; k++) { const r = half * Math.sin(((k + 0.5) / 5) * Math.PI) * 0.0, y = h - 0.25 * Math.sin(((k + 0.5) / 5) * Math.PI); box('trim', x - half + k * opening / 5, y, z - 0.5, x - half + (k + 1) * opening / 5 + r, h, z + 0.5, { solidFoot: false }); }
    } else {
      box(mat, x - 0.6, 0, z - half - pw, x + 0.6, h + 1.2, z - half);
      box(mat, x - 0.6, 0, z + half, x + 0.6, h + 1.2, z + half + pw);
      box(mat, x - 0.6, h, z - half, x + 0.6, h + 1.2, z + half, { solidFoot: false });
      for (let k = 0; k < 5; k++) { const y = h - 0.25 * Math.sin(((k + 0.5) / 5) * Math.PI); box('trim', x - 0.5, y, z - half + k * opening / 5, x + 0.5, h, z - half + (k + 1) * opening / 5, { solidFoot: false }); }
    }
  };
  // A market stall: a counter (cover, waist high), four poles and a cloth canopy over it.
  const stall = (x, z, alongX, cloth) => {
    const [w, d] = alongX ? [2.6, 1.0] : [1.0, 2.6];
    box('wood', x - w / 2, 0, z - d / 2, x + w / 2, 0.95, z + d / 2);
    const [cw, cd] = alongX ? [3.2, 2.4] : [2.4, 3.2];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl('wood', x + sx * (cw / 2 - 0.1), z + sz * (cd / 2 - 0.1), 0.05, 0, 2.5, 6);
    const g = new THREE.PlaneGeometry(cw, cd); g.rotateX(-Math.PI / 2); g.rotateZ(alongX ? 0.12 : 0); g.rotateX(alongX ? 0 : 0.12); g.translate(x, 2.55, z);
    add(cloth, g.index ? g.toNonIndexed() : g);
    // Goods on the counter: a few small boxes and pots, seen only.
    for (let k = 0; k < 3; k++) { const ox = alongX ? (k - 1) * 0.8 : 0, oz = alongX ? 0 : (k - 1) * 0.8; cyl(k % 2 ? 'plasterD' : 'clothSand', x + ox, z + oz, 0.18, 0.95, 1.25, 8, { rTop: 0.12 }); }
  };
  const crate = (x, z, s = 1, stack = 1) => { for (let i = 0; i < stack; i++) box('wood', x - s / 2, i * s, z - s / 2, x + s / 2, (i + 1) * s, z + s / 2); };
  const barrel = (x, z) => cyl('metal', x, z, 0.32, 0, 0.95, 12);
  const lowWall = (x0, z0, x1, z1, h = 1.1) => box('plasterC', x0, 0, z0, x1, h, z1);
  // A palm: a leaning trunk (solid) and a crown of fronds (seen only).
  const palm = (x, z, h = 6, lean = 0.08) => {
    cyl('trunk', x, z, 0.2, 0, h, 8, { tilt: [lean, lean * 0.5], rTop: 0.13 });
    const tx = x - Math.sin(lean) * h, tz = z + Math.sin(lean * 0.5) * h; // (where the trunk's top leans to)
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, g = new THREE.PlaneGeometry(0.7, 3.2, 1, 4);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const v = (P.getY(i) + 1.6) / 3.2; P.setZ(i, -v * v * 1.1); }
      g.translate(0, 1.6, 0); g.rotateX(-Math.PI / 2 + 0.5); g.rotateY(a); g.translate(tx, h, tz);
      g.computeVertexNormals();
      add('leaf', g.index ? g.toNonIndexed() : g);
    }
  };

  // ---- the layout (x right, z towards where you start; the square in the middle) ----
  // The north row.
  house({ x: -22, z: -24, w: 10, d: 10, levels: 2, mat: 'plasterB', doors: [['s', 1.5], ['e', 2]], inner: [{ side: 'w', up: -1 }, { side: 'e', up: 1 }] });
  house({ x: -8, z: -22, w: 8, d: 8, mat: 'plasterA', doors: [['s', -1.5], ['e', 0]], stair: { side: 'w', up: -1 }, inner: [{ side: 'n', up: 1 }] });
  house({ x: 6, z: -24, w: 10, d: 8, mat: 'plasterC', doors: [['s', 0], ['w', 0]], stair: { side: 'e', up: -1 }, inner: [{ side: 'n', up: -1 }] });
  house({ x: 22, z: -22, w: 10, d: 10, levels: 2, mat: 'plasterD', doors: [['s', -3.8], ['w', 1]], inner: [{ side: 'e', up: -1 }, { side: 'n', up: 1 }] });
  shed(19, -16, 25, -14, 'plasterA', ['s', 0]); // (a shed against it)
  // The south row (you start in the street between them).
  house({ x: -22, z: 21, w: 10, d: 10, mat: 'plasterC', doors: [['n', 0], ['e', 2]], stair: { side: 'w', up: -1 }, inner: [{ side: 's', up: 1 }] });
  house({ x: -10.5, z: 23, w: 7, d: 10, mat: 'plasterA', doors: [['n', 1.5], ['s', 0]], stair: { side: 'e', up: -1 }, inner: [{ side: 'w', up: 1 }] });
  house({ x: 11, z: 23, w: 7, d: 10, mat: 'plasterB', doors: [['w', 1], ['n', 0]], inner: [{ side: 'e', up: -1 }] });
  house({ x: 23, z: 20, w: 10, d: 10, levels: 2, mat: 'plasterA', doors: [['n', -2], ['w', 0]], inner: [{ side: 'e', up: 1 }, { side: 's', up: -1 }] });
  // The west and east sides.
  house({ x: -24, z: 0, w: 8, d: 12, mat: 'plasterD', doors: [['e', -2.5], ['s', 0]], inner: [{ side: 'w', up: 1 }] });
  house({ x: 24, z: 0, w: 8, d: 12, mat: 'plasterC', doors: [['n', 0], ['s', 0]], stair: { side: 'w', up: 1 }, inner: [{ side: 'e', up: -1 }] });
  // Sheds (2.2 m: climbed onto, and open inside), and the watchtower (an ascender up its south side, a stair inside).
  shed(-16, -10, -13, -6, 'plasterB', ['e', 0]);
  shed(13, 6, 16, 10, 'plasterD', ['w', 0]);
  shed(14, -11, 18, -8, 'plasterC', ['s', 0]);
  const TW = { x: -27, z: 10, half: 2, h: 9 };
  tower(TW);
  const ascenders = [{ foot: [TW.x, TW.z + TW.half + 0.6], dir: [0, -1], deck: TW.h, edge: 0.6, exit: 1.4 }];
  // Arches where the streets come into the square.
  arch(-1.5, -12, 'z', 5);
  arch(0, 12, 'z', 6);
  arch(-12, 0, 'x', 6);
  arch(12, 0, 'x', 6);
  // The square: the fountain (a basin you can hop onto, a pillar in it), stalls, low walls for cover, palms.
  {
    const r = 2.4, n = 20;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2, ri = r - 0.35;
      const sh = new THREE.Shape([new THREE.Vector2(Math.cos(a0) * ri, Math.sin(a0) * ri), new THREE.Vector2(Math.cos(a0) * r, Math.sin(a0) * r), new THREE.Vector2(Math.cos(a1) * r, Math.sin(a1) * r), new THREE.Vector2(Math.cos(a1) * ri, Math.sin(a1) * ri)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
      add('stone', g.index ? g.toNonIndexed() : g);
    }
    foot.push([-r, -r, r, r]);
    const wg = new THREE.CircleGeometry(r - 0.35, 24); wg.rotateX(-Math.PI / 2); wg.translate(0, 0.45, 0); add('water', wg.index ? wg.toNonIndexed() : wg);
    cyl('stone', 0, 0, 0.45, 0, 1.9, 12);
    cyl('stone', 0, 0, 0.75, 1.9, 2.1, 12);
  }
  stall(-7, 0, false, 'clothRed'); stall(7, 0, false, 'clothBlue'); stall(-3.5, -7, true, 'clothBlue'); stall(4, 7.5, true, 'clothRed');
  lowWall(-7, 5.5, -3, 5.9); lowWall(3, -6, 7, -5.6); lowWall(6.5, -9.5, 6.9, -6.5, 1.2); lowWall(-6.9, 6.5, -6.5, 9.5, 1.2);
  for (const [x, z] of [[-9, -9], [9, 9], [9, -9], [-9, 9], [-3, 29], [3, 29.5], [27, -6], [-6, -29]]) palm(x, z, 5.5 + ((x * 7 + z) % 3 + 3) % 3 * 0.5, 0.06 + ((x + z) % 2 ? 0.05 : 0));
  // Crates and barrels about the streets and alleys.
  crate(3, 16); crate(-3.4, 18.5, 1, 2); crate(4.2, 19.5, 1.2); barrel(-2.2, 15); barrel(2.4, 21.5);
  crate(-17.5, -14, 1, 2); crate(-16.4, -14); crate(17.5, 13.5, 1.1); barrel(18.6, 14.6); crate(28, -28); crate(-28, 28, 1, 2); crate(27.6, 27.2, 1.2);
  barrel(-17, 4); barrel(-17.6, 4.8); crate(17, -3.5); crate(-1, -16.5); barrel(1, -17); crate(29, 10); crate(-29.5, -14, 1, 2);
  lowWall(-31, 13, -28, 13.4); lowWall(28, -12, 31, -11.6);

  // ---- into meshes: one per material; solid ones go to the solids ----
  const solid = new THREE.Group(), ghost = new THREE.Group();
  solid.name = 'town'; ghost.name = 'town_seen';
  for (const [k, list] of Object.entries(parts)) {
    const g = mergeGeometries(list);
    g.computeVertexNormals();
    worldUV(g, M[k].tile);
    const mesh = new THREE.Mesh(g, M[k].mat);
    mesh.name = 'town_' + k;
    mesh.castShadow = k !== 'sand' && k !== 'water';
    mesh.receiveShadow = true;
    if (M[k].ghost) { mesh.userData.ghost = true; ghost.add(mesh); } else solid.add(mesh);
  }
  scene.add(solid, ghost);
  // The look round it: a clear desert sky and warm sun, sand out to the horizon.
  scene.background = new THREE.Color(0xa9c9e4);

  const free = (x, z, pad = 1.2) => foot.every(([a, b, c, d]) => x < a - pad || x > c + pad || z < b - pad || z > d + pad);
  return {
    solid, ghost, free, ascenders, houses,
    bounds: H - 0.6,
    // Where you start (the street south of the square, facing it), and where the CPU soldiers start.
    spawn: { x: 0, z: 26, facing: Math.PI },
    homes: [
      { x: -1.5, z: -28, facing: 0, name: 'the north street' },
      { x: -16, z: 0, facing: Math.PI / 2, name: 'the west street' },
      { x: 16, z: 0, facing: -Math.PI / 2, name: 'the east street' },
    ],
    // Loot that draws you in: a Thompson on a roof (up its stairs), a pistol and bandages inside houses, grenades
    // on top of the watchtower (up the ascender). [id, x, z, height to look down from]
    // And something in every room and shed (inside: a clear spot on each floor).
    story: [['tommy', -22, 18, T.storey + 1], ['pistol', 11, 24, 1.5], ['bandages', -8, -22, 1.5], ['grenades', TW.x + 0.5, TW.z - 0.5, TW.h + 1],
      ...inside.map((p, i) => [['grenades', 'bandages', 'pistol', 'grenades', 'bandages', 'tommy'][i % 6], ...p])],
  };
}
