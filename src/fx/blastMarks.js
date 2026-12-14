// What a grenade does to the furniture (the sofas, the TV unit, the TV; never the room's walls or floor, nor the
// shipping container): it blows a hole in the part of it nearest the blast that you can walk into. Where the
// hole is, and how big, is world/blastHole.js (findHole: the same on the multiplayer server); the furniture's
// collision is carved out to it (Solids.carve: a hollow you can stand in), and here what you see is: the
// same hole cut out of the furniture's meshes, the hollow's charred wall, the bits cut out flying off as
// chunks that tumble and fall, a burnt rim round the opening, a burst of what it's made of (stuffing or
// splinters), dust and smoke, a few shrapnel pocks round it, and the TV's screen shattered if it's close.
// Put back as new for the next match (clear()).
//   new BlastMarks(scene, { solids, impacts, surfaceAt, pieces }) -> { blast(at, quiet), update(dt), clear() }
//   surfaceAt(p, dir) -> { normal, kind } ('fabric' a sofa, 'wood' the TV unit or the TV); pieces() -> [{ mesh,
//   material }] the furniture's meshes (not the TV's glass) and their own (unfaded) materials.
import * as THREE from 'three';
import { findHole, BLAST as HOLE, BLAST_DIRS } from '../world/blastHole.js';

export const BLAST = {
  grain: 0.22, // m: the meshes are cut into triangles this small round the hole (a clean ragged edge)
  chunks: 7, life: 3.2, // pieces flying off; s they last (then shrink away)
  pocks: 5, reach2: 4, // shrapnel pocks, on furniture this near
  max: 48, // marks kept (the oldest go first)
  debris: { fabric: 6, wood: 5 }, // bursts of bits (fx/impacts.js hits) round the hole
};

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
// Cuts the hole out of geometry g (local space: centre c, radius r, `grain` long edges at most, seed: the
// ragged edge). Changes g in place (its copies share it), keeping its first state in g.userData.orig.
// Returns the cut-out triangles' points and normals (local), 9 numbers a triangle, or null if none.
function carve(g, c, r, grain, seed) {
  const names = Object.keys(g.attributes), A = names.map((n) => g.attributes[n]);
  const pi = names.indexOf('position'), ni = names.indexOf('normal');
  if (pi < 0) return null;
  const out = A.map(() => []), cutP = [], cutN = [];
  const idx = g.index, n = idx ? idx.count : A[pi].count;
  const vert = (i) => A.map((a) => { const v = []; for (let k = 0; k < a.itemSize; k++) v.push(read(a, i, k)); return v; });
  const mid = (u, v) => u.map((x, j) => { const w = x.map((y, k) => (y + v[j][k]) / 2); if (j === ni) { const l = Math.hypot(w[0], w[1], w[2]) || 1; w[0] /= l; w[1] /= l; w[2] /= l; } return w; });
  const P = (v) => v[pi], d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const reach = r * 1.3, g2 = grain * grain;
  const keep = (...vs) => { for (const v of vs) v.forEach((x, j) => out[j].push(...x)); };
  const edge = (x, y, z) => { // ragged: the hole's radius this way from the middle
    const l = Math.hypot(x, y, z) || 1, u = x / l, v = y / l, w = z / l;
    return r * (1.12 + 0.08 * Math.sin(u * 5.3 + seed) * Math.cos(v * 4.1 - seed) + 0.04 * Math.sin(w * 9.7 + seed * 2.3)); // (1.0 to 1.24 r: never inside the hole you can go through)
  };
  let cut = 0;
  const tri = (a, b, e, depth) => {
    const pa = P(a), pb = P(b), pe = P(e);
    // (nearest point of its box to the middle: further than the hole reaches, left whole)
    let dd = 0;
    for (let k = 0; k < 3; k++) { const lo = Math.min(pa[k], pb[k], pe[k]), hi = Math.max(pa[k], pb[k], pe[k]); const q = c[k] < lo ? lo - c[k] : c[k] > hi ? c[k] - hi : 0; dd += q * q; }
    if (dd > reach * reach) { keep(a, b, e); return; }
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

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

export class BlastMarks {
  // (o: { solids, impacts, surfaceAt }, read when a blast happens: getters where they're made later)
  constructor(scene, o) {
    this.o = o;
    const mat = new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, BLAST.max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.marks = [];
    this.chunks = []; // the bits blown off: { mesh, vel, spin, age }
    this.cavities = []; // the hollows' charred walls
    this.cut = new Set(); // the geometries holed (to put back)
    this.char = new THREE.MeshStandardMaterial({ color: 0x24190f, roughness: 1, side: THREE.DoubleSide });
    this.scene = scene;
  }

  // A grenade went off at `at` (quiet: only the hole, no flying bits, smoke or pocks; a blast from before
  // you joined).
  blast(at, quiet = false) {
    const S = this.o.solids, hits = [];
    if (!S) return;
    let tv = null;
    for (const dir of BLAST_DIRS) {
      const t = S.ray(at, dir, BLAST.reach2, 'solid');
      if (t === Infinity || !S.furn[S.lastId]) continue;
      const pane = S.paneOf(S.lastId);
      if (pane) { if (t < HOLE.tv && !pane.broken && (!tv || t < tv.t)) tv = { pane, t, dir }; continue; }
      hits.push({ t, dir });
    }
    if (tv) S.breakPane(tv.pane, at.clone().addScaledVector(tv.dir, tv.t), tv.dir);
    // The hole (the same as everyone's: the collision carved out to it, then the meshes).
    const h = findHole(S, at);
    if (h) {
      const sf = this.o.surfaceAt(h.p, h.n.clone().negate()), kind = sf?.kind === 'wood' ? 'wood' : 'fabric';
      const wall = S.carve(h.c, h.r, HOLE.grain);
      this._break(h, wall, kind, at, quiet);
      this._mark(h.p, h.n, h.r * MARK * 2);
      if (!quiet) {
        // What it's made of, flying out of it (a ring of hits round the hole), and a slow smoke over it.
        const size = h.r * 1.7;
        for (let i = 0; i < BLAST.debris[kind]; i++) {
          _q.setFromUnitVectors(Z, h.n);
          _d.set(Math.cos(i * 2.4), Math.sin(i * 2.4), 0).multiplyScalar(size * 0.4 * Math.random()).applyQuaternion(_q);
          this.o.impacts.hit(_p.copy(h.p).add(_d), h.n, kind, null, false);
        }
        this.o.impacts.smoke.spawn({ pos: h.p.clone().addScaledVector(h.n, 0.1), vel: h.n.clone().multiplyScalar(0.25).setY(0.35), drag: 0.8, size: size * 0.8, life: 3.5, tile: 0, spin: 0.3, color: [0.18, 0.17, 0.16], alpha: 0.45, grow: 2 });
      }
    }
    if (quiet || !hits.length) return;
    hits.sort((a, b) => a.t - b.t);
    // Shrapnel pocks: a few more faces of furniture further round.
    let n = 0;
    for (let i = 1; i < hits.length && n < BLAST.pocks; i += 1 + ((hits.length / BLAST.pocks) | 0)) {
      const k = hits[i], p = at.clone().addScaledVector(k.dir, k.t), sf = this.o.surfaceAt(p, k.dir);
      if (!sf || (sf.kind !== 'fabric' && sf.kind !== 'wood')) continue;
      this.o.impacts.hit(p, sf.normal, sf.kind, k.dir, true);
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

  // The hole: cut out of every piece of furniture it reaches (h: findHole's), the hollow's charred wall
  // (wall: Solids.carve's) put in, and the cut-out bits thrown off as chunks.
  _break(h, wall, kind, at, quiet) {
    const { c, n, r } = h, p = h.p;
    const seed = ((at.x * 12.9898 + at.z * 78.233) % 6.283) || 1, removed = [];
    for (const { mesh, material } of this.o.pieces()) {
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sc = mesh.getWorldScale(_d).x, wc = _p.copy(g.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
      if (wc.distanceTo(c) > g.boundingSphere.radius * sc + r * 1.3) continue;
      const lc = mesh.worldToLocal(c.clone());
      const got = carve(g, [lc.x, lc.y, lc.z], r / sc, BLAST.grain / sc, seed);
      if (!got) continue;
      this.cut.add(g);
      removed.push({ mesh, material, ...got });
    }
    if (wall.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, this.char);
      m.receiveShadow = true;
      this.scene.add(m);
      this.cavities.push(m);
    }
    if (quiet) return;
    // The chunks: the cut-out triangles in world space, shared out by their way round the middle.
    _q.setFromUnitVectors(Z, n);
    const inv = _q.clone().invert(), groups = Array.from({ length: BLAST.chunks }, () => ({ pos: [], nrm: [], mat: null }));
    const v = new THREE.Vector3(), w = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (const R of removed) {
      nm.getNormalMatrix(R.mesh.matrixWorld);
      for (let i = 0; i < R.pos.length; i += 9) {
        v.set((R.pos[i] + R.pos[i + 3] + R.pos[i + 6]) / 3, (R.pos[i + 1] + R.pos[i + 4] + R.pos[i + 7]) / 3, (R.pos[i + 2] + R.pos[i + 5] + R.pos[i + 8]) / 3).applyMatrix4(R.mesh.matrixWorld).sub(p).applyQuaternion(inv);
        const gi = Math.floor(((Math.atan2(v.y, v.x) + Math.PI) / (Math.PI * 2)) * BLAST.chunks) % BLAST.chunks, G = groups[gi];
        G.mat ??= R.material;
        for (let k = 0; k < 9; k += 3) {
          w.set(R.pos[i + k], R.pos[i + k + 1], R.pos[i + k + 2]).applyMatrix4(R.mesh.matrixWorld); G.pos.push(w.x, w.y, w.z);
          w.set(R.nrm[i + k], R.nrm[i + k + 1], R.nrm[i + k + 2]).applyMatrix3(nm).normalize(); G.nrm.push(w.x, w.y, w.z);
        }
      }
    }
    for (const G of groups) {
      if (!G.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(G.nrm, 3));
      geo.computeBoundingBox();
      const ctr = geo.boundingBox.getCenter(new THREE.Vector3());
      geo.translate(-ctr.x, -ctr.y, -ctr.z);
      const mat = new THREE.MeshStandardMaterial({ color: (G.mat.color ?? new THREE.Color(0x444444)).clone().multiplyScalar(0.7), roughness: 0.9, side: THREE.DoubleSide }); // (plain: the bits have no texture coordinates)
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(ctr); m.castShadow = true;
      this.scene.add(m);
      const out = ctr.clone().sub(p).normalize().multiplyScalar(2).add(n.clone().multiplyScalar(4 + Math.random() * 3));
      this.chunks.push({ mesh: m, vel: out.setY(out.y + 2 + Math.random() * 2), spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(10), age: 0 });
    }
  }

  update(dt) {
    const S = this.o.solids;
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i], m = c.mesh;
      if ((c.age += dt) > BLAST.life) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); this.chunks.splice(i, 1); continue; }
      if (c.age > BLAST.life - 0.5) m.scale.setScalar(Math.max(0.01, (BLAST.life - c.age) / 0.5));
      if (c.rest) continue;
      c.vel.y -= 9.8 * dt;
      m.position.addScaledVector(c.vel, dt);
      m.rotation.x += c.spin.x * dt; m.rotation.y += c.spin.y * dt; m.rotation.z += c.spin.z * dt;
      const fl = S.groundAt(m.position.x, m.position.z, m.position.y + 0.3);
      if (m.position.y < fl + 0.05) {
        m.position.y = fl + 0.05;
        if (c.vel.y < -2) { c.vel.y *= -0.25; c.vel.x *= 0.5; c.vel.z *= 0.5; c.spin.multiplyScalar(0.4); } else c.rest = true;
      }
    }
  }

  // Everything as new (a new match).
  clear() {
    this.marks.length = 0; this.mesh.count = 0;
    for (const g of this.cut) { const o = g.userData.orig; for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); for (const [k, a] of Object.entries(o.attrs)) g.setAttribute(k, a); g.setIndex(o.index); g.computeBoundingBox(); g.computeBoundingSphere(); delete g.userData.orig; }
    this.cut.clear();
    for (const c of this.cavities) { this.scene.remove(c); c.geometry.dispose(); }
    this.o.solids?.uncarve();
    this.cavities.length = 0;
    for (const c of this.chunks) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); }
    this.chunks.length = 0;
  }
}
