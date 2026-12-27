// Small things you can walk through (only seen, none of them stops anyone: the multiplayer server's map is the same)
// that react when someone does: barrels and A-frame boards tip over, crates and rubbish bags are shoved and spin,
// a crate stacked on another falls off when the one under it goes, parked scooters topple on their side. A grenade's
// blast throws them too. Each client works its own out (they're only seen, so nothing to agree on); all stand again
// on a new match.
//   KICK.add(group, { r, h, mode: 'tip' | 'slide', mass, on, bounds })  group: its origin at the foot of the thing, unrotated
//     about x and z; r: its radius on the ground, h: its height; on: the item it's stacked on (it falls when that goes);
//     bounds: [x0, z0, x1, z1] it stays in (world; its parent unturned)
//   KICK.update(dt, movers)  movers: [{ x, z, y, vx, vz, r }] (the hero, bots, remote players: where and how fast)
//   KICK.blast(pos, radius, power)   KICK.reset()
import * as THREE from 'three';

export const KICK_RULES = {
  push: 0.9, // how much of the mover's speed goes into the thing (m/s per m/s, before mass)
  minSpeed: 0.6, // slower than this, a mover only nudges (sliding things move, nothing tips)
  friction: 5.5, // sliding slows by this (m/s per s)
  spin: 3.2, // a shove's spin (rad/s per m/s)
  tip: 1.6, // tipping: the push (m/s) a 1 m tall thing needs to go over (scaled by its height)
  g: 9.8, bounce: 0.25, near: 25, // (only within `near` m of a mover is it worked out at all)
};

const items = [];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export const KICK = {
  items,
  add(group, { r = 0.3, h = 0.8, mode = 'slide', mass = 1, on = null, bounds = null } = {}) {
    group.updateMatrixWorld(true);
    const it = { group, r, h, mode, mass, on, bounds, home: { p: group.position.clone(), q: group.quaternion.clone() }, vx: 0, vz: 0, vy: 0, spin: 0, tilt: 0, tiltV: 0, dir: new THREE.Vector3(1, 0, 0), down: false, moving: false, fallY: 0, wp: new THREE.Vector3() };
    group.getWorldPosition(it.wp);
    items.push(it);
    return it;
  },
  update(dt, movers) {
    if (!items.length || !movers?.length) return;
    dt = Math.min(dt, 1 / 20);
    const R = KICK_RULES;
    for (const it of items) {
      const g = it.group;
      if (!g.parent) continue;
      g.getWorldPosition(it.wp);
      let near = it.moving;
      for (const m of movers) {
        const dx = it.wp.x - m.x, dz = it.wp.z - m.z, d = Math.hypot(dx, dz);
        if (d < R.near) near = true;
        const reach = it.r + (m.r ?? 0.35);
        if (d >= reach || Math.abs((m.y ?? it.wp.y) - it.wp.y) > it.h + 1.2) continue;
        const sp = Math.hypot(m.vx, m.vz), nx = d > 1e-4 ? dx / d : m.vx / (sp || 1), nz = d > 1e-4 ? dz / d : m.vz / (sp || 1);
        const into = Math.max(0, m.vx * nx + m.vz * nz), give = R.push / Math.max(0.3, it.mass);
        // always out of the way a little (the overlap), harder the faster they came
        const shove = (reach - d) * 6 + into * give;
        if (it.down || it.mode === 'slide') { it.vx += nx * shove * dt * 8; it.vz += nz * shove * dt * 8; it.spin += (Math.random() - 0.5) * R.spin * into * dt * 8; it.moving = true; }
        if (!it.down && it.mode === 'tip' && into * give > R.tip * Math.sqrt(it.h) * 0.6 && sp > R.minSpeed) knockOver(it, nx, nz, into * give);
        else if (!it.down && it.mode === 'tip') { it.vx += nx * shove * dt * 3; it.vz += nz * shove * dt * 3; it.moving = true; }
      }
      if (!near && !it.moving) continue;
      step(it, dt);
    }
  },
  blast(pos, radius = 6, power = 9) {
    for (const it of items) {
      it.group.getWorldPosition(it.wp);
      const dx = it.wp.x - pos.x, dz = it.wp.z - pos.z, d = Math.hypot(dx, dz);
      if (d > radius) continue;
      const f = power * (1 - d / radius) / Math.max(0.4, it.mass), nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0;
      it.vx += nx * f; it.vz += nz * f; it.vy += f * 0.35; it.spin += (Math.random() - 0.5) * f * 2; it.moving = true;
      if (!it.down && it.mode === 'tip') knockOver(it, nx, nz, f);
    }
  },
  reset() {
    for (const it of items) {
      it.group.position.copy(it.home.p); it.group.quaternion.copy(it.home.q);
      it.vx = it.vz = it.vy = it.spin = it.tilt = it.tiltV = 0; it.down = false; it.moving = false; it.fell = false; it.lastOff = null; it.base = null;
    }
  },
  clear() { items.length = 0; },
};

function knockOver(it, nx, nz, speed) {
  it.down = true; it.moving = true;
  // the fall's direction in the item's parent's frame (the items' parents aren't turned about x or z: only y, if at all)
  const pq = it.group.parent.getWorldQuaternion(_q2).invert();
  it.dir.set(nx, 0, nz).applyQuaternion(pq).setY(0).normalize();
  it.tiltV = Math.min(6, 1.5 + speed * 1.2);
  it.vx += nx * speed * 0.25; it.vz += nz * speed * 0.25;
  it.base = it.group.quaternion.clone();
}

function step(it, dt) {
  const R = KICK_RULES, g = it.group, pq = g.parent.getWorldQuaternion(_q2).invert();
  // slide (the velocity is in world terms; moved in the parent's)
  _v.set(it.vx * dt, 0, it.vz * dt).applyQuaternion(pq);
  g.position.x += _v.x; g.position.z += _v.z;
  // kept inside its bounds (world x0 z0 x1 z1, for a parent with no turn: the sofa's insides), bouncing off them
  if (it.bounds) { const [x0, z0, x1, z1] = it.bounds, r = it.r;
    if (g.position.x < x0 + r) { g.position.x = x0 + r; it.vx = Math.abs(it.vx) * 0.4; } else if (g.position.x > x1 - r) { g.position.x = x1 - r; it.vx = -Math.abs(it.vx) * 0.4; }
    if (g.position.z < z0 + r) { g.position.z = z0 + r; it.vz = Math.abs(it.vz) * 0.4; } else if (g.position.z > z1 - r) { g.position.z = z1 - r; it.vz = -Math.abs(it.vz) * 0.4; } }
  // falling off what it stood on (the thing under it has gone) and landing
  if (it.on && (it.on.moving || it.on.down) && !it.fell) { it.fell = true; it.moving = true; it.vy = 0.5; if (it.mode !== 'tip') { it.spin += (Math.random() - 0.5) * 4; it.vx += (Math.random() - 0.5) * 1.5; it.vz += (Math.random() - 0.5) * 1.5; } }
  const floor = it.fell || !it.on ? it.home.p.y - (it.on ? it.on.h : 0) : it.home.p.y;
  if (it.vy !== 0 || g.position.y > floor + 1e-3) {
    it.vy -= R.g * dt; g.position.y += it.vy * dt;
    if (g.position.y <= floor) { g.position.y = floor; it.vy = Math.abs(it.vy) > 1.2 ? -it.vy * R.bounce : 0; }
  }
  // spin and friction
  if (it.spin) { _q.setFromAxisAngle(UP, it.spin * dt); g.quaternion.premultiply(_q); it.spin *= Math.max(0, 1 - 3 * dt); if (Math.abs(it.spin) < 0.02) it.spin = 0; }
  const sp = Math.hypot(it.vx, it.vz);
  if (sp > 0) { const k = Math.max(0, sp - R.friction * dt * (it.down ? 1.6 : 1)) / sp; it.vx *= k; it.vz *= k; }
  // tipping over: about its foot's edge on the way it fell, to lying flat (a little bounce), a barrel then rolls a bit
  if (it.down && it.tilt < Math.PI / 2) {
    const lean = Math.max(0.15, Math.sin(it.tilt) + 0.2);
    it.tiltV += (R.g / Math.max(0.3, it.h * 0.5)) * lean * dt;
    it.tilt += it.tiltV * dt;
    if (it.tilt >= Math.PI / 2) { it.tilt = Math.PI / 2; it.tiltV = 0; }
    _ax.crossVectors(UP, it.dir).normalize();
    _q.setFromAxisAngle(_ax, it.tilt);
    // turning about the edge it went over (r out along the fall): the foot moves out and up as it goes
    const pivot = _p.copy(it.dir).multiplyScalar(it.r);
    const off = pivot.clone().negate().applyQuaternion(_q).add(pivot);
    g.quaternion.copy(_q).multiply(it.base);
    g.position.x += off.x - (it.lastOff?.x ?? 0); g.position.z += off.z - (it.lastOff?.z ?? 0);
    g.position.y += off.y - (it.lastOff?.y ?? 0);
    it.lastOff = off;
  }
  if (sp < 0.02 && !it.spin && it.vy === 0 && (!it.down || it.tilt >= Math.PI / 2) && (!it.on || it.fell || !(it.on.moving || it.on.down))) { it.vx = it.vz = 0; it.moving = false; }
}
