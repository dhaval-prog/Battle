// Dessert, Phase 5: the landscape. Builds:
//   LANDSCAPING > TREES (T01-T09: palms and broad leafy trees, each with its own trunk, branches or fronds and
//     canopy), VEGETATION (agaves, dry shrubs, bushes, tufts of dry grass), PERIMETER (rocks, dry plants and
//     eroded runnels along the edge);
//   ELECTRICAL_INFRASTRUCTURE > P01-P04 (wooden poles: POLE, CROSSARM, INSULATORS) and WIRES (a group per span);
//   ENVIRONMENTAL_OBJECTS > W01, W02 (low dry-stone walls), C01, C02 (the masterplan's crates and barrel), the
//     small things by the doors (benches, jars, crates, barrels, a bucket) and a scatter of stones.
// Where: masterplan.js (TREES, POLES, WIRES, OBJECTS, their corrections in PLACEMENT_FIXES) and landscapeplan.js.
// Trunks, poles, cross-arms, walls, benches, crates, barrels and jars are solid; leaves, fronds, plants,
// insulators, wires, small stones, rocks on the edge and ground marks are seen only (userData.ghost).
// Every object stands on the ground where it is (terrain.heightAt), its foot sunk a little into it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as P from './masterplan.js';
import { TREE_DESIGN as TD, POLE_DESIGN as PD, VEGETATION, DECOR, PERIMETER, OBJECT_TURN } from './landscapeplan.js';
import { rng, rgb, fin, box, cyl, lathe, blob, Parts, itemParts, tuft, rockGeo, patchGeo, addMark, crate, barrel, jar, pot, WOOD, DARKWOOD } from './public.js';

const V3 = THREE.Vector3;

// ---- Geometry helpers (plan-local frame: x, y on the ground, z up) -------------------------------------------

// A tapering tube along a curve through `pts` ([x, y, z]): radius r(t) (t 0..1 along it), `seg` sides, rings
// every `step` metres; u wraps `uRep` times round, v is metres along. Its frames are carried along the curve,
// so it does not twist.
function tube(pts, r, seg = 8, step = 0.25, uRep = 1, bump = null) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)));
  const L = c.getLength(), n = Math.max(2, Math.ceil(L / step)), pos = [], uv = [], idx = [];
  let N = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = c.getPointAt(t), T = c.getTangentAt(t).normalize();
    if (!N) { N = new V3(0, 0, 1).cross(T); if (N.lengthSq() < 1e-6) N = new V3(1, 0, 0).cross(T); N.normalize(); }
    else N.sub(T.clone().multiplyScalar(N.dot(T))).normalize();
    const B = new V3().crossVectors(T, N), rr = r(t) * (bump ? bump(t * L) : 1);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, d = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      pos.push(p.x + d.x * rr, p.y + d.y * rr, p.z + d.z * rr);
      uv.push((j / seg) * uRep, t * L);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // a cap on the far end (a cut branch, a pole's top)
  const e = pos.length / 3, tip = c.getPointAt(1);
  pos.push(tip.x, tip.y, tip.z); uv.push(0.5, L);
  for (let j = 0; j < seg; j++) idx.push(n * (seg + 1) + j, n * (seg + 1) + j + 1, e);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Triangles from a flat list of points (3 numbers each), normals computed.
function tris(pos) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
// A colour per vertex, from its height in the object (darker low down: shade inside a canopy, dust at a foot).
const shadeBy = (base, z0, z1, lo = 0.6) => (q, i) => { const k = lo + (1 - lo) * Math.min(1, Math.max(0, (q.getZ(i) - z0) / (z1 - z0))); return base.map((c) => c * k); };

// ---- Trees -----------------------------------------------------------------------------------------------------

// A palm: a ringed trunk leaning and curving a little, a skirt of dead fronds, a crown of arching fronds (each a
// midrib with leaflets down both sides, drooping more the older it is), and bunches of dates.
function palmParts(t, p, r) {
  // (t.h is the whole palm, to the tips of its highest fronds: the trunk stops TD.palm.crown below it)
  const D = TD.palm, h = t.h - D.crown, lean = ((D.lean[0] + r() * (D.lean[1] - D.lean[0])) * Math.PI) / 180, la = r() * Math.PI * 2;
  const top = [Math.cos(la) * Math.sin(lean) * h, Math.sin(la) * Math.sin(lean) * h, h * Math.cos(lean)];
  const pts = [0, 0.25, 0.5, 0.75, 1].map((s) => [top[0] * (s ** 1.4), top[1] * (s ** 1.4), -0.3 + (top[2] + 0.3) * s]);
  const rr = (s) => D.trunkR[0] + (D.trunkR[1] - D.trunkR[0]) * s + 0.22 * Math.exp(-s * h / 0.45);
  const ring = (m) => 1 + 0.07 * Math.max(0, Math.sin((m / 0.32) * Math.PI * 2)) ** 3; // (the scars of old leaf bases)
  const trunk = tube(pts, rr, 10, 0.08, 2, ring);
  p.add('TRUNK', 'bark', fin(trunk, (q, i) => { const z = q.getZ(i), band = 0.88 + 0.12 * Math.sin((z / 0.32) * Math.PI * 2); return [0.92 * band, 0.85 * band, 0.75 * band]; }));
  // the crown's heart: the bases of the leaves wrapped round the top of the trunk
  const T = new V3(...top);
  p.add('CROWN', 'bark', fin(lathe([[0, -0.6], [D.trunkR[1] + 0.06, -0.6], [D.trunkR[1] + 0.16, -0.2], [0.2, 0.15], [0.08, 0.35], [0, 0.4]], 10, T.x, T.y, T.z), [0.62, 0.55, 0.4]), { ghost: true });
  const frond = (az, el, L, droop, colour, n0, dead = false) => {
    // the midrib: out and up at `el`, bending down under its own weight
    const dir = new V3(Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)), side = new V3(-Math.sin(az), Math.cos(az), 0);
    const at = (s) => T.clone().addScaledVector(dir, s * L).add(new V3(0, 0, -droop * (s * L) ** 2)).add(new V3(0, 0, 0.25));
    const rib = [], leaf = [];
    for (let k = 0; k < 10; k++) { const s0 = k / 10, s1 = (k + 1) / 10, a = at(s0), b = at(s1), w0 = 0.035 * (1 - s0) + 0.008, w1 = 0.035 * (1 - s1) + 0.008; rib.push(...a.clone().addScaledVector(side, -w0).toArray(), ...b.clone().addScaledVector(side, -w1).toArray(), ...b.clone().addScaledVector(side, w1).toArray(), ...a.clone().addScaledVector(side, -w0).toArray(), ...b.clone().addScaledVector(side, w1).toArray(), ...a.clone().addScaledVector(side, w0).toArray()); }
    const n = Math.round(L / 0.1);
    for (let k = n0; k < n; k++) {
      const s = k / n, a = at(s), fwd = at(Math.min(1, s + 0.02)).sub(a).normalize(), len = (dead ? 0.35 : 0.62) * Math.sin(Math.PI * Math.min(1, s * 1.1)) ** 0.6 + 0.08;
      for (const sd of [-1, 1]) {
        // a leaflet: out to the side and forward, folded down into a V
        const out = side.clone().multiplyScalar(sd).addScaledVector(fwd, 0.55).add(new V3(0, 0, dead ? -0.9 : -0.35 - s * 0.3)).normalize();
        const tip = a.clone().addScaledVector(out, len), w = 0.035, mid = a.clone().addScaledVector(out, len * 0.45).addScaledVector(fwd, w);
        leaf.push(...a.toArray(), ...mid.toArray(), ...tip.toArray(), ...a.toArray(), ...tip.toArray(), ...a.clone().addScaledVector(fwd, 0.06).toArray());
      }
    }
    const g = tris([...rib, ...leaf]);
    p.add(dead ? 'DEAD_FRONDS' : 'FRONDS', 'frond', fin(g, colour, 0.12, r), { ghost: true });
  };
  for (let i = 0; i < D.fronds; i++) {
    const az = (i / D.fronds) * Math.PI * 2 * 2.618 + r() * 0.3, layer = i / D.fronds; // (spiralling round, young ones up)
    const el = ((60 - layer * 75 + (r() - 0.5) * 12) * Math.PI) / 180, L = (D.frondLen[0] + r() * (D.frondLen[1] - D.frondLen[0])) * (h < 9 ? 0.85 : 1);
    const g = 0.75 + r() * 0.25, colour = layer > 0.8 ? [0.56 * g, 0.54 * g, 0.26 * g] : [0.3 * g, 0.42 * g, 0.19 * g];
    frond(az, el, L, 0.06 + layer * 0.1, colour, 2);
  }
  for (let i = 0; i < D.dead; i++) frond(r() * Math.PI * 2, (-70 - r() * 15) * Math.PI / 180, 1.6 + r() * 0.6, 0.0, [0.58, 0.47, 0.3], 3, true);
  for (let i = 0; i < D.dates; i++) {
    const a = r() * Math.PI * 2, c = T.clone().add(new V3(Math.cos(a) * 0.35, Math.sin(a) * 0.35, -0.25));
    for (let k = 0; k < 14; k++) p.add('DATES', 'plain', fin(blob(0.05, 0.05, 0.06, c.x + (r() - 0.5) * 0.22, c.y + (r() - 0.5) * 0.22, c.z - r() * 0.45, 0), r() > 0.5 ? rgb(0xc07a2a) : rgb(0x9a5a22), 0.15, r), { ghost: true });
  }
  // at its foot: a patch of darker sand and a fallen frond
  addMark(p, 'GROUND', patchGeo(1.3, r, [0.72, 0.6, 0.44], 0.32));
  return { trunk: D.trunkR[0] + 0.22 };
}

// A broad leafy desert tree: a short thick trunk forking into limbs and branches that spread out wide, and a
// rounded, somewhat flat-topped canopy of leaf clumps, darker underneath.
function leafyParts(t, p, r) {
  const D = TD.leafy, h = t.h, R = D.trunkR, fork = D.fork[0] + r() * (D.fork[1] - D.fork[0]);
  const cz = h * 0.66, crx = h * 0.5 * D.crown, crz = h * 0.3;
  const trunkTop = [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3, fork];
  p.add('TRUNK', 'bark', fin(tube([[0, 0, -0.3], [0.04, -0.02, fork * 0.4], trunkTop], (s) => R * (1 - 0.25 * s) + 0.18 * Math.exp(-s * fork / 0.3), 10, 0.15, 2), [0.85, 0.78, 0.7]));
  const nL = D.limbs[0] + Math.floor(r() * (D.limbs[1] - D.limbs[0] + 1)), tips = [];
  for (let i = 0; i < nL; i++) {
    const a = (i / nL) * Math.PI * 2 + r() * 0.6, out = crx * (0.55 + r() * 0.2), up = cz + (r() - 0.3) * crz * 0.8;
    const from = [trunkTop[0], trunkTop[1], fork - 0.35 + r() * 0.5]; // (limbs leave the trunk at different heights)
    const end = [trunkTop[0] + Math.cos(a) * out, trunkTop[1] + Math.sin(a) * out, up];
    const mid = [trunkTop[0] + Math.cos(a) * out * 0.5, trunkTop[1] + Math.sin(a) * out * 0.5, fork + (up - fork) * 0.55];
    p.add('BRANCHES', 'bark', fin(tube([from, mid, end], (s) => R * 0.62 * (1 - s * 0.7), 7, 0.2, 1), [0.8, 0.73, 0.65]), { ghost: true });
    tips.push(end);
    for (let k = 0; k < 2; k++) {
      const b = a + (k ? 0.5 : -0.5) + (r() - 0.5) * 0.3, s0 = 0.55 + r() * 0.2;
      const st = [mid[0] + (end[0] - mid[0]) * s0, mid[1] + (end[1] - mid[1]) * s0, mid[2] + (end[2] - mid[2]) * s0];
      const e2 = [st[0] + Math.cos(b) * crx * 0.35, st[1] + Math.sin(b) * crx * 0.35, st[2] + 0.2 + r() * 0.5];
      p.add('BRANCHES', 'bark', fin(tube([st, e2], (s) => R * 0.25 * (1 - s * 0.6), 5, 0.3, 1), [0.78, 0.7, 0.62]), { ghost: true });
      tips.push(e2);
    }
  }
  // the canopy: clumps round the branch tips and over the crown's dome, each a lumpy core of leaves with loose
  // leaves standing out of it
  const clumps = [...tips];
  for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = crx * (0.35 + r() * 0.3); clumps.push([trunkTop[0] + Math.cos(a) * d, trunkTop[1] + Math.sin(a) * d, cz - crz * (0.6 + r() * 0.25)]); } // (a few lower down, so it is not an umbrella)
  for (let i = clumps.length; i < D.clusters; i++) {
    const u = (i + 0.5) / D.clusters, a = i * 2.39996, rad = Math.sqrt(1 - (u * 0.8) ** 2);
    clumps.push([trunkTop[0] + Math.cos(a) * crx * rad * 0.85, trunkTop[1] + Math.sin(a) * crx * rad * 0.85, cz + crz * (u * 0.9 - 0.15)]);
  }
  const tones = [rgb(0x7c8650), rgb(0x8d9058), rgb(0x6c7746), rgb(0x9a9a62)];
  for (const [x, y, z] of clumps) {
    const s = 0.6 + r() * 0.35, ph0 = r() * 10, core = blob(s * 1.05, s * 1.05, s * 0.7, x, y, z, 1), q = core.attributes.position;
    // (a lumpy clump: every corner pushed in or out by where it is, so shared corners stay joined)
    for (let i = 0; i < q.count; i++) { const n = Math.sin(q.getX(i) * 5.1 + ph0) * Math.sin(q.getY(i) * 4.3 + ph0 * 0.7) * Math.sin(q.getZ(i) * 6.7), k = 0.82 + 0.28 * (n * 0.5 + 0.5); q.setXYZ(i, x + (q.getX(i) - x) * k, y + (q.getY(i) - y) * k, z + (q.getZ(i) - z) * k); }
    const base = tones[Math.floor(r() * tones.length)];
    p.add('CANOPY', 'leaf', fin(core, shadeBy(base, z - s * 0.8, z + s * 0.7, 0.5)), { ghost: true });
    // loose leaves lying on its surface (small, the clump's own colour a shade lighter), breaking its outline
    const L = [];
    for (let k = 0; k < 34; k++) {
      const th = r() * Math.PI * 2, ph = Math.acos(1 - r() * 1.7), d = s * (0.98 + r() * 0.12);
      const nx = Math.cos(th) * Math.sin(ph), ny = Math.sin(th) * Math.sin(ph), nz = Math.cos(ph);
      const c = new V3(x + nx * d * 1.05, y + ny * d * 1.05, z + nz * d * 0.7), nrm = new V3(nx, ny, nz * 1.4).normalize();
      const t1 = new V3(0, 0, 1).cross(nrm); if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0); t1.normalize().applyAxisAngle(nrm, r() * 6.28);
      const t2 = new V3().crossVectors(nrm, t1), sz = 0.1 + r() * 0.07, lift = nrm.clone().multiplyScalar(sz * 0.35);
      L.push(...c.clone().addScaledVector(t1, -sz).toArray(), ...c.clone().addScaledVector(t2, sz * 0.45).add(lift).toArray(), ...c.clone().addScaledVector(t1, sz).toArray());
      L.push(...c.clone().addScaledVector(t1, -sz).toArray(), ...c.clone().addScaledVector(t1, sz).toArray(), ...c.clone().addScaledVector(t2, -sz * 0.45).add(lift).toArray());
    }
    p.add('CANOPY', 'leaf', fin(tris(L), base.map((v) => v * 1.12), 0.12, r), { ghost: true });
  }
  // under it: the shade's litter (a darker patch), a few dry tufts
  addMark(p, 'GROUND', patchGeo(crx * 0.9, r, [0.7, 0.58, 0.42], 0.3));
  for (let k = 0; k < 2; k++) { const a = r() * 6.28; tuft(p, Math.cos(a) * (1 + r()), Math.sin(a) * (1 + r()), r); }
  return { trunk: R + 0.18 };
}

// ---- Plants ----------------------------------------------------------------------------------------------------

// An agave: a rosette of thick, channelled, spine-tipped leaves, the inner ones upright, the outer ones spread,
// a few dead ones lying flat round it.
function agave(p, r, size = 0.55, x = 0, y = 0) {
  const n = 16 + Math.floor(r() * 7), pos = [], dead = [];
  for (let i = 0; i < n; i++) {
    const inner = i / n, a = i * 2.39996 + r() * 0.2, el = ((20 + inner * 60 + (r() - 0.5) * 10) * Math.PI) / 180, L = size * (1.1 - inner * 0.35) * (0.85 + r() * 0.3), w = 0.06 + size * 0.07;
    const d = [Math.cos(a) * Math.cos(el), Math.sin(a) * Math.cos(el), Math.sin(el)], s = [-Math.sin(a), Math.cos(a), 0];
    // the blade: a ridge down the middle (its channel) and two edges, curling out at the tip
    const at = (t) => [x + d[0] * L * t, y + d[1] * L * t, 0.03 + d[2] * L * t - 0.12 * L * t * t * (1 - inner)];
    const rows = [0, 0.35, 0.7, 1].map((t) => { const c = at(t), hw = w * (1 - t) ** 0.8; return [[c[0] - s[0] * hw, c[1] - s[1] * hw, c[2] + 0.015 * (1 - t)], [c[0], c[1], c[2] - 0.02 * (1 - t)], [c[0] + s[0] * hw, c[1] + s[1] * hw, c[2] + 0.015 * (1 - t)]]; });
    for (let k = 0; k < 3; k++) for (let m = 0; m < 2; m++) { const A = rows[k][m], B = rows[k][m + 1], C = rows[k + 1][m + 1], Dd = rows[k + 1][m]; pos.push(...A, ...B, ...C, ...A, ...C, ...Dd); }
  }
  p.add('PLANT', 'leaf', fin(tris(pos), (q, i) => { const z = q.getZ(i) / (size * 0.9); return [0.5 + z * 0.1, 0.6 + z * 0.08, 0.5 + z * 0.06]; }), { ghost: true });
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28, L = size * 0.8, w = 0.05, c = [Math.cos(a), Math.sin(a)], s = [-c[1], c[0]];
    dead.push(x + s[0] * w, y + s[1] * w, 0.02, x + c[0] * L, y + c[1] * L, 0.01, x - s[0] * w, y - s[1] * w, 0.02);
  }
  p.add('PLANT', 'leaf', fin(tris(dead), rgb(0x9c845a), 0.15, r), { ghost: true });
}
// A rounded desert bush: a few dense grey-green clumps on short woody stems.
function bush(p, r, size = 0.5, x = 0, y = 0) {
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r(), d = i ? size * 0.45 : 0, s = size * (i ? 0.5 + r() * 0.2 : 0.65), cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d, cz = s * 0.75 + (i ? 0 : 0.1);
    p.add('PLANT', 'wood', fin(cyl(0.025, 0.012, cz, 4, cx * 0.6 + x * 0.4, cy * 0.6 + y * 0.4, 0), DARKWOOD), { ghost: true });
    const g = blob(s, s, s * 0.75, cx, cy, cz, 1), q = g.attributes.position;
    for (let k = 0; k < q.count; k++) { const j = 0.85 + 0.25 * (Math.sin(q.getX(k) * 9.1 + q.getY(k) * 6.7 + q.getZ(k) * 11.3) * 0.5 + 0.5); q.setXYZ(k, cx + (q.getX(k) - cx) * j, cy + (q.getY(k) - cy) * j, cz + (q.getZ(k) - cz) * j); }
    p.add('PLANT', 'leaf', fin(g, shadeBy(r() > 0.5 ? rgb(0x7c8455) : rgb(0x8d8a5c), cz - s, cz + s, 0.6)), { ghost: true });
  }
}
function vegetationParts(o, p, r) {
  switch (o.kind) {
    case 'agave': agave(p, r, 0.5 + r() * 0.15); return;
    case 'bush': bush(p, r, 0.45 + r() * 0.15); return;
    case 'shrub': itemParts({ kind: 'shrub', r: 0.45 + r() * 0.15 }, p, r); return;
    case 'tufts': { const pts = Array.from({ length: 4 + Math.floor(r() * 3) }, () => { const a = r() * 6.28, d = r() * 0.6; return [Math.cos(a) * d, Math.sin(a) * d]; }); itemParts({ kind: 'tufts', pts }, p, r); return; }
    default: throw new Error(`unknown plant ${o.kind}`);
  }
}

// ---- Things by the doors, walls, stones ---------------------------------------------------------------------

// A low dry-stone wall: courses of rough blocks, each a little different, on a packed core, with flat cap stones.
function wallParts(o, p, r) {
  const w = o.w, d = o.d, h = o.h, courses = Math.max(3, Math.round(h / 0.19)), ch = h / courses;
  p.add('WALL', 'mortar', fin(box(-w / 2 + 0.04, w / 2 - 0.04, -d / 2 + 0.05, d / 2 - 0.05, -0.2, h - 0.02), [0.62, 0.55, 0.46]));
  for (let c = 0; c < courses; c++) {
    let x = -w / 2 + (c % 2 ? -0.12 : 0) + 0.0;
    while (x < w / 2 - 0.05) {
      const L = Math.min(0.28 + r() * 0.24, w / 2 - x), x0 = Math.max(x, -w / 2), cap = c === courses - 1;
      if (L > 0.06) for (const sy of cap ? [0] : [-1, 1]) {
        const g = box(x0 + 0.01, x0 + L - 0.01, cap ? -d / 2 - 0.02 : sy < 0 ? -d / 2 : 0.01, cap ? d / 2 + 0.02 : sy < 0 ? -0.01 : d / 2, c * ch - (c ? 0 : 0.2), (c + 1) * ch - 0.01 + (cap ? 0.03 : 0)).toNonIndexed(), q = g.attributes.position;
        for (let i = 0; i < q.count; i++) { const k = Math.sin(q.getX(i) * 31.7 + q.getY(i) * 17.3 + q.getZ(i) * 23.9) * 0.012; q.setXYZ(i, q.getX(i) + k, q.getY(i) + k * 1.4, q.getZ(i) + k); }
        const v = 0.82 + r() * 0.2;
        p.add('WALL', 'stone', fin(g, [v, v * 0.93, v * 0.82]));
      }
      x = x0 + L;
    }
  }
}
function decorParts(o, p, r) {
  switch (o.kind) {
    case 'bench': itemParts({ kind: 'bench', w: 1.4 }, p, r); return;
    case 'jars': jar(p, -0.2, 0, r); jar(p, 0.28, 0.05, r); pot(p, 0.05, -0.3, 0, 0.3, 0.13, Math.floor(r() * 3), 'JARS'); return;
    case 'crates': crate(p, -0.28, 0, 0, 4, r); crate(p, 0.27, 0.02, 0, -6, r); crate(p, 0, 0, 0.34, 12, r); return;
    case 'barrels': barrel(p, -0.18, 0, r); barrel(p, 0.42, 0.05, r); return;
    case 'bucket': itemParts({ kind: 'bucket' }, p, r); jar(p, 0.4, 0.02, r); return;
    case 'stones': itemParts({ kind: 'stones', n: 16, r: 0.7 }, p, r); return;
    default: throw new Error(`unknown object ${o.kind}`);
  }
}

// ---- The edge ----------------------------------------------------------------------------------------------------

function perimeterParts(o, p, r) {
  if (o.kind === 'rocks') {
    const n = 2 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = i ? 0.25 + r() * 0.45 : 0, s = (i ? 0.1 + r() * 0.16 : 0.22 + r() * 0.16);
      const g = rockGeo(s, r).rotateZ(r() * 6.28).translate(Math.cos(a) * d, Math.sin(a) * d, -s * 0.25);
      p.add('ROCKS', 'stone', fin(g, [0.9, 0.82, 0.7], 0.15, r), { ghost: true });
    }
    if (r() > 0.4) tuft(p, (r() - 0.5) * 0.8, (r() - 0.5) * 0.8, r);
  } else if (o.kind === 'edgeplants') {
    for (let k = 0; k < 2; k++) tuft(p, (r() - 0.5) * 0.7, (r() - 0.5) * 0.7, r);
    if (r() > 0.5) itemParts({ kind: 'shrub', r: 0.3 + r() * 0.12 }, p, r); else agave(p, r, 0.32 + r() * 0.1, 0.2, 0.1);
  } else if (o.kind === 'erosion') {
    // runnels: a few dark fading streaks fanning out to the edge (x is out over the edge), grit in them
    const pos = [], col = [];
    for (let k = 0; k < 3; k++) {
      const y0 = (k - 1) * 0.35 + (r() - 0.5) * 0.15, fan = (r() - 0.5) * 0.25, L = 1.0 + r() * 0.8, n = 8;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, w0 = 0.04 + 0.1 * t0, w1 = 0.04 + 0.1 * t1;
        const a = [t0 * L - 0.6, y0 + fan * t0], b = [t1 * L - 0.6, y0 + fan * t1], al0 = 0.4 * Math.sin(Math.PI * t0) + 0.05, al1 = 0.4 * Math.sin(Math.PI * t1) + 0.05;
        const q = [[a[0], a[1] - w0, al0 * 0], [b[0], b[1] - w1, 0], [b[0], b[1] + w1, 0], [a[0], a[1] + w0, 0], [a[0], a[1], al0], [b[0], b[1], al1]];
        // two strips, each fading from the middle line out to its edge
        for (const [A, B, C, Dd] of [[q[0], q[1], q[5], q[4]], [q[4], q[5], q[2], q[3]]]) for (const v of [A, C, B, A, Dd, C]) { pos.push(v[0], v[1], 0.015); col.push(0.62, 0.5, 0.36, v === q[4] || v === q[5] ? v[2] : 0); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const nrm = new Float32Array(pos.length); for (let i = 2; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    addMark(p, 'GROUND', g);
    for (let i = 0; i < 7; i++) { const s = 0.03 + r() * 0.04; p.add('ROCKS', 'stone', fin(new THREE.DodecahedronGeometry(1, 0).scale(s * 1.3, s, s * 0.6).translate(r() * 1.2 - 0.3, (r() - 0.5) * 0.9, s * 0.2), [0.88, 0.8, 0.68], 0.2, r), { ghost: true }); }
  } else throw new Error(`unknown edge detail ${o.kind}`);
}

// ---- Poles and wires ----------------------------------------------------------------------------------------------

// A wooden pole, sunk PD.sunk into the ground, the cross-arm square to its wires, with two braces and three
// insulators. Returns the insulators' tops (plan-local) for the wires.
function poleParts(o, p, r) {
  const h = o.h, z = h - PD.armDrop, A = PD.arm / 2;
  p.add('POLE', 'pole', fin(tube([[0, 0, -PD.sunk], [0, 0, h * 0.5], [0.02, 0.01, h]], (s) => PD.r[0] + (PD.r[1] - PD.r[0]) * s, 10, 0.5, 1), [0.95, 0.92, 0.88]));
  p.add('POLE', 'plain', fin(cyl(PD.r[1] + 0.015, PD.r[1] + 0.015, 0.05, 10, 0.02, 0.01, h - 0.03), rgb(0x4a4642)), { ghost: true }); // (a cap against the rain)
  p.add('CROSSARM', 'pole', fin(box(-A, A, -0.05, 0.05, z - 0.06, z + 0.06).translate(0, -PD.r[1] - 0.05, 0), [0.85, 0.82, 0.78]));
  for (const s of [-1, 1]) {
    const g = box(-0.02, 0.02, -0.02, 0.02, 0, 0.75).rotateY(s * 0.75).translate(s * 0.25, -PD.r[1] - 0.05, z - 0.62);
    p.add('CROSSARM', 'pole', fin(g, [0.75, 0.72, 0.68]), { ghost: true });
  }
  p.add('CROSSARM', 'plain', fin(cyl(0.025, 0.025, 0.04, 6, 0, -PD.r[1] - 0.11, z - 0.02).rotateX(0), rgb(0x55504a)), { ghost: true });
  const tops = [];
  for (const x of PD.insulators) {
    const y = -PD.r[1] - 0.05, zz = z + 0.06;
    p.add('INSULATORS', 'plain', fin(cyl(0.012, 0.012, 0.05, 6, x, y, zz), rgb(0x5a5550)), { ghost: true });
    p.add('INSULATORS', 'ceramic', fin(lathe([[0.02, 0], [0.06, 0.02], [0.055, 0.04], [0.025, 0.05], [0.05, 0.07], [0.045, 0.09], [0.02, 0.1], [0.025, 0.13], [0, 0.14]], 10, x, y, zz + 0.04), rgb(0xd9ddd2)), { ghost: true });
    tops.push([x, y, zz + 0.16]);
  }
  return tops;
}

// ---- Building it all ---------------------------------------------------------------------------------------------

// Builds the landscape into root's LANDSCAPING, ELECTRICAL_INFRASTRUCTURE and ENVIRONMENTAL_OBJECTS groups.
// terrain: buildTerrain()'s result. Returns { groups: { id: group }, rebuild(id), blocks(x, y, pad) (plan
// metres: on a trunk, pole, wall or solid object, grown by pad), wires: { 'P01-P02': [[x, y, z]...] } }.
export function buildLandscape(root, terrain, { scaleName = P.SITE.use } = {}) {
  const groups = {}, defs = {}, H = (x, y) => terrain.heightAt(x, y);
  const holder = (name, parent) => { const g = new THREE.Group(); g.name = name; root.getObjectByName(parent).add(g); return g; };
  const trees = holder('TREES', 'LANDSCAPING'), veg = holder('VEGETATION', 'LANDSCAPING'), edge = holder('PERIMETER', 'LANDSCAPING');
  const elec = root.getObjectByName('ELECTRICAL_INFRASTRUCTURE'), objs = root.getObjectByName('ENVIRONMENTAL_OBJECTS');
  const wiresGroup = holder('WIRES', 'ELECTRICAL_INFRASTRUCTURE');
  const frame = (id, parent, [x, y], rot, data) => {
    const g = new THREE.Group(); g.name = id; g.position.set(x, H(x, y), -y); g.rotation.y = (rot * Math.PI) / 180;
    g.userData = { id, ...data }; parent.add(g); groups[id] = g; return g;
  };
  // the poles' cross-arms face along their wires
  const span = (id) => { const w = P.WIRES.find((q) => q.includes(id)), other = P.POLES.find((q) => q.id === w.find((k) => k !== id)); const a = P.placed(P.POLES.find((q) => q.id === id), scaleName), b = P.placed(other, scaleName); return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; };
  for (const t of P.TREES) defs[t.id] = { parent: trees, at: P.placed(t, scaleName), rot: 0, data: { kind: t.kind, h: t.h, tree: true }, build: (p, r) => (t.kind === 'palm' ? palmParts(t, p, r) : leafyParts(t, p, r)), solid: t.kind === 'palm' ? 0.42 : 0.45 };
  for (const o of P.POLES) defs[o.id] = { parent: elec, at: P.placed(o, scaleName), rot: span(o.id) + 90, data: { kind: 'pole', h: o.h, pole: true }, build: (p, r) => poleParts(o, p, r), solid: PD.r[0] };
  for (const o of P.OBJECTS.filter((q) => q.kind === 'low wall')) defs[o.id] = { parent: objs, at: P.placed(o, scaleName), rot: P.placedRot(o, scaleName), data: { kind: o.kind, w: o.w, d: o.d, h: o.h }, build: (p, r) => wallParts(o, p, r), wall: o };
  for (const o of P.OBJECTS.filter((q) => q.kind === 'crates' || q.kind === 'barrel')) defs[o.id] = { parent: objs, at: P.placed(o, scaleName), rot: OBJECT_TURN[o.id] ?? 0, data: { kind: o.kind }, build: (p, r) => decorParts({ kind: o.kind === 'barrel' ? 'barrels' : 'crates' }, p, r), solid: 0.6 };
  for (const o of DECOR) defs[o.id] = { parent: objs, at: o.at, rot: o.rot ?? 0, data: { kind: o.kind, px: o.px }, build: (p, r) => decorParts(o, p, r), solid: o.kind === 'stones' ? 0 : o.kind === 'bench' ? 0.75 : 0.6 };
  for (const o of VEGETATION) defs[o.id] = { parent: veg, at: o.at, rot: (rng(o.id)() * 360) | 0, data: { kind: o.kind, px: o.px, plant: true }, build: (p, r) => vegetationParts(o, p, r), solid: 0 };
  for (const o of PERIMETER) defs[o.id] = { parent: edge, at: o.at, rot: o.rot, data: { kind: o.kind, edge: true }, build: (p, r) => perimeterParts(o, p, r), solid: 0 };

  const tops = {};
  const build = (id) => {
    const d = defs[id];
    if (groups[id]) { d.parent.remove(groups[id]); groups[id].traverse((m) => m.geometry?.dispose()); }
    const g = frame(id, d.parent, d.at, d.rot, d.data), p = new Parts(id), r = rng(id);
    const res = d.build(p, r);
    p.into(g);
    if (d.data.pole) tops[id] = res;
    return g;
  };
  for (const id of Object.keys(defs)) build(id);

  // the wires: three per span, insulator to insulator, hanging in a catenary-like sag (seen only)
  const wires = {};
  const buildWires = () => {
    for (const c of [...wiresGroup.children]) { wiresGroup.remove(c); c.traverse((m) => m.geometry?.dispose()); }
    root.updateMatrixWorld(true);
    for (const [a, b] of P.WIRES) {
      const id = `WIRE_${a}_${b}`, g = new THREE.Group(); g.name = id; g.userData = { id, from: a, to: b, wire: true }; wiresGroup.add(g); groups[id] = g;
      const p = new Parts(id), runs = [];
      const world = (pid, k) => { const v = new V3(tops[pid][k][0], tops[pid][k][2], -tops[pid][k][1]).applyMatrix4(groups[pid].matrixWorld); return [v.x, -v.z, v.y]; };
      // (the arms face opposite ways at the two ends: each wire goes to the insulator on its own side)
      const n = PD.insulators.length, A0 = world(a, 0), B0 = world(b, 0), Bn = world(b, n - 1);
      const flip = Math.hypot(A0[0] - B0[0], A0[1] - B0[1]) > Math.hypot(A0[0] - Bn[0], A0[1] - Bn[1]);
      for (let k = 0; k < n; k++) {
        const A = world(a, k);
        const B = world(b, flip ? n - 1 - k : k), L = Math.hypot(B[0] - A[0], B[1] - A[1]), pts = [];
        for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t - 4 * PD.sag * L * t * (1 - t)]); }
        runs.push(pts);
        p.add('WIRES', 'wire', fin(tube(pts, () => 0.011, 4, L / 24, 1)), { ghost: true });
      }
      wires[`${a}-${b}`] = runs;
      p.into(g);
    }
  };
  buildWires();

  // Phase 7: the plants and the edge details (all seen only, ~110 small meshes) are drawn as one mesh per
  // material and holder: VEGETATION > VEGETATION_BATCH, PERIMETER > PERIMETER_BATCH (a draw call each instead of
  // one per piece; the triangles are the same, where they were). Each item keeps its own group, with its place,
  // turn and data, and the batch records which triangles are whose (userData.ranges: { id: [first, count] }, in
  // the batch's index, or vertices when it has none; itemAt(mesh, faceIndex) reads it), so an item is still
  // picked, moved and rebuilt on its own: rebuild(id) rebuilds its holder's batch.
  const batched = [veg, edge];
  const holderOf = (id) => batched.find((h) => defs[id]?.parent === h);
  const batch = (holder) => {
    const old = holder.getObjectByName(`${holder.name}_BATCH`);
    if (old) { holder.remove(old); old.traverse((m) => m.geometry?.dispose()); }
    holder.updateMatrixWorld(true);
    const inv = holder.matrixWorld.clone().invert(), by = new Map();
    for (const item of holder.children) {
      const meshes = [];
      item.traverse((m) => { if (m.isMesh && m.userData.ghost) meshes.push(m); });
      for (const m of meshes) {
        const k = `${m.material.uuid}|${!!m.geometry.index}|${m.castShadow}|${m.renderOrder}`;
        if (!by.has(k)) by.set(k, { material: m.material, cast: m.castShadow, order: m.renderOrder, mat: m.name.split('_').slice(2).join('_'), parts: [] });
        by.get(k).parts.push({ id: item.name, g: m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)) });
        m.parent.remove(m); m.geometry.dispose();
      }
      for (const c of [...item.children]) if (!c.isMesh && !c.children.length) item.remove(c); // (empty component groups)
      item.userData.batched = `${holder.name}_BATCH`;
    }
    const bg = new THREE.Group(); bg.name = `${holder.name}_BATCH`; bg.userData.batch = true;
    for (const { material, cast, order, mat, parts } of by.values()) {
      // every part with the same attributes (a missing one filled with zeros), so they merge
      const names = new Map();
      for (const { g } of parts) for (const [n, a] of Object.entries(g.attributes)) names.set(n, a.itemSize);
      for (const { g } of parts) for (const [n, size] of names) if (!g.attributes[n]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * size), size));
      const ranges = {};
      let at = 0;
      for (const { id, g } of parts) { const n = g.index ? g.index.count : g.attributes.position.count; const r = (ranges[id] ??= [at, 0]); r[1] = at + n - r[0]; at += n; }
      const m = new THREE.Mesh(mergeGeometries(parts.map((q) => q.g)), material);
      for (const { g } of parts) g.dispose();
      m.name = `${holder.name}_BATCH_${mat}`;
      m.castShadow = cast; m.receiveShadow = true; m.renderOrder = order;
      m.userData = { ghost: true, ranges };
      bg.add(m);
    }
    holder.add(bg);
  };
  const ownBatch = (h) => { for (const id of Object.keys(defs)) if (defs[id].parent === h) build(id); batch(h); };
  for (const h of batched) batch(h);

  // where solid things stand (plan metres): a circle round each trunk, pole and object, a box along each wall
  const solids = () => Object.entries(defs).filter(([, d]) => d.solid || d.wall).map(([id, d]) => ({ id, at: d.at, r: d.solid ?? 0, wall: d.wall, rot: (d.rot * Math.PI) / 180 }));
  let S = solids();
  return {
    groups,
    wires,
    rebuild: (id) => {
      if (id.startsWith('WIRE_')) return buildWires();
      const h = holderOf(id);
      if (h) { ownBatch(h); return groups[id]; }
      const g = build(id); if (defs[id].data.pole) buildWires(); S = solids(); return g;
    },
    // the item a batch's triangle belongs to (a raycast's mesh and faceIndex), or null
    itemAt: (mesh, faceIndex) => {
      const r = mesh?.userData.ranges; if (!r) return null;
      const i = faceIndex * 3;
      return Object.entries(r).find(([, [a, n]]) => i >= a && i < a + n)?.[0] ?? null;
    },
    blocks: (x, y, pad = 0) => S.some((s) => {
      if (!s.wall) return Math.hypot(x - s.at[0], y - s.at[1]) < s.r + pad;
      const dx = x - s.at[0], dy = y - s.at[1], u = dx * Math.cos(s.rot) + dy * Math.sin(s.rot), v = -dx * Math.sin(s.rot) + dy * Math.cos(s.rot);
      return Math.abs(u) < s.wall.w / 2 + pad && Math.abs(v) < s.wall.d / 2 + pad;
    }),
  };
}
