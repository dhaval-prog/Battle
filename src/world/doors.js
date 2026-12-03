// Doors in the intact buildings: a wooden leaf on a hinge that swings open away from whoever
// opens it (about 100°) and closes again. Open or close one with the Open / Close prompt (F, or a
// tap on the phone), or just walk into a closed one and it opens. A door stops you and stops
// bullets, open, shut or half way.
import * as THREE from 'three';
import { play } from '../fx/audio.js';

const OPEN = 1.75; // radians a door swings open
const THICK = 0.045;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _inv = new THREE.Matrix4();
const _ray = new THREE.Ray(), _box = new THREE.Box3(), _hit = new THREE.Vector3();

export class Doors {
  constructor() {
    this.list = [];
    this.camera = null; // for where sounds come from
  }

  // d: { hinge, along (closed direction, unit), w, h } in the holder's frame.
  add(holder, d, mats) {
    const pivot = new THREE.Group();
    pivot.position.copy(d.hinge);
    const base = Math.atan2(-d.along.z, d.along.x); // the leaf's +x along `along`
    pivot.rotation.y = base;
    const w = d.w - 0.02, h = d.h - 0.01;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(w, h, THICK), mats.door);
    leaf.position.set(0.01 + w / 2, h / 2, 0);
    leaf.castShadow = leaf.receiveShadow = true;
    pivot.add(leaf);
    // A lever handle on each side.
    for (const s of [-1, 1]) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.022), mats.handle);
      k.position.set(w - 0.12, 1.0, s * (THICK / 2 + 0.03));
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.04), mats.handle);
      st.position.set(w - 0.07, 1.0, s * (THICK / 2 + 0.015));
      pivot.add(k, st);
    }
    holder.add(pivot);
    pivot.updateMatrixWorld(true);
    const door = { pivot, leaf, base, w, h, angle: 0, target: 0, moving: false, hinge: new THREE.Vector3(), y0: 0 };
    pivot.getWorldPosition(door.hinge);
    door.y0 = door.hinge.y;
    this.list.push(door);
    return door;
  }

  // The leaf's direction in the world (hinge to the far edge) at an angle.
  _dir(d, angle, out) {
    d.pivot.parent.updateWorldMatrix(true, false);
    const yaw = d.base + angle;
    out.set(Math.cos(yaw), 0, -Math.sin(yaw)).transformDirection(d.pivot.parent.matrixWorld).setY(0).normalize();
    return out;
  }

  isOpen(d) { return Math.abs(d.target) > 0.1; }

  // Open away from `from` (a position), or close.
  toggle(d, from) {
    if (this.isOpen(d)) this.close(d);
    else this.open(d, from);
  }
  open(d, from) {
    // Which way the far edge moves for a positive swing; open the other way from the opener.
    const now = this._dir(d, d.angle, _a), later = this._dir(d, d.angle + 0.2, _b);
    const tip = _c.copy(d.hinge).addScaledVector(now, d.w);
    const side = later.sub(now).dot(_c.copy(from).sub(tip).setY(0));
    d.target = side > 0 ? -OPEN : OPEN;
    d.moving = true;
    this._sound(d, 'creak', 0.5);
  }
  // Sets a door part open (frac of the way, away from `from`) at once, without a sound.
  preset(d, from, frac) {
    const now = this._dir(d, 0, _a), later = this._dir(d, 0.2, _b);
    const tip = _c.copy(d.hinge).addScaledVector(now, d.w);
    const side = later.sub(now).dot(_c.copy(from).sub(tip).setY(0));
    d.angle = d.target = (side > 0 ? -OPEN : OPEN) * frac;
    d.moving = false;
    d.pivot.rotation.y = d.base + d.angle;
  }
  close(d) {
    d.target = 0;
    d.moving = true;
    this._sound(d, 'creak', 0.4, 1.12);
  }
  _sound(d, name, volume, rate = 1) {
    const p = _hit.copy(d.hinge).addScaledVector(this._dir(d, d.angle, _a), d.w / 2).setY(d.y0 + 1);
    if (d.gate) { rate *= 0.62; volume *= 1.3; } // a steel gate: lower and louder
    play(name, { volume, rate: rate * (0.95 + Math.random() * 0.1), pos: p, camera: this.camera, wet: 0.2, echo: 0 });
  }

  update(dt) {
    for (const d of this.list) {
      if (!d.moving) continue;
      const diff = d.target - d.angle;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * (1.2 + Math.abs(diff) * 2.2));
      d.angle += step;
      d.pivot.rotation.y = d.base + d.angle;
      if (Math.abs(d.target - d.angle) < 0.002) {
        d.angle = d.target;
        d.moving = false;
        if (d.target === 0) this._sound(d, 'doorShut', 0.6);
      }
    }
  }

  // The nearest door within reach of a position: { door, dist } or null.
  nearest(pos, reach = 1.6) {
    let best = null;
    for (const d of this.list) {
      if (Math.abs(pos.y - d.y0) > 1.2) continue;
      const mid = _a.copy(d.hinge).addScaledVector(this._dir(d, d.angle, _b), d.w / 2);
      const dist = Math.hypot(mid.x - pos.x, mid.z - pos.z);
      if (dist < reach && (!best || dist < best.dist)) best = { door: d, dist };
    }
    return best;
  }

  // Keeps an upright body (feet at pos) out of the leaves; walking into a shut door opens it.
  pushOut(pos, radius, height, autoOpen = false) {
    let touched = false;
    for (const d of this.list) {
      if (pos.y + height < d.y0 || pos.y > d.y0 + d.h) continue;
      if (Math.abs(pos.x - d.hinge.x) > d.w + radius + 0.2 || Math.abs(pos.z - d.hinge.z) > d.w + radius + 0.2) continue;
      const dir = this._dir(d, d.angle, _a);
      const t = THREE.MathUtils.clamp((pos.x - d.hinge.x) * dir.x + (pos.z - d.hinge.z) * dir.z, 0, d.w);
      const cx = d.hinge.x + dir.x * t, cz = d.hinge.z + dir.z * t;
      let dx = pos.x - cx, dz = pos.z - cz;
      const dist = Math.hypot(dx, dz), min = radius + THICK / 2;
      if (dist >= min) continue;
      if (dist < 1e-4) { dx = -dir.z; dz = dir.x; } else { dx /= dist; dz /= dist; }
      pos.x = cx + dx * min;
      pos.z = cz + dz * min;
      touched = true;
      if (autoOpen && !this.isOpen(d)) this.open(d, pos);
    }
    return touched;
  }

  // The first leaf along a ray: { point, normal (facing the ray), distance, door } or null.
  raycast(origin, dir, far = Infinity) {
    let best = null;
    for (const d of this.list) {
      if (_a.copy(d.hinge).sub(origin).length() > far + d.w + 1) continue;
      d.leaf.updateWorldMatrix(true, false);
      _inv.copy(d.leaf.matrixWorld).invert();
      _ray.set(origin, dir).applyMatrix4(_inv);
      const g = d.leaf.geometry.parameters;
      _box.min.set(-g.width / 2, -g.height / 2, -THICK / 2);
      _box.max.set(g.width / 2, g.height / 2, THICK / 2);
      if (!_ray.intersectBox(_box, _hit)) continue;
      const p = _hit.clone().applyMatrix4(d.leaf.matrixWorld);
      const dist = p.distanceTo(origin);
      if (dist > far || (best && dist >= best.distance)) continue;
      const n = new THREE.Vector3(0, 0, 1).transformDirection(d.leaf.matrixWorld);
      if (n.dot(dir) > 0) n.negate();
      best = { point: p, normal: n, distance: dist, door: d };
    }
    return best;
  }
}
