// Intact buildings, put together from a simple kit (all sizes in metres):
//   walls 20 cm thick, rooms 2.8 m high (3 m floor to floor), doors 0.9 x 2.1, windows
//   1.2 x 1.2 with the sill at 0.9 (low enough to vault through), concrete floors 15-20 cm.
// Four kinds: a one-storey house, a two-storey house with stairs inside, a shop (a big front
// window, a storeroom, a ladder to the flat roof), and a three-storey block of flats with a
// stairwell up to a hut on the roof.
// Each building is made in its own frame (origin = middle of its base, ground at y 0, the front
// facing +z) and comes back as { name, size, meshes, solid, doors, ladders }: meshes to show,
// one geometry that everything collides with, the doors (hinge, closed direction, size) and
// ladders (the same as in stairs.json).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const T = 0.2; // wall thickness
const DOOR = { w: 0.9, h: 2.1 }, WIN = { w: 1.2, h: 1.2, sill: 0.9 };

// ---- textures (drawn once) ----------------------------------------------------------------------
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(repeat, repeat);
  return t;
}
const noise = (g, s, n, a, light = 255) => {
  for (let i = 0; i < n; i++) {
    const v = Math.random() < 0.5 ? 0 : light;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * a})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
};
let TEX = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    // Painted render: off-white with blotches and grime (tinted per building by the material colour).
    plaster: canvasTex(256, (g, s) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(120,110,95,${Math.random() * 0.06})`;
        g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 10 + Math.random() * 40, 0, 7); g.fill();
      }
      noise(g, s, 5000, 0.08);
    }),
    concrete: canvasTex(256, (g, s) => {
      g.fillStyle = '#9a978f'; g.fillRect(0, 0, s, s);
      noise(g, s, 7000, 0.12);
    }),
    // Clay tiles: rows of overlapping tiles, each a slightly different red.
    tiles: canvasTex(256, (g, s) => {
      const rows = 8, cols = 6;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols + 1; c++) {
        const x = (c - (r % 2) * 0.5) * (s / cols), y = r * (s / rows);
        const k = 0.85 + Math.random() * 0.3;
        g.fillStyle = `rgb(${150 * k | 0},${68 * k | 0},${48 * k | 0})`;
        g.fillRect(x + 1, y, s / cols - 2, s / rows);
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 1, y + s / rows - 4, s / cols - 2, 4);
      }
      noise(g, s, 2500, 0.1);
    }),
    // Painted wooden door: vertical boards.
    wood: canvasTex(128, (g, s) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect((i * s) / 5, 0, 2, s); }
      for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(80,60,40,${Math.random() * 0.12})`; g.fillRect(Math.random() * s, Math.random() * s, 1, 6 + Math.random() * 20); }
    }),
  };
  return TEX;
}

// World-scaled texture coordinates (1 repeat per `scale` metres), projected along each face's
// main axis, so walls of any size get the same texture density.
function planarUV(g, scale = 2) {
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

// ---- the kit ---------------------------------------------------------------------------------
class Kit {
  constructor() {
    this.parts = { wall: [], thin: [], floor: [], roof: [], trim: [], furn: [], cloth: [], crate: [] };
    this.doors = [];
    this.ladders = [];
  }
  box(cat, x0, y0, z0, x1, y1, z1) {
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005 || z1 - z0 < 0.005) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed();
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.parts[cat].push(planarUV(g, cat === 'floor' ? 3 : cat === 'furn' || cat === 'crate' ? 0.8 : 2.5));
  }
  // A straight wall along x or z (from a to b on its centre line), from y0, h high, with
  // openings { c (centre, metres from a), w, y (bottom, above y0), h }; doors in them { door: true }.
  wall(ax, az, bx, bz, y0, h, opens = [], cat = 'wall', t = T) {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const L = alongX ? Math.abs(bx - ax) : Math.abs(bz - az);
    const sgn = alongX ? Math.sign(bx - ax) : Math.sign(bz - az);
    const seg = (s, e, y1, y2) => {
      // s..e along the wall (the ends run on by half a thickness to close the corners).
      const ss = s === 0 ? -t / 2 : s, ee = e === L ? L + t / 2 : e;
      if (alongX) {
        const x0 = ax + sgn * ss, x1 = ax + sgn * ee;
        this.box(cat, Math.min(x0, x1), y0 + y1, az - t / 2, Math.max(x0, x1), y0 + y2, az + t / 2);
      } else {
        const z0 = az + sgn * ss, z1 = az + sgn * ee;
        this.box(cat, ax - t / 2, y0 + y1, Math.min(z0, z1), ax + t / 2, y0 + y2, Math.max(z0, z1));
      }
    };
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
    for (const o of opens) {
      if (!o.door) continue;
      // Hinged on the side nearer a; closed, the leaf runs along the wall towards b.
      const a = o.c - o.w / 2;
      const hx = alongX ? ax + sgn * a : ax, hz = alongX ? az : az + sgn * a;
      this.doors.push({ hinge: new THREE.Vector3(hx, y0 + o.y, hz), along: new THREE.Vector3(alongX ? sgn : 0, 0, alongX ? 0 : sgn), w: o.w, h: o.h });
    }
  }
  // A floor slab (top at y, th thick) over x0..x1, z0..z1, less a rectangular hole (for stairs).
  slab(x0, z0, x1, z1, y, th, hole = null, cat = 'floor') {
    if (!hole) return this.box(cat, x0, y - th, z0, x1, y, z1);
    const [hx0, hz0, hx1, hz1] = hole;
    this.box(cat, x0, y - th, z0, hx0, y, z1);
    this.box(cat, hx1, y - th, z0, x1, y, z1);
    this.box(cat, hx0, y - th, z0, hx1, y, hz0);
    this.box(cat, hx0, y - th, hz1, hx1, y, z1);
  }
  // A straight flight of steps from y0, climbing along dir (0 +x, 1 +z, 2 -x, 3 -z): solid down to
  // y0, or (with `thick`) a stepped slab that thick, so there is headroom under it.
  flight(x, z, dir, y0, steps, rise, run = 0.28, width = 1.0, thick = 0) {
    const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir];
    for (let i = 0; i < steps; i++) {
      const a = i * run, b = (i + 1) * run, top = y0 + (i + 1) * rise, bot = thick ? Math.max(y0, top - thick) : y0;
      const xa = x + dx * a, xb = x + dx * b, za = z + dz * a, zb = z + dz * b;
      if (dx) this.box('floor', Math.min(xa, xb), bot, z - width / 2, Math.max(xa, xb), top, z + width / 2);
      else this.box('floor', x - width / 2, bot, Math.min(za, zb), x + width / 2, top, Math.max(za, zb));
    }
  }
  // Four outer walls of a W x D box, from y0, h high; opens: { front, back, left, right } lists.
  shell(W, D, y0, h, opens = {}) {
    const x0 = -W / 2 + T / 2, x1 = W / 2 - T / 2, z0 = -D / 2 + T / 2, z1 = D / 2 - T / 2;
    this.wall(x0, z1, x1, z1, y0, h, opens.front); // +z, measured from the left (-x)
    this.wall(x0, z0, x1, z0, y0, h, opens.back); // -z, from -x
    this.wall(x0, z0, x0, z1, y0, h, opens.left); // -x, from -z
    this.wall(x1, z0, x1, z1, y0, h, opens.right); // +x, from -z
  }
  // A pitched (gable) roof over a W x D box from y (eaves along x), rising `rise` to the ridge.
  gable(W, D, y, rise, over = 0.35) {
    const half = D / 2 + over, len = Math.hypot(half, rise), ang = Math.atan2(rise, half), th = 0.14;
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(W + over * 2, th, len).toNonIndexed();
      g.translate(0, th / 2, s * len / 2);
      g.rotateX(s * ang);
      g.translate(0, y + rise, 0); // the ridge at the top, the eaves at y
      const uv = g.attributes.uv; // tiles: 1 repeat per 1.5 m, running down the slope
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.5, (Math.hypot(p.getZ(i), p.getY(i) - y - rise)) / 1.5);
      this.parts.roof.push(g);
    }
    // The gable ends: triangles of wall under the roof.
    for (const s of [-1, 1]) {
      const shp = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise)]);
      let g = new THREE.ExtrudeGeometry(shp, { depth: T, bevelEnabled: false });
      if (g.index) g = g.toNonIndexed();
      g.rotateY(Math.PI / 2);
      g.translate(s * (W / 2 - T / 2) - T / 2, y, 0);
      g.computeVertexNormals();
      this.parts.wall.push(planarUV(g, 2.5));
    }
  }
  // A railing (a thin, chest-high wall) between two points.
  rail(ax, az, bx, bz, y) {
    this.wall(ax, az, bx, bz, y, 1.0, [], 'trim', 0.06);
  }
  // ---- furniture (x, z: the middle of it on the floor at y; alongX: its long side runs along x) --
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
    const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][face];
    const bx = x - dx * 0.2, bz = z - dz * 0.2;
    this.box('furn', bx - (dz ? 0.22 : 0.02), y + 0.47, bz - (dx ? 0.22 : 0.02), bx + (dz ? 0.22 : 0.02), y + 0.95, bz + (dx ? 0.22 : 0.02));
  }
  bed(x, z, y, alongX) {
    const hx = alongX ? 1.0 : 0.45, hz = alongX ? 0.45 : 1.0;
    this.box('furn', x - hx, y, z - hz, x + hx, y + 0.35, z + hz);
    this.box('cloth', x - hx + 0.03, y + 0.35, z - hz + 0.03, x + hx - 0.03, y + 0.52, z + hz - 0.03);
    if (alongX) this.box('furn', x - hx - 0.05, y, z - hz, x - hx, y + 0.9, z + hz); // headboard
    else this.box('furn', x - hx, y, z - hz - 0.05, x + hx, y + 0.9, z - hz);
  }
  // face: which way it faces (the back on the other side).
  sofa(x, z, y, face) {
    const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][face];
    const hx = dx ? 0.42 : 0.95, hz = dz ? 0.42 : 0.95;
    this.box('cloth', x - hx, y, z - hz, x + hx, y + 0.42, z + hz);
    const bx = x - dx * 0.32, bz = z - dz * 0.32;
    this.box('cloth', bx - (dx ? 0.1 : hx), y + 0.42, bz - (dz ? 0.1 : hz), bx + (dx ? 0.1 : hx), y + 0.85, bz + (dz ? 0.1 : hz));
  }
  cupboard(x, z, y, w, d, h = 1.9) { this.box('furn', x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2); }
  // Open shelving: two sides and five shelves.
  shelves(x, z, y, len, alongX) {
    const hx = alongX ? len / 2 : 0.2, hz = alongX ? 0.2 : len / 2;
    for (const s of [-1, 1]) {
      if (alongX) this.box('furn', x + s * hx - 0.02, y, z - hz, x + s * hx + 0.02, y + 1.8, z + hz);
      else this.box('furn', x - hx, y, z + s * hz - 0.02, x + hx, y + 1.8, z + s * hz + 0.02);
    }
    for (let i = 0; i < 5; i++) { const yy = y + 0.1 + i * 0.42; this.box('furn', x - hx, yy, z - hz, x + hx, yy + 0.025, z + hz); }
  }
  crate(x, z, y, s = 0.8) { this.box('crate', x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2); }

  ladder(x, z, dir, y0, y1, over) {
    this.ladders.push({ ladder: true, x, z, dir, y0, y1, over });
  }
}

const door = (c, y = 0.15) => ({ c, w: DOOR.w, y, h: DOOR.h, door: true });
const win = (c, y = 0.15, w = WIN.w) => ({ c, w, y: y + WIN.sill, h: WIN.h });

// ---- the four kinds ----------------------------------------------------------------------------
function house1(k) {
  const W = 7, D = 6, F = 0.15, H = 2.95;
  k.slab(-W / 2, -D / 2, W / 2, D / 2, F, F);
  k.shell(W, D, 0, H, {
    front: [door(1.5), win(5)], back: [win(2), win(5)], left: [win(3)], right: [win(3)],
  });
  k.wall(0.8, -D / 2 + T, 0.8, D / 2 - T, F, H - F, [door(3.8, 0)], 'thin'); // two rooms
  k.slab(-W / 2, -D / 2, W / 2, D / 2, H + 0.15, 0.15); // ceiling
  // Living room on the left, bedroom on the right.
  k.table(-1.6, -1.0, F); k.chair(-1.6, -1.75, F, 1); k.chair(-1.6, -0.25, F, 3);
  k.cupboard(-3.05, 1.5, F, 0.5, 1.2);
  k.sofa(-1.2, 2.3, F, 3);
  k.bed(2.6, -1.6, F, false);
  k.cupboard(1.6, -2.55, F, 1.0, 0.5);
  k.gable(W, D, H + 0.15, 1.5);
  return { size: [W, H + 1.8, D] };
}

function house2(k) {
  const W = 7, D = 9, F0 = 0.15, F1 = 3.15, H = 6.15;
  k.slab(-W / 2, -D / 2, W / 2, D / 2, F0, F0);
  k.shell(W, D, 0, H, {
    front: [win(2.3), door(5.0), win(2.3, F1), win(5.0, F1)],
    back: [win(2.0), door(5.0), win(2.0, F1), win(5.0, F1)],
    left: [win(7.0), win(2.0, F1), win(7.0, F1)],
    right: [win(2.5), win(6.5), win(2.5, F1), win(6.5, F1)],
  });
  // Stairs up the left wall, from the back of the house to the front; the hole in the floor above
  // them, with a railing round it upstairs.
  const sx = -W / 2 + T + 0.5;
  k.flight(sx, -3.9, 1, F0, 18, (F1 - F0) / 18);
  const hole = [-W / 2 + T, -2.3, -2.25, 1.14];
  k.slab(-W / 2, -D / 2, W / 2, D / 2, F1, 0.2, hole);
  k.rail(-2.25, -2.3, -2.25, 1.14, F1);
  k.rail(-W / 2 + T, -2.3, -2.25, -2.3, F1);
  // Partitions with doors, downstairs and up.
  k.wall(1.0, -D / 2 + T, 1.0, D / 2 - T, F0, F1 - 0.2 - F0, [door(5.6, 0)], 'thin');
  k.wall(1.0, -D / 2 + T, 1.0, D / 2 - T, F1, H - 0.15 - F1, [door(3.0, 0)], 'thin');
  k.slab(-W / 2, -D / 2, W / 2, D / 2, H, 0.15); // ceiling
  // Downstairs: dining room and kitchen; upstairs: two bedrooms.
  k.table(-0.6, 2.6, F0); k.chair(-1.25, 2.6, F0, 0); k.chair(0.05, 2.6, F0, 2);
  k.cupboard(-0.8, -4.05, F0, 1.4, 0.45);
  k.cupboard(3.0, -1.2, F0, 0.6, 2.2, 0.9); k.cupboard(3.0, -3.3, F0, 0.6, 1.0);
  k.bed(-0.8, 3.3, F1, true); k.cupboard(-0.8, -4.05, F1, 1.2, 0.5);
  k.bed(2.6, -2.9, F1, false); k.table(2.4, 2.6, F1, 0.9, 0.6);
  k.gable(W, D, H, 1.8);
  return { size: [W, H + 2, D] };
}

function shop(k) {
  const W = 10, D = 8, F = 0.15, H = 3.55, R = H + 0.2;
  k.slab(-W / 2, -D / 2, W / 2, D / 2, F, F);
  k.shell(W, D, 0, H, {
    front: [door(1.5), { c: 6.3, w: 3.6, y: F + 0.6, h: 2.1 }], // the door and the big shop window
    back: [win(3.5), door(8.0)],
    left: [win(5.5)], right: [win(5.5)],
  });
  // The storeroom at the back.
  k.wall(-W / 2 + T, -1.5, W / 2 - T, -1.5, F, H - F, [door(2.0, 0)], 'thin');
  // The shop: a counter, shelves along the wall and an aisle; crates in the storeroom.
  k.cupboard(2.4, 0.4, F, 3.0, 0.6, 1.0);
  k.shelves(-4.6, 1.3, F, 3.4, false); k.shelves(-1.6, 1.2, F, 2.4, false);
  k.crate(-4.2, -3.5, F); k.crate(-3.35, -3.5, F); k.crate(-4.2, -3.5, F + 0.8); k.crate(1.6, -3.5, F, 0.7);
  k.shelves(0.0, -3.7, F, 2.6, true);
  // Flat roof with a parapet, and a ladder up the back wall.
  k.slab(-W / 2, -D / 2, W / 2, D / 2, R, 0.2);
  const x0 = -W / 2 + 0.1, x1 = W / 2 - 0.1, z0 = -D / 2 + 0.1, z1 = D / 2 - 0.1;
  for (const [a, b, c, d] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) k.wall(a, b, c, d, R, 0.8, [], 'wall');
  k.ladder(-3.6, -D / 2, 1, 0, R, 0.85);
  return { size: [W, R + 0.8, D] };
}

function block(k) {
  const W = 10, D = 10, S = 3.0, f = (n) => 0.15 + S * n, ROOF = f(3);
  k.slab(-W / 2, -D / 2, W / 2, D / 2, f(0), 0.15);
  const winRow = (y) => ({ front: [win(1.8, y), win(6.5, y), win(8.4, y)], back: [win(1.8, y), win(5.2, y)], left: [win(2.5, y), win(7.5, y)], right: [win(8.0, y)] });
  const opens = { front: [], back: [], left: [], right: [] };
  for (let n = 0; n < 3; n++) for (const [side, list] of Object.entries(winRow(f(n)))) opens[side].push(...list);
  opens.front.push(door(4.4)); // the way in
  k.shell(W, D, 0, ROOF, opens);
  // The stairwell in the back right corner: two flights a storey with a landing between them and
  // a wall up the middle, from the ground to the roof.
  const ex = W / 2 - T; // inner face of the right wall
  for (let n = 0; n < 3; n++) {
    const y = f(n);
    k.flight(ex - 0.5, -3.4, 1, y, 9, 1.5 / 9, 0.28, 1.0, 0.4);
    k.box('floor', 2.4, y + 1.3, -0.88, ex, y + 1.5, 0.32); // landing
    k.flight(2.95, -0.88, 3, y + 1.5, 9, 1.5 / 9, 0.28, 1.0, 0.4);
    k.box('wall', 3.45, y, -3.4, ex - 1.0, y + S, -0.88); // the wall up the middle
    if (n > 0) k.slab(-W / 2, -D / 2, W / 2, D / 2, y, 0.2, [2.4, -3.4, ex, 0.4]);
    // Furniture: a kitchen table and a bed (or a sofa downstairs) on the left; a table on the right.
    k.table(-3.0, 1.6, y); k.chair(-3.0, 0.85, y, 1); k.chair(-3.0, 2.35, y, 3);
    if (n === 0) k.sofa(-3.0, 4.3, y, 3); else k.bed(-3.3, -3.7, y, true);
    k.cupboard(-4.5, -1.2, y, 0.5, 1.2);
    k.table(1.5, 2.8, y, 1.4, 0.8); k.cupboard(4.5, 3.4, y, 0.5, 1.4);
    // Rooms: a partition with a door on every floor.
    k.wall(-1.0, -D / 2 + T, -1.0, D / 2 - T, y, S - 0.2, [door(5.0, 0)], 'thin');
  }
  k.wall(2.4, -3.4, 2.4, 0.4, 0, ROOF); // the stairwell's side wall (its open end faces the rooms)
  k.wall(2.4, 0.4, ex + 0.1, 0.4, 0, ROOF);
  k.slab(-W / 2, -D / 2, W / 2, D / 2, ROOF, 0.2, [2.4, -3.4, ex, 0.4]);
  // Parapet, and the hut over the stairs with its door onto the roof.
  const p0 = -W / 2 + 0.1, p1 = W / 2 - 0.1;
  for (const [a, b, c, d] of [[p0, p0, p1, p0], [p0, p1, p1, p1], [p0, p0, p0, p1], [p1, p0, p1, p1]]) k.wall(a, b, c, d, ROOF, 1.0);
  k.wall(2.3, -D / 2 + T, 2.3, 0.5, ROOF, 2.6, [door(0.75, 0)]);
  k.wall(2.3, 0.5, ex, 0.5, ROOF, 2.6);
  k.wall(2.3, -D / 2 + 0.1, W / 2 - 0.1, -D / 2 + 0.1, ROOF, 2.6); // its back and side, over the parapet
  k.wall(W / 2 - 0.1, -D / 2 + 0.1, W / 2 - 0.1, 0.5, ROOF, 2.6);
  k.slab(2.2, -D / 2 + 0.1, W / 2 - 0.1, 0.6, ROOF + 2.75, 0.15);
  return { size: [W, ROOF + 2.9, D] };
}

const KINDS = { house1, house2, shop, block };
// Which buildings stand on the field (with their wall colours).
const PLAN = [
  ['house1', 0xe3d9c6], ['house1', 0xd2c6ae], ['house2', 0xe6dccd], ['house2', 0xc9c2b2],
  ['shop', 0xd8d0c0], ['shop', 0xc8cfc9], ['block', 0xcfc7b6],
];

let MAT = null;
function materials() {
  if (MAT) return MAT;
  const t = textures();
  MAT = {
    floor: new THREE.MeshStandardMaterial({ map: t.concrete, roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ map: t.tiles, roughness: 0.8 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x45403a, roughness: 0.6, metalness: 0.3 }),
    door: new THREE.MeshStandardMaterial({ map: t.wood, color: 0x6b4a32, roughness: 0.7 }),
    handle: new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.35, metalness: 0.8 }),
    furn: new THREE.MeshStandardMaterial({ map: t.wood, color: 0x7d5f42, roughness: 0.75 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x5a6672, roughness: 1 }),
    crate: new THREE.MeshStandardMaterial({ map: t.wood, color: 0xa98a5c, roughness: 0.85 }),
  };
  return MAT;
}

export function makeBuildings() {
  const mats = materials(), tex = textures();
  return PLAN.map(([kind, color], i) => {
    const k = new Kit();
    const { size } = KINDS[kind](k);
    const wallMat = new THREE.MeshStandardMaterial({ map: tex.plaster, color, roughness: 0.95 });
    const meshes = [];
    const solid = [];
    for (const [cat, list] of Object.entries(k.parts)) {
      if (!list.length) continue;
      const g = mergeGeometries(list.map((q) => { for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); return q; }));
      const m = new THREE.Mesh(g, cat === 'wall' || cat === 'thin' ? wallMat : mats[cat]);
      m.castShadow = m.receiveShadow = true;
      meshes.push(m);
      solid.push(g);
    }
    // The plaster partitions on their own too: a bullet goes through them (not the outer walls).
    const thin = k.parts.thin.length ? mergeGeometries(k.parts.thin.map((g) => { const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); return c; })) : null;
    return { name: `${kind}_${i + 1}`, kind, size, meshes, thin, solid: mergeGeometries(solid.map((g) => { const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); return c; })), doors: k.doors, ladders: k.ladders };
  });
}
export const doorMaterials = () => materials();
