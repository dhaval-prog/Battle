// Thrown grenades: fly in an arc under gravity (with a little air drag),
// bounce and roll on the ground (and off house walls and floors), then explode when the fuse runs out.
// predict() runs exactly the same physics to draw the aiming arc.
import * as THREE from 'three';
import { makeSmokeGrenade } from './smokeGrenade.js';
import { RED_SMOKE } from '../fx/redSmoke.js';

export const GRAVITY = 9.81;
const DRAG = 0.04; // per second, light air resistance
const RADIUS = 0.05;
const STEP = 1 / 120; // fixed physics step, so the arc preview matches the real flight
export const FUSE = 3.5; // seconds from release to explosion (quick throw)

// Houses (world/solids.js): grenades bounce off their walls and land on their floors.
let solids = null;
export function setSolids(s) { solids = s; }
const _dir = new THREE.Vector3(), _n = new THREE.Vector3();

// One physics step for a grenade { pos, vel, spin }. Returns true if it hit the ground or a wall.
function stepBody(g, dt) {
  const p = g.pos, v = g.vel;
  v.multiplyScalar(1 - DRAG * dt);
  v.y -= GRAVITY * dt;
  let hit = false;
  const len = v.length() * dt;
  const t = solids && len > 1e-6 ? solids.ray(p, _dir.copy(v).normalize(), len + RADIUS) : Infinity;
  const pane = t < len + RADIUS ? solids.paneOf(solids.lastId) : null;
  if (pane) {
    // Glass: it breaks and the grenade carries on through, a little slower.
    if (!g.preview) solids.breakPane(pane, p.clone().addScaledVector(_dir, t), _dir.clone());
    v.multiplyScalar(0.75);
    p.addScaledVector(v, dt);
  } else if (t < len + RADIUS) {
    // A wall or floor in the way: up to it, then bounce off it.
    _n.copy(solids.lastNormal);
    if (_n.dot(_dir) > 0) _n.negate();
    p.addScaledVector(_dir, Math.max(0, t - RADIUS)).addScaledVector(_n, 0.002);
    const vn = v.dot(_n);
    if (_n.y > 0.6) {
      // A floor: like the ground, a short hop that dies away, then it rolls.
      hit = vn < -0.05;
      v.addScaledVector(_n, -vn + (Math.abs(vn) > 1 ? -vn * 0.35 : 0));
      if (hit) { v.x *= 0.65; v.z *= 0.65; g.spin?.multiplyScalar(0.6); }
    } else {
      // A wall: reflected, losing about half its speed into the wall and some along it.
      hit = true;
      v.addScaledVector(_n, -1.45 * vn).multiplyScalar(0.8);
      g.spin?.multiplyScalar(-0.7);
    }
  } else p.addScaledVector(v, dt);
  if (solids) {
    const floor = solids.ground(p.x, p.z, p.y - 0.55); // the highest floor at or below the grenade
    if (floor > 0 && p.y <= floor + RADIUS + 1e-3) {
      if (p.y < floor + RADIUS) p.y = floor + RADIUS;
      if (v.y < 0 && Math.abs(v.y) < 1) v.y = 0;
      const f = Math.exp(-2.5 * dt);
      v.x *= f; v.z *= f;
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

  // A grenade object to hold in a hand (simple ball if no model loaded). kind: 'frag' or 'smoke' (Red Smoke).
  makeMesh(kind = 'frag') {
    if (kind === 'smoke') {
      const g = makeSmokeGrenade();
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      return g;
    }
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
  // `by`: who threw it, handed on to onExplode(at, by) (null: the player).
  // kind 'smoke': when the fuse runs out it doesn't explode, it starts pouring red smoke (onSmoke(at, mesh, by)),
  // still rolling, and the empty canister goes a little after the smoke stops.
  throw(mesh, velocity, { fuse = FUSE, from = null, by = null, kind = 'frag' } = {}) {
    this.scene.attach(mesh); // keep its world position/rotation
    if (from) mesh.position.copy(from);
    this.live.push({
      mesh,
      pos: mesh.position,
      vel: velocity.clone(),
      spin: new THREE.Vector3(8 + Math.random() * 6, Math.random() * 4, Math.random() * 4),
      fuse,
      by,
      kind,
      lit: false,
      acc: 0,
    });
  }

  // Where a throw from `from` with `vel` goes: fills `points` with the arc up to
  // the first bounce and returns that landing point.
  static predict(from, vel, points, maxTime = 6) {
    const g = { pos: from.clone(), vel: vel.clone(), preview: true };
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
      if (g.kind === 'smoke' && g.fuse <= 0) {
        if (!g.lit) { g.lit = true; this.onSmoke?.(g.pos.clone().setY(Math.max(g.pos.y, 0.05)), g.mesh, g.by); }
        if (g.fuse < -(RED_SMOKE.burn + 4)) { this.scene.remove(g.mesh); this.live.splice(i, 1); continue; }
      } else if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        const at = g.pos.clone().setY(Math.max(g.pos.y, 0.05));
        this.effects.explode(at, camera);
        this.onExplode?.(at, g.by); // damage
        this.live.splice(i, 1);
        continue;
      }
      g.acc += dt;
      while (g.acc >= STEP) {
        g.acc -= STEP;
        stepBody(g, STEP);
      }
      if (g.kind === 'smoke' && g.vel.lengthSq() < 0.04) g.spin.multiplyScalar(Math.exp(-4 * dt)); // (lying still: it stops turning)
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
    }
  }
}
