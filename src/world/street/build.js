// A small geometry builder for the street's code-built pieces (containers, kerbs, props, decals): quads, boxes,
// cylinders and tubes pushed into flat arrays with their normals, uvs, colours and any extra attributes, each through
// a matrix (so a piece is made in its own space and put where it stands), then made into one BufferGeometry. Every
// piece records the vertex range it took (mark/range), so a part can be hidden (a door shot off, a sign fallen) or
// dented later without its own mesh.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

export class Builder {
  // extra: { name: itemSize } attributes besides position, normal, uv, color (rgba)
  constructor(extra = {}) {
    this.P = []; this.N = []; this.U = []; this.C = []; this.I = [];
    this.extra = Object.fromEntries(Object.entries(extra).map(([k, n]) => [k, { n, a: [] }]));
    this.m = new THREE.Matrix4(); // where what's pushed goes (set with at())
    this.col = [1, 1, 1, 1]; // the colour of what's pushed
    this.att = Object.fromEntries(Object.entries(extra).map(([k, n]) => [k, new Array(n).fill(0)])); // and its extra attributes
    this.uvFn = null; // (optional) (p local, n local) -> [u, v]; else each face's own 0..1 (or what's given)
  }
  get count() { return this.P.length / 3; }
  at(m) { this.m.copy(m); _m3.getNormalMatrix(this.m); return this; }
  colour(r, g, b, a = 1) { this.col = [r, g, b, a]; return this; }
  set(name, ...v) { this.att[name] = v; return this; }
  // one vertex (local p, local n, uv)
  vert(p, n, uv) {
    _v.copy(p).applyMatrix4(this.m); this.P.push(_v.x, _v.y, _v.z);
    _n.copy(n).applyMatrix3(_m3).normalize(); this.N.push(_n.x, _n.y, _n.z);
    const t = this.uvFn ? this.uvFn(p, n) : uv; this.U.push(t[0], t[1]);
    this.C.push(...this.col);
    for (const k in this.extra) this.extra[k].a.push(...this.att[k]);
    return this.count - 1;
  }
  // a quad a b c d (counter-clockwise seen from its front), facing n (computed when not given)
  quad(a, b, c, d, n = null, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    if (!n) n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    const i = this.vert(a, n, uvs[0]); this.vert(b, n, uvs[1]); this.vert(c, n, uvs[2]); this.vert(d, n, uvs[3]);
    this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  // a box from (x0 y0 z0) to (x1 y1 z1); skip: faces to leave out ('px' 'nx' 'py' 'ny' 'pz' 'nz'); uv in metres
  // along each face when metric (else 0..1 per face)
  box(x0, y0, z0, x1, y1, z1, { skip = '', metric = true } = {}) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const f = (key, a, b, c, d, n, w, h) => { if (skip.includes(key)) return; this.quad(a, b, c, d, n, metric ? [[0, 0], [w, 0], [w, h], [0, h]] : undefined); };
    const W = x1 - x0, H = y1 - y0, D = z1 - z0;
    f('pz', V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), V(0, 0, 1), W, H);
    f('nz', V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), V(0, 0, -1), W, H);
    f('px', V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), V(1, 0, 0), D, H);
    f('nx', V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), V(-1, 0, 0), D, H);
    f('py', V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), V(0, 1, 0), W, D);
    f('ny', V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), V(0, -1, 0), W, D);
    return this;
  }
  // a cylinder along y, radius r, from y0 to y1, at (x, z), n sides; caps unless open
  cyl(x, z, r, y0, y1, n = 8, { open = false } = {}) {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      const p0 = new THREE.Vector3(x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r), p1 = new THREE.Vector3(x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r);
      const nn = new THREE.Vector3(Math.cos(am), 0, Math.sin(am));
      this.quad(p1, p0, p0.clone().setY(y1), p1.clone().setY(y1), nn, [[i / n, 0], [(i + 1) / n, 0], [(i + 1) / n, 1], [i / n, 1]]);
      if (!open) {
        const c1 = new THREE.Vector3(x, y1, z), c0 = new THREE.Vector3(x, y0, z);
        const t = this.vert(c1, new THREE.Vector3(0, 1, 0), [0.5, 0.5]); this.vert(p1.clone().setY(y1), new THREE.Vector3(0, 1, 0), [0, 0]); this.vert(p0.clone().setY(y1), new THREE.Vector3(0, 1, 0), [1, 0]);
        this.I.push(t, t + 1, t + 2);
        const b = this.vert(c0, new THREE.Vector3(0, -1, 0), [0.5, 0.5]); this.vert(p0, new THREE.Vector3(0, -1, 0), [0, 0]); this.vert(p1, new THREE.Vector3(0, -1, 0), [1, 0]);
        this.I.push(b, b + 1, b + 2);
      }
    }
    return this;
  }
  // a tube through points (local), radius r, n sides (a wire, a pipe, a rail)
  tube(pts, r, n = 4) {
    const ring = [], up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), nrm = new THREE.Vector3(), dir = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      dir.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      side.crossVectors(dir, Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize(); nrm.crossVectors(side, dir).normalize();
      ring.push(Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return new THREE.Vector3().addScaledVector(side, Math.cos(a)).addScaledVector(nrm, Math.sin(a)); }));
    }
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n, a = ring[i][k], b = ring[i][k2], c = ring[i + 1][k2], d = ring[i + 1][k];
      const va = pts[i].clone().addScaledVector(a, r), vb = pts[i].clone().addScaledVector(b, r), vc = pts[i + 1].clone().addScaledVector(c, r), vd = pts[i + 1].clone().addScaledVector(d, r);
      const s = this.count;
      this.vert(va, a, [k / n, i]); this.vert(vb, b, [(k + 1) / n, i]); this.vert(vc, c, [(k + 1) / n, i + 1]); this.vert(vd, d, [k / n, i + 1]);
      this.I.push(s, s + 2, s + 1, s, s + 3, s + 2);
    }
    return this;
  }
  // a flat quad on the ground (y up), centred at (x, z), w along its turn `yaw`, d across, at height y, with uvs (an
  // atlas rect [u0, v0, u1, v1])
  ground(x, z, w, d, yaw, y, rect = [0, 0, 1, 1]) {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2;
    const P = (a, b) => new THREE.Vector3(x + a * c + b * s, y, z - a * s + b * c);
    return this.quad(P(-hw, hd), P(hw, hd), P(hw, -hd), P(-hw, -hd), new THREE.Vector3(0, 1, 0), [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]]]);
  }
  mark() { return { v: this.count, i: this.I.length }; }
  range(m) { return [m.v, this.count]; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 4));
    for (const [k, { n, a }] of Object.entries(this.extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Hide a range of a geometry's vertices (all folded onto its first: nothing drawn, the outline neither), keeping
// where they were to put them back (show). Returns the kept positions.
export function hideRange(g, [a, b]) {
  const P = g.attributes.position, keep = P.array.slice(a * 3, b * 3);
  for (let i = a; i < b; i++) P.setXYZ(i, P.getX(a), P.getY(a), P.getZ(a));
  P.needsUpdate = true;
  return keep;
}
export function showRange(g, [a, b], keep) {
  const P = g.attributes.position; P.array.set(keep, a * 3); P.needsUpdate = true;
}

// Seeded random numbers (the same street for everyone).
export function seeded(s = 1) { let x = s >>> 0 || 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647); }
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function canvasTex(c, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// A box's matrix: at (x, y, z), turned yaw about y.
export function place(x, y, z, yaw = 0, m = new THREE.Matrix4()) { return m.makeRotationY(yaw).setPosition(x, y, z); }
