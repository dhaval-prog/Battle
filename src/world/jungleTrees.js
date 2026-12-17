// The jungle's plants, built in code (no models): four kinds of tree and a big-leafed undergrowth plant, in a
// soft painted style (vertex colours, broad leaf cards cut out of one leaf texture).
//
//  0  the giant: a tall, pale, gently tapering trunk on buttress roots, a few limbs up top holding broad-leaf
//     clusters, a vine climbing the trunk with heart-shaped leaves, and vines hanging from the crown.
//  1  vine poles: two slim trunks (leaning a little apart) wrapped in leaves all the way up, a small tuft on top.
//  2  the vine tree: a slim trunk that forks into a light crown, long vines hanging from its limbs.
//  3  the palm: a curved, ringed trunk and a crown of long arching fronds (small ones read as tree ferns).
//
// Each kind is 1 high with its foot at 0 (the forest scales them), in two parts: bark (solid) and leaves (cut
// out, double sided). Their trunks' feet (where the posts that stop you stand: world/roomForest.js) are the
// ones the earlier models had, so what's solid, and the multiplayer server's map, are unchanged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// The leaf: a broad, pointed blade with a pale midrib and side veins (white: the vertex colour tints it).
let _leafTex = null;
export function jungleLeafTexture() {
  if (_leafTex) return _leafTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); // (base at the bottom, tip at the top)
  g.moveTo(64, 124); g.bezierCurveTo(4, 100, 10, 40, 64, 3); g.bezierCurveTo(118, 40, 124, 100, 64, 124); g.fill();
  g.globalCompositeOperation = 'source-atop';
  const sh = g.createLinearGradient(0, 0, 128, 0); // (a little darker at the edges: a soft fold)
  sh.addColorStop(0, 'rgba(0,0,0,0.28)'); sh.addColorStop(0.45, 'rgba(0,0,0,0)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.fillStyle = sh; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(235,255,200,0.75)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(64, 124); g.lineTo(64, 8); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(225,250,190,0.4)';
  for (let y = 110; y > 20; y -= 13) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + s * 22, y - 8, 64 + s * 44, y - 22); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (_leafTex = t);
}

// Corners: position, normal, colour, uv; drawn as triangles (no index).
class B {
  constructor() { this.P = []; this.N = []; this.C = []; this.U = []; }
  v(p, n, c, u) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.C.push(c.r, c.g, c.b); this.U.push(u[0], u[1]); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    return g;
  }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// A tube along points pts with radii rs (sides round), coloured by col(t along, a round, point).
function tube(b, pts, rs, sides, col) {
  const rings = [], side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    d.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    side.crossVectors(Math.abs(d.y) > 0.95 ? V(1, 0, 0) : UP, d).normalize(); up.crossVectors(d, side).normalize();
    const ring = [];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      ring.push({ p: pts[i].clone().addScaledVector(n, rs[i]), n, c: col(i / (pts.length - 1), s / sides, pts[i]) });
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sides; s++) {
    const a = rings[i][s], b2 = rings[i][s + 1], c = rings[i + 1][s], e = rings[i + 1][s + 1];
    for (const q of [a, c, b2, b2, c, e]) b.v(q.p, q.n, q.c, [0.5, 0.5]);
  }
}
// A leaf: a blade from `at` along `dir` (len long, wid wide), bent down by `droop` over its length, its face
// turned by `roll` about its length; shaded with the plant's own light (`n`: which way it faces).
function leaf(b, at, dir, len, wid, col, droop = 0.3, roll = 0) {
  const L = dir.clone().normalize(), S = new THREE.Vector3().crossVectors(L, UP);
  if (S.lengthSq() < 1e-4) S.set(1, 0, 0);
  S.normalize().applyAxisAngle(L, roll);
  const N = new THREE.Vector3().crossVectors(S, L).normalize();
  if (N.y < 0) N.negate();
  const mid = at.clone().addScaledVector(L, len * 0.5).addScaledVector(UP, -droop * len * 0.15);
  const tip = at.clone().addScaledVector(L, len).addScaledVector(UP, -droop * len * 0.6);
  const w = S.clone().multiplyScalar(wid * 0.5), dark = col.clone().multiplyScalar(0.82);
  const q = [[at.clone().sub(w), [0, 0], dark], [at.clone().add(w), [1, 0], dark], [mid.clone().sub(w), [0, 0.5], col], [mid.clone().add(w), [1, 0.5], col], [tip.clone().sub(w), [0, 1], col], [tip.clone().add(w), [1, 1], col]];
  // (the normal leans out along the leaf, so a clump shades as one rounded mass)
  const n = N.clone().addScaledVector(L, 0.5).normalize();
  for (const [i, j, k] of [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]]) for (const t of [i, j, k]) b.v(q[t][0], n, q[t][2], q[t][1]);
}

const C = (h) => new THREE.Color(h);
const LEAF = [C(0x2f6a2a), C(0x467f2e), C(0x5f9a34), C(0x82b43e), C(0x9cc84a)];
const leafCol = (r, up) => { const i = Math.min(LEAF.length - 1, Math.max(0, Math.floor(up * 3 + r() * 2.2))); return LEAF[i].clone().multiplyScalar(0.9 + r() * 0.2); };
const BARK = C(0x8c8670), BARK_D = C(0x5e5848), MOSS = C(0x4f6e2c);
const barkCol = (r) => (t, a, p) => BARK_D.clone().lerp(BARK, 0.55 + 0.35 * Math.sin(a * 6.28 * 3 + p.y * 40) * 0.5 + 0.2 * Math.sin(p.y * 9)).lerp(MOSS, Math.max(0, 0.5 - p.y * 6) * (0.6 + 0.4 * Math.sin(a * 6.28 + 1)));
const VINE = C(0x3e5a26);

// A trunk from `foot` rising to `top` with a gentle bend, radius r0 to r1.
function trunkPts(foot, top, bend, n = 9) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(foot.clone().lerp(top, t).add(bend.clone().multiplyScalar(Math.sin(t * Math.PI)))); }
  return pts;
}
// A clump of broad leaves round `at` (radius rad), facing out and up.
function clump(b, r, at, rad, count, size, up = 1) {
  for (let i = 0; i < count; i++) {
    const a = r() * 6.28, el = (r() - 0.25) * 1.1;
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const p = at.clone().addScaledVector(dir, rad * (0.2 + r() * 0.5));
    leaf(b, p, dir, size * (0.75 + r() * 0.5), size * (0.45 + r() * 0.2), leafCol(r, up * (0.4 + 0.6 * (dir.y + 1) / 2)), 0.25 + r() * 0.4, (r() - 0.5) * 0.9);
  }
}
// A vine hanging from `at`, `len` down, swinging a little, with small leaves along it.
function hangingVine(bark, leaves, r, at, len, leafy = 0.5) {
  const pts = [], rs = [], sway = V(r() - 0.5, 0, r() - 0.5).multiplyScalar(len * 0.15);
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(at.clone().add(V(0, -len * t, 0)).addScaledVector(sway, Math.sin(t * 2.2))); rs.push(0.0016 * (1 - t * 0.5)); }
  tube(bark, pts, rs, 3, () => VINE);
  for (let i = 1; i < 6; i++) if (r() < leafy) {
    const a = r() * 6.28;
    leaf(leaves, pts[i], V(Math.cos(a), -0.3, Math.sin(a)), 0.02 + r() * 0.012, 0.016, leafCol(r, 0.2), 0.4, 0);
  }
}
// A vine climbing a trunk (points along it, its radius at each) with heart-shaped leaves held out from it.
function climber(bark, leaves, r, pts, rs, from, to, turns, every, size) {
  const vp = [], vr = [];
  const ph = r() * 6.28, n = 30;
  for (let i = 0; i <= n; i++) {
    const t = from + (to - from) * (i / n), f = t * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f)), u = f - k;
    const c = pts[k].clone().lerp(pts[k + 1], u), rr = rs[k] + (rs[k + 1] - rs[k]) * u, a = ph + t * turns * 6.28;
    const out = V(Math.cos(a), 0, Math.sin(a));
    vp.push(c.clone().addScaledVector(out, rr * 1.05)); vr.push(0.0022);
    if (i % every === 0) {
      const dir = out.clone().add(V((r() - 0.5) * 0.6, 0.25 + r() * 0.4, (r() - 0.5) * 0.6)).normalize();
      leaf(leaves, vp[i], dir, size * (0.8 + r() * 0.5), size * (0.7 + r() * 0.2), leafCol(r, t), 0.5, (r() - 0.5) * 0.6);
    }
  }
  tube(bark, vp, vr, 3, () => VINE);
}

function kindGiant() {
  const r = seeded(31), bark = new B(), leaves = new B(), col = barkCol(r);
  const top = V(0.01, 0.74, -0.008), pts = trunkPts(V(0, 0, 0), top, V(0.012, 0, 0.006)), rs = pts.map((p) => 0.034 * (1 - p.y * 0.62) + 0.006);
  tube(bark, pts, rs, 10, col);
  // buttress roots: thin fins flaring out at the foot
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + r() * 0.5, o = V(Math.cos(a), 0, Math.sin(a)), s = V(-o.z, 0, o.x).multiplyScalar(0.004);
    const reach = 0.06 + r() * 0.03, high = 0.07 + r() * 0.05;
    const q = [V(0, 0, 0).addScaledVector(o, 0.02), o.clone().multiplyScalar(reach).setY(-0.004), o.clone().multiplyScalar(0.022).setY(high)];
    const n1 = s.clone().normalize(), n2 = n1.clone().negate();
    for (const [p, n] of [[s, n1], [s.clone().negate(), n2]]) {
      const tri = n === n1 ? [0, 1, 2] : [0, 2, 1];
      for (const t of tri) b2v(bark, q[t].clone().add(p), n, col(0, 0, q[t]));
    }
    // (the fin's top edge, rounded off)
    tube(bark, [q[1], q[1].clone().lerp(q[2], 0.5).add(o.clone().multiplyScalar(0.008)), q[2]], [0.004, 0.005, 0.006], 4, (t, a2, p) => col(t, a2, p));
  }
  climber(bark, leaves, r, pts, rs, 0.03, 0.85, 3.2, 2, 0.028);
  // limbs and their leaf clusters
  const crown = V(0.01, 0.84, -0.008);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.28 + r() * 0.6, rise = 0.06 + r() * 0.1, reach = 0.14 + r() * 0.12;
    const from = top.clone().add(V(0, -0.06 + r() * 0.06, 0)), end = from.clone().add(V(Math.cos(a) * reach, rise, Math.sin(a) * reach));
    const lp = trunkPts(from, end, V(0, 0.03, 0), 4);
    tube(bark, lp, lp.map((_, j) => 0.012 * (1 - j / 5) + 0.002), 5, col);
    clump(leaves, r, end, 0.1, 50, 0.1, 1);
    clump(leaves, r, from.clone().lerp(end, 0.55), 0.07, 22, 0.085, 0.8);
    for (let v = 0; v < 2; v++) hangingVine(bark, leaves, r, from.clone().lerp(end, 0.5 + r() * 0.5).add(V(0, -0.02, 0)), 0.18 + r() * 0.3);
  }
  clump(leaves, r, crown.clone().add(V(0, 0.06, 0)), 0.14, 70, 0.1, 1.1);
  return [bark, leaves];
}
// a little triangle corner (for the fins)
function b2v(b, p, n, c) { b.v(p, n, c, [0.5, 0.5]); }

function kindPoles() { // (two trunks, at the earlier model's two feet)
  const r = seeded(57), bark = new B(), leaves = new B(), col = barkCol(r);
  for (const [fx, fz, h, lean] of [[0.0155, 0.1674, 1.0, 0.07], [-0.0143, -0.1534, 0.86, -0.06]]) {
    const foot = V(fx, 0, fz), top = V(fx + 0.015, h * 0.97, fz + lean), pts = trunkPts(foot, top, V(0.01, 0, lean * 0.3), 10);
    const rs = pts.map((p) => 0.017 * (1 - p.y * 0.5) + 0.004);
    tube(bark, pts, rs, 7, col);
    climber(bark, leaves, r, pts, rs, 0.04, 1, 4.5, 1, 0.06);
    climber(bark, leaves, r, pts, rs, 0.25, 0.95, -3.4, 2, 0.045);
    clump(leaves, r, top, 0.05, 24, 0.08, 1);
  }
  return [bark, leaves];
}

function kindVineTree() {
  const r = seeded(83), bark = new B(), leaves = new B(), col = barkCol(r);
  const top = V(-0.01, 0.62, 0.012), pts = trunkPts(V(0, 0, 0), top, V(-0.015, 0, 0.01)), rs = pts.map((p) => 0.012 * (1 - p.y * 0.5) + 0.004);
  tube(bark, pts, rs, 7, col);
  climber(bark, leaves, r, pts, rs, 0.05, 0.6, 2, 3, 0.03);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + r() * 0.8, from = top.clone().add(V(0, -0.1 + r() * 0.1, 0));
    const end = from.clone().add(V(Math.cos(a) * (0.14 + r() * 0.08), 0.2 + r() * 0.14, Math.sin(a) * (0.14 + r() * 0.08)));
    const lp = trunkPts(from, end, V(0, -0.02, 0), 5);
    tube(bark, lp, lp.map((_, j) => 0.007 * (1 - j / 6) + 0.0015), 5, col);
    clump(leaves, r, end, 0.09, 38, 0.08, 1);
    clump(leaves, r, from.clone().lerp(end, 0.5), 0.06, 14, 0.07, 0.8);
    for (let v = 0; v < 3; v++) hangingVine(bark, leaves, r, from.clone().lerp(end, 0.35 + r() * 0.6), 0.25 + r() * 0.4, 0.7);
  }
  return [bark, leaves];
}

function kindPalm() {
  const r = seeded(101), bark = new B(), leaves = new B();
  const top = V(0.05, 0.86, 0.02), pts = trunkPts(V(0.003, 0, -0.0007), top, V(0.04, 0, 0.012), 12), rs = pts.map((p) => 0.03 * (1 - p.y * 0.35) + 0.002);
  const ring = C(0x6e6450), light = C(0x9a8e70);
  tube(bark, pts, rs, 8, (t, a, p) => ring.clone().lerp(light, 0.5 + 0.5 * Math.sin(p.y * 160)).lerp(MOSS, Math.max(0, 0.3 - p.y * 3)));
  for (let i = 0; i < 13; i++) { // fronds: an arching stalk with narrow leaflets down both sides
    const a = (i / 13) * 6.28 + r() * 0.3, el = 0.55 - r() * 0.9, len = 0.32 + r() * 0.1;
    const d = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), fp = [], n = 10;
    for (let j = 0; j <= n; j++) { const t = j / n; fp.push(top.clone().addScaledVector(d, len * t).add(V(0, -len * 0.55 * t * t, 0))); }
    tube(bark, fp, fp.map((_, j) => 0.0035 * (1 - j / (n + 2))), 3, () => VINE);
    for (let j = 1; j < n; j++) {
      const along = fp[j + 1].clone().sub(fp[j]).normalize(), side = new THREE.Vector3().crossVectors(along, UP).normalize(), t = j / n;
      const size = 0.075 * Math.sin(Math.PI * (0.15 + t * 0.8)) + 0.015;
      for (const s of [-1, 1]) leaf(leaves, fp[j], side.clone().multiplyScalar(s).addScaledVector(along, 0.6).add(V(0, -0.25, 0)), size, size * 0.3, leafCol(r, 0.35 + t * 0.4), 0.35, s * 0.5);
    }
  }
  return [bark, leaves];
}

// The undergrowth: a big-leafed plant (elephant ears and wild banana): a rosette of long-stalked broad leaves,
// 1 high, its foot at 0. Two looks: 0 broad and low, 1 taller with long blades.
export function undergrowthGeometry(look) {
  const r = seeded(look ? 211 : 173), stems = new B(), leaves = new B();
  const n = look ? 7 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r() * 0.5, h = look ? 0.45 + r() * 0.45 : 0.3 + r() * 0.35, reach = look ? 0.15 + r() * 0.12 : 0.28 + r() * 0.15;
    const tip = V(Math.cos(a) * reach, h, Math.sin(a) * reach), sp = trunkPts(V(0, 0, 0), tip, V(-Math.cos(a) * 0.04, 0.05, -Math.sin(a) * 0.04), 4);
    tube(stems, sp, sp.map(() => 0.012), 3, () => C(0x4a7a2c));
    const out = V(Math.cos(a), look ? 0.9 : 0.25, Math.sin(a));
    leaf(leaves, tip, out, look ? 0.55 + r() * 0.3 : 0.45 + r() * 0.2, look ? 0.22 : 0.36, leafCol(r, 0.3 + r() * 0.5), look ? 0.7 : 0.55, (r() - 0.5) * 0.5);
  }
  return mergeGeometries([stems.geo(), leaves.geo()].map((g) => g), false);
}

// The four tree kinds: { name, ps: [{ geo, mat }], trunk, feet } (feet: model units, as the posts are placed).
export function jungleKinds() {
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, name: 'jungle-bark' });
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: jungleLeafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75, name: 'jungle-leaf' });
  const kinds = [
    { name: 'jungle-giant', make: kindGiant, trunk: 0.05, feet: [{ x: -0.005886295641650843, z: 0.004683783472790738, r: 0.13844554186473126 }] },
    { name: 'jungle-poles', make: kindPoles, trunk: 0.05, feet: [{ x: 0.015545904890380123, z: 0.1673887927423824, r: 0.02253631387537512 }, { x: -0.014250412442682622, z: -0.15343972419699034, r: 0.01857225704084558 }] },
    { name: 'jungle-vinetree', make: kindVineTree, trunk: 0.021384302702526413, feet: [{ x: -2.9103830456733704e-11, z: 1.3339255626002947e-11, r: 0.014628108629434294 }] },
    { name: 'jungle-palm', make: kindPalm, trunk: 0.039419886824442314, feet: [{ x: 0.003027816129805044, z: -0.0006720929644828619, r: 0.033281718284747124 }] },
  ];
  return kinds.map(({ name, make, trunk, feet }) => {
    const [bark, leaves] = make();
    return { name, trunk, feet, ps: [{ geo: bark.geo(), mat: barkMat }, { geo: leaves.geo(), mat: leafMat }] };
  });
}

// Surface roots: from each tree's foot, a few snaking roots running out over the ground, half sunk in it and
// mossy where they go under. trees: [{ x, z, r (the trunk's radius at its foot), n (how many), len, seed }] in
// game m; floorAt(x, z): the ground's height there. One geometry for them all (drawn only: walked over).
export function surfaceRoots(trees, floorAt) {
  const b = new B();
  for (const t of trees) {
    const r = seeded(t.seed), col = barkCol(r);
    for (let i = 0; i < t.n; i++) {
      const a0 = (i / t.n) * 6.28 + r() * 0.8, len = t.len * (0.6 + r() * 0.6), steps = 9, pts = [], rs = [];
      let a = a0;
      for (let j = 0; j <= steps; j++) {
        const u = j / steps, d = t.r * 0.7 + len * u;
        a += (r() - 0.5) * 0.25;
        const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, rad = t.r * 0.42 * (1 - u * 0.8) + 0.03;
        pts.push(V(x, floorAt(x, z) + rad * (0.55 - u * 0.5) + (u === 0 ? t.r * 0.25 : 0), z)); rs.push(rad);
      }
      tube(b, pts, rs, 6, (u, a2, p) => col(u, a2, V(0, 0.02 + (p.y - floorAt(p.x, p.z)) * 0.002, 0)).lerp(MOSS, 0.25 * u));
    }
  }
  return b.geo();
}
