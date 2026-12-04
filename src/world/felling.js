// Trees that can be shot or blown down: the forest's pine cards and young trees (tools/pack-forest.html puts
// them in one mesh, 'fell-leaves', each vertex tagged with its tree's number, and lists each tree's foot,
// height and kind in its userData.fell).
//  - hit(from, dir, max): the first standing tree a shot meets (each tree's shape measured from its own
//    leaf cards: how wide it is at each height).
//  - damage(): a bullet shakes the tree; enough of them (2 for a pine card, 1 for a young tree, 3 shotgun
//    pellets for either) and it falls the way it was shot.
//  - blast(): a grenade knocks down every one of them near it, away from the blast, and shakes those a bit further.
//  - A falling tree tips over slowly then faster (a toppling pole), hits the ground with a bounce, lies there
//    a moment, then sinks into the ground and is gone.
// The trees are moved on the CPU (only the vertices of trees that are moving), so shadows follow them.
import * as THREE from 'three';

const HP = [2, 1];        // pine card, young tree (a rifle bullet does 1, a shotgun pellet 0.34)
const BLAST = [6.5, 8];   // metres from a grenade within which each kind comes down
const LIE = 2.5;          // seconds a fallen tree lies on the ground
const SINK = 1.4;         // seconds it takes to sink away
const DOWN = 1.42;        // radians from upright where it meets the ground (a little short of flat, for slopes)
const BINS = 6;           // height bands for each tree's width
const TRUNK = [0.2, 0.12]; // trunk radius (m) of a pine card and a young tree: what the body walks round

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _inv = new THREE.Matrix4();

export class Felling {
  constructor(mesh) {
    this.mesh = mesh;
    const g = mesh.geometry;
    // Bake the node's transform (its vertices are stored compressed) so they are in the forest's own metres.
    mesh.updateMatrix();
    const M = mesh.matrix.clone(), N = new THREE.Matrix3().getNormalMatrix(M);
    const P = g.attributes.position, Nm = g.attributes.normal, T = g.attributes._tree;
    const pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(pos, i * 3);
      _v.fromBufferAttribute(Nm, i).applyMatrix3(N).normalize().toArray(nor, i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.computeBoundingSphere();
    mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1); mesh.updateMatrix();
    mesh.frustumCulled = false; // falling trees leave the box it had
    this.pos0 = pos.slice(); this.nor0 = nor.slice();

    // Each tree: its foot, height, kind, vertices and width at each height.
    const list = mesh.userData.fell || [];
    const verts = list.map(() => []);
    for (let i = 0; i < P.count; i++) { const t = Math.round(T.getX(i)); if (verts[t]) verts[t].push(i); }
    this.trees = list.map(([x, y, z, h, kind], i) => {
      const v = Uint32Array.from(verts[i]);
      const rad = new Float32Array(BINS);
      let lo = Infinity, hi = -1;
      for (const k of v) {
        const b = Math.min(BINS - 1, Math.max(0, Math.floor((pos[k * 3 + 1] - y) / h * BINS)));
        rad[b] = Math.max(rad[b], Math.hypot(pos[k * 3] - x, pos[k * 3 + 2] - z));
        lo = Math.min(lo, k); hi = Math.max(hi, k);
      }
      // Leaf cards are mostly see-through: count about half their reach, but at least a trunk.
      let maxR = 0;
      for (let b = 0; b < BINS; b++) { rad[b] = Math.max(kind ? 0.16 : 0.22, rad[b] * 0.5); maxR = Math.max(maxR, rad[b]); }
      return { i, x, y, z, h, kind, v, rad, maxR, lo, hi, hp: HP[kind], state: 'stand', a: 0, w: 0, axis: new THREE.Vector3(1, 0, 0), sink: 0, t: 0, bounced: false };
    });
    this.active = new Set();
    this.onFall = null; // (tree, worldFoot) as it starts to go
    this.onLand = null; // (tree, worldFoot, worldTop) as it hits the ground
  }

  // The first standing tree along the ray (world space, dir normalised) within max: { tree, t } or null.
  hit(from, dir, max = 300) {
    _inv.copy(this.mesh.matrixWorld).invert();
    _o.copy(from).applyMatrix4(_inv); _d.copy(dir).transformDirection(_inv);
    const L2 = _d.x * _d.x + _d.z * _d.z;
    if (L2 < 1e-6) return null;
    let best = null, bestT = max;
    for (const tr of this.trees) {
      if (tr.state !== 'stand' && tr.state !== 'sway') continue;
      const s = ((tr.x - _o.x) * _d.x + (tr.z - _o.z) * _d.z) / L2;
      if (s < 0) continue;
      const dx = _o.x + _d.x * s - tr.x, dz = _o.z + _d.z * s - tr.z, d = Math.hypot(dx, dz);
      if (d > tr.maxR) continue;
      const f = (_o.y + _d.y * s - tr.y) / tr.h;
      if (f < 0 || f >= 1) continue;
      const r = tr.rad[Math.floor(f * BINS)];
      if (d >= r) continue;
      const t = s - Math.sqrt(r * r - d * d) / Math.sqrt(L2);
      if (t > 0 && t < bestT) { bestT = t; best = tr; }
    }
    return best ? { tree: best, t: bestT } : null;
  }

  // Keeps a body (feet at pos, world; radius r) out of the trunks of the trees still standing: you walk round
  // them, not through them. Returns true if it touched one. (world/solids.js calls it as one of its blockers.)
  push(pos, r) {
    if (!this._grid) {
      // Each tree's foot in world metres, in 4 m cells.
      this.mesh.updateWorldMatrix(true, false);
      this._grid = new Map();
      for (const tr of this.trees) {
        _v.set(tr.x, tr.y, tr.z).applyMatrix4(this.mesh.matrixWorld);
        tr.wx = _v.x; tr.wy = _v.y; tr.wz = _v.z;
        const k = `${Math.floor(_v.x / 4)},${Math.floor(_v.z / 4)}`;
        (this._grid.get(k) ?? this._grid.set(k, []).get(k)).push(tr);
      }
    }
    let hit = false;
    const cx = Math.floor(pos.x / 4), cz = Math.floor(pos.z / 4);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      for (const tr of this._grid.get(`${i},${j}`) ?? []) {
        if (tr.state !== 'stand' && tr.state !== 'sway') continue;
        if (pos.y > tr.wy + tr.h || pos.y + 1.6 < tr.wy) continue;
        const R = r + TRUNK[tr.kind], dx = pos.x - tr.wx, dz = pos.z - tr.wz, d = Math.hypot(dx, dz);
        if (d >= R) continue;
        if (d < 1e-4) { pos.x += R; hit = true; continue; }
        pos.x = tr.wx + dx / d * R; pos.z = tr.wz + dz / d * R;
        hit = true;
      }
    }
    return hit;
  }

  // Takes away the standing trees whose foot is within r metres of (x, z) (world), at once: where something is
  // built (the towers). Returns how many.
  clear(x, z, r) {
    this.mesh.updateWorldMatrix(true, false);
    const g = this.mesh.geometry;
    let n = 0;
    for (const tr of this.trees) {
      if (tr.state !== 'stand') continue;
      _v.set(tr.x, tr.y, tr.z).applyMatrix4(this.mesh.matrixWorld);
      if (Math.hypot(_v.x - x, _v.z - z) > r) continue;
      tr.state = 'gone'; tr.sink = 1;
      this._pose(tr, g.attributes.position.array, g.attributes.normal.array);
      n++;
    }
    if (n) { g.attributes.position.clearUpdateRanges(); g.attributes.normal.clearUpdateRanges(); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
    return n;
  }

  // A shot hit the tree going along dir (world): it shakes, and falls once it has taken enough.
  damage(tree, amount, dir) {
    if (tree.state !== 'stand' && tree.state !== 'sway') return;
    tree.hp -= amount;
    if (tree.hp <= 0.001) { this.fall(tree, dir, 0.12); return; }
    this._lean(tree, dir);
    tree.w += 0.25 * amount / tree.h * 3;
    tree.state = 'sway';
    this.active.add(tree);
  }

  // A grenade went off at `at` (world): trees close to it come down away from it, those a bit further shake.
  blast(at) {
    _o.copy(at).applyMatrix4(_inv.copy(this.mesh.matrixWorld).invert());
    for (const tr of this.trees) {
      if (tr.state !== 'stand' && tr.state !== 'sway') continue;
      const dx = tr.x - _o.x, dz = tr.z - _o.z, d = Math.hypot(dx, dz, Math.max(0, _o.y - tr.y - tr.h * 0.5) * 0.5);
      const R = BLAST[tr.kind];
      if (d > R * 1.8) continue;
      _d.set(dx, 0, dz);
      if (_d.lengthSq() < 1e-4) _d.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      _d.normalize().transformDirection(this.mesh.matrixWorld);
      if (d < R) this.fall(tr, _d, 0.35 + (1 - d / R) * 1.1, 0.15 * Math.random());
      else { this._lean(tr, _d); tr.w += (1 - (d - R) / (R * 0.8)) * 0.6; tr.state = 'sway'; this.active.add(tr); }
    }
  }

  // Starts the tree falling towards dir (world) with angular speed w (rad/s), after `delay` seconds.
  fall(tree, dir, w = 0.12, delay = 0) {
    if (tree.state === 'fall' || tree.state === 'down' || tree.state === 'sink' || tree.state === 'gone') return;
    this._lean(tree, dir);
    tree.state = 'fall'; tree.w = Math.max(tree.w, 0) + w; tree.a = Math.max(tree.a, 0.02); tree.t = -delay; tree.bounced = false;
    this.active.add(tree);
    this.onFall?.(tree, this.world(tree, 0));
  }

  // The axis to tip about, for falling towards dir (world).
  _lean(tree, dir) {
    _d.copy(dir).transformDirection(_inv.copy(this.mesh.matrixWorld).invert()).setY(0);
    if (_d.lengthSq() < 1e-6) _d.set(1, 0, 0);
    _d.normalize();
    // Keep the way it already leans if it's moving (a second shot doesn't flip it round).
    if (tree.state === 'stand' || Math.abs(tree.a) < 0.01) tree.axis.set(_d.z, 0, -_d.x); // up x dir
  }

  // A point of the tree in the world: up its trunk by fraction f (as it stands now).
  world(tree, f) {
    _v.set(0, tree.h * f, 0).applyQuaternion(_q.setFromAxisAngle(tree.axis, tree.a)).multiplyScalar(1 - tree.sink);
    return _v.add(new THREE.Vector3(tree.x, tree.y - tree.sink * 0.8, tree.z)).applyMatrix4(this.mesh.matrixWorld).clone();
  }

  update(dt) {
    if (!this.active.size) return;
    const P = this.mesh.geometry.attributes.position, N = this.mesh.geometry.attributes.normal;
    P.clearUpdateRanges(); N.clearUpdateRanges();
    let moved = false;
    for (const tr of this.active) {
      tr.t += dt;
      if (tr.t < 0) continue;
      if (tr.state === 'sway') {
        // A damped spring back to upright.
        const k = 30 / tr.h;
        tr.w += (-k * tr.a - 2.2 * tr.w) * dt; tr.a += tr.w * dt;
        if (Math.abs(tr.a) < 1e-4 && Math.abs(tr.w) < 1e-3) { tr.a = tr.w = 0; tr.state = 'stand'; }
      } else if (tr.state === 'fall') {
        // A pole toppling about its foot: angular acceleration 3g/(2h) sin(angle).
        tr.w += (1.5 * 9.8 / tr.h * Math.sin(tr.a)) * dt; tr.a += tr.w * dt;
        if (tr.a >= DOWN) {
          tr.a = DOWN;
          if (!tr.bounced) { tr.bounced = true; this.onLand?.(tr, this.world(tr, 0), this.world(tr, 0.75)); }
          tr.w = -tr.w * 0.18;
          if (Math.abs(tr.w) < 0.12) { tr.w = 0; tr.state = 'down'; tr.t = 0; }
        }
      } else if (tr.state === 'down') {
        if (tr.t > LIE) { tr.state = 'sink'; tr.t = 0; }
      } else if (tr.state === 'sink') {
        tr.sink = Math.min(1, tr.t / SINK);
        if (tr.sink >= 1) tr.state = 'gone';
      }
      if (!(tr.state === 'down' && tr._posed)) { // (lying still: nothing to move)
        this._pose(tr, P.array, N.array);
        P.addUpdateRange(tr.lo * 3, (tr.hi - tr.lo + 1) * 3); N.addUpdateRange(tr.lo * 3, (tr.hi - tr.lo + 1) * 3);
        moved = true;
      }
      if (tr.state === 'stand' || tr.state === 'gone') this.active.delete(tr);
    }
    if (moved) P.needsUpdate = N.needsUpdate = true;
  }

  // Moves the tree's vertices: tipped by its angle about its foot, then shrunk and sunk as it goes.
  _pose(tr, pos, nor) {
    _q.setFromAxisAngle(tr.axis, tr.a);
    const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(_q)).elements;
    const s = 1 - tr.sink * tr.sink, x0 = tr.x, y0 = tr.y - tr.sink * 0.8, z0 = tr.z, p0 = this.pos0, n0 = this.nor0;
    for (const k of tr.v) {
      const o = k * 3, px = p0[o] - tr.x, py = p0[o + 1] - tr.y, pz = p0[o + 2] - tr.z;
      pos[o] = x0 + (m[0] * px + m[3] * py + m[6] * pz) * s;
      pos[o + 1] = y0 + (m[1] * px + m[4] * py + m[7] * pz) * s;
      pos[o + 2] = z0 + (m[2] * px + m[5] * py + m[8] * pz) * s;
      const nx = n0[o], ny = n0[o + 1], nz = n0[o + 2];
      nor[o] = m[0] * nx + m[3] * ny + m[6] * nz;
      nor[o + 1] = m[1] * nx + m[4] * ny + m[7] * nz;
      nor[o + 2] = m[2] * nx + m[5] * ny + m[8] * nz;
    }
    tr._posed = tr.state === 'down';
  }
}
