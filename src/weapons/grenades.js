// Thrown grenades: fly in an arc under gravity (with a little air drag). The frag is a sticky grenade: it sticks
// to the first thing it hits (a wall, a floor, the ground, someone) and stays there, its red light blinking and
// beeping faster and faster until it explodes. The smoke grenade bounces and rolls (and off house walls and
// floors), then pours out white smoke.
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
const _dir = new THREE.Vector3(), _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

// One physics step for a grenade { pos, vel, spin }. Returns true if it hit the ground or a wall.
// g.sticky: on the first hit it stops dead where it hit (g.stuck), facing out of the surface (g.normal).
function stepBody(g, dt) {
  const p = g.pos, v = g.vel;
  if (g.stuck) return false;
  if (g.sticky) {
    const len = v.length() * dt;
    v.multiplyScalar(1 - DRAG * dt); v.y -= GRAVITY * dt;
    const t = solids && len > 1e-6 ? solids.ray(p, _dir.copy(v).normalize(), len + RADIUS) : Infinity;
    const pane = t < len + RADIUS ? solids.paneOf(solids.lastId) : null;
    if (pane) { if (!g.preview) solids.breakPane(pane, p.clone().addScaledVector(_dir, t), _dir.clone()); p.addScaledVector(v, dt); return false; }
    if (t < len + RADIUS) {
      _n.copy(solids.lastNormal); if (_n.dot(_dir) > 0) _n.negate();
      p.addScaledVector(_dir, Math.max(0, t - RADIUS * 0.6));
      return stick(g, _n);
    }
    p.addScaledVector(v, dt);
    const floor = solids ? solids.ground(p.x, p.z, p.y - 0.55) : 0;
    if (p.y <= Math.max(0, floor) + RADIUS * 0.6) { p.y = Math.max(0, floor) + RADIUS * 0.6; return stick(g, _n.set(0, 1, 0)); }
    return false;
  }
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

function stick(g, n) {
  g.stuck = true; g.vel.set(0, 0, 0); g.spin?.set(0, 0, 0);
  g.normal = n.clone();
  return true;
}
// The sticky grenade: a squat, rounded olive body, a band of glossy amber adhesive round its middle, a black cap
// with a red LED dome on top ('led': blinks as the fuse runs down; its glow: 'glow').
let stickyMats = null, glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,60,40,.9)'); gr.addColorStop(0.55, 'rgba(255,20,10,.25)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
export function makeStickyGrenade() {
  stickyMats ??= {
    body: new THREE.MeshStandardMaterial({ color: 0x3d4630, roughness: 0.6, metalness: 0.2 }),
    goo: new THREE.MeshPhysicalMaterial({ color: 0xc98a1c, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0, transparent: true, opacity: 0.92 }),
    cap: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.45, metalness: 0.5 }),
  };
  const M = stickyMats, g = new THREE.Group(); g.name = 'sticky';
  const add = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  const body = add(new THREE.SphereGeometry(0.042, 20, 14), M.body); body.scale.set(1, 0.78, 1);
  add(new THREE.CylinderGeometry(0.0445, 0.0445, 0.022, 24), M.goo, -0.004);
  add(new THREE.CylinderGeometry(0.016, 0.02, 0.014, 16), M.cap, 0.035);
  const led = add(new THREE.SphereGeometry(0.0065, 12, 8), new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a0a, emissiveIntensity: 0.2, roughness: 0.2 }), 0.044);
  led.name = 'led';
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff2a14, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  glow.name = 'glow'; glow.position.y = 0.046; glow.scale.setScalar(0.16); glow.material.opacity = 0; glow.renderOrder = 8; g.add(glow);
  return g;
}
// The LED: blinks (and beeps) every `gap` s, faster as the fuse runs down (from 1 s down to 0.1 s).
export const BEEP = { slow: 1, fast: 0.1, on: 0.07 };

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
    return makeStickyGrenade();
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
      sticky: kind !== 'smoke',
      beepT: 0,
      fuse0: fuse,
    });
  }

  // Where a throw from `from` with `vel` goes: fills `points` with the arc up to
  // the first bounce and returns that landing point.
  // (The arc is the sticky grenade's: where it sticks is where it ends.)
  static predict(from, vel, points, maxTime = 6) {
    const g = { pos: from.clone(), vel: vel.clone(), preview: true, sticky: true };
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
      // Stuck to someone: it rides along on them.
      if (g.on && g.stuck) { g.on.localToWorld(g.pos.copy(g.onAt)); }
      g.acc += dt;
      while (g.acc >= STEP) {
        g.acc -= STEP;
        const sp = g.vel.length(), hit = stepBody(g, STEP);
        if (hit && !g.sticky && sp > 1.2) this.onBounce?.(g.pos.clone(), sp); // (a canister bouncing: main.js clinks)
        if (hit && g.stuck) {
          // Just stuck: face out of the surface, a wet slap; on someone if it hit them (stickTo: main.js).
          g.mesh.quaternion.setFromUnitVectors(_up, g.normal);
          this.onStick?.(g.pos.clone(), g.by);
        }
        if (g.sticky && !g.stuck && this.stickTo) {
          const who = this.stickTo(g.pos, g.by);
          if (who) { g.vel.set(0, 0, 0); g.stuck = true; g.normal = new THREE.Vector3(0, 1, 0); g.on = who; g.onAt = who.worldToLocal(g.pos.clone()); this.onStick?.(g.pos.clone(), g.by, true); }
        }
      }
      // The red light: a short blink (and a beep) every gap s, the gap shrinking as the fuse runs down.
      if (g.sticky) {
        const led = g.led ??= g.mesh.getObjectByName('led'), glow = g.glow ??= g.mesh.getObjectByName('glow');
        const k = Math.max(0, Math.min(1, 1 - g.fuse / Math.max(0.5, g.fuse0)));
        const gap = BEEP.slow * Math.pow(BEEP.fast / BEEP.slow, k);
        g.beepT -= dt;
        if (g.beepT <= 0) { g.beepT = gap; g.blink = BEEP.on; this.onBeep?.(g.pos, k); }
        g.blink = Math.max(0, (g.blink ?? 0) - dt);
        const on = g.blink > 0 ? 1 : 0;
        if (led) led.material.emissiveIntensity = on ? 6 : 0.2;
        if (glow) { glow.material.opacity = on; glow.scale.setScalar(on ? 0.22 : 0.1); }
      }
      if (g.stuck) continue;
      if (g.kind === 'smoke' && g.vel.lengthSq() < 0.04) g.spin.multiplyScalar(Math.exp(-4 * dt)); // (lying still: it stops turning)
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
    }
  }
}
