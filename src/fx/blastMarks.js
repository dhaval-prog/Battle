// What a grenade does to the furniture (the sofas, the TV unit, the TV; never the room's walls or floor, nor the
// shipping container). Where it breaks it, and how, is world/blastHole.js (findHole: the same on the
// multiplayer server; how big by the blast's physics and what it's made of; shaped by how it hit): a hole you
// can walk into, one right through a board, or a shallow dent. The furniture's collision is carved out to it (Solids.carve: a lumpy hollow you can stand in), and here
// what you see: the same hole cut out of the furniture's meshes, a little raggedly; its insides
// (fx/blastInsides.js: the scorched foam or chipboard of its wall, the torn edge with flaps of fabric or
// splinters, a sofa's broken frame slats and springs, embers dying away); a sofa's top over it sagging; the bits
// cut out flying off as chunks, with crumbs of foam or splinters and in a sofa tufts of stuffing floating down,
// all left lying where they fall; a burnt rim round the opening and rips running out from it; smoke curling out
// of it for a while; a burst of what it's made of, dust and smoke, the fragments' pocks all round, and the TV's
// screen shattered if it's close. Put back as new for the next match (clear()).
//   new BlastMarks(scene, { solids, impacts, surfaceAt, pieces }) -> { blast(at, quiet), update(dt), clear(),
//   inHollow(p), debrisAt(p) }
//   surfaceAt(p, dir) -> { normal, kind } ('fabric' a sofa, 'wood' the TV unit or the TV); pieces() -> [{ mesh,
//   material }] the furniture's meshes (not the TV's glass) and their own (unfaded) materials.
import * as THREE from 'three';
import { findHole, BLAST as HOLE, BLAST_DIRS, holeBump, outOf } from '../world/blastHole.js';
import { wallMesh, rim, rips, innards, embers, insideColor } from './blastInsides.js';

export const BLAST = {
  grain: 0.22, // m: the meshes are cut into triangles this small round the hole (a clean ragged edge)
  chunks: 9, keep: 90, // lumps flying off a blast; how many are left lying about (the oldest go)
  crumbs: { fabric: 26, wood: 30, plastic: 16, cap: 500 }, // crumbs of foam, splinters, shards thrown out; how many lie about
  fluff: { hole: 40, dent: 12, cap: 300 }, // tufts of stuffing floating down from a sofa
  sag: 0.28, // m: a sofa's top over a hole sinks this much
  smoke: { life: 16, every: 0.45 }, // s: smoke curls out of a hole this long, a wisp every so often
  shrapnel: { rays: 90, reach: 7, near: 1.4, most: 30 }, // fragments: looked for this many ways, out to this far; every one
  // nearer than `near` m leaves a pock, further fewer (as 1 / distance^2); at most this many
  reach2: 5.2, // m: the TV's screen and pocks looked for this far
  max: 48, // marks kept (the oldest go first)
  debris: { fabric: 6, wood: 5, plastic: 4 }, // bursts of bits (fx/impacts.js hits) round the hole
};

// Shot through: every bullet that hits the furniture wears it where it hits (power: a pistol or Thompson round
// 1, a sniper's 3), and once `need` have hit near the same spot (within `near` m) that part of it breaks right
// out: a hole r m across (the sofa's foam, the TV unit's board, the TV's plastic), through a board thinner than
// `thin` times that, the bits flying off. No scorch, smoke or embers (that's a grenade's). Offline (main.js).
export const BULLET_BREAK = { need: 4, near: 0.8, r: [0, 1.0, 0.8, 0.6], thin: 1.6, grain: 0.2, keep: 40 };

// The scorched hole: a ragged black middle, a charred frayed rim, soot fading out round it.
function scorchTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2;
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const soot = g.createRadialGradient(m, m, S * 0.12, m, m, m);
  soot.addColorStop(0, 'rgba(12,10,8,1)'); soot.addColorStop(0.5, 'rgba(22,18,14,0.85)');
  soot.addColorStop(0.8, 'rgba(35,28,20,0.45)'); soot.addColorStop(1, 'rgba(40,32,24,0)');
  g.fillStyle = soot; g.fillRect(0, 0, S, S);
  // Streaks thrown out from the middle.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, r0 = S * 0.18, r1 = S * (0.3 + rnd() * 0.18);
    g.strokeStyle = `rgba(15,12,10,${0.2 + rnd() * 0.35})`; g.lineWidth = 1 + rnd() * 4;
    g.beginPath(); g.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0); g.lineTo(m + Math.cos(a) * r1, m + Math.sin(a) * r1); g.stroke();
  }
  // The burnt rim round the hole (the hole itself is cut in the surface: the middle is left clear).
  const ragged = (r, j) => { g.beginPath(); for (let k = 0; k <= 36; k++) { const a = (k / 36) * Math.PI * 2, q = r * (1 - j / 2 + j * rnd()); g[k ? 'lineTo' : 'moveTo'](m + Math.cos(a) * q, m + Math.sin(a) * q); } g.closePath(); };
  g.fillStyle = 'rgba(6,5,4,1)'; ragged(S * 0.4, 0.15); g.fill();
  g.fillStyle = 'rgba(70,45,25,0.9)'; ragged(S * 0.36, 0.12); g.fill();
  // Frayed threads and burnt flecks over the rim.
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, r = S * (0.15 + rnd() * 0.14);
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,85,50,0.7)' : 'rgba(0,0,0,0.8)';
    g.fillRect(m + Math.cos(a) * r, m + Math.sin(a) * r, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  g.globalCompositeOperation = 'destination-out'; // (the middle clear: the hole's own edge shows)
  g.beginPath(); g.arc(m, m, S * 0.3, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// (the decal is MARK times the hole's radius, half across: the clear middle, S * 0.3 of S * 0.5, comes to
// 0.9 of the hole's radius, so the burnt rim starts just inside the hole's ragged edge and runs out past it)
const MARK = 1.5;

// One vertex's value of attribute a (any item size).
const read = (a, i, k) => (a.isInterleavedBufferAttribute || a.normalized ? (k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i)) : a.array[i * a.itemSize + k]);
// Cuts the hole out of geometry g (local space: centre c; edge(x, y, z): the hole's radius that way from it; reach:
// the most that is; `grain` long edges at most). Changes g in place (its copies share it), keeping its first state in g.userData.orig.
// Returns the cut-out triangles' points and normals (local), 9 numbers a triangle, or null if none.
function carve(g, c, edge, reach, grain) {
  const names = Object.keys(g.attributes), A = names.map((n) => g.attributes[n]);
  const pi = names.indexOf('position'), ni = names.indexOf('normal');
  if (pi < 0) return null;
  const out = A.map(() => []), cutP = [], cutN = [];
  const idx = g.index, n = idx ? idx.count : A[pi].count;
  const vert = (i) => A.map((a) => { const v = []; for (let k = 0; k < a.itemSize; k++) v.push(read(a, i, k)); return v; });
  const mid = (u, v) => u.map((x, j) => { const w = x.map((y, k) => (y + v[j][k]) / 2); if (j === ni) { const l = Math.hypot(w[0], w[1], w[2]) || 1; w[0] /= l; w[1] /= l; w[2] /= l; } return w; });
  const P = (v) => v[pi], d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const g2 = grain * grain;
  const keep = (...vs) => { for (const v of vs) v.forEach((x, j) => out[j].push(...x)); };
  let cut = 0;
  const tri = (a, b, e, depth) => {
    const pa = P(a), pb = P(b), pe = P(e);
    // (nearest point of its box to the middle: further than the hole reaches, left whole)
    let dd = 0;
    for (let k = 0; k < 3; k++) { const lo = Math.min(pa[k], pb[k], pe[k]), hi = Math.max(pa[k], pb[k], pe[k]); const q = c[k] < lo ? lo - c[k] : c[k] > hi ? c[k] - hi : 0; dd += q * q; }
    if (dd > reach * reach) { keep(a, b, e); return; }
    const inside = (q) => { const x = q[0] - c[0], y = q[1] - c[1], z = q[2] - c[2]; return Math.hypot(x, y, z) < edge(x, y, z) * 0.98; };
    if (inside(pa) && inside(pb) && inside(pe)) { cut++; cutP.push(...pa, ...pb, ...pe); if (ni >= 0) cutN.push(...a[ni], ...b[ni], ...e[ni]); else cutN.push(0, 1, 0, 0, 1, 0, 0, 1, 0); return; } // (wholly inside: gone whole)
    if (depth < 8 && Math.max(d2(pa, pb), d2(pb, pe), d2(pe, pa)) > g2) {
      const ab = mid(a, b), be = mid(b, e), ea = mid(e, a);
      tri(a, ab, ea, depth + 1); tri(ab, b, be, depth + 1); tri(ea, be, e, depth + 1); tri(ab, be, ea, depth + 1);
      return;
    }
    const x = (pa[0] + pb[0] + pe[0]) / 3 - c[0], y = (pa[1] + pb[1] + pe[1]) / 3 - c[1], z = (pa[2] + pb[2] + pe[2]) / 3 - c[2];
    if (Math.hypot(x, y, z) > edge(x, y, z)) { keep(a, b, e); return; }
    cut++;
    cutP.push(...pa, ...pb, ...pe);
    if (ni >= 0) cutN.push(...a[ni], ...b[ni], ...e[ni]); else cutN.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  };
  const PA = A[pi], R2 = reach * reach;
  const copy = (i) => A.forEach((a, j) => { for (let k = 0; k < a.itemSize; k++) out[j].push(read(a, i, k)); });
  for (let t = 0; t < n; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    // (most of the mesh is nowhere near: copied as it is)
    let dd = 0;
    for (let k = 0; k < 3; k++) { const a = read(PA, i0, k), b = read(PA, i1, k), e = read(PA, i2, k), lo = Math.min(a, b, e), hi = Math.max(a, b, e); const q = c[k] < lo ? lo - c[k] : c[k] > hi ? c[k] - hi : 0; dd += q * q; }
    if (dd > R2) { copy(i0); copy(i1); copy(i2); continue; }
    tri(vert(i0), vert(i1), vert(i2), 0);
  }
  if (!cut) return null;
  g.userData.orig ??= { attrs: { ...g.attributes }, index: g.index };
  names.forEach((nm, j) => g.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(out[j]), A[j].itemSize)));
  g.setIndex(null);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return { pos: cutP, nrm: cutN };
}

// A material's colour as it looks (its texture's average times its colour), for bits of it with no texture.
const looks = new WeakMap();
function lookOf(m) {
  if (!m) return new THREE.Color(0x555555);
  if (looks.has(m)) return looks.get(m);
  const c = (m.color ?? new THREE.Color(1, 1, 1)).clone(), img = m.map?.image;
  try {
    if (img && typeof document !== 'undefined') {
      const k = document.createElement('canvas'); k.width = k.height = 8;
      const g = k.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      c.multiply(new THREE.Color().setRGB(r / 64 / 255, gg / 64 / 255, b / 64 / 255, THREE.SRGBColorSpace));
    }
  } catch { /* (a texture we can't read: its colour) */ }
  looks.set(m, c);
  return c;
}

// Small bits thrown about and left lying (crumbs of foam, splinters, tufts of stuffing): one instanced mesh of
// `cap` (the oldest reused); each falls (drift: slowly, swaying, like a tuft of stuffing) and settles.
class Bits {
  constructor(scene, geo, mat, cap) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.list = []; this.next = 0; this.cap = cap;
  }
  add(pos, vel, scale, drift = false) {
    const b = { pos: pos.clone(), vel: vel.clone(), rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: new THREE.Vector3().randomDirection().multiplyScalar(drift ? 2 : 12), scale, drift, rest: false, t: Math.random() * 6 };
    if (this.list.length < this.cap) this.list.push(b); else this.list[this.next] = b;
    this.next = (this.next + 1) % this.cap;
    this.mesh.count = this.list.length;
  }
  update(dt, floorAt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    let moved = false;
    this.list.forEach((b, i) => {
      if (!b.rest) {
        moved = true; b.t += dt;
        if (b.drift) { // (light: it floats down, swaying)
          b.vel.multiplyScalar(Math.exp(-2.5 * dt)); b.vel.y = Math.max(b.vel.y - 2 * dt, -0.45);
          b.pos.x += Math.sin(b.t * 2.3) * 0.25 * dt; b.pos.z += Math.cos(b.t * 1.9) * 0.25 * dt;
        } else b.vel.y -= 9.8 * dt;
        b.pos.addScaledVector(b.vel, dt);
        b.rot.x += b.spin.x * dt; b.rot.y += b.spin.y * dt; b.rot.z += b.spin.z * dt;
        const fl = floorAt(b.pos.x, b.pos.z, b.pos.y + 0.3) + b.scale.y * 0.4;
        if (b.pos.y < fl) {
          b.pos.y = fl;
          if (!b.drift && b.vel.y < -2) { b.vel.y *= -0.2; b.vel.x *= 0.4; b.vel.z *= 0.4; b.spin.multiplyScalar(0.3); }
          else { b.rest = true; b.rot.x = (Math.random() - 0.5) * 0.4; b.rot.z = (Math.random() - 0.5) * 0.4; } // (lying flat)
        }
      }
      this.mesh.setMatrixAt(i, m.compose(b.pos, q.setFromEuler(b.rot), b.scale));
    });
    if (moved || this.dirty) { this.mesh.instanceMatrix.needsUpdate = true; this.dirty = false; }
  }
  near(p, r) { return this.list.some((b) => b.rest && !b.drift && Math.abs(b.pos.x - p.x) < r && Math.abs(b.pos.z - p.z) < r && Math.abs(b.pos.y - p.y) < 0.5); }
  clear() { this.list.length = 0; this.next = 0; this.mesh.count = 0; }
}

// Two ways along a face of normal n.
function basisOf(n) {
  const e1 = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(n).normalize() : new THREE.Vector3(1, 0, 0).cross(n).normalize();
  return [e1, n.clone().cross(e1).normalize()];
}
// A chunk blown off, about `size` across: a sofa's a lumpy wad of foam with a patch of its cover on top; the TV
// unit's a broken bit of board, veneer on top, chipboard at its broken ends.
const lumpMats = {};
function lump(kind, color, size) {
  let geo;
  if (kind !== 'fabric') {
    geo = new THREE.BoxGeometry(1, kind === 'plastic' ? 0.06 : 0.12, 0.6, 3, 1, 2).toNonIndexed();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.45) p.setX(i, p.getX(i) * (0.6 + Math.random() * 0.5)); // (splintered ends)
  } else {
    geo = new THREE.IcosahedronGeometry(0.5, 1).toNonIndexed();
    const p = geo.attributes.position;
    const k = new Map(); // (each corner moved the same wherever it's shared)
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!k.has(key)) k.set(key, 0.75 + Math.random() * 0.4);
      const f = k.get(key);
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f);
    }
  }
  geo.scale(size, size, size);
  const p = geo.attributes.position, col = [], top = kind !== 'fabric' ? 0.02 * size : 0.12 * size;
  const cover = kind === 'wood' ? new THREE.Color(0.16, 0.11, 0.08) : kind === 'plastic' ? new THREE.Color(0.05, 0.05, 0.055) : color, inside = insideColor[kind];
  for (let i = 0; i < p.count; i += 3) { // (a face up top: the cover; the rest: what's inside)
    const c = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 > top ? cover : inside;
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, (lumpMats.m ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
  m.castShadow = m.receiveShadow = true;
  geo.computeBoundingBox();
  m.userData.lift = size * (kind !== 'fabric' ? 0.06 : 0.3); // (resting: its middle this high)
  return m;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _w = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

export class BlastMarks {
  // (o: { solids, impacts, surfaceAt, pieces }, read when a blast happens: getters where they're made later)
  constructor(scene, o) {
    this.o = o;
    const mat = new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, BLAST.max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.marks = [];
    this.chunks = []; // the bits blown off: { mesh, vel, spin, rest }
    this.holes = []; // { h, kind, age, parts: [the wall, the rim, the innards, embers] }
    this.wear = []; // where bullets have hit the furniture: { p, n } (BULLET_BREAK)
    this.cut = new Set(); // the geometries holed or sagged (to put back)
    this.scene = scene;
    this.crumbs = { // (crumbs of foam; splinters; tufts of stuffing)
      fabric: new Bits(scene, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: insideColor.fabric, roughness: 1, flatShading: true }), BLAST.crumbs.cap),
      wood: new Bits(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: insideColor.wood, roughness: 0.9 }), BLAST.crumbs.cap),
      plastic: new Bits(scene, new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: insideColor.plastic, roughness: 0.5, flatShading: true }), 200),
      fluff: new Bits(scene, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xf3ecd6, roughness: 1, transparent: true, opacity: 0.85 }), BLAST.fluff.cap),
    };
  }

  // A grenade went off at `at` (quiet: only what it left, nothing thrown about; a blast from before you joined).
  blast(at, quiet = false) {
    const S = this.o.solids;
    if (!S) return;
    let tv = null;
    for (const dir of BLAST_DIRS) {
      const t = S.ray(at, dir, BLAST.reach2, 'solid');
      if (t === Infinity || !S.furn[S.lastId]) continue;
      const pane = S.paneOf(S.lastId);
      if (pane) { if (t < HOLE.tv && !pane.broken && (!tv || t < tv.t)) tv = { pane, t, dir }; continue; }
    }
    if (tv) S.breakPane(tv.pane, at.clone().addScaledVector(tv.dir, tv.t), tv.dir);
    // The hole (the same as everyone's: the collision carved out to it, then the meshes).
    const h = findHole(S, at);
    if (h) {
      const kind = h.mat === 2 ? 'wood' : h.mat === 3 ? 'plastic' : 'fabric', dent = h.kind === 'dent', hit = kind === 'plastic' ? 'wood' : kind;
      const wall = S.carve(h.c, h.r, HOLE.grain, h.bump, h.mat);
      const color = this._break(h, wall, kind, at, quiet);
      this._mark(h.p, h.n, h.r * MARK * 2 * (dent ? 0.8 : 1));
      if (!quiet) {
        // What it's made of, flying out of it (a ring of hits round the hole), and a slow smoke over it.
        const size = h.r * 1.7;
        for (let i = 0; i < BLAST.debris[kind] * (dent ? 0.5 : 1); i++) {
          _q.setFromUnitVectors(Z, h.n);
          _d.set(Math.cos(i * 2.4), Math.sin(i * 2.4), 0).multiplyScalar(size * 0.4 * Math.random()).applyQuaternion(_q);
          this.o.impacts.hit(_p.copy(h.p).add(_d), h.n, hit, null, false);
        }
        this.o.impacts.smoke.spawn({ pos: h.p.clone().addScaledVector(h.n, 0.1), vel: h.n.clone().multiplyScalar(0.25).setY(0.35), drag: 0.8, size: size * 0.8, life: 3.5, tile: 0, spin: 0.3, color: [0.18, 0.17, 0.16], alpha: 0.45, grow: 2 });
        this._throw(h, kind, color);
      }
    }
    if (!quiet) this._shrapnel(at);
  }

  // A bullet hit the furniture at p going along dir (BULLET_BREAK). Returns true if that part broke out.
  bullet(p, dir, power = 1) {
    const S = this.o.solids, B = BULLET_BREAK;
    if (!S) return false;
    let w = this.wear.find((x) => x.p.distanceTo(p) < B.near);
    if (!w) { w = { p: p.clone(), n: 0 }; this.wear.push(w); if (this.wear.length > B.keep) this.wear.shift(); }
    w.n += power;
    if (w.n < B.need) return false;
    this.wear.splice(this.wear.indexOf(w), 1);
    // The face there (as it is now: an earlier hole may have taken it).
    const from = p.clone().addScaledVector(dir, -0.5), t = S.ray(from, dir, 1.4, 'solid');
    if (t === Infinity || !S.furn[S.lastId] || S.see[S.lastId] !== 0) return false;
    const mat = S.furn[S.lastId], n = S.lastNormal.clone();
    if (n.dot(dir) > 0) n.negate();
    const hp = from.addScaledVector(dir, t), r0 = B.r[mat] ?? B.r[1];
    const T = outOf(S, hp.clone().addScaledVector(n, -0.02), n.clone().negate(), 4) + 0.02; // (how thick it is there)
    const through = T < r0 * B.thin, r = through ? Math.max(r0, T * 0.8) : r0;
    const c = through ? hp.clone().addScaledVector(n, -T / 2) : hp.clone().addScaledVector(n, -0.3 * r);
    const seed = ((Math.round(hp.x * 100) * 0.0129898 + Math.round(hp.y * 100) * 0.0478233 + Math.round(hp.z * 100) * 0.0731) % 6.283) || 1;
    const h = { p: hp, n, t: 0.5, c, r, rp: r, kind: through ? 'through' : 'hole', mat, seed, dir: dir.clone(), floorY: -Infinity, bullet: true };
    h.bump = holeBump(seed);
    const kind = mat === 2 ? 'wood' : mat === 3 ? 'plastic' : 'fabric', hit = kind === 'plastic' ? 'wood' : kind;
    const wall = S.carve(h.c, h.r, B.grain, h.bump, h.mat);
    const color = this._break(h, wall, kind, hp, false);
    for (let i = 0; i < BLAST.debris[kind]; i++) {
      _q.setFromUnitVectors(Z, n);
      _d.set(Math.cos(i * 2.4), Math.sin(i * 2.4), 0).multiplyScalar(r * 0.6 * Math.random()).applyQuaternion(_q);
      this.o.impacts.hit(_p.copy(hp).add(_d), n, hit, null, false);
    }
    this._throw(h, kind, color);
    return true;
  }

  // The fragments: small pocks on whatever's round it (the furniture, the walls, the floor), every way out
  // from it, thick near it and thinning out with distance (fewer the further: as 1 / distance^2).
  _shrapnel(at) {
    const S = this.o.solids, X = BLAST.shrapnel, d = new THREE.Vector3(), spin = Math.random() * 6.283;
    let n = 0;
    for (let i = 0; i < X.rays && n < X.most; i++) {
      const y = 1 - (2 * (i + 0.5)) / X.rays, r = Math.sqrt(1 - y * y), a = i * 2.399963 + spin;
      d.set(Math.cos(a) * r, y, Math.sin(a) * r);
      const t = S.ray(at, d, X.reach, 'solid');
      if (t === Infinity || t < 0.3 || Math.random() > (X.near / t) ** 2) continue;
      const p = at.clone().addScaledVector(d, t), sf = this.o.surfaceAt(p, d);
      if (!sf) continue;
      this.o.impacts.hit(p, sf.normal, sf.kind, d.clone(), true);
      n++;
    }
  }

  _mark(p, n, size) {
    if (this.marks.length >= BLAST.max) this.marks.shift();
    _q.setFromUnitVectors(Z, n).multiply(_q2.setFromAxisAngle(Z, Math.random() * Math.PI * 2));
    this.marks.push(new THREE.Matrix4().compose(p.clone().addScaledVector(n, 0.01), _q.clone(), new THREE.Vector3(size, size, 1)));
    this.marks.forEach((m, i) => this.mesh.setMatrixAt(i, m));
    this.mesh.count = this.marks.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // The hole (h: findHole's) cut out of every piece of furniture it reaches, a little past the hollow you can go
  // into (its lumps, raggedly); the hollow's wall (Solids.carve's) and its insides put in; a sofa's top over it
  // sagging; the cut-out bits thrown off as chunks. Returns the colour of what it went into.
  _break(h, wall, kind, at, quiet) {
    const { c, n, r } = h, p = h.p, seed = h.seed, removed = [];
    for (const { mesh, material } of this.o.pieces()) {
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sc = mesh.getWorldScale(_d).x, wc = _p.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
      if (wc.distanceTo(c) > g.boundingSphere.radius * sc + r * 1.5) continue;
      const lc = mesh.worldToLocal(c.clone()), M = mesh.matrixWorld;
      const edge = (x, y, z) => { // (ragged, and never inside the hollow you can go into)
        _w.set(x, y, z).transformDirection(M);
        return (r * h.bump(_w.x, _w.z, _w.y) * (1.04 + 0.05 * Math.sin(_w.x * 5.3 + seed) * Math.cos(_w.y * 4.1 - seed) + 0.03 * Math.sin(_w.z * 9.7 + seed * 2.3))) / sc;
      };
      const got = carve(g, [lc.x, lc.y, lc.z], edge, (r * h.bump.max * 1.13) / sc, BLAST.grain / sc);
      if (!got) continue;
      this.cut.add(g);
      removed.push({ mesh, material, ...got });
    }
    removed.sort((a, b) => b.pos.length - a.pos.length);
    const color = lookOf(removed[0]?.material ?? this.o.pieces()[0]?.material);
    // What's left: the hollow's wall, the torn edge, a sofa's frame and springs, embers.
    const parts = [];
    if (wall.length) parts.push(wallMesh(wall, h, kind));
    parts.push(rim(h, kind, color, (x, z, y) => this.o.solids.groundAt(x, z, y)));
    parts.push(rips(h, kind, (o, d) => this.o.solids.ray(o, d, 1.2, 'solid')));
    if (kind === 'fabric' && h.kind === 'hole') parts.push(innards(h));
    if (!quiet && !h.bullet && wall.length) parts.push(embers(wall, h)); // (a bullet's: no embers, no smoke)
    for (const m of parts) this.scene.add(m);
    this.holes.push({ h, kind, age: quiet || h.bullet ? 99 : 0, puff: 0, parts });
    if (kind === 'fabric' && h.kind === 'hole') this._sag(h);
    if (quiet) return color;
    // The chunks: lumps of it blown off (a sofa's: foam with its cover on one side; the TV unit's: broken bits
    // of board), flying out of the hole, tumbling and left lying where they fall.
    const [e1, e2] = basisOf(n), N = Math.round(BLAST.chunks * (h.kind === 'dent' ? 0.4 : 1));
    for (let i = 0; i < N; i++) {
      const m = lump(kind, color, (0.14 + Math.random() * 0.22) * (r / 1.9));
      const a = (i / N) * Math.PI * 2 + Math.random(), rr = r * (0.2 + Math.random() * 0.5);
      m.position.copy(p).addScaledVector(e1, Math.cos(a) * rr).addScaledVector(e2, Math.sin(a) * rr).addScaledVector(n, 0.2);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(m);
      const out = m.position.clone().sub(p).normalize().multiplyScalar(2).add(n.clone().multiplyScalar(3 + Math.random() * 3));
      this.chunks.push({ mesh: m, vel: out.setY(out.y + 2 + Math.random() * 2), spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(10), lift: m.userData.lift });
      if (this.chunks.length > BLAST.keep) { const o = this.chunks.shift(); this.scene.remove(o.mesh); o.mesh.geometry.dispose(); } // (the oldest go)
    }
    return color;
  }

  // Crumbs of what it's made of thrown out of the hole, and in a sofa tufts of stuffing floating down.
  _throw(h, kind, color) {
    const N = BLAST.crumbs[kind] * (h.kind === 'dent' ? 0.35 : 1), small = Math.min(1.3, h.r / 1.9);
    const [e1, e2] = [new THREE.Vector3(), new THREE.Vector3()];
    e1.set(0, 1, 0).cross(h.n); if (e1.lengthSq() < 1e-4) e1.set(1, 0, 0); e1.normalize(); e2.copy(h.n).cross(e1);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * h.r * 0.7;
      const pos = h.p.clone().addScaledVector(e1, Math.cos(a) * rr).addScaledVector(e2, Math.sin(a) * rr).addScaledVector(h.n, 0.1);
      const vel = h.n.clone().multiplyScalar(2 + Math.random() * 4).addScaledVector(e1, (Math.random() - 0.5) * 4).addScaledVector(e2, (Math.random() - 0.5) * 4);
      vel.y += 1 + Math.random() * 2.5;
      const s = (0.04 + Math.random() * 0.1) * small;
      if (kind === 'wood') this.crumbs.wood.add(pos, vel, new THREE.Vector3(s * 0.35, s * 0.25, s * (2 + Math.random() * 3)));
      else if (kind === 'plastic') this.crumbs.plastic.add(pos, vel, new THREE.Vector3(s, s * 0.3, s * 1.2));
      else this.crumbs.fabric.add(pos, vel, new THREE.Vector3(s, s * 0.7, s * 0.9));
    }
    if (kind !== 'fabric') return;
    for (let i = 0; i < BLAST.fluff[h.kind === 'dent' ? 'dent' : 'hole']; i++) {
      const pos = h.p.clone().addScaledVector(e1, (Math.random() - 0.5) * h.r).addScaledVector(e2, (Math.random() - 0.5) * h.r).addScaledVector(h.n, 0.15);
      const vel = h.n.clone().multiplyScalar(1 + Math.random() * 2.5).addScaledVector(e1, (Math.random() - 0.5) * 2); vel.y += 1.5 + Math.random() * 2.5;
      const s = 0.025 + Math.random() * 0.04;
      this.crumbs.fluff.add(pos, vel, new THREE.Vector3(s, s * 0.6, s), true);
    }
  }

  // A sofa's top over a hole sinks a little (nothing under it now): what's above the hollow, round over it,
  // lowered, most right over its middle, none at the hole's own edge.
  _sag(h) {
    const { c, r } = h, top = c.y + r * h.bump.max * 1.1, wide = r * 1.6, v = new THREE.Vector3();
    for (const { mesh } of this.o.pieces()) {
      const g = mesh.geometry, P = g.attributes.position;
      if (!P || P.isInterleavedBufferAttribute) continue;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sc = mesh.getWorldScale(_d).x, wc = _p.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
      if (wc.distanceTo(c) > g.boundingSphere.radius * sc + wide + r * 2) continue;
      const inv = mesh.matrixWorld.clone().invert(), M = mesh.matrixWorld;
      let moved = null;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M);
        const dh = Math.hypot(v.x - c.x, v.z - c.z), up = v.y - top;
        if (dh > wide || up < 0 || up > r * 1.6) continue;
        const k = (1 - dh / wide) ** 2 * Math.min(1, up / (r * 0.5)) * Math.min(1, (r * 1.6 - up) / (r * 0.4));
        if (k <= 0) continue;
        if (!moved) { // (its first state kept, to put back; the positions copied before they're changed)
          g.userData.orig ??= { attrs: { ...g.attributes }, index: g.index };
          if (P === g.userData.orig.attrs.position) g.setAttribute('position', P.clone());
          moved = g.attributes.position;
          this.cut.add(g);
        }
        v.y -= BLAST.sag * k;
        v.applyMatrix4(inv);
        moved.setXYZ(i, v.x, v.y, v.z);
      }
      if (moved) { moved.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere(); }
    }
  }

  update(dt) {
    const S = this.o.solids;
    if (!S) return;
    const floorAt = (x, z, y) => S.groundAt(x, z, y);
    for (const c of this.chunks) {
      if (c.rest) continue;
      const m = c.mesh;
      c.vel.y -= 9.8 * dt;
      m.position.addScaledVector(c.vel, dt);
      m.rotation.x += c.spin.x * dt; m.rotation.y += c.spin.y * dt; m.rotation.z += c.spin.z * dt;
      const fl = floorAt(m.position.x, m.position.z, m.position.y + 0.3) + (c.lift ?? 0.05);
      if (m.position.y < fl) {
        m.position.y = fl;
        if (c.vel.y < -2) { c.vel.y *= -0.25; c.vel.x *= 0.5; c.vel.z *= 0.5; c.spin.multiplyScalar(0.4); }
        else { c.rest = true; m.rotation.x = (Math.random() - 0.5) * 0.3; m.rotation.z = (Math.random() - 0.5) * 0.3; } // (lying flat)
      }
    }
    for (const b of Object.values(this.crumbs)) b.update(dt, floorAt);
    // Each hole: smoke still curling out of it for a while, thinning; its embers dying.
    for (const H of this.holes) {
      if (H.age > BLAST.smoke.life + 1) continue;
      H.age += dt;
      for (const m of H.parts) if (m.userData.update && m.visible) m.visible = m.userData.update(H.age);
      if (H.age < BLAST.smoke.life && (H.puff -= dt) <= 0) {
        H.puff = BLAST.smoke.every * (0.7 + Math.random() * 0.6);
        const { h } = H, f = 1 - H.age / BLAST.smoke.life, s = h.kind === 'dent' ? 0.5 : 1;
        this.o.impacts.smoke.spawn({ pos: h.p.clone().addScaledVector(h.n, 0.05).add(_d.randomDirection().multiplyScalar(h.r * 0.4)), vel: h.n.clone().multiplyScalar(0.12).setY(0.3 + Math.random() * 0.15), drag: 0.5, size: (0.5 + Math.random() * 0.4) * s, life: 3.5 + Math.random() * 2, tile: 0, spin: 0.4, color: [0.3, 0.29, 0.28], alpha: (0.15 + 0.3 * f) * s, grow: 1.8 });
      }
    }
  }

  // Inside one of the hollows (p: where you stand)?
  inHollow(p) { return this.holes.some(({ h }) => h.kind !== 'dent' && _d.set(p.x, p.y + 0.9, p.z).distanceTo(h.c) < h.r * 1.05); }
  // On bits of it lying about? 'fabric' (foam crumbs, chunks of sofa), 'wood' (splinters, chunks of board) or null.
  debrisAt(p, r = 0.45) {
    if (this.crumbs.wood.near(p, r) || this.crumbs.plastic.near(p, r)) return 'wood';
    if (this.crumbs.fabric.near(p, r) || this.chunks.some((c) => c.rest && c.mesh.position.distanceTo(p) < r + 0.2)) return 'fabric';
    return null;
  }

  // Everything as new (a new match).
  clear() {
    this.marks.length = 0; this.mesh.count = 0; this.wear.length = 0;
    for (const g of this.cut) { const o = g.userData.orig; for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); for (const [k, a] of Object.entries(o.attrs)) g.setAttribute(k, a); g.setIndex(o.index); g.computeBoundingBox(); g.computeBoundingSphere(); delete g.userData.orig; }
    this.cut.clear();
    for (const H of this.holes) for (const m of H.parts) { this.scene.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.holes.length = 0;
    for (const c of this.chunks) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    this.chunks.length = 0;
    for (const b of Object.values(this.crumbs)) b.clear();
    this.o.solids?.uncarve();
  }
}
