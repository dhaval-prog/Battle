// The street's breakable parts (world/street/props.js, containers.js), hit by the same shots and blasts as the kit
// buildings' glass (main.js calls shot, blast and reset where it calls KitGlass's):
//  - Roller shutters dent where a bullet hits them (their slats pushed in round it, deeper with each hit) and ping.
//  - Signs flicker and go dark as they're hit; the last hit leaves one hanging on a bolt, swinging, before it falls
//    off the wall in a burst of glass (a blast brings it straight down; street/break.js hides them in the merged
//    mesh and drops a copy of their own). Lit signs that are whole buzz and flicker now and then (flicker).
//  - A closed container's door leaves come off after a few hits, or at once to a grenade near them, and fall flat
//    in front of it with a clang; behind them, the box's dark inside and its cargo.
// Everything is put back by reset (a new round). Local only, like the glass: online, each player sees their own.
//   new StreetBreak({ scene, props, yard, layout, on: { metal(at, dir), glass(box, at, dir, n), clang(at), fall(at) } })
//   .shot(from, dir, t)   .blast(at, r)   .update(dt)   .reset()
import * as THREE from 'three';
import { hideRange, showRange } from './build.js';
import { STREET } from './layout.js';

export const BREAK = { door: { hp: 5, blast: 4.5, w: 1.1 }, sign: { blast: 5, hang: [1.4, 3.2], damp: 1.1 }, flicker: { every: [1.5, 5], time: [0.25, 0.7] }, shutter: { r: 0.38, depth: 0.06, max: 0.12, blast: 4 }, gravity: 9.8, rest: 30 };

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
// A ray (local: o, d) against a box (centre c, half sizes h): the distance in, or Infinity
function hitBox(o, d, c, h, far) {
  let t0 = 0, t1 = far;
  for (const a of ['x', 'y', 'z']) {
    const lo = c[a] - h[a], hi = c[a] + h[a];
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return Infinity; continue; }
    let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a]; if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return Infinity;
  }
  return t0;
}
// A copy of part of a merged mesh (vertices a..b), in the space of `inv` (its own), to fall as a piece of its own
function extract(mesh, [a, b], inv) {
  const g = mesh.geometry, out = new THREE.BufferGeometry();
  for (const [k, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize, arr = attr.array.slice(a * n, b * n);
    out.setAttribute(k, new THREE.BufferAttribute(arr, n));
  }
  const idx = [], I = g.index.array;
  for (let i = 0; i < I.length; i += 3) if (I[i] >= a && I[i] < b && I[i + 1] >= a && I[i + 1] < b && I[i + 2] >= a && I[i + 2] < b) idx.push(I[i] - a, I[i + 1] - a, I[i + 2] - a);
  out.setIndex(idx);
  out.applyMatrix4(inv); out.computeBoundingSphere();
  const m = new THREE.Mesh(out, mesh.material); m.castShadow = true; m.userData.ghost = true;
  return m;
}

export class StreetBreak {
  constructor({ scene, props, yard, layout, on = {} }) {
    this.scene = scene; this.props = props; this.yard = yard; this.layout = layout; this.on = on;
    this.items = [];
    for (const b of props?.breakables ?? []) this.items.push({ ...b, hp0: b.hp ?? 0, hp: b.hp ?? 0 });
    // the container doors: their leaf's box in its own space (x 0..wl, or -wl..0 mirrored; y 0..hl; z just round it)
    for (const d of yard?.doors ?? []) {
      const inv = d.m.clone().invert();
      this.items.push({ kind: 'door', door: d, m: d.m, inv, half: new THREE.Vector3(d.wl / 2, d.hl / 2, 0.08), centre: new THREE.Vector3(d.mirror ? -d.wl / 2 : d.wl / 2, d.hl / 2, 0.02), hp: BREAK.door.hp, hp0: BREAK.door.hp });
    }
    this.falling = [];
    this.keep = new Map(); // (what's hidden or moved, to put back)
    if (props?.shutters) this.shut0 = props.shutters.geometry.attributes.position.array.slice();
    if (props?.signFaces) this.col0 = props.signFaces.geometry.attributes.color.array.slice();
  }
  // A shot from `from` along `dir` (unit) that went `t` m (to whatever stopped it)
  shot(from, dir, t) {
    let best = null, bt = Math.min(t + 0.05, 300);
    for (const it of this.items) {
      if (it.gone) continue;
      _o.copy(from).applyMatrix4(it.inv); _d.copy(dir).transformDirection(it.inv);
      const k = hitBox(_o, _d, it.centre, it.half, bt);
      if (k < bt) { bt = k; best = it; }
    }
    if (!best) return false;
    const at = _p.copy(from).addScaledVector(dir, bt).clone();
    this.hit(best, at, dir, 1);
    return true;
  }
  blast(at, r = 5) {
    for (const it of this.items) {
      if (it.gone) continue;
      const c = it.centre.clone().applyMatrix4(it.m), d = c.distanceTo(at);
      const dir = c.clone().sub(at).normalize();
      if (it.kind === 'door' && d < BREAK.door.blast) this.hit(it, c, dir, 99);
      else if (it.kind === 'sign' && d < BREAK.sign.blast) this.hit(it, c, dir, 99);
      else if (it.kind === 'shutter' && d < BREAK.shutter.blast) for (let k = 0; k < 4; k++) this.dent(it, c.clone().add(new THREE.Vector3((Math.random() - 0.5) * it.half.x * 1.6, (Math.random() - 0.5) * it.half.y * 1.6, 0).applyMatrix4(new THREE.Matrix4().extractRotation(it.m))), 2.5 * (1 - d / BREAK.shutter.blast) + 0.5);
    }
  }
  hit(it, at, dir, power) {
    if (it.kind === 'shutter') { this.dent(it, at, power); this.on.metal?.(at, dir); return; }
    it.hp -= power;
    if (it.kind === 'sign') {
      this.dim(it, Math.max(0.15, it.hp / it.hp0));
      this.on.glass?.(new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(0.3, 0.3, 0.3)), at, dir, it.hp > 0 ? 4 : 0);
      if (it.hp <= 0) this.drop(it, dir, power < 50);
    } else if (it.kind === 'door') {
      this.on.metal?.(at, dir);
      if (it.hp <= 0) this.drop(it, dir);
    }
  }
  // dent a shutter round `at` (world): its slats' vertices within reach pushed in (local -z), up to a limit
  dent(it, at, power) {
    const g = this.props.shutters.geometry, P = g.attributes.position, [a, b] = it.range, S = BREAK.shutter;
    const loc = at.clone().applyMatrix4(it.inv), w = new THREE.Vector3(), l = new THREE.Vector3();
    for (let i = a; i < b; i++) {
      w.fromBufferAttribute(P, i); l.copy(w).applyMatrix4(it.inv);
      const d = Math.hypot(l.x - loc.x, l.y - loc.y); if (d > S.r * (0.8 + power * 0.2)) continue;
      const push = S.depth * power * (1 - d / (S.r * (0.8 + power * 0.2))) ** 2;
      l.z = Math.max(l.z - push, 0.035 - S.max);
      w.copy(l).applyMatrix4(it.m); P.setXYZ(i, w.x, w.y, w.z);
    }
    P.needsUpdate = true; it.dents = (it.dents ?? 0) + 1; this.dirty = true;
  }
  // a sign's light going: its faces' colour times k
  dim(it, k) {
    const C = this.props.signFaces?.geometry.attributes.color; if (!C) return;
    const [a, b] = it.faces, flick = Math.random() < 0.5 ? 0.6 : 1;
    for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) C.setComponent(i, c, this.col0[i * 4 + c] * k * flick);
    C.needsUpdate = true;
  }
  // it comes off: hidden in its merged meshes, a copy of it falls
  drop(it, dir, hang = false) {
    it.gone = true; if (this.flk?.it === it) this.flk = null;
    const parts = [];
    if (it.kind === 'sign') {
      if (this.props.signFaces) parts.push([this.props.signFaces, it.faces]);
      if (it.frame && this.props.props) parts.push([this.props.props, it.frame]);
    } else if (it.kind === 'door') {
      parts.push([this.yard.body, it.door.body], [this.yard.fit, it.door.fit]);
    }
    const piece = new THREE.Group();
    for (const [mesh, range] of parts) {
      piece.add(extract(mesh, range, it.inv));
      this.keep.set(`${mesh.uuid}:${range[0]}`, { mesh, range, data: hideRange(mesh.geometry, range) });
    }
    it.m.decompose(piece.position, piece.quaternion, piece.scale);
    this.scene.add(piece);
    const c = it.centre.clone().applyMatrix4(it.m);
    const fall = { piece, v: dir.clone().setY(0).normalize().multiplyScalar(it.kind === 'door' ? 1.6 : 1.1).add(new THREE.Vector3(0, it.kind === 'door' ? 0.6 : 0.2, 0)), w: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2), age: 0, rest: false, kind: it.kind, half: it.half.clone(), centre: it.centre.clone(), c };
    if (it.kind === 'door') {
      // (a door tips over forwards about its bottom edge, out from the box, and lands flat: scripted, not thrown)
      const out = new THREE.Vector3(0, 0, 1).transformDirection(it.m);
      Object.assign(fall, { tip: true, ang: 0, angV: 0.6, q0: piece.quaternion.clone(), p0: piece.position.clone(), out, drop: piece.position.y - (this.layout?.groundY(piece.position.x, piece.position.z) ?? STREET.pad) });
      this.on.clang?.(c);
    } else if (hang) {
      // (on one bolt: a lightbox from a top corner, about the axis out of the wall; a blade sign from its top
      // bracket by the wall, about the axis through its faces; it swings to hang, and drops after a while)
      const pivot = it.box ? new THREE.Vector3(Math.random() < 0.5 ? -it.half.x : it.half.x, it.centre.y + it.half.y, it.centre.z) : new THREE.Vector3(0, it.centre.y + it.half.y, it.centre.z - it.half.z);
      Object.assign(fall, { swing: true, pivot, axis: it.box ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), ang: 0, angV: (Math.random() - 0.5) * 0.5, q0: piece.quaternion.clone(), p0: piece.position.clone(), hold: BREAK.sign.hang[0] + Math.random() * (BREAK.sign.hang[1] - BREAK.sign.hang[0]) });
      this.on.clang?.(c);
    } else this.on.fall?.(c);
    this.falling.push(fall);
  }
  update(dt) {
    for (const f of this.falling) {
      if (f.rest) continue;
      f.age += dt;
      if (f.swing) {
        // a pendulum: gravity's turn about the bolt on the centre's arm, damped; then let go
        const qa = new THREE.Quaternion().setFromAxisAngle(f.axis, f.ang), arm = f.centre.clone().sub(f.pivot).applyQuaternion(qa);
        const gl = new THREE.Vector3(0, -BREAK.gravity, 0).applyQuaternion(f.q0.clone().invert());
        const torque = f.axis.dot(new THREE.Vector3().crossVectors(arm, gl)) / Math.max(0.05, arm.lengthSq());
        f.angV += (torque - BREAK.sign.damp * f.angV) * dt; f.ang += f.angV * dt;
        const q = f.q0.clone().multiply(new THREE.Quaternion().setFromAxisAngle(f.axis, f.ang));
        const P = f.pivot.clone().applyQuaternion(f.q0).add(f.p0);
        f.piece.quaternion.copy(q); f.piece.position.copy(P).sub(f.pivot.clone().applyQuaternion(q));
        if (Math.abs(f.angV) > 1.5 && Math.random() < dt * 3) this.on.creak?.(P);
        if (f.age > f.hold) {
          f.swing = false; f.age = 0;
          const w = f.axis.clone().applyQuaternion(f.q0).multiplyScalar(f.angV);
          f.w.copy(w); f.v.set(0, -0.2, 0).add(new THREE.Vector3().crossVectors(w, f.centre.clone().sub(f.pivot).applyQuaternion(q)));
          this.on.fall?.(P);
        }
        continue;
      }
      if (f.tip) {
        // tipping: faster the further over (like a slab), sliding out a little; flat at a quarter turn, a small bounce
        f.angV += (4 + 9 * Math.sin(f.ang)) * dt; f.ang += f.angV * dt;
        if (f.ang >= Math.PI / 2) { f.ang = Math.PI / 2; if (f.angV > 1.5) { f.angV *= -0.22; this.on.clang?.(f.piece.position); } else { f.rest = true; } }
        const k = f.ang / (Math.PI / 2);
        f.piece.quaternion.copy(f.q0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), f.ang));
        f.piece.position.copy(f.p0).addScaledVector(f.out, 0.12 + 0.1 * k).add(new THREE.Vector3(0, -f.drop * k + 0.03 * k, 0));
        continue;
      }
      f.v.y -= BREAK.gravity * dt;
      f.piece.position.addScaledVector(f.v, dt);
      const ang = f.w.length();
      if (ang > 1e-4) f.piece.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(f.w.clone().normalize(), ang * dt));
      // the ground under it (its lowest corner)
      const g = this.layout?.groundY(f.piece.position.x, f.piece.position.z) ?? STREET.pad;
      let low = Infinity;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const p = new THREE.Vector3(f.centre.x + sx * f.half.x, f.centre.y + sy * f.half.y, f.centre.z + sz * f.half.z).applyQuaternion(f.piece.quaternion).add(f.piece.position);
        low = Math.min(low, p.y);
      }
      if (low < g) {
        f.piece.position.y += g - low;
        if (f.v.y < -1.5) { f.v.y *= -0.25; f.v.x *= 0.5; f.v.z *= 0.5; f.w.multiplyScalar(0.4); if (f.kind === 'door') this.on.clang?.(f.piece.position); }
        else { f.v.set(0, 0, 0); f.w.multiplyScalar(0.8); if (f.w.length() < 0.3 || f.age > 3) { f.w.set(0, 0, 0); f.rest = true; } }
      }
      if (f.age > 6) f.rest = true;
    }
  }
  // A whole lit sign now and then: buzzing, its light stuttering for a moment
  flicker(dt) {
    const F = BREAK.flicker, C = this.props?.signFaces?.geometry.attributes.color;
    if (!C) return;
    this.flkT = (this.flkT ?? 2) - dt;
    if (!this.flk && this.flkT <= 0) {
      this.flkT = F.every[0] + Math.random() * (F.every[1] - F.every[0]);
      const signs = this.items.filter((it) => it.kind === 'sign' && !it.gone && it.hp === it.hp0);
      if (signs.length) this.flk = { it: signs[Math.floor(Math.random() * signs.length)], t: F.time[0] + Math.random() * (F.time[1] - F.time[0]), s: Math.random() * 10 };
    }
    if (!this.flk) return;
    const f = this.flk; f.t -= dt;
    const k = f.t <= 0 ? 1 : Math.sin(f.t * 47 + f.s) * Math.sin(f.t * 13) > 0.1 ? 0.25 : 1;
    const [a, b] = f.it.faces;
    for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) C.setComponent(i, c, this.col0[i * 4 + c] * k);
    C.needsUpdate = true;
    if (f.t <= 0) this.flk = null;
  }
  reset() {
    this.flk = null;
    for (const f of this.falling) { this.scene.remove(f.piece); for (const c of f.piece.children) c.geometry.dispose(); }
    this.falling = [];
    for (const { mesh, range, data } of this.keep.values()) showRange(mesh.geometry, range, data);
    this.keep.clear();
    for (const it of this.items) { it.gone = false; it.hp = it.hp0; it.dents = 0; }
    if (this.dirty && this.shut0) { const P = this.props.shutters.geometry.attributes.position; P.array.set(this.shut0); P.needsUpdate = true; this.dirty = false; }
    if (this.col0) { const C = this.props.signFaces.geometry.attributes.color; C.array.set(this.col0); C.needsUpdate = true; }
  }
}
