// The village houses, put together from a simple kit (all sizes in metres):
//   walls 20 cm thick, rooms about 2.9 m high, doors 0.9 x 2.1, windows 1.2 x 1.2 with the sill at
//   0.9 (low enough to vault through), concrete floors and flat concrete roofs with a parapet,
//   the way houses are built in a hot, dry country.
// Three kinds:
//   single  one storey (living room, bedroom, kitchen); up to the roof by a ladder in the yard
//           or by outside stairs along the side wall,
//   double  two storeys with stairs inside, a balcony upstairs at the front and a ladder from the
//           balcony to the roof.
// Each house is made in its own frame (origin = middle of its base, ground at y 0, the front
// facing +z). Every piece goes into a list by what it is made of (k.parts[material]); doors and
// ladders are listed on their own.
import * as THREE from 'three';

export const T = 0.2; // wall thickness
const DOOR = { w: 0.9, h: 2.1 }, WIN = { w: 1.2, h: 1.2, sill: 0.9 };

// Texture size in metres (one repeat of the photo) for each material.
const UV = { plaster: 2.5, plaster2: 2.5, inner: 2, cwall: 2.2, blocks: 1.6, rubble: 1.2, tiles: 2, tiles2: 1.6, roof: 3, stair: 2, cap: 2, wood: 1.2, furn: 1, planks: 1.2, metal: 1.5, sheet: 2, dirtbed: 1.5 };

// World-scaled texture coordinates, projected along each face's main axis, so walls of any size
// get the same texture density.
export function planarUV(g, scale = 2) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / scale; uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 0 +x, 1 +z, 2 -x, 3 -z

// ---- the kit ---------------------------------------------------------------------------------
export class Kit {
  constructor(rand = Math.random) {
    this.parts = {}; // material: [geometries]
    this.doors = [];
    this.ladders = [];
    this.rand = rand;
    this.wallCat = 'plaster'; // what the outer walls are made of
    this.paint = null; // a colour for the pieces added now (else the material's)
  }
  add(cat, g) {
    if (this.paint != null) g.userData.tint = this.paint;
    (this.parts[cat] ??= []).push(g);
    return g;
  }
  box(cat, x0, y0, z0, x1, y1, z1) {
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed();
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.add(cat, planarUV(g, UV[cat] ?? 1.5));
  }
  // A box of size (sx, sy, sz) turned by yaw (and tipped by tilt), its middle at (x, y, z).
  rock(cat, x, y, z, sx, sy, sz, yaw = 0, tilt = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
    planarUV(g, UV[cat] ?? 1.5);
    g.rotateX(tilt); g.rotateY(yaw); g.translate(x, y, z);
    this.add(cat, g);
  }
  // An upright cylinder from y0, h high.
  cyl(cat, x, z, y0, h, r, seg = 10, r2 = r) {
    let g = new THREE.CylinderGeometry(r2, r, h, seg);
    if (g.index) g = g.toNonIndexed();
    const uv = g.attributes.uv; // around: the circumference in metres
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r / (UV[cat] ?? 1.5), uv.getY(i) * h / (UV[cat] ?? 1.5));
    g.translate(x, y0 + h / 2, z);
    return this.add(cat, g);
  }
  // A rod (a cylinder from a to b), r thick.
  rod(cat, a, b, r, seg = 6) {
    const d = new THREE.Vector3().subVectors(b, a), l = d.length();
    let g = new THREE.CylinderGeometry(r, r, l, seg);
    if (g.index) g = g.toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return this.add(cat, g);
  }

  // A straight wall along x or z (from a to b on its centre line), from y0, h high, with
  // openings { c (centre, metres from a), w, y (bottom, above y0), h }; doors in them { door: true }.
  // frames: concrete sills and lintels round the openings, and shutters on some windows.
  wall(ax, az, bx, bz, y0, h, opens = [], cat = this.wallCat, t = T, frames = false) {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const L = alongX ? Math.abs(bx - ax) : Math.abs(bz - az);
    const sgn = alongX ? Math.sign(bx - ax) : Math.sign(bz - az);
    // A box over s..e along the wall, y1..y2 high, d thick, its middle off the centre line by off.
    const piece = (c, s, e, y1, y2, d = t, off = 0) => {
      if (alongX) {
        const x0 = ax + sgn * s, x1 = ax + sgn * e;
        this.box(c, Math.min(x0, x1), y0 + y1, az + off - d / 2, Math.max(x0, x1), y0 + y2, az + off + d / 2);
      } else {
        const z0 = az + sgn * s, z1 = az + sgn * e;
        this.box(c, ax + off - d / 2, y0 + y1, Math.min(z0, z1), ax + off + d / 2, y0 + y2, Math.max(z0, z1));
      }
    };
    // The ends run on by half a thickness to close the corners.
    const seg = (s, e, y1, y2) => piece(cat, s === 0 ? -t / 2 : s, e === L ? L + t / 2 : e, y1, y2);
    // Cut the wall into strips at every opening's edges; in each strip, solid between the openings
    // that cover it (a window over a door, say).
    const cuts = [...new Set([0, L, ...opens.flatMap((o) => [o.c - o.w / 2, o.c + o.w / 2])])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], mid = (a + b) / 2;
      const holes = opens.filter((o) => Math.abs(o.c - mid) < o.w / 2).sort((p, q) => p.y - q.y);
      let y = 0;
      for (const o of holes) { seg(a, b, y, o.y); y = o.y + o.h; }
      seg(a, b, y, h);
    }
    if (frames) {
      // Which side is outside: away from the middle of the house.
      const out = alongX ? Math.sign(az) || 1 : Math.sign(ax) || 1;
      for (const o of opens) {
        const top = o.y + o.h;
        if (top + 0.12 <= h) piece('cap', o.c - o.w / 2 - 0.12, o.c + o.w / 2 + 0.12, top, top + 0.14, t + 0.05); // lintel
        if (o.door) continue;
        piece('cap', o.c - o.w / 2 - 0.06, o.c + o.w / 2 + 0.06, o.y - 0.05, o.y + 0.01, t + 0.1, out * 0.05); // sill
        // Wooden shutters, folded back against the wall either side (where there is room).
        const free = (s, e) => s > 0.1 && e < L - 0.1 && !opens.some((q) => q !== o && q.c + q.w / 2 > s - 0.05 && q.c - q.w / 2 < e + 0.05 && q.y < o.y + o.h && q.y + q.h > o.y);
        if (this.rand() < 0.55 && free(o.c - o.w, o.c + o.w)) {
          for (const [s, e] of [[o.c - o.w, o.c - o.w / 2 - 0.02], [o.c + o.w / 2 + 0.02, o.c + o.w]]) piece('shut', s, e, o.y, o.y + o.h, 0.03, out * (t / 2 + 0.03));
        }
      }
    }
    for (const o of opens) {
      if (!o.door) continue;
      // Hinged on the side nearer a; closed, the leaf runs along the wall towards b.
      const a = o.c - o.w / 2;
      const hx = alongX ? ax + sgn * a : ax, hz = alongX ? az : az + sgn * a;
      this.doors.push({ hinge: new THREE.Vector3(hx, y0 + o.y, hz), along: new THREE.Vector3(alongX ? sgn : 0, 0, alongX ? 0 : sgn), w: o.w, h: o.h });
    }
  }
  // A floor slab (top at y, th thick) over x0..x1, z0..z1, less a rectangular hole (for stairs).
  slab(x0, z0, x1, z1, y, th, hole = null, cat = 'roof') {
    if (!hole) return this.box(cat, x0, y - th, z0, x1, y, z1);
    const [hx0, hz0, hx1, hz1] = hole;
    this.box(cat, x0, y - th, z0, hx0, y, z1);
    this.box(cat, hx1, y - th, z0, x1, y, z1);
    this.box(cat, hx0, y - th, z0, hx1, y, hz0);
    this.box(cat, hx0, y - th, hz1, hx1, y, z1);
  }
  // A straight flight of steps from y0, climbing along dir: solid down to y0, or (with `thick`) a
  // stepped slab that thick, so there is headroom under it.
  flight(x, z, dir, y0, steps, rise, run = 0.28, width = 1.0, thick = 0) {
    const [dx, dz] = DIRS[dir];
    for (let i = 0; i < steps; i++) {
      const a = i * run, b = (i + 1) * run, top = y0 + (i + 1) * rise, bot = thick ? Math.max(y0, top - thick) : y0;
      const xa = x + dx * a, xb = x + dx * b, za = z + dz * a, zb = z + dz * b;
      if (dx) this.box('stair', Math.min(xa, xb), bot, z - width / 2, Math.max(xa, xb), top, z + width / 2);
      else this.box('stair', x - width / 2, bot, Math.min(za, zb), x + width / 2, top, Math.max(za, zb));
    }
  }
  // Four outer walls of a W x D box, from y0, h high; opens: { front, back, left, right } lists.
  shell(W, D, y0, h, opens = {}) {
    const x0 = -W / 2 + T / 2, x1 = W / 2 - T / 2, z0 = -D / 2 + T / 2, z1 = D / 2 - T / 2;
    this.wall(x0, z1, x1, z1, y0, h, opens.front, this.wallCat, T, true); // +z, measured from the left (-x)
    this.wall(x0, z0, x1, z0, y0, h, opens.back, this.wallCat, T, true); // -z, from -x
    this.wall(x0, z0, x0, z1, y0, h, opens.left, this.wallCat, T, true); // -x, from -z
    this.wall(x1, z0, x1, z1, y0, h, opens.right, this.wallCat, T, true); // +x, from -z
  }
  // A flat roof: the slab (top at y) and a parapet round it, with gaps { side: [{ c, w }] }.
  flatRoof(W, D, y, gaps = {}) {
    this.slab(-W / 2, -D / 2, W / 2, D / 2, y, 0.22, null, 'roof');
    const p = 0.08, x0 = -W / 2 + p, x1 = W / 2 - p, z0 = -D / 2 + p, z1 = D / 2 - p;
    const g = (side) => (gaps[side] ?? []).map((o) => ({ ...o, y: 0, h: 1 }));
    const sides = [['front', x0, z1, x1, z1], ['back', x0, z0, x1, z0], ['left', x0, z0, x0, z1], ['right', x1, z0, x1, z1]];
    for (const [side, a, b, c, d] of sides) {
      this.wall(a, b, c, d, y, 0.9, g(side), this.wallCat, 0.16);
      this.wall(a, b, c, d, y + 0.9, 0.05, g(side), 'cap', 0.24); // a concrete coping on top
    }
    // A band where the roof slab meets the walls.
    this.box('cap', -W / 2 - 0.04, y - 0.3, -D / 2 - 0.04, W / 2 + 0.04, y - 0.1, -D / 2 + 0.01);
    this.box('cap', -W / 2 - 0.04, y - 0.3, D / 2 - 0.01, W / 2 + 0.04, y - 0.1, D / 2 + 0.04);
    this.box('cap', -W / 2 - 0.04, y - 0.3, -D / 2, -W / 2 + 0.01, y - 0.1, D / 2);
    this.box('cap', W / 2 - 0.01, y - 0.3, -D / 2, W / 2 + 0.04, y - 0.1, D / 2);
  }
  // A railing (a thin, chest-high wall) between two points.
  rail(ax, az, bx, bz, y) { this.wall(ax, az, bx, bz, y, 1.0, [], 'metal', 0.05); }

  // ---- furniture (x, z: the middle of it on the floor at y) ----------------------------------
  table(x, z, y, w = 1.2, d = 0.8) {
    this.box('furn', x - w / 2, y + 0.72, z - d / 2, x + w / 2, y + 0.77, z + d / 2);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = x + sx * (w / 2 - 0.06), lz = z + sz * (d / 2 - 0.06);
      this.box('furn', lx - 0.03, y, lz - 0.03, lx + 0.03, y + 0.72, lz + 0.03);
    }
  }
  // face: which way the sitter looks (0 +x, 1 +z, 2 -x, 3 -z); the back is behind them.
  chair(x, z, y, face) {
    this.box('furn', x - 0.22, y + 0.43, z - 0.22, x + 0.22, y + 0.47, z + 0.22);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box('furn', x + sx * 0.19 - 0.02, y, z + sz * 0.19 - 0.02, x + sx * 0.19 + 0.02, y + 0.43, z + sz * 0.19 + 0.02);
    const [dx, dz] = DIRS[face];
    const bx = x - dx * 0.2, bz = z - dz * 0.2;
    this.box('furn', bx - (dz ? 0.22 : 0.02), y + 0.47, bz - (dx ? 0.22 : 0.02), bx + (dz ? 0.22 : 0.02), y + 0.95, bz + (dx ? 0.22 : 0.02));
  }
  bed(x, z, y, alongX) {
    const hx = alongX ? 1.0 : 0.45, hz = alongX ? 0.45 : 1.0;
    this.box('furn', x - hx, y, z - hz, x + hx, y + 0.35, z + hz);
    this.box('cloth', x - hx + 0.03, y + 0.35, z - hz + 0.03, x + hx - 0.03, y + 0.52, z + hz - 0.03);
    if (alongX) { this.box('furn', x - hx - 0.05, y, z - hz, x - hx, y + 0.9, z + hz); this.box('linen', x - hx + 0.08, y + 0.52, z - hz + 0.08, x - hx + 0.45, y + 0.62, z + hz - 0.08); } else { this.box('furn', x - hx, y, z - hz - 0.05, x + hx, y + 0.9, z - hz); this.box('linen', x - hx + 0.08, y + 0.52, z - hz + 0.08, x + hx - 0.08, y + 0.62, z - hz + 0.45); }
  }
  // face: which way it faces (the back on the other side).
  sofa(x, z, y, face) {
    const [dx, dz] = DIRS[face];
    const hx = dx ? 0.42 : 0.95, hz = dz ? 0.42 : 0.95;
    this.box('cloth', x - hx, y, z - hz, x + hx, y + 0.42, z + hz);
    const bx = x - dx * 0.32, bz = z - dz * 0.32;
    this.box('cloth', bx - (dx ? 0.1 : hx), y + 0.42, bz - (dz ? 0.1 : hz), bx + (dx ? 0.1 : hx), y + 0.85, bz + (dz ? 0.1 : hz));
    // Arms.
    for (const s of [-1, 1]) {
      const ax = x + (dz ? s * (hx - 0.08) : 0), az = z + (dx ? s * (hz - 0.08) : 0);
      this.box('cloth', ax - (dz ? 0.08 : hx), y + 0.42, az - (dx ? 0.08 : hz), ax + (dz ? 0.08 : hx), y + 0.62, az + (dx ? 0.08 : hz));
    }
  }
  cupboard(x, z, y, w, d, h = 1.9) { this.box('furn', x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2); }
  // A kitchen counter with a worktop and a sink.
  counter(x, z, y, w, d) {
    this.box('furn', x - w / 2, y, z - d / 2, x + w / 2, y + 0.86, z + d / 2);
    this.box('cap', x - w / 2 - 0.02, y + 0.86, z - d / 2 - 0.02, x + w / 2 + 0.02, y + 0.9, z + d / 2 + 0.02);
  }
  // A television on a low cabinet, facing `face`.
  tv(x, z, y, face) {
    const [dx, dz] = DIRS[face], along = dz ? [0.6, 0.2] : [0.2, 0.6];
    this.box('furn', x - along[0], y, z - along[1], x + along[0], y + 0.5, z + along[1]);
    const sx = dz ? 0.45 : 0.03, sz = dz ? 0.03 : 0.45;
    this.box('black', x - sx - dx * 0.05, y + 0.52, z - sz - dz * 0.05, x + sx - dx * 0.05, y + 1.05, z + sz - dz * 0.05);
  }
  rug(x, z, y, w, d) { this.box('rug', x - w / 2, y, z - d / 2, x + w / 2, y + 0.012, z + d / 2); }
  // Open shelving: two sides and five shelves, with a few books.
  shelves(x, z, y, len, alongX) {
    const hx = alongX ? len / 2 : 0.18, hz = alongX ? 0.18 : len / 2;
    for (const s of [-1, 1]) {
      if (alongX) this.box('furn', x + s * hx - 0.02, y, z - hz, x + s * hx + 0.02, y + 1.8, z + hz);
      else this.box('furn', x - hx, y, z + s * hz - 0.02, x + hx, y + 1.8, z + s * hz + 0.02);
    }
    for (let i = 0; i < 5; i++) {
      const yy = y + 0.1 + i * 0.42;
      this.box('furn', x - hx, yy, z - hz, x + hx, yy + 0.025, z + hz);
      if (i < 4 && this.rand() < 0.7) { // a row of books
        const f = 0.2 + this.rand() * 0.6, a = -len / 2 + 0.05, b = a + (len - 0.1) * f;
        if (alongX) this.box('linen', x + a, yy + 0.025, z - hz + 0.05, x + b, yy + 0.27, z + hz - 0.08);
        else this.box('linen', x - hx + 0.05, yy + 0.025, z + a, x + hx - 0.08, yy + 0.27, z + b);
      }
    }
  }
  crate(x, z, y, s = 0.8) { this.box('planks', x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2); }
  // A picture on a wall (the wall's face at x or z, facing dir).
  picture(x, z, y, face, w = 0.6, h = 0.45) {
    const [dx, dz] = DIRS[face];
    const hx = dz ? w / 2 : 0.015, hz = dz ? 0.015 : w / 2;
    this.box('furn', x - hx + dx * 0.015, y, z - hz + dz * 0.015, x + hx + dx * 0.015, y + h, z + hz + dz * 0.015);
    this.box('linen', x - (dz ? w / 2 - 0.05 : 0.01) + dx * 0.035, y + 0.05, z - (dz ? 0.01 : w / 2 - 0.05) + dz * 0.035, x + (dz ? w / 2 - 0.05 : 0.01) + dx * 0.035, y + h - 0.05, z + (dz ? 0.01 : w / 2 - 0.05) + dz * 0.035);
  }

  // Things on and round a house: a water tank on a stand, a satellite dish, an air conditioner on
  // a wall, a drainpipe down a corner.
  tank(x, z, y) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.box('metal', x + sx * 0.4 - 0.03, y, z + sz * 0.4 - 0.03, x + sx * 0.4 + 0.03, y + 0.6, z + sz * 0.4 + 0.03);
    this.box('metal', x - 0.5, y + 0.6, z - 0.5, x + 0.5, y + 0.65, z + 0.5);
    this.cyl('tank', x, z, y + 0.65, 1.1, 0.55, 14);
  }
  dish(x, z, y, yaw) {
    this.rod('deco', new THREE.Vector3(x, y, z), new THREE.Vector3(x, y + 0.9, z), 0.025);
    let g = new THREE.CylinderGeometry(0.4, 0.05, 0.12, 14, 1, true);
    if (g.index) g = g.toNonIndexed();
    g.rotateX(Math.PI / 2 - 0.5); g.rotateY(yaw); g.translate(x, y + 1.0, z);
    this.add('dishm', g);
  }
  ac(x, z, y, face) {
    const [dx, dz] = DIRS[face], hx = dz ? 0.4 : 0.15, hz = dz ? 0.15 : 0.4;
    this.box('dishm', x - hx + dx * 0.15, y, z - hz + dz * 0.15, x + hx + dx * 0.15, y + 0.55, z + hz + dz * 0.15);
    this.box('black', x - (dz ? 0.22 : 0.005) + dx * 0.305, y + 0.1, z - (dz ? 0.005 : 0.22) + dz * 0.305, x + (dz ? 0.22 : 0.005) + dx * 0.305, y + 0.45, z + (dz ? 0.005 : 0.22) + dz * 0.305);
  }
  pipe(x, z, y0, y1) { this.box('deco', x - 0.04, y0, z - 0.04, x + 0.04, y1, z + 0.04); }

  ladder(x, z, dir, y0, y1, over) { this.ladders.push({ x, z, dir, y0, y1, over }); }
}

export const door = (c, y = 0.15) => ({ c, w: DOOR.w, y, h: DOOR.h, door: true });
export const win = (c, y = 0.15, w = WIN.w) => ({ c, w, y: y + WIN.sill, h: WIN.h });

// ---- the houses ----------------------------------------------------------------------------------
// One storey: a living room on the left, a bedroom at the back right and a kitchen at the front
// right. access: 'ladder' (up the right-hand wall) or 'stairs' (outside, along the left wall).
function single(k, access) {
  const W = 10, D = 7.5, F = 0.15, H = 3.03, R = H + 0.22;
  k.slab(-W / 2 + T, -D / 2 + T, W / 2 - T, D / 2 - T, F, F, null, 'tiles');
  k.shell(W, D, 0, H, {
    front: [door(2.0), win(6.0)], back: [win(2.5), win(7.4)],
    left: access === 'stairs' ? [] : [win(3.7)], right: [win(1.8), door(5.4)],
  });
  k.wall(-1.0, -D / 2 + T, -1.0, D / 2 - T, F, H - F, [door(5.6, 0)], 'inner');
  k.wall(-1.0, 0, W / 2 - T, 0, F, H - F, [door(1.2, 0)], 'inner');
  // Living room: sofa, television, rug, a table and chairs, a bookshelf, pictures.
  k.sofa(-4.35, 0.6, F, 0); k.tv(-1.35, 0.6, F, 2); k.rug(-2.85, 0.6, F, 2.0, 1.6);
  k.table(-3.0, -2.35, F); k.chair(-3.0, -3.0, F, 1); k.chair(-3.0, -1.7, F, 3); k.chair(-3.75, -2.35, F, 0);
  k.shelves(-1.32, -2.3, F, 1.4, false);
  k.picture(-4.8, 0.6, F + 1.5, 0); k.picture(-1.1, -0.8, F + 1.4, 2, 0.4, 0.5);
  // Bedroom: bed, wardrobe; kitchen: counter, table, a fridge.
  k.bed(2.6, -2.4, F, false); k.cupboard(0.0, -3.1, F, 1.2, 0.55); k.rug(2.6, -0.85, F, 1.4, 0.8);
  k.counter(3.3, 3.22, F, 2.6, 0.6); k.counter(4.5, 0.55, F, 0.6, 0.8);
  k.table(1.4, 1.9, F, 1.0, 0.7); k.chair(1.4, 1.35, F, 1); k.chair(1.4, 2.45, F, 3);
  k.cupboard(-0.65, 3.15, F, 0.6, 0.6, 1.8);
  // Roof.
  const gaps = access === 'stairs' ? { left: [{ c: 1.65, w: 1.05 }] } : {};
  k.flatRoof(W, D, R, gaps);
  k.tank(3.0, -2.0, R); k.dish(-3.8, -2.8, R, 0.6 + k.rand());
  k.ac(0.3, -D / 2, 2.0, 3); k.pipe(W / 2 + 0.05, -D / 2 - 0.05, 0, R);
  // A canopy over the front door.
  k.box('cap', -3.9, 2.45, D / 2, -1.9, 2.57, D / 2 + 1.0);
  if (access === 'stairs') {
    // Concrete stairs up the outside of the left wall, from the front to a landing, then onto the
    // roof through a gap in the parapet; a low wall along the open side.
    const sx = -W / 2 - 0.55, steps = 18, rise = R / steps;
    k.flight(sx, D / 2 - 0.2, 3, 0, steps, rise, 0.28, 1.0);
    const zTop = D / 2 - 0.2 - steps * 0.28;
    k.box('stair', -W / 2 - 1.05, 0, zTop - 1.1, -W / 2, R, zTop);
    k.wall(-W / 2 - 1.08, zTop - 1.1, -W / 2 - 1.08, zTop, R, 0.9, [], k.wallCat, 0.06);
    k.wall(-W / 2 - 1.08, zTop - 1.08, -W / 2, zTop - 1.08, R, 0.9, [], k.wallCat, 0.06);
  } else {
    k.ladder(W / 2, -0.3, 2, 0, R, 0.95);
  }
  return { size: [W + (access === 'stairs' ? 2.2 : 0.8), R + 1, D + 1], door: [-2.9, D / 2] };
}

// Two storeys: stairs up the inside of the left wall, a balcony upstairs at the front with a
// ladder to the roof.
function double(k) {
  const W = 9, D = 9, F0 = 0.15, F1 = 3.25, H = 6.13, R = H + 0.22;
  k.slab(-W / 2 + T, -D / 2 + T, W / 2 - T, D / 2 - T, F0, F0, null, 'tiles');
  k.shell(W, D, 0, H, {
    front: [door(3.0), win(7.0), win(2.5, F1), door(6.9, F1)],
    back: [win(2.2), door(6.5), win(2.2, F1), win(6.5, F1)],
    left: [win(7.2), win(6.5, F1)],
    right: [win(2.0), win(6.5), win(2.0, F1), win(6.5, F1)],
  });
  // Stairs: from the back of the house to the front, the hole above them railed off upstairs.
  const sx = -W / 2 + T + 0.5, steps = 18, rise = (F1 - F0) / steps;
  k.flight(sx, -D / 2 + T + 0.3, 1, F0, steps, rise);
  const hole = [-W / 2 + T, -2.4, -3.3, -D / 2 + T + 0.3 + steps * 0.28 + 0.05];
  k.slab(-W / 2, -D / 2, W / 2, D / 2, F1, 0.2, hole, 'tiles2');
  k.rail(-3.3, -2.4, -3.3, hole[3], F1);
  k.rail(-W / 2 + T, -2.4, -3.3, -2.4, F1);
  // Partitions with doors, downstairs and up.
  k.wall(0.5, -D / 2 + T, 0.5, D / 2 - T, F0, F1 - 0.2 - F0, [door(6.0, 0)], 'inner');
  k.wall(0.5, -D / 2 + T, 0.5, D / 2 - T, F1, H - F1, [door(3.0, 0)], 'inner');
  // Downstairs: living room on the left, kitchen on the right.
  k.sofa(-1.8, -3.85, F0, 1); k.rug(-1.8, -2.4, F0, 2.0, 1.4); k.tv(-1.8, -0.6, F0, 3);
  k.table(-1.6, 2.7, F0); k.chair(-2.3, 2.7, F0, 0); k.chair(-0.9, 2.7, F0, 2); k.chair(-1.6, 2.05, F0, 1);
  k.picture(0.4, -2.0, F0 + 1.4, 2);
  k.counter(4.05, -2.3, F0, 0.6, 2.6); k.cupboard(1.05, -3.95, F0, 0.7, 0.6, 1.8);
  k.table(2.6, 1.3, F0, 1.0, 0.8); k.chair(2.6, 0.7, F0, 1); k.chair(2.6, 1.9, F0, 3);
  // Upstairs: two bedrooms.
  k.bed(-1.6, -3.4, F1, true); k.cupboard(-0.2, 3.95, F1, 1.2, 0.55, 2.0); k.rug(-1.6, -1.6, F1, 1.6, 1.0);
  k.bed(2.6, -3.1, F1, false); k.table(3.85, 0.5, F1, 0.6, 1.0); k.chair(3.3, 0.5, F1, 0);
  k.shelves(0.8, 1.8, F1, 1.2, false); k.picture(4.3, -1.0, F1 + 1.5, 2);
  // The balcony: a slab on the front, a solid balustrade, and the ladder up to the roof.
  const bx0 = 0.9, bx1 = 4.4, bz = D / 2 + 1.4;
  k.box('roof', bx0, F1 - 0.2, D / 2, bx1, F1, bz);
  k.box('cap', bx0 - 0.03, F1 - 0.26, D / 2, bx1 + 0.03, F1 - 0.2, bz + 0.03);
  k.wall(bx0 + 0.06, bz - 0.06, bx1 - 0.06, bz - 0.06, F1, 1.0, [], k.wallCat, 0.12);
  k.wall(bx0 + 0.06, D / 2, bx0 + 0.06, bz - 0.06, F1, 1.0, [], k.wallCat, 0.12);
  k.wall(bx1 - 0.06, D / 2, bx1 - 0.06, bz - 0.06, F1, 1.0, [], k.wallCat, 0.12);
  k.ladder(3.75, D / 2, 3, F1, R, 0.95);
  k.flatRoof(W, D, R);
  k.tank(-2.6, -2.6, R); k.tank(-0.9, -2.6, R); k.dish(2.8, -3.2, R, 2 + k.rand());
  k.ac(4.5, 0.0, F1 + 1.8, 0); k.ac(0.0, -D / 2, 2.0, 3);
  k.pipe(-W / 2 - 0.05, D / 2 + 0.05, 0, R); k.pipe(W / 2 + 0.05, -D / 2 - 0.05, 0, R);
  return { size: [W + 0.4, R + 1, D + 2.8], door: [-1.45, D / 2] };
}

export const HOUSES = {
  single: (k) => single(k, 'ladder'),
  singleStairs: (k) => single(k, 'stairs'),
  double,
};
