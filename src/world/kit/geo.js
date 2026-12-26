// The structure kit's geometry (no browser needed: the budget test builds buildings in node).
//  - chamferBox: a box with its edges cut at 45° (r m): big faces stay flat, the narrow cuts catch the light, so
//    edges read as worn and solid instead of paper-sharp. 44 triangles. Flat normals per face (the big faces keep
//    their own normal: what weighted normals give a low-poly mesh).
//  - quad: a flat rectangle, cut into cells of `step` m (so baked light and grime have vertices to live on).
//  - holedRects / slabRects: a wall face or a slab with rectangular holes, as the solid rectangles left.
// Every piece carries a `kbake` attribute (ambient occlusion, light), filled in by bake.js (1, 1 until then).
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// uv(p, n): the texture coordinates of point p on a face of normal n. World-projected by default (2 m a repeat).
export const worldUV = (tile = 2) => (p, n) => {
  const ax = Math.abs(n.x), ay = Math.abs(n.y);
  return ay > 0.5 ? [p.x / tile, p.z / tile] : ax > 0.5 ? [p.z / tile, p.y / tile] : [p.x / tile, p.y / tile];
};

// A geometry from triangles (each three Vector3s, wound outward), with flat normals, uvs and kbake.
function fromTris(tris, uv) {
  const n = tris.length, pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), uvs = new Float32Array(n * 6), bake = new Float32Array(n * 6).fill(1);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  tris.forEach((t, i) => {
    e1.subVectors(t[1], t[0]); e2.subVectors(t[2], t[0]); nn.crossVectors(e1, e2).normalize();
    for (let k = 0; k < 3; k++) {
      const p = t[k], o = i * 9 + k * 3, [u, v] = uv(p, nn);
      pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z; nor[o] = nn.x; nor[o + 1] = nn.y; nor[o + 2] = nn.z;
      uvs[i * 6 + k * 2] = u; uvs[i * 6 + k * 2 + 1] = v;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setAttribute('kbake', new THREE.BufferAttribute(bake, 2));
  return g;
}

// A polygon (points in order, convex) as triangles, wound to face away from c (the solid's middle).
function poly(pts, c, out) {
  const n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0]));
  const mid = pts.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / pts.length);
  if (n.dot(mid.sub(c)) < 0) pts = [...pts].reverse();
  for (let i = 1; i < pts.length - 1; i++) out.push([pts[0], pts[i], pts[i + 1]]);
}

// A box from (x0, y0, z0) to (x1, y1, z1) with every edge chamfered by r (clamped to a third of its thinnest side).
// skip: faces left out ('px' 'nx' 'py' 'ny' 'pz' 'nz': the ones against a wall or the ground, never seen).
export function chamferBox(x0, y0, z0, x1, y1, z1, r = 0.03, uv = worldUV(), skip = '') {
  const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2, c = V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  r = Math.max(0.001, Math.min(r, hx / 1.5, hy / 1.5, hz / 1.5));
  const P = (sx, sy, sz, a) => V(c.x + sx * (a === 'x' ? hx : hx - r), c.y + sy * (a === 'y' ? hy : hy - r), c.z + sz * (a === 'z' ? hz : hz - r));
  const tris = [], S = [-1, 1];
  // the six big faces
  for (const s of S) {
    if (!skip.includes((s > 0 ? 'p' : 'n') + 'x')) poly([P(s, -1, -1, 'x'), P(s, 1, -1, 'x'), P(s, 1, 1, 'x'), P(s, -1, 1, 'x')], c, tris);
    if (!skip.includes((s > 0 ? 'p' : 'n') + 'y')) poly([P(-1, s, -1, 'y'), P(1, s, -1, 'y'), P(1, s, 1, 'y'), P(-1, s, 1, 'y')], c, tris);
    if (!skip.includes((s > 0 ? 'p' : 'n') + 'z')) poly([P(-1, -1, s, 'z'), P(1, -1, s, 'z'), P(1, 1, s, 'z'), P(-1, 1, s, 'z')], c, tris);
  }
  // the twelve edge strips and the eight corner triangles
  for (const a of S) for (const b of S) {
    poly([P(a, b, -1, 'x'), P(a, b, 1, 'x'), P(a, b, 1, 'y'), P(a, b, -1, 'y')], c, tris); // (along z)
    poly([P(-1, a, b, 'y'), P(1, a, b, 'y'), P(1, a, b, 'z'), P(-1, a, b, 'z')], c, tris); // (along x)
    poly([P(a, -1, b, 'x'), P(a, 1, b, 'x'), P(a, 1, b, 'z'), P(a, -1, b, 'z')], c, tris); // (along y)
    for (const d of S) poly([P(a, b, d, 'x'), P(a, b, d, 'y'), P(a, b, d, 'z')], c, tris);
  }
  return fromTris(tris, uv);
}

// A plain box (12 triangles; skip as chamferBox).
export function box(x0, y0, z0, x1, y1, z1, uv = worldUV(), skip = '') {
  const c = V((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), tris = [];
  const f = (k, pts) => { if (!skip.includes(k)) poly(pts, c, tris); };
  f('nx', [V(x0, y0, z0), V(x0, y1, z0), V(x0, y1, z1), V(x0, y0, z1)]); f('px', [V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(x1, y0, z1)]);
  f('ny', [V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)]); f('py', [V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)]);
  f('nz', [V(x0, y0, z0), V(x1, y0, z0), V(x1, y1, z0), V(x0, y1, z0)]); f('pz', [V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)]);
  return fromTris(tris, uv);
}

// A flat rectangle: corner o, sides along a (length la) and b (lb), facing n (a unit axis vector), cut into cells of
// about `step` m.
export function quad(o, a, b, la, lb, n, step = 0.5, uv = worldUV()) {
  const nu = Math.max(1, Math.round(la / step)), nv = Math.max(1, Math.round(lb / step)), tris = [];
  const at = (i, j) => o.clone().addScaledVector(a, (la * i) / nu).addScaledVector(b, (lb * j) / nv);
  const flip = new THREE.Vector3().crossVectors(a, b).dot(n) < 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const p00 = at(i, j), p10 = at(i + 1, j), p11 = at(i + 1, j + 1), p01 = at(i, j + 1);
    if (flip) tris.push([p00, p11, p10], [p00, p01, p11]); else tris.push([p00, p10, p11], [p00, p11, p01]);
  }
  return fromTris(tris, uv);
}
// Axis-aligned shorthands: a rectangle on the plane x = c (u: z, v: y), y = c (u: x, v: z) or z = c (u: x, v: y),
// from (u0, v0) to (u1, v1), facing +1 or -1 along its axis.
export function rectX(c, z0, y0, z1, y1, s, step, uv) { return quad(V(c, y0, z0), V(0, 0, 1), V(0, 1, 0), z1 - z0, y1 - y0, V(s, 0, 0), step, uv); }
export function rectY(c, x0, z0, x1, z1, s, step, uv) { return quad(V(x0, c, z0), V(1, 0, 0), V(0, 0, 1), x1 - x0, z1 - z0, V(0, s, 0), step, uv); }
export function rectZ(c, x0, y0, x1, y1, s, step, uv) { return quad(V(x0, y0, c), V(1, 0, 0), V(0, 1, 0), x1 - x0, y1 - y0, V(0, 0, s), step, uv); }

// A face from u0..u1 along it and y0..y1 up, with rectangular holes [u0, u1, y0, y1]: the solid rectangles left
// (cut into columns at the holes' edges), as [u0, u1, y0, y1].
export function holedRects(u0, u1, y0, y1, holes) {
  const out = [], cuts = [...new Set([u0, u1, ...holes.flatMap((h) => [h[0], h[1]]).filter((u) => u > u0 && u < u1)])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
    const open = holes.filter((h) => h[0] < mid && h[1] > mid).map((h) => [Math.max(y0, h[2]), Math.min(y1, h[3])]).sort((p, q) => p[0] - q[0]);
    let y = y0;
    for (const [v0, v1] of open) { if (v0 > y) out.push([a, b, y, v0]); y = Math.max(y, v1); }
    if (y < y1) out.push([a, b, y, y1]);
  }
  return out;
}
// A slab's area (x0..x1, z0..z1) with rectangular holes [x0, z0, x1, z1], as the rectangles left [x0, z0, x1, z1].
export function slabRects(x0, z0, x1, z1, holes) {
  return holedRects(x0, x1, z0, z1, holes.map((h) => [h[0], h[2], h[1], h[3]])).map(([a, b, c, d]) => [a, c, b, d]);
}

// Triangles in a geometry (indexed or not).
export const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
