// Thrown grenades: fly in an arc under gravity (with a little air drag),
// bounce and roll on the ground, then explode when the fuse runs out.
// predict() runs exactly the same physics to draw the aiming arc.
import * as THREE from 'three';

export const GRAVITY = 9.81;
const DRAG = 0.04; // per second, light air resistance
const RADIUS = 0.05;
const STEP = 1 / 120; // fixed physics step, so the arc preview matches the real flight
export const FUSE = 3.5; // seconds from release to explosion (quick throw)

// The solid ruins (walls and floors it bounces off), if any.
let world = null;
export function setGrenadeWorld(w) { world = w; }
const _from = new THREE.Vector3(), _d = new THREE.Vector3(), _vn = new THREE.Vector3();

// One physics step for a grenade { pos, vel, spin }. Returns true if it hit the ground (or a wall).
function stepBody(g, dt) {
  const p = g.pos, v = g.vel;
  v.multiplyScalar(1 - DRAG * dt);
  v.y -= GRAVITY * dt;
  _from.copy(p);
  p.addScaledVector(v, dt);
  let hit = false;
  // A wall or floor of the ruins in the way: stop just in front of it and bounce off (losing more
  // of the speed into the wall than along it).
  if (world) {
    _d.subVectors(p, _from);
    const len = _d.length();
    const h = len > 1e-6 ? world.raycast(_from, _d.divideScalar(len), len + RADIUS) : null;
    if (h) {
      const n = h.normal, vn = v.dot(n);
      p.copy(h.point).addScaledVector(n, RADIUS);
      if (vn < 0) {
        _vn.copy(n).multiplyScalar(vn);
        v.sub(_vn).multiplyScalar(0.65); // along the surface
        if (vn < -1) { v.addScaledVector(n, -vn * 0.35); hit = true; g.spin?.multiplyScalar(0.6); }
        if (n.y > 0.7) { const f = Math.exp(-2.5 * dt); v.x *= f; v.z *= f; } // rolling on a floor
      }
    }
  }
  if (p.y < RADIUS) {
    hit = v.y < 0;
    // Bounce, losing energy; the ground also slows it sideways.
    p.y = RADIUS;
    v.y = Math.abs(v.y) > 1 ? -v.y * 0.35 : 0;
    if (hit) { v.x *= 0.65; v.z *= 0.65; g.spin?.multiplyScalar(0.6); }
  }
  if (p.y <= RADIUS + 1e-3) {
    const f = Math.exp(-2.5 * dt); // rolling friction
    v.x *= f;
    v.z *= f;
  }
  return hit;
}

export class Grenades {
  constructor(scene, model, effects) {
    this.scene = scene;
    this.model = model; // grenade mesh (origin at its centre) or null
    this.effects = effects;
    this.live = [];
  }

  // A grenade object to hold in a hand (simple ball if no model loaded).
  makeMesh() {
    if (this.model) {
      const g = this.model.clone();
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      return g;
    }
    const m = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3c4a2a, roughness: 0.7 }));
    m.castShadow = true;
    return m;
  }

  // Take `mesh` (currently in a hand) and launch it. `from` overrides the
  // start point (so it follows the previewed arc exactly).
  throw(mesh, velocity, { fuse = FUSE, from = null } = {}) {
    this.scene.attach(mesh); // keep its world position/rotation
    if (from) mesh.position.copy(from);
    this.live.push({
      mesh,
      pos: mesh.position,
      vel: velocity.clone(),
      spin: new THREE.Vector3(8 + Math.random() * 6, Math.random() * 4, Math.random() * 4),
      fuse,
      acc: 0,
    });
  }

  // Where a throw from `from` with `vel` goes: fills `points` with the arc up to
  // the first bounce and returns that landing point.
  static predict(from, vel, points, maxTime = 6) {
    const g = { pos: from.clone(), vel: vel.clone() };
    points.length = 0;
    points.push(g.pos.clone());
    for (let t = 0, i = 0; t < maxTime; t += STEP, i++) {
      if (stepBody(g, STEP)) { points.push(g.pos.clone()); return g.pos; }
      if (i % 3 === 2) points.push(g.pos.clone());
    }
    return g.pos;
  }

  update(dt, camera) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      g.fuse -= dt;
      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        const at = g.pos.clone().setY(Math.max(g.pos.y, 0.05));
        // The scorch mark goes on the floor (or wall) right under it, if that's part of the ruins.
        const under = world?.raycast(at, new THREE.Vector3(0, -1, 0), 1.5);
        this.effects.explode(at, camera, under && under.point.y > 0.02 ? under : null);
        this.onExplode?.(at); // damage
        this.live.splice(i, 1);
        continue;
      }
      g.acc += dt;
      while (g.acc >= STEP) {
        g.acc -= STEP;
        stepBody(g, STEP);
      }
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
    }
  }
}
