// The geometry kit: builds a district's buildings and props out of solid pieces (boxes, any eight-cornered
// block, prisms, walls with door and window openings), all merged into one mesh per material. UVs are in
// metres of the piece's own space (divided by the material's tile), so textures keep their real size on
// every face; normals are per face (crisp edges, as a modular building kit has).
// Glass panes are kept one by one (each breaks on its own when shot; see index.js).
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
const _c = new THREE.Color();

export class Kit {
  constructor(materials) {
    this.mats = materials; // from texgen.makeMaterials
    this.parts = new Map(); // material key -> { pos, nor, uv, col }
    this.m = new THREE.Matrix4(); // the piece's space -> world
    this.nm = new THREE.Matrix3();
    this.panes = []; // [[a, b, c, d] world corners]
    this.lights = []; // world positions of lamps (for the night-free game: only for glow sprites, unused)
    this.stack = [];
    this.uvRot = false;
  }
  // The space pieces are given in: a building's own (x across, y up, z front to back; its front faces +z).
  frame(x, y, z, yaw = 0) { this.m.makeRotationY(yaw).setPosition(x, y, z); this.nm.getNormalMatrix(this.m); return this; }
  push(x = 0, y = 0, z = 0, yaw = 0) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)); this.nm.getNormalMatrix(this.m); return this; }
  pop() { this.m.copy(this.stack.pop()); this.nm.getNormalMatrix(this.m); return this; }

  _part(key) {
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, p = { pos: [], nor: [], uv: [], col: [] });
    return p;
  }
  // A flat face (corners in order round it, 3 or 4, in the piece's space), one colour.
  face(pts, key, color = 0xffffff, uvAxes = null) {
    const p = this._part(key), tile = this.mats[key]?.tile ?? 1;
    _c.set(color);
    // Face normal (local) for the UV axes, then world.
    _e1.subVectors(pts[1], pts[0]); _e2.subVectors(pts[2], pts[0]);
    const ln = new THREE.Vector3().crossVectors(_e1, _e2);
    if (ln.lengthSq() < 1e-12 && pts[3]) { _e1.subVectors(pts[2], pts[0]); _e2.subVectors(pts[3], pts[0]); ln.crossVectors(_e1, _e2); }
    if (ln.lengthSq() < 1e-12) return;
    ln.normalize();
    _n.copy(ln).applyMatrix3(this.nm).normalize();
    const ax = Math.abs(ln.x), ay = Math.abs(ln.y), az = Math.abs(ln.z);
    const uvOf = (q) => {
      if (uvAxes) return uvAxes(q);
      if (ay >= ax && ay >= az) return [q.x / tile, q.z / tile];
      if (ax >= az) return [q.z * Math.sign(ln.x) * -1 / tile, q.y / tile];
      return [q.x * Math.sign(ln.z) / tile, q.y / tile];
    };
    const tri = (a, b, c) => {
      for (const q of [a, b, c]) {
        _v.copy(q).applyMatrix4(this.m);
        p.pos.push(_v.x, _v.y, _v.z);
        p.nor.push(_n.x, _n.y, _n.z);
        const [u, w] = uvOf(q);
        p.uv.push(u, w);
        p.col.push(_c.r, _c.g, _c.b);
      }
    };
    tri(pts[0], pts[1], pts[2]);
    if (pts[3]) tri(pts[0], pts[2], pts[3]);
  }
  // A block from eight corners: c[0..3] the bottom (x0z0, x1z0, x1z1, x0z1), c[4..7] the top, same order.
  // skip: faces left out ('-y', '+y', '-x', '+x', '-z', '+z').
  hexa(c, key, color = 0xffffff, skip = '') {
    const F = [
      ['-y', [0, 1, 2, 3]], ['+y', [4, 7, 6, 5]], ['-z', [0, 4, 5, 1]], ['+z', [3, 2, 6, 7]], ['-x', [0, 3, 7, 4]], ['+x', [1, 5, 6, 2]],
    ];
    for (const [name, idx] of F) if (!skip.includes(name)) this.face(idx.map((i) => c[i]), key, color);
  }
  box(x0, y0, z0, x1, y1, z1, key, color = 0xffffff, skip = '') {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.hexa([V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)], key, color, skip);
  }
  // A box by its middle and size.
  cube(x, y, z, sx, sy, sz, key, color, skip) { this.box(x - sx / 2, y, z - sz / 2, x + sx / 2, y + sy, z + sz / 2, key, color, skip); }
  // An upright prism (n sides) or a lying one along x or z (axis).
  cyl(x, y, z, r, h, key, color = 0xffffff, { n = 8, axis = 'y', r2 = r, caps = true } = {}) {
    const V = (a, b, c) => axis === 'y' ? new THREE.Vector3(x + a, y + b, z + c) : axis === 'x' ? new THREE.Vector3(x + b, y + c, z + a) : new THREE.Vector3(x + a, y + c, z + b);
    const ring = (rr, hh) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return V(Math.cos(t) * rr, hh, Math.sin(t) * rr); });
    const lo = ring(r, 0), hi = ring(r2, h), F = (pts) => this.face(axis === 'z' ? pts.reverse() : pts, key, color); // (z: axes swapped, so the winding too)
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; F([lo[i], hi[i], hi[j], lo[j]]); }
    if (caps) {
      for (let i = 1; i < n - 1; i++) { F([lo[0], lo[i], lo[i + 1]]); F([hi[0], hi[i + 1], hi[i]]); }
    }
  }
  // A wall along x (from x0 to x1) at depth z (thickness t, centred), y0..y1, with openings
  // [{ a, b, y0, y1, glass?, frame? }] (a..b along x). Each opening gets a frame and, if asked, a pane.
  wallX(x0, x1, z, y0, y1, t, key, color, openings = [], { frame = 0xffffff, frameKey = 'paint', inside = null, insideKey = null } = {}) {
    this._wall('x', x0, x1, z, y0, y1, t, key, color, openings, frame, frameKey, inside, insideKey);
  }
  // A wall along z at x.
  wallZ(z0, z1, x, y0, y1, t, key, color, openings = [], { frame = 0xffffff, frameKey = 'paint', inside = null, insideKey = null } = {}) {
    this._wall('z', z0, z1, x, y0, y1, t, key, color, openings, frame, frameKey, inside, insideKey);
  }
  _wall(axis, a0, a1, d, y0, y1, t, key, color, openings, frame, frameKey, inside, insideKey) {
    const B = (s0, s1, yy0, yy1, k = key, c = color, dd0 = d - t / 2, dd1 = d + t / 2) => {
      if (s1 - s0 < 1e-3 || yy1 - yy0 < 1e-3) return;
      if (axis === 'x') this.box(s0, yy0, dd0, s1, yy1, dd1, k, c);
      else this.box(dd0, yy0, s0, dd1, yy1, s1, k, c);
    };
    const ops = [...openings].sort((p, q) => p.a - q.a);
    let s = a0;
    for (const o of ops) {
      B(s, o.a, y0, y1);
      B(o.a, o.b, y0, o.y0); // below (a window's sill wall)
      B(o.a, o.b, o.y1, y1); // above (lintel)
      // Frame round the opening (a little proud of both faces).
      const f = 0.07, ft = t + 0.06;
      if (o.frame !== false) {
        B(o.a - f, o.a, o.y0, o.y1 + f, frameKey, frame, d - ft / 2, d + ft / 2);
        B(o.b, o.b + f, o.y0, o.y1 + f, frameKey, frame, d - ft / 2, d + ft / 2);
        B(o.a - f, o.b + f, o.y1, o.y1 + f, frameKey, frame, d - ft / 2, d + ft / 2);
        if (o.y0 > y0 + 0.05) B(o.a - f - 0.04, o.b + f + 0.04, o.y0 - 0.06, o.y0, frameKey, frame, d - ft / 2 - 0.08, d + ft / 2 + 0.08); // sill
      }
      if (o.glass) {
        if (o.bars) B((o.a + o.b) / 2 - 0.025, (o.a + o.b) / 2 + 0.025, o.y0, o.y1, frameKey, frame, d - 0.03, d + 0.03); // a mullion
        const P = (sa, yy) => axis === 'x' ? new THREE.Vector3(sa, yy, d) : new THREE.Vector3(d, yy, sa);
        this.pane([P(o.a, o.y0), P(o.b, o.y0), P(o.b, o.y1), P(o.a, o.y1)]);
      }
      s = o.b;
    }
    B(s, a1, y0, y1);
  }
  // A pane of glass (corners in the piece's space).
  pane(pts) { this.panes.push(pts.map((p) => p.clone().applyMatrix4(this.m))); }
  // Straight stairs going up along +z from (x0..x1, z0) at y0, n steps, rise and run each (solid steps).
  stairs(x0, x1, z0, y0, n, rise, run, key, color, dir = 1) {
    for (let i = 0; i < n; i++) {
      const za = z0 + dir * i * run, zb = z0 + dir * (i + 1) * run;
      this.box(x0, y0, Math.min(za, zb), x1, y0 + (i + 1) * rise, Math.max(za, zb), key, color);
    }
  }
  // Gable roof over x0..x1 (ridge along x), z0..z1, from eave height y to ridge y + rise, overhang o.
  gable(x0, x1, z0, z1, y, rise, key, color, { o = 0.45, t = 0.16, gableKey = null, gableColor = color } = {}) {
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    const zm = (z0 + z1) / 2, half = (z1 - z0) / 2 + o, slope = rise / ((z1 - z0) / 2);
    const ye = y - o * slope;
    for (const side of [-1, 1]) {
      const ze = zm + side * half;
      const lo = [V(x0 - o, ye, ze), V(x1 + o, ye, ze)], hi = [V(x0 - o, y + rise, zm), V(x1 + o, y + rise, zm)];
      const c = side < 0
        ? [lo[0], lo[1], hi[1], hi[0], V(lo[0].x, lo[0].y + t, lo[0].z), V(lo[1].x, lo[1].y + t, lo[1].z), V(hi[1].x, hi[1].y + t, hi[1].z), V(hi[0].x, hi[0].y + t, hi[0].z)]
        : [hi[0], hi[1], lo[1], lo[0], V(hi[0].x, hi[0].y + t, hi[0].z), V(hi[1].x, hi[1].y + t, hi[1].z), V(lo[1].x, lo[1].y + t, lo[1].z), V(lo[0].x, lo[0].y + t, lo[0].z)];
      this.hexa(c, key, color);
    }
    // Ridge cap.
    this.box(x0 - o, y + rise + t * 0.4, zm - 0.12, x1 + o, y + rise + t + 0.06, zm + 0.12, key, color);
    // The triangles closing each end (gables).
    if (gableKey) for (const x of [x0 + 0.01, x1 - 0.01]) {
      const tri = [V(x, y, z0), V(x, y, z1), V(x, y + rise, zm)];
      this.face(x < (x0 + x1) / 2 ? [tri[0], tri[1], tri[2]] : [tri[1], tri[0], tri[2]], gableKey, gableColor);
      this.face(x < (x0 + x1) / 2 ? [tri[1], tri[0], tri[2]] : [tri[0], tri[1], tri[2]], gableKey, gableColor);
    }
  }
  // A sign board with a word from the sign atlas (index.js gives `signs`), facing +z.
  sign(x, y, z, w, h, word) {
    if (!this.signs) return;
    const [u0, v0, u1, v1] = this.signs.slot(word);
    const V = (a, b) => new THREE.Vector3(x + a, y + b, z);
    const uvs = new Map();
    const pts = [V(-w / 2, -h / 2), V(w / 2, -h / 2), V(w / 2, h / 2), V(-w / 2, h / 2)];
    [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].forEach((uv, i) => uvs.set(pts[i], uv));
    this.face(pts, 'sign', 0xffffff, (q) => uvs.get(q));
    this.box(x - w / 2 - 0.05, y - h / 2 - 0.05, z - 0.08, x + w / 2 + 0.05, y + h / 2 + 0.05, z - 0.01, 'paint', 0x2b2b2b);
  }

  // The merged meshes: one per material. Returns [{ mesh, key }].
  build() {
    const out = [];
    for (const [key, p] of this.parts) {
      if (!p.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const spec = this.mats[key];
      const mesh = new THREE.Mesh(g, spec.mat);
      mesh.name = 'ridge ' + key;
      mesh.castShadow = key !== 'chain' && key !== 'light';
      mesh.receiveShadow = true;
      if (!spec.solid) mesh.userData.ghost = true;
      if (spec.see) mesh.userData.see = true;
      out.push({ mesh, key });
    }
    return out;
  }
}
