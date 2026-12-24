// A grenade against a house's wall blows a hole through it (the houses, the fuel stop's kiosk, the water tower:
// the town's big breakable pieces, world/townBreak.js). Worked out the same way by the game (what you see, and
// where you can go) and by the multiplayer server (server/src/room.js: where you can go), from nothing but where
// it went off and the map's collision, so everyone gets the same hole.
//
//   findWallHole(solids, at, ownerOf) -> { owner, c, n, r, planes } or null
//     ownerOf(faceId) -> the piece (anything, truthy) whose wall that face is, or null
//   solids.punch(planes, pick) cuts the collision; cutMeshes(group, planes) the seen model (the game).
//
// How: rays out from the blast, level and a little up and down; the nearest face of a piece's wall within
// WALL_HOLE.reach is where it goes. Its size falls off with the distance: `most` (m, radius) right against the
// wall, nothing past `reach`, never smaller than `least` (else no hole, only the damage), its middle `up` m over
// the blast. Its shape: a ragged
// ring of `sides` corners (each `rough` more or less out, the same for everyone: from where it went off), as a
// prism straight through the wall, `depth` m either side of the face it met (the house's outer shell and the
// plaster walls of the rooms just inside it; not on through the house). Only walls are cut (not floors or roofs).
import * as THREE from 'three';

export const WALL_HOLE = { reach: 3, most: 1.6, least: 0.5, sides: 11, rough: 0.25, depth: 0.85, up: 0.55 }; // (up: m over where it went off, the rays and the hole's middle: a grenade on the ground blows out the wall from the floor up)

const DIRS = [];
for (let i = 0; i < 24; i++) for (const y of [0, 0.35, -0.3]) { const a = (i / 24) * Math.PI * 2; DIRS.push(new THREE.Vector3(Math.cos(a), y, Math.sin(a)).normalize()); }
const _o = new THREE.Vector3();

// A number in [0, 1) from where it went off and k (the same in the game and on the server).
const rnd = (at, k) => { const s = Math.sin(at[0] * 12.9898 + at[1] * 78.233 + at[2] * 37.719 + k * 4.137) * 43758.5453; return s - Math.floor(s); };

export function findWallHole(solids, at, ownerOf) {
  const A = Array.isArray(at) ? at : [at.x, at.y, at.z], W = WALL_HOLE;
  _o.set(A[0], A[1] + W.up, A[2]);
  let best = null;
  for (const d of DIRS) {
    const t = solids.ray(_o, d, W.reach, 'solid');
    if (!(t < W.reach) || (best && t >= best.t)) continue;
    const id = solids.lastId, owner = ownerOf(id);
    if (!owner || solids.kind[id] !== 0) continue; // (a wall of one of them: not a floor)
    best = { t, owner, n: solids.lastNormal.clone(), p: _o.clone().addScaledVector(d, t) };
  }
  if (!best) return null;
  const r = W.most * (1 - best.t / W.reach);
  if (r < W.least) return null;
  // Straight through the wall: level (a hole in a wall goes across it), facing back towards the blast.
  const n = best.n.setY(0);
  if (n.lengthSq() < 1e-6) return null;
  n.normalize();
  if (n.dot(_o.clone().sub(best.p)) < 0) n.negate();
  const c = best.p, u = new THREE.Vector3(-n.z, 0, n.x), v = new THREE.Vector3(0, 1, 0);
  // The ring's corners round c in the wall's plane, then a plane through each side, facing out.
  const pts = [];
  for (let k = 0; k < W.sides; k++) {
    const a = (k / W.sides) * Math.PI * 2 + rnd(A, 99) * 0.6, q = r * (1 - W.rough / 2 + W.rough * rnd(A, k));
    pts.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  const planes = [];
  for (let k = 0; k < pts.length; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % pts.length];
    let nx = y1 - y0, ny = -(x1 - x0); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; // (out of the ring: it goes round anticlockwise)
    const N = u.clone().multiplyScalar(nx).addScaledVector(v, ny);
    planes.push([N.x, N.y, N.z, N.dot(c) + (x0 * nx + y0 * ny)]);
  }
  planes.push([n.x, n.y, n.z, n.dot(c) + W.depth], [-n.x, -n.y, -n.z, -n.dot(c) + W.depth]);
  return { owner: best.owner, c, n, r, planes };
}

// The part of a polygon (points: [x, y, z]) on the side of plane P where n.p - d >= 0 (sgn 1) or <= 0 (sgn -1).
export function clipSide(poly, P, sgn) {
  const f = (q) => sgn * (P[0] * q[0] + P[1] * q[1] + P[2] * q[2] - P[3]), res = [];
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k], B = poly[(k + 1) % poly.length], fa = f(A), fb = f(B);
    if (fa >= 0) res.push(A);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); res.push(A.map((x, e) => x + (B[e] - x) * t)); }
  }
  return res;
}
// A polygon's parts outside the prism (inside: behind every plane): a list of polygons.
export function outside(poly, planes) {
  const out = [];
  for (const P of planes) {
    const beyond = clipSide(poly, P, 1);
    if (beyond.length >= 3) out.push(beyond);
    poly = clipSide(poly, P, -1);
    if (poly.length < 3) return out;
  }
  return out; // (what's left of poly is inside: gone)
}

// The seen model's meshes (in group: visible, not the solid copy) cut round the prism, walls only; each mesh's
// geometry first copied (several houses may share one) and kept to put back (restoreMeshes).
export function cutMeshes(group, planes) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let cut = 0;
  group.traverse((o) => {
    if (!o.isMesh || !o.visible || o.material?.visible === false || o.name === 'house_solid' || !o.geometry?.attributes.position) return;
    const g = o.geometry, p = g.attributes.position, M = o.matrixWorld;
    if (!g.boundingBox) g.computeBoundingBox();
    const idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
    const groupOf = (t) => { for (const G of g.groups) if (t >= G.start && t < G.start + G.count) return G.materialIndex ?? 0; return 0; };
    const out = []; let any = false;
    for (let t = 0; t < n; t += 3) {
      const i0 = idx ? idx[t] : t, i1 = idx ? idx[t + 1] : t + 1, i2 = idx ? idx[t + 2] : t + 2;
      a.fromBufferAttribute(p, i0).applyMatrix4(M); b.fromBufferAttribute(p, i1).applyMatrix4(M); c.fromBufferAttribute(p, i2).applyMatrix4(M);
      const mi = g.groups.length ? groupOf(t) : 0;
      // (quick: all three corners outside one plane: untouched; a floor or roof: untouched)
      let clear = false;
      for (const P of planes) if (a.x * P[0] + a.y * P[1] + a.z * P[2] > P[3] && b.x * P[0] + b.y * P[1] + b.z * P[2] > P[3] && c.x * P[0] + c.y * P[1] + c.z * P[2] > P[3]) { clear = true; break; }
      if (!clear) { e1.subVectors(b, a); e2.subVectors(c, a); const N = e1.cross(e2); if (Math.abs(N.y) > 0.6 * N.length()) clear = true; }
      if (clear) { out.push([mi, i0, i1, i2, null]); continue; }
      any = true;
      // (clipped in weights over the three corners, so every attribute follows)
      const W = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at = (w) => [0, 1, 2].map((k) => w[0] * a.getComponent(k) + w[1] * b.getComponent(k) + w[2] * c.getComponent(k));
      // planes act on world points: clip the weight polygon with f(w) = n.at(w) - d
      let poly = W; const keep = [];
      for (const P of planes) {
        const f = (w) => { const q = at(w); return q[0] * P[0] + q[1] * P[1] + q[2] * P[2] - P[3]; };
        const side = (pl, sg) => { const res = []; for (let k = 0; k < pl.length; k++) { const A = pl[k], B = pl[(k + 1) % pl.length], fa = sg * f(A), fb = sg * f(B); if (fa >= 0) res.push(A); if ((fa >= 0) !== (fb >= 0)) { const s = fa / (fa - fb); res.push(A.map((x, e2i) => x + (B[e2i] - x) * s)); } } return res; };
        const beyond = side(poly, 1); if (beyond.length >= 3) keep.push(beyond);
        poly = side(poly, -1); if (poly.length < 3) break;
      }
      if (keep.length) out.push([mi, i0, i1, i2, keep]);
    }
    if (!any) return;
    cut++;
    o.userData.wallGeo ??= g; // (the model's own, put back each match)
    const names = Object.keys(g.attributes), cols = Object.fromEntries(names.map((k) => [k, []])), groups = [];
    out.sort((r, q) => r[0] - q[0]);
    let count = 0;
    for (const [mi, i0, i1, i2, polys] of out) {
      const tris = polys ? polys.flatMap((P) => P.slice(1, -1).map((_, k) => [P[0], P[k + 1], P[k + 2]])) : [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
      for (const tri of tris) for (const w of tri) for (const k of names) {
        const A = g.attributes[k];
        for (let e = 0; e < A.itemSize; e++) cols[k].push(w[0] * A.getComponent(i0, e) + w[1] * A.getComponent(i1, e) + w[2] * A.getComponent(i2, e));
      }
      if (!groups.length || groups[groups.length - 1].materialIndex !== mi) groups.push({ start: count, count: 0, materialIndex: mi });
      groups[groups.length - 1].count += tris.length * 3; count += tris.length * 3;
    }
    const G2 = new THREE.BufferGeometry();
    for (const k of names) G2.setAttribute(k, new THREE.BufferAttribute(new Float32Array(cols[k]), g.attributes[k].itemSize, false));
    if (g.groups.length) for (const q of groups) G2.addGroup(q.start, q.count, q.materialIndex);
    G2.computeBoundingBox(); G2.computeBoundingSphere();
    if (g !== o.userData.wallGeo) g.dispose();
    o.geometry = G2;
  });
  return cut;
}
// Every cut mesh in group back as the model made it.
export function restoreMeshes(group) {
  group.traverse((o) => { if (o.userData.wallGeo) { if (o.geometry !== o.userData.wallGeo) o.geometry.dispose(); o.geometry = o.userData.wallGeo; o.userData.wallGeo = null; } });
}
