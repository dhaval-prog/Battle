// The desert village (Settings > Map: "Desert town"): an original village on a raised desert plateau, built here
// from boxes, so it needs no model file. The plateau: a rounded square about 44 x 41 m, its rocky cliff sides
// 2.8 m high over the desert round it. On it, packed along narrow alleys (2 to 3.5 m): small flat-roofed adobe
// houses (one storey 2.8 m, or two) with arched doors and windows, cloth awnings and wooden balconies; a 9.8 m
// crenellated tower (an ascender up its south side); a courtyard house round an open courtyard; a walled
// compound with crenellations; a long crenellated wing; a market square with stalls in the middle; three
// wells, utility poles strung with wires, tall palms, leafy trees and shrubs. Every building is open inside:
// furnished rooms, stairs up to the floors above and through a hatch onto the roof (some houses have stairs up
// the outside too).
//
// Everything is merged into one mesh per material (a couple of dozen draw calls), with textures painted here on
// canvases and laid on by world position (so they tile evenly whatever a box's size). The solid parts go to the
// game's solids (walls stop you and shots, floors and roofs are walked on, steps are climbed); what's only seen
// (canopies, leaves, wires, rugs and blankets, awnings) is marked ghost.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The sizes (m): the plateau (half its width and depth, its corners' radius, how high its cliffs are), how far
// in you can go (bounds: a square, inside the rounded corners), a storey (2.8: a roof is got onto by the stairs),
// a shed 2.2 m (climbed onto: the wall climb), the parapets, steps 0.2 m up and 0.28 m deep.
export const TOWN = { half: 22, halfZ: 20.5, corner: 5, cliff: 2.8, bounds: 19.3, storey: 2.8, shed: 2.2, parapet: 0.6, rise: 0.2, tread: 0.28, stairW: 1.3 };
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
  } else if (lines === 'strata') { // (layers of rock: wavy bands, light and dark)
    for (let r = 0; r < 7; r++) {
      const y0 = (r + rnd() * 0.5) * size / 7;
      x.strokeStyle = r % 2 ? 'rgba(90,60,30,0.35)' : 'rgba(255,240,210,0.25)'; x.lineWidth = 3 + rnd() * 6;
      x.beginPath(); for (let px = 0; px <= size; px += 8) x.lineTo(px, y0 + Math.sin(px / size * Math.PI * 2 * (1 + (r % 3)) + r) * 5); x.stroke();
    }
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
    sand: { mat: std(paint({ base: '#dcc293', spread: 22, blot: 0.6, lines: 'ripple' })), tile: 6 },
    rock: { mat: std(paint({ base: '#c4a676', spread: 26, blot: 0.5, lines: 'strata' })), tile: 3 },
    plasterA: { mat: std(paint({ base: '#e2c99a', spread: 14 })), tile: 3 },
    plasterB: { mat: std(paint({ base: '#d8bb88', spread: 14 })), tile: 3 },
    plasterC: { mat: std(paint({ base: '#e9d6ae', spread: 12 })), tile: 3 },
    plasterD: { mat: std(paint({ base: '#cfae7c', spread: 14 })), tile: 3 },
    stone: { mat: std(paint({ base: '#bfa073', spread: 20, lines: 'brick' })), tile: 2 },
    wood: { mat: std(paint({ base: '#7d5434', spread: 26, lines: 'plank' })), tile: 1.2 },
    metal: { mat: plain(0x55606a, { roughness: 0.6, metalness: 0.4 }), tile: 1 },
    water: { mat: plain(0x2c4a52, { roughness: 0.15, metalness: 0.1 }), tile: 1, ghost: true },
    clothRed: { mat: plain(0xb0432f, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothBlue: { mat: plain(0x3d6f9a, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothGreen: { mat: plain(0x557d4a, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothWhite: { mat: plain(0xebe5d6, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    clothSand: { mat: plain(0xd8c49a, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    woodDark: { mat: plain(0x4a3320), tile: 1, ghost: true },
    wire: { mat: plain(0x222222), tile: 1, ghost: true },
    trunk: { mat: plain(0x7a5a3a), tile: 1 },
    leaf: { mat: plain(0x5f8a3e, { side: THREE.DoubleSide }), tile: 1, ghost: true },
    leafDark: { mat: plain(0x3e6a33, { flatShading: true }), tile: 1, ghost: true },
    shrub: { mat: plain(0x8a9a5a, { flatShading: true }), tile: 1, ghost: true },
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

// Builds the village into `scene`. Returns what the game needs to play it (see the end).
export function buildTown(scene) {
  const M = materials();
  const T = TOWN;
  const parts = {}; // material -> [geometry in world space]
  const foot = []; // footprints [x0, z0, x1, z1] (loot and the soldiers' landings keep clear of them)
  const add = (mat, g) => (parts[mat] ??= []).push(g.index ? g.toNonIndexed() : g);
  // A box from (x0, y0, z0) to (x1, y1, z1).
  const box = (mat, x0, y0, z0, x1, y1, z1, { solidFoot = true } = {}) => {
    if (Math.abs(x1 - x0) < 0.005 || Math.abs(y1 - y0) < 0.005 || Math.abs(z1 - z0) < 0.005) return;
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    add(mat, g);
    if (solidFoot && !M[mat].ghost && Math.min(y0, y1) < 1.5) foot.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
  };
  const cyl = (mat, x, z, r, y0, y1, seg = 16, { tilt = null, rTop = r } = {}) => {
    const g = new THREE.CylinderGeometry(rTop, r, y1 - y0, seg);
    if (tilt) { g.translate(0, (y1 - y0) / 2, 0); g.rotateZ(tilt[0]); g.rotateX(tilt[1]); g.translate(x, y0, z); } else g.translate(x, (y0 + y1) / 2, z);
    add(mat, g);
    if (!M[mat].ghost && y0 < 1.5) foot.push([x - r, z - r, x + r, z + r]);
  };
  // A thin rod from a to b (wires, seen only).
  const rod = (mat, a, b, r) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 4);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(a.x, a.y, a.z);
    add(mat, g);
  };
  let fseed = 11;
  const frnd = () => ((fseed = (fseed * 16807) % 2147483647) / 2147483647);
  const overlaps = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;

  // ---- the plateau: a rounded square, sand on top, rocky cliffs in layers down to the desert ----
  const HX = T.half, HZ = T.halfZ, RC = T.corner;
  const outline = []; // [x, z, outward nx, nz], round the edge
  {
    const corners = [[HX - RC, -(HZ - RC), -Math.PI / 2], [HX - RC, HZ - RC, 0], [-(HX - RC), HZ - RC, Math.PI / 2], [-(HX - RC), -(HZ - RC), Math.PI]];
    for (let c = 0; c < 4; c++) {
      const [cx, cz, a0] = corners[c];
      for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * Math.PI / 2; outline.push([cx + Math.cos(a) * RC, cz + Math.sin(a) * RC, Math.cos(a), Math.sin(a)]); }
      // (the straight side to the next corner, in steps of about 2 m)
      const [nx, nz] = corners[(c + 1) % 4], [ex, ez] = [outline.at(-1)[0], outline.at(-1)[1]], a1 = corners[(c + 1) % 4][2];
      const sx = nx + Math.cos(a1) * RC, sz = nz + Math.sin(a1) * RC, len = Math.hypot(sx - ex, sz - ez), n = Math.max(1, Math.round(len / 2));
      const on = [Math.cos(a0 + Math.PI / 2), Math.sin(a0 + Math.PI / 2)];
      for (let k = 1; k < n; k++) outline.push([ex + (sx - ex) * k / n, ez + (sz - ez) * k / n, on[0], on[1]]);
    }
    const sh = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const top = new THREE.ShapeGeometry(sh); top.rotateX(-Math.PI / 2);
    add('sand', top);
    // The cliff: five layers, each jutting out or set back a little at random, so it looks like rock in strata.
    const levels = [0, -0.6, -1.2, -1.9, -2.4, -T.cliff], off = levels.map((y, l) => outline.map(() => (l === 0 ? 0 : 0.15 + frnd() * 0.55)));
    const pos = [];
    const P = (i, l) => { const o = outline[i % outline.length], k = off[l][i % outline.length]; return [o[0] + o[2] * k, levels[l], o[1] + o[3] * k]; };
    for (let i = 0; i < outline.length; i++) for (let l = 0; l < levels.length - 1; l++) {
      const a = P(i, l), b = P(i + 1, l), c = P(i + 1, l + 1), d = P(i, l + 1);
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    add('rock', g);
  }
  const onPlateau = (x, z, pad = 0) => {
    const ax = Math.abs(x), az = Math.abs(z), cx = HX - RC, cz = HZ - RC;
    if (ax > HX - pad || az > HZ - pad) return false;
    return ax <= cx || az <= cz || Math.hypot(ax - cx, az - cz) <= RC - pad;
  };

  // ---- walls with openings ----
  // A wall along x (at z = c, from a0 to a1) or along z (at x = c), from yb to yt, `thick` thick, with openings
  // ({ at: the middle along the wall, w, y0, y1, arch }): the solid pieces round each; an arched one has its top
  // rounded (the wall comes down in slices to a half circle), a square one a wooden lintel.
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
      if (o.arch) {
        const rr = o.w / 2, n = 6;
        for (let k = 0; k < n; k++) {
          const s0 = l + k * o.w / n, s1 = l + (k + 1) * o.w / n, f = Math.max(Math.abs(s0 - o.at), Math.abs(s1 - o.at)) / rr;
          piece(s0, s1, o.y1 - rr + rr * Math.sqrt(Math.max(0, 1 - f * f)), o.y1);
        }
      } else if (o.y1 < yt - 0.01) {
        if (axis === 'x') box('wood', l - 0.1, o.y1, c - thick / 2 - 0.04, r + 0.1, o.y1 + 0.14, c + thick / 2 + 0.04);
        else box('wood', c - thick / 2 - 0.04, o.y1, l - 0.1, c + thick / 2 + 0.04, o.y1 + 0.14, r + 0.1);
      }
      at = r;
    }
    piece(at, a1, yb, yt);
  };
  // Merlons along a wall top (0.5 m on, 0.5 off), but not over the gaps ([from, to] along it).
  const merlons = (mat, axis, c, a0, a1, y, h, thick, gaps = []) => {
    for (let s = a0; s < a1 - 0.05; s += 1.0) {
      const m0 = s, m1 = Math.min(a1, s + 0.5);
      if (gaps.some(([g0, g1]) => m1 > g0 && m0 < g1)) continue;
      if (axis === 'x') box(mat, m0, y, c - thick / 2, m1, y + h, c + thick / 2, { solidFoot: false });
      else box(mat, c - thick / 2, y, m0, c + thick / 2, y + h, m1, { solidFoot: false });
    }
  };
  // A floor slab (the rectangle, its top at y, 0.25 thick) with holes in it: cut into cells round the holes.
  const slab = (mat, [a, b, c, d], y, holes = [], o = { solidFoot: false }) => {
    const xs = [...new Set([a, c, ...holes.flatMap((h) => [h[0], h[2]])].filter((v) => v >= a && v <= c))].sort((p, q) => p - q);
    const zs = [...new Set([b, d, ...holes.flatMap((h) => [h[1], h[3]])].filter((v) => v >= b && v <= d))].sort((p, q) => p - q);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const mx = (xs[i] + xs[i + 1]) / 2, mz = (zs[j] + zs[j + 1]) / 2;
      if (holes.some((h) => mx > h[0] && mx < h[2] && mz > h[1] && mz < h[3])) continue;
      box(mat, xs[i], y - 0.25, zs[j], xs[i + 1], y, zs[j + 1], o);
    }
  };

  // ---- furnishing a room ----
  const inside = []; // spots on the floors inside, [x, z, height to look down from] (loot)
  // Furniture in a room (its inside faces rx0..rx1, rz0..rz1, its floor at y), kept off `keep` (the stairs and
  // the ways to them, the doorways, a courtyard): a rug, a table and stools, then a few of a cabinet, a bed, a
  // shelf with jars, crates, a big jar. Each piece is placed at random (seeded: the village is the same every
  // time) where it fits with room to walk round it.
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
      const [cx, cz] = [(rx0 + rx1) / 2, (rz0 + rz1) / 2], rug = [cx - 1.1, cz - 0.75, cx + 1.1, cz + 0.75];
      if (keep.every((q) => !overlaps(rug, q, 0))) B(cloth(), rug, 0.006, 0.016, seen);
      put(1.3, 0.75, false, 0.9, (r) => {
        B('wood', r, 0.7, 0.77);
        for (const [px, pz] of [[r[0] + 0.08, r[1] + 0.08], [r[2] - 0.08, r[1] + 0.08], [r[0] + 0.08, r[3] - 0.08], [r[2] - 0.08, r[3] - 0.08]]) box('wood', px - 0.04, y, pz - 0.04, px + 0.04, y + 0.7, pz + 0.04);
        const long = r[2] - r[0] > r[3] - r[1], [mx, mz] = mid(r);
        for (const s of [-1, 1]) cyl('wood', long ? mx : s < 0 ? r[0] - 0.36 : r[2] + 0.36, long ? (s < 0 ? r[1] - 0.36 : r[3] + 0.36) : mz, 0.17, y, y + 0.46, 8);
        cyl('plasterD', mx + 0.25, mz, 0.09, y + 0.77, y + 1.02, 8, { rTop: 0.06 });
      });
    }
    const extras = [
      () => put(1.3, 0.45, true, 0.5, (r) => { B('wood', r, 0, 1.8); }), // a cabinet
      () => put(1.9, 0.9, true, 0.5, (r) => { B('plasterC', r, 0, 0.42); B(cloth(), [r[0] + 0.05, r[1] + 0.05, r[2] - 0.05, r[3] - 0.05], 0.42, 0.48, seen); }), // a bed
      () => put(1.2, 0.35, true, 0.5, (r) => { B('wood', r, 0, 1.1); const [mx, mz] = mid(r), along = r[2] - r[0] > r[3] - r[1]; for (const o of [-0.35, 0, 0.35]) cyl(o ? 'plasterD' : 'plasterB', along ? mx + o : mx, along ? mz : mz + o, 0.1, y + 1.1, y + 1.38, 8, { rTop: 0.07 }); }), // a shelf with jars
      () => put(0.8, 0.8, false, 0.6, (r) => { B('wood', r, 0, 0.8); if (frnd() < 0.5) B('wood', [r[0] + 0.1, r[1] + 0.1, r[2] - 0.1, r[3] - 0.1], 0.8, 1.4); }), // crates
      () => put(0.55, 0.55, true, 0.3, (r) => { const [mx, mz] = mid(r); cyl('plasterD', mx, mz, 0.27, y, y + 0.7, 10, { rTop: 0.16 }); }), // a big jar
    ];
    for (let i = extras.length - 1; i > 0; i--) { const j = Math.floor(frnd() * (i + 1)); [extras[i], extras[j]] = [extras[j], extras[i]]; }
    for (const f of extras.slice(0, small ? 2 : 3)) f();
    for (let k = 0; k < 40; k++) {
      const px = rx0 + 0.6 + frnd() * Math.max(0, rx1 - rx0 - 1.2), pz = rz0 + 0.6 + frnd() * Math.max(0, rz1 - rz0 - 1.2);
      if (placed.every((q) => !overlaps([px, pz, px, pz], q, 0.5))) { inside.push([px, pz, y + 1.5]); break; }
    }
  };

  // ---- a house ----
  // x, z its middle, w (along x), d (along z), `levels` storeys of `storey` m and a flat roof with a parapet
  // (crenel: with merlons on it). doors: [[side, at, level]] (sides 'n' (-z), 's' (+z), 'w' (-x), 'e' (+x); at:
  // from the side's middle; level 0 the ground floor), arched; windows, arched, along every wall on every floor
  // (not where stairs run against it). inner: a stair inside for each storey, from its floor up to the next (the
  // top one through a hatch onto the roof), along the inside of a wall ({ side, up: rising towards +1 / -1 along
  // it }), with a rail round the hole it comes up through. stair: a flight up the outside of a side to the roof,
  // its parapet open at the top. courtyard: [w, d], open to the sky in the middle. balcony: { side, at, w } on
  // the upper floor, a door out onto it. awning: cloth over the ground-floor doors. gaps: [[side, from, to]]
  // where the parapet is open (an ascender's way onto the roof).
  const houses = [];
  const DOOR = { w: 1.2, h: 2.3 }, WIN = { w: 0.8, y0: 1.1, y1: 2.0 };
  const house = ({ x, z, w, d, levels = 1, storey = T.storey, mat, doors = [], stair = null, inner = [], crenel = false, courtyard = null, balcony = null, awning = false, gaps = [] }) => {
    const S = storey, h = levels * S, t = 0.3;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const ix0 = x0 + t, ix1 = x1 - t, iz0 = z0 + t, iz1 = z1 - t; // (the inside faces)
    houses.push({ x0, z0, x1, z1, h });
    foot.push([x0, z0, x1, z1]);
    doors = doors.map(([s, at, L = 0]) => [s, at, L]);
    if (balcony) doors.push([balcony.side, balcony.at, 1]);
    const court = courtyard && [x - courtyard[0] / 2, z - courtyard[1] / 2, x + courtyard[0] / 2, z + courtyard[1] / 2];
    // The inside flights: steps of 0.2 x 0.28 m, 1.1 m wide, starting 0.8 m from the wall behind (room to step on).
    const flights = inner.map((f, L) => {
      const n = Math.round(S / T.rise), len = n * T.tread, sw = 1.1;
      const along = f.side === 'n' || f.side === 's';
      const a0 = along ? ix0 : iz0, a1 = along ? ix1 : iz1;
      const start = f.up > 0 ? a0 + 0.8 : a1 - 0.8, end = start + f.up * len;
      const c0 = f.side === 'n' ? iz0 : f.side === 's' ? iz1 - sw : f.side === 'w' ? ix0 : ix1 - sw;
      const s0 = Math.min(start, end), s1 = Math.max(start, end);
      const rect = along ? [s0, c0, s1, c0 + sw] : [c0, s0, c0 + sw, s1];
      const out = f.side === 'n' || f.side === 'w' ? 1 : -1, openC = out > 0 ? c0 + sw : c0;
      return { ...f, L, n, sw, along, start, end, c0, s0, s1, rect, out, openC, yb: L * S };
    });
    const R = (f, a0, a1, b0, b1) => (f.along ? [Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)] : [Math.min(b0, b1), Math.min(a0, a1), Math.max(b0, b1), Math.max(a0, a1)]);
    const boxR = (m, r, y0, y1, o) => box(m, r[0], y0, r[1], r[2], y1, r[3], o);
    const rise = S / Math.round(S / T.rise);
    for (const f of flights) for (let i = 0; i < f.n; i++) {
      const b0 = f.start + f.up * i * T.tread, b1 = b0 + f.up * (T.tread + 0.02);
      boxR('stone', R(f, b0, b1, f.c0, f.c0 + f.sw), f.yb, f.yb + (i + 1) * rise);
    }
    // The floors: stone on the ground, planks over each storey (the ceiling under them), the roof on top; each
    // with the hole its stair comes up through (a rail along the hole's open side, all but its top metre, and
    // across its foot), the roof with the courtyard open.
    box('stone', ix0, 0, iz0, ix1, 0.04, iz1, { solidFoot: false });
    const over = { solidFoot: false };
    for (let L = 1; L <= levels; L++) {
      const y = L * S, f = flights[L - 1], top = L === levels;
      const holes = [...(f ? [f.rect] : []), ...(top && court ? [court] : [])];
      slab(top ? mat : 'wood', [ix0, iz0, ix1, iz1], y, holes);
      if (f) {
        boxR('wood', R(f, f.start, f.end - f.up * 1.0, f.openC, f.openC + f.out * 0.1), y, y + 1.0, over);
        boxR('wood', R(f, f.start, f.start - f.up * 0.1, f.c0, f.c0 + f.sw), y, y + 1.0, over);
      }
    }
    if (court) { // (a low wall round the courtyard on the roof, and a tree in it)
      const [a, b, c, e] = court, p = 0.6, k = 0.2;
      box(mat, a - k, h, b - k, c + k, h + p, b, over); box(mat, a - k, h, e, c + k, h + p, e + k, over);
      box(mat, a - k, h, b, a, h + p, e, over); box(mat, c, h, b, c + k, h + p, e, over);
      tree(x, z, 2.6, 1.5);
    }
    // The walls, a storey at a time: doorways, windows about every 2.6 m.
    const sides = {
      n: { axis: 'x', c: z0 + t / 2, a0: x0, a1: x1, mid: x },
      s: { axis: 'x', c: z1 - t / 2, a0: x0, a1: x1, mid: x },
      w: { axis: 'z', c: x0 + t / 2, a0: z0 + t, a1: z1 - t, mid: z },
      e: { axis: 'z', c: x1 - t / 2, a0: z0 + t, a1: z1 - t, mid: z },
    };
    for (const [side, si] of Object.entries(sides)) {
      for (let L = 0; L < levels; L++) {
        const yb = L * S, ops = [];
        for (const [ds, at, dl] of doors) if (ds === side && dl === L) ops.push({ at: si.mid + at, w: DOOR.w, y0: yb, y1: yb + DOOR.h, arch: true });
        if (!stair || stair.side !== side) {
          const len = si.a1 - si.a0, k = Math.max(1, Math.floor(len / 2.6));
          for (let i = 0; i < k; i++) {
            const at = si.a0 + (i + 0.5) * len / k;
            if (ops.some((o) => Math.abs(o.at - at) < 1.4)) continue;
            if (flights.some((f) => f.side === side && f.L === L && at > f.s0 - 0.7 && at < f.s1 + 0.7)) continue;
            ops.push({ at, w: WIN.w, y0: yb + WIN.y0, y1: yb + WIN.y1, arch: true });
          }
        }
        wallRun(mat, si.axis, si.c, si.a0, si.a1, yb, yb + S, t, ops);
      }
    }
    // Each floor furnished, clear of its stair (and the way onto it), the hole up from below (and the way off it
    // at the top), the doorways and the courtyard.
    for (let L = 0; L < levels; L++) {
      const keep = [], f = flights[L], g = flights[L - 1];
      // (and a strip across the room at the stair's foot, and at the top of the one up from below, so the way
      // from the rest of the floor to either stays open)
      const across = (q) => (q.along ? [iz0, iz1] : [ix0, ix1]);
      if (f) keep.push(R(f, f.start - f.up * 0.8, f.end, f.c0, f.c0 + f.sw), R(f, f.start - f.up * 0.8, f.start + f.up * 0.3, ...across(f)));
      if (g) keep.push(R(g, g.start - g.up * 0.2, g.end + g.up * 1.2, g.c0, g.c0 + g.sw), R(g, g.end - g.up * 1.0, g.end + g.up * 0.3, ...across(g)));
      if (court && L === levels - 1) keep.push(court);
      for (const [ds, at, dl] of doors) {
        if (dl !== L) continue;
        const m = sides[ds].mid + at;
        keep.push(ds === 'n' ? [m - 0.9, iz0, m + 0.9, iz0 + 1.5] : ds === 's' ? [m - 0.9, iz1 - 1.5, m + 0.9, iz1] : ds === 'w' ? [ix0, m - 0.9, ix0 + 1.5, m + 0.9] : [ix1 - 1.5, m - 0.9, ix1, m + 0.9]);
      }
      furnish(ix0, iz0, ix1, iz1, L === 0 ? 0.04 : L * S, keep, { small: (ix1 - ix0) * (iz1 - iz0) < 18 });
    }
    // Outside: a box on a side ([along from, along to, out from, out to], y0, y1).
    const sideBox = (m, side, a0, a1, o0, o1, y0, y1, o) => {
      const [p, q] = [Math.min(a0, a1), Math.max(a0, a1)];
      if (side === 'n') box(m, p, y0, z0 - o1, q, y1, z0 - o0, o);
      else if (side === 's') box(m, p, y0, z1 + o0, q, y1, z1 + o1, o);
      else if (side === 'w') box(m, x0 - o1, y0, p, x0 - o0, y1, q, o);
      else box(m, x1 + o0, y0, p, x1 + o1, y1, q, o);
    };
    const sideMid = (side) => (side === 'n' || side === 's' ? x : z);
    // Awnings over the ground-floor doors: a sloping cloth on two poles.
    if (awning) for (const [ds, at, dl] of doors) {
      if (dl) continue;
      const m = sideMid(ds) + at, g = new THREE.PlaneGeometry(1.8, 1.0);
      g.rotateX(-Math.PI / 2 + 0.3);
      const turn = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[ds];
      g.translate(0, 0, 0.5); g.rotateY(turn);
      const ox = ds === 'e' ? x1 : ds === 'w' ? x0 : m, oz = ds === 's' ? z1 : ds === 'n' ? z0 : m;
      g.translate(ox, 2.5, oz);
      add('clothWhite', g);
      for (const s of [-0.85, 0.85]) sideBox('woodDark', ds, m + s - 0.03, m + s + 0.03, 0.94, 1.0, 0, 2.35, over);
    }
    // A wooden balcony on the upper floor: its floor, rails, posts down to the ground and a roof on posts.
    if (balcony) {
      const { side, at, w: bw = 2.8 } = balcony, m = sideMid(side) + at, dep = 1.2, a0 = m - bw / 2, a1 = m + bw / 2;
      sideBox('wood', side, a0, a1, 0, dep, S - 0.2, S, over);
      sideBox('wood', side, a0, a1, dep - 0.08, dep, S, S + 1.0, over);
      sideBox('wood', side, a0, a0 + 0.08, 0, dep, S, S + 1.0, over);
      sideBox('wood', side, a1 - 0.08, a1, 0, dep, S, S + 1.0, over);
      for (const a of [a0, a1 - 0.12]) { sideBox('wood', side, a, a + 0.12, dep - 0.12, dep, 0, S - 0.2); sideBox('woodDark', side, a, a + 0.12, dep - 0.12, dep, S + 1.0, S + 2.4, over); }
      sideBox('woodDark', side, a0 - 0.1, a1 + 0.1, 0, dep + 0.15, S + 2.4, S + 2.5, over);
    }
    // The parapet (open where an outside stair comes up, or a gap), merlons on it if crenellated.
    const p = crenel ? 0.8 : T.parapet, pt = 0.25;
    const open = gaps.map(([s, a, b]) => ({ side: s, from: sideMid(s) + a, to: sideMid(s) + b }));
    if (stair) {
      const { side, up } = stair, n = Math.round(h / T.rise), len = n * T.tread, sw = T.stairW, r2 = h / n;
      const along = side === 'n' || side === 's', a0 = along ? x0 : z0, a1 = along ? x1 : z1;
      const start = up > 0 ? a0 + 0.4 : a1 - 0.4; // the foot of the flight
      for (let i = 0; i < n; i++) {
        const b0 = start + up * i * T.tread, b1 = b0 + up * (T.tread + 0.02);
        sideBox('stone', side, b0, b1, 0, sw, 0, (i + 1) * r2);
      }
      const top = start + up * len, land = top + up * 1.2;
      sideBox('stone', side, top - up * 0.03, land, 0, sw, 0, h);
      open.push({ side, from: Math.min(top - up * 0.6, land), to: Math.max(top - up * 0.6, land) });
    }
    const para = (side, a0, a1, c, axisX) => {
      const gs = open.filter((g) => g.side === side).map((g) => [g.from, g.to]).sort((u, v) => u[0] - v[0]);
      let at = a0;
      const run = (s0, s1) => {
        if (s1 - s0 < 0.05) return;
        if (axisX) box(mat, s0, h, c - pt / 2, s1, h + p, c + pt / 2, over); else box(mat, c - pt / 2, h, s0, c + pt / 2, h + p, s1, over);
      };
      for (const [g0, g1] of gs) { run(at, Math.max(at, g0)); at = Math.max(at, g1); }
      run(at, a1);
      if (crenel) merlons(mat, axisX ? 'x' : 'z', c, a0, a1, h + p, 0.6, pt, gs);
    };
    para('n', x0, x1, z0 + pt / 2, true); para('s', x0, x1, z1 - pt / 2, true);
    para('w', z0 + pt, z1 - pt, x0 + pt / 2, false); para('e', z0 + pt, z1 - pt, x1 - pt / 2, false);
    // A clay water pot or two on the roof, clear of the hatch.
    const pot = [x + w * 0.25 - 0.4, z - d * 0.25 - 0.4, x + w * 0.25 + 0.4, z - d * 0.25 + 0.4];
    if (!flights.some((f) => overlaps(pot, f.rect, 0.6)) && !(court && overlaps(pot, court, 0.4))) cyl('plasterD', x + w * 0.25, z - d * 0.25, 0.35, h, h + 0.8, 10, { rTop: 0.2 });
  };

  // A shed (2.2 m: climbed onto from outside), open inside through a low doorway ([side, at]), a few things in it.
  const shed = (x0, z0, x1, z1, mat, [ds, at]) => {
    const t = 0.25, h = T.shed;
    foot.push([x0, z0, x1, z1]);
    const sides = { n: ['x', z0 + t / 2, x0, x1, (x0 + x1) / 2], s: ['x', z1 - t / 2, x0, x1, (x0 + x1) / 2], w: ['z', x0 + t / 2, z0 + t, z1 - t, (z0 + z1) / 2], e: ['z', x1 - t / 2, z0 + t, z1 - t, (z0 + z1) / 2] };
    for (const [side, [axis, c, a0, a1, m]] of Object.entries(sides)) wallRun(mat, axis, c, a0, a1, 0, h, t, side === ds ? [{ at: m + at, w: 1.0, y0: 0, y1: 1.9, arch: true }] : []);
    box(mat, x0 + t, h - 0.2, z0 + t, x1 - t, h, z1 - t, { solidFoot: false });
    const [axis, c, , , m] = sides[ds], dm = m + at, k = ds === 'n' || ds === 'w' ? 1.3 : -1.3;
    const keep = axis === 'x' ? [[dm - 0.7, Math.min(c, c + k), dm + 0.7, Math.max(c, c + k)]] : [[Math.min(c, c + k), dm - 0.7, Math.max(c, c + k), dm + 0.7]];
    furnish(x0 + t, z0 + t, x1 - t, z1 - t, 0, keep, { small: true });
  };
  // A walled compound: walls 2.6 m high with merlons, gateways ([side, at, w]) right through them.
  const compound = (x0, z0, x1, z1, mat, gates) => {
    const t = 0.4, h = 2.6, mid = { n: (x0 + x1) / 2, s: (x0 + x1) / 2, w: (z0 + z1) / 2, e: (z0 + z1) / 2 };
    const sides = { n: ['x', z0 + t / 2, x0, x1], s: ['x', z1 - t / 2, x0, x1], w: ['z', x0 + t / 2, z0 + t, z1 - t], e: ['z', x1 - t / 2, z0 + t, z1 - t] };
    for (const [side, [axis, c, a0, a1]] of Object.entries(sides)) {
      const gs = gates.filter((g) => g[0] === side).map(([, at, w]) => ({ at: mid[side] + at, w, y0: 0, y1: h }));
      wallRun(mat, axis, c, a0, a1, 0, h, t, gs);
      merlons(mat, axis, c, a0, a1, h, 0.5, t, gs.map((g) => [g.at - g.w / 2, g.at + g.w / 2]));
    }
  };
  const lowWall = (x0, z0, x1, z1, h = 1.2, mat = 'plasterC') => box(mat, x0, 0, z0, x1, h, z1);

  // ---- outdoors ----
  // A market stall: a counter (cover, waist high), four poles and a cloth canopy over it.
  const stall = (x, z, alongX, cloth) => {
    const [w, d] = alongX ? [2.4, 0.9] : [0.9, 2.4];
    box('wood', x - w / 2, 0, z - d / 2, x + w / 2, 0.95, z + d / 2);
    const [cw, cd] = alongX ? [2.9, 2.1] : [2.1, 2.9];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl('wood', x + sx * (cw / 2 - 0.1), z + sz * (cd / 2 - 0.1), 0.05, 0, 2.4, 6);
    const g = new THREE.PlaneGeometry(cw, cd); g.rotateX(-Math.PI / 2); g.rotateZ(alongX ? 0.12 : 0); g.rotateX(alongX ? 0 : 0.12); g.translate(x, 2.45, z);
    add(cloth, g);
    for (let k = 0; k < 3; k++) { const ox = alongX ? (k - 1) * 0.75 : 0, oz = alongX ? 0 : (k - 1) * 0.75; cyl(k % 2 ? 'plasterD' : 'clothSand', x + ox, z + oz, 0.17, 0.95, 1.22, 8, { rTop: 0.11 }); }
  };
  const crate = (x, z, s = 0.9, stack = 1) => { for (let i = 0; i < stack; i++) box('wood', x - s / 2, i * s, z - s / 2, x + s / 2, (i + 1) * s, z + s / 2); };
  const barrel = (x, z) => cyl('metal', x, z, 0.3, 0, 0.9, 12);
  // A well: a stone ring (1.8 m across) you can hop onto, dark water down in it, a wooden frame and a little roof.
  const well = (x, z) => {
    const r = 0.9, ri = 0.62, n = 16;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const sh = new THREE.Shape([new THREE.Vector2(Math.cos(a0) * ri, Math.sin(a0) * ri), new THREE.Vector2(Math.cos(a0) * r, Math.sin(a0) * r), new THREE.Vector2(Math.cos(a1) * r, Math.sin(a1) * r), new THREE.Vector2(Math.cos(a1) * ri, Math.sin(a1) * ri)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.75, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(x, 0, z);
      add('stone', g);
    }
    foot.push([x - r, z - r, x + r, z + r]);
    const wg = new THREE.CircleGeometry(ri, 16); wg.rotateX(-Math.PI / 2); wg.translate(x, 0.25, z); add('water', wg);
    for (const s of [-1, 1]) box('wood', x + s * 0.8 - 0.06, 0.75, z - 0.06, x + s * 0.8 + 0.06, 2.0, z + 0.06, { solidFoot: false });
    box('woodDark', x - 0.95, 1.9, z - 0.05, x + 0.95, 1.98, z + 0.05, { solidFoot: false });
    const rf = new THREE.ConeGeometry(1.2, 0.5, 4, 1); rf.rotateY(Math.PI / 4); rf.translate(x, 2.25, z); add('woodDark', rf);
  };
  // A palm (10.5 to 12 m): a leaning trunk (solid) and a crown of fronds (seen only).
  const palm = (x, z, h = 11, lean = 0.08) => {
    cyl('trunk', x, z, 0.22, 0, h, 8, { tilt: [lean, lean * 0.5], rTop: 0.14 });
    const tx = x - Math.sin(lean) * h, tz = z + Math.sin(lean * 0.5) * h;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2, g = new THREE.PlaneGeometry(0.8, 3.6, 1, 4);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) { const v = (P.getY(i) + 1.8) / 3.6; P.setZ(i, -v * v * 1.3); }
      g.translate(0, 1.8, 0); g.rotateX(-Math.PI / 2 + 0.45); g.rotateY(a); g.translate(tx, h, tz);
      g.computeVertexNormals();
      add('leaf', g);
    }
  };
  // A leafy tree: a short trunk and a crown of rounded clumps (seen only).
  function tree(x, z, trunkH = 2.4, s = 1.8) {
    cyl('trunk', x, z, 0.2, 0, trunkH + 0.6, 7, { rTop: 0.12 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + frnd(), rr = s * (0.6 + frnd() * 0.4), g = new THREE.IcosahedronGeometry(rr, 1);
      const o = k === 0 ? 0 : s * 0.7;
      g.translate(x + Math.cos(a) * o, trunkH + s * 0.7 + frnd() * s * 0.6, z + Math.sin(a) * o);
      add('leafDark', g);
    }
  }
  // A utility pole (10.5 m) with a crossarm and a transformer box; wires sag from pole to pole.
  const poleTop = (x, z) => new THREE.Vector3(x, 10.2, z);
  const pole = (x, z) => {
    cyl('trunk', x, z, 0.14, 0, 10.5, 8, { rTop: 0.1 });
    box('woodDark', x - 0.9, 10.0, z - 0.06, x + 0.9, 10.14, z + 0.06, { solidFoot: false });
    box('metal', x + 0.12, 7.2, z - 0.2, x + 0.5, 7.9, z + 0.2, { solidFoot: false });
  };
  const wire = (a, b) => {
    for (const s of [-0.8, 0.8]) {
      const A = a.clone().add(new THREE.Vector3(s, 0, 0)), B = b.clone().add(new THREE.Vector3(s, 0, 0)), n = 10, pts = [];
      for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3().lerpVectors(A, B, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * 0.9, 0))); }
      for (let i = 0; i < n; i++) rod('wire', pts[i], pts[i + 1], 0.02);
    }
  };

  // ---- the layout (x right, z south: you start on the south side of the market, facing north) ----
  // North row, along the back.
  house({ x: -16.1, z: -16.3, w: 6.2, d: 5.8, levels: 2, mat: 'plasterB', doors: [['s', 1.2], ['e', 0.8]], inner: [{ side: 'w', up: -1 }, { side: 'e', up: 1 }], awning: true });
  house({ x: -6.35, z: -15.8, w: 8.5, d: 7.2, mat: 'plasterA', doors: [['s', -2.5], ['w', 0]], stair: { side: 'e', up: -1 }, inner: [{ side: 'n', up: 1 }] });
  house({ x: 5.55, z: -15.9, w: 8.5, d: 6.5, levels: 2, mat: 'plasterC', crenel: true, doors: [['s', 0], ['w', 1]], inner: [{ side: 'e', up: -1 }, { side: 'n', up: 1 }] });
  house({ x: 15.8, z: -15.9, w: 7.6, d: 6.5, levels: 2, mat: 'plasterD', doors: [['s', -2], ['w', 0]], inner: [{ side: 'n', up: 1 }, { side: 'e', up: -1 }], balcony: { side: 's', at: 1.2, w: 2.8 } });
  // Second row: the tower (9.8 m with its merlons; the ascender up its south side), a two-storey house with a
  // balcony over the street, and the walled compound with a small house in its yard.
  const TW = { x: -16.3, z: -6.4, half: 2.7, levels: 3 };
  house({ x: TW.x, z: TW.z, w: 5.4, d: 5.4, levels: 3, mat: 'plasterB', crenel: true, doors: [['e', 0]], inner: [{ side: 'w', up: 1 }, { side: 'e', up: -1 }, { side: 'w', up: 1 }], gaps: [['s', -0.85, 0.85]] });
  house({ x: -7, z: -6.0, w: 7, d: 6.5, levels: 2, mat: 'plasterA', doors: [['s', 1.0], ['e', 0]], inner: [{ side: 'w', up: -1 }, { side: 'e', up: 1 }], balcony: { side: 's', at: -1.2, w: 2.6 }, awning: true });
  compound(3.5, -9.3, 17.5, -2.0, 'plasterC', [['w', 0.6, 2.2], ['s', -2.5, 2.4]]);
  house({ x: 13.6, z: -5.8, w: 5.0, d: 4.6, mat: 'plasterA', doors: [['w', 0]] });
  crate(5.0, -8.2); crate(5.0, -7.2, 0.9, 2); barrel(6.2, -8.3); crate(16.4, -3.2);
  // Middle row: the courtyard house, the market square, a two-storey house and a shed beside it.
  house({ x: -13.4, z: 5.6, w: 10.2, d: 9.8, storey: 3.4, mat: 'plasterC', crenel: true, courtyard: [3.4, 3.2], doors: [['e', -2.5], ['n', 2.5], ['s', 0]], inner: [{ side: 'w', up: 1 }] });
  house({ x: 12.0, z: 4.2, w: 7.0, d: 6.5, levels: 2, mat: 'plasterB', doors: [['w', 0], ['s', 1.5]], inner: [{ side: 'n', up: 1 }, { side: 's', up: -1 }], awning: true });
  shed(15.9, 1.5, 18.8, 4.5, 'plasterD', ['s', 0]);
  // The market (about 12.5 x 10 m): stalls under coloured canopies, crates and jars, a palm on its corner.
  stall(-3.5, 3.0, true, 'clothBlue'); stall(3.2, 2.8, true, 'clothWhite'); stall(-3.6, 7.6, true, 'clothGreen'); stall(3.4, 7.9, true, 'clothRed');
  crate(0, 5.4); crate(-0.7, 6.3, 0.8); barrel(0.9, 9.6); crate(-5.4, 9.8, 0.8, 2); barrel(5.6, 5.4);
  // South row, along the front.
  house({ x: -16.2, z: 16.6, w: 5.2, d: 5.4, levels: 2, mat: 'plasterA', doors: [['n', 0]], inner: [{ side: 'w', up: 1 }, { side: 'e', up: -1 }], awning: true });
  lowWall(-13.4, 14.6, -13.0, 18.6, 1.4, 'plasterA'); // (its yard wall)
  house({ x: -7.6, z: 16.6, w: 6.8, d: 6.0, mat: 'plasterD', doors: [['n', -1.5], ['w', 0]], stair: { side: 'e', up: -1 } });
  house({ x: 4.0, z: 16.9, w: 9.6, d: 4.8, storey: 3.4, mat: 'plasterB', crenel: true, doors: [['n', -2.5], ['n', 2.5]], inner: [{ side: 's', up: 1 }] });
  house({ x: 14.0, z: 16.8, w: 4.5, d: 4.5, mat: 'plasterC', doors: [['n', 0]], awning: true });
  shed(16.3, 15.6, 18.9, 19.0, 'plasterA', ['n', 0]);
  lowWall(-1.6, 12.9, 1.6, 13.25, 1.0); // (cover by where you start)
  crate(-3.2, 13.2); barrel(9.6, 12.9); crate(-9.6, -11.6, 0.9, 2); barrel(10.0, -11.0); crate(-19, 1.4);
  // Wells, palms, trees, the poles and their wires.
  well(0, -6.2); well(-18.0, 12.2); well(17.6, 9.4);
  for (const [x, z, hh, l] of [[-11.8, -11.0, 11.5, 0.06], [10.9, -10.8, 10.8, 0.1], [-2.2, -1.2, 11.8, 0.05], [6.6, 11.3, 10.6, 0.09], [14.4, 11.6, 11.2, 0.07], [20.6, -8, 12, 0.05], [-21, -11, 11, 0.08], [20.8, 13.5, 10.5, 0.1], [-1, -20.2, 11, 0.06]]) palm(x, z, hh, l);
  for (const [x, z, s] of [[-20.4, 3.2, 1.9], [20.4, -2.4, 1.8], [-10.8, 12.1, 1.6], [-20.2, -14.5, 1.7], [8.6, -11.4, 1.4]]) tree(x, z, 2.3, s);
  const poles = [[-20.2, -17.4], [-21.1, -4.5], [-20.4, 17.0], [20.2, -17.4], [21.1, 6.0], [20.4, 17.0]];
  for (const [x, z] of poles) pole(x, z);
  for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5]]) wire(poleTop(...poles[a]), poleTop(...poles[b]));
  // Desert shrubs scattered over the open sand.
  for (let k = 0, n = 0; k < 600 && n < 90; k++) {
    const x = (frnd() * 2 - 1) * (HX - 0.5), z = (frnd() * 2 - 1) * (HZ - 0.5);
    if (!onPlateau(x, z, 0.4) || foot.some(([a, b, c, e]) => x > a - 0.5 && x < c + 0.5 && z > b - 0.5 && z < e + 0.5)) continue;
    const s = 0.25 + frnd() * 0.35, g = new THREE.ConeGeometry(s, s * 1.4, 5); g.translate(x, s * 0.7, z); add('shrub', g); n++;
  }
  const ascenders = [{ foot: [TW.x, TW.z + TW.half + 0.6], dir: [0, -1], deck: TW.levels * T.storey, edge: 0.6, exit: 1.4 }];

  // ---- into meshes: one per material; solid ones go to the solids ----
  const solid = new THREE.Group(), ghost = new THREE.Group();
  solid.name = 'town'; ghost.name = 'town_seen';
  for (const [k, list] of Object.entries(parts)) {
    const g = mergeGeometries(list.map((q) => { for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n); return q; }));
    g.computeVertexNormals();
    worldUV(g, M[k].tile);
    const mesh = new THREE.Mesh(g, M[k].mat);
    mesh.name = 'town_' + k;
    mesh.castShadow = k !== 'sand' && k !== 'water' && k !== 'rock' && k !== 'wire';
    mesh.receiveShadow = true;
    if (M[k].ghost) { mesh.userData.ghost = true; ghost.add(mesh); } else solid.add(mesh);
  }
  scene.add(solid, ghost);
  scene.background = new THREE.Color(0xa9c9e4);

  const free = (x, z, pad = 1.2) => onPlateau(x, z, 1) && foot.every(([a, b, c, d]) => x < a - pad || x > c + pad || z < b - pad || z > d + pad);
  const deck = TW.levels * T.storey;
  return {
    solid, ghost, free, ascenders, houses,
    bounds: T.bounds, groundY: -T.cliff,
    // Where you start (the south side of the market, facing it), and where the CPU soldiers start.
    spawn: { x: 0, z: 12.2, facing: Math.PI },
    homes: [
      { x: -0.6, z: -11.0, facing: 0, name: 'the north street' },
      { x: -18.6, z: -0.7, facing: Math.PI / 2, name: 'the west street' },
      { x: 18.6, z: -10.6, facing: -Math.PI / 2, name: 'the east street' },
    ],
    // Loot that draws you in: a Thompson on the crenellated house's roof (up its stairs), a pistol in the
    // courtyard house, bandages upstairs over the street, grenades on top of the tower (up the ascender or the
    // stairs); and something on every other floor inside. [id, x, z, height to look down from]
    story: [['tommy', 5.55, -14.6, 2 * T.storey + 1], ['pistol', -11.2, 8.8, 1.5], ['bandages', -5.5, -4.2, T.storey + 1.5], ['grenades', TW.x + 0.6, TW.z + 0.6, deck + 1],
      ...inside.filter((_, i) => i % 2 === 0).map((p, i) => [['grenades', 'bandages', 'pistol', 'bandages', 'tommy'][i % 5], ...p])],
  };
}
