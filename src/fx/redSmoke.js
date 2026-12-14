// Red smoke: what the Red Smoke grenade lets out once its fuse burns down. A thick red jet from the canister's
// spout, rolling out along the floor and piling up into a big cloud that drifts on the wind, thins to pink and
// fades. It keeps pouring out for RED_SMOKE.burn seconds; the cloud lingers a while after.
//   const rs = new RedSmoke(scene, smokeTexture); rs.start(at, can, camera); rs.update(dt, camera)
// can: the canister (its spout leads the jet while it still rolls), or null (a point: from online).
import * as THREE from 'three';
import { Particles } from './particles.js';
import { smokeHiss } from './audio.js';

export const RED_SMOKE = {
  burn: 16, // s it pours out
  residue: { radius: 2.6, keep: 30 }, // m round where it poured out the floor is left red, for this long (s) after it starts
  rate: 38, // puffs a second at first (fewer as it runs out)
  life: [9, 13], // s each puff lasts
  size: [3.2, 5.2], // m: a puff's size when fully grown
  color: [1.35, 0.06, 0.07], // dense: deep red
  color1: [1.45, 0.3, 0.3], // thinned out: pinkish red
  alpha: 0.85,
};

const rand = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
const SPOUT = new THREE.Vector3(0, 0.09, 0); // (in the canister's own frame: smokeGrenade.js)

export class RedSmoke {
  // world: { solids } (world/solids.js), so the smoke rolls up against walls and furniture instead of through them.
  constructor(scene, map, world = null) {
    this.world = world;
    this.p = new Particles(scene, { map, max: 1200, soft: 0.35, renderOrder: 2 });
    this.list = [];
    this.spots = []; // where it poured out, and when: the red residue on the floor (residueAt)
    this.time = 0;
  }

  start(at, can = null, camera = null) {
    const s = { at: at.clone(), can, t: 0, acc: 0, swirl: rand(0, Math.PI * 2) };
    this.list.push(s);
    this.spots.push({ s, at: s.at, t0: this.time });
    smokeHiss(at, camera, RED_SMOKE.burn);
  }

  // Everything going on stops (a new match).
  clear() { this.list.length = 0; this.p.list.length = 0; this.spots.length = 0; }

  // On the red residue it leaves on the floor round where it poured out (p: the feet)?
  residueAt(p) {
    const R = RED_SMOKE.residue;
    return this.spots.some(({ at, t0 }) => this.time - t0 > 1 && Math.abs(p.y - at.y) < 0.6 && Math.hypot(p.x - at.x, p.z - at.z) < R.radius);
  }

  update(dt, camera) {
    const C = RED_SMOKE;
    this.time += dt;
    for (let i = this.spots.length - 1; i >= 0; i--) if (this.time - this.spots[i].t0 > C.residue.keep) this.spots.splice(i, 1);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.t += dt;
      if (s.t >= C.burn) { this.list.splice(i, 1); continue; }
      // Where from, and which way the spout points (along the canister); a point source puffs up and out.
      let from = s.at, dir = null;
      if (s.can?.parent) {
        from = s.can.localToWorld(_v.copy(SPOUT));
        dir = _d.set(0, 1, 0).applyQuaternion(s.can.getWorldQuaternion(_q));
        s.at.copy(from);
      }
      const k = s.t / C.burn, strength = k < 0.08 ? 0.5 + k / 0.16 : 1 - 0.55 * Math.max(0, (k - 0.6) / 0.4);
      s.acc += dt * C.rate * strength;
      s.swirl += dt * 0.7;
      while (s.acc >= 1) {
        s.acc -= 1;
        const a = s.swirl + rand(-1.1, 1.1), out = rand(1.2, 3.4), drag = rand(0.9, 1.4);
        const vel = new THREE.Vector3(Math.cos(a) * out, rand(0.1, 1.0), Math.sin(a) * out);
        if (dir) vel.addScaledVector(dir, rand(1.5, 3)); // (the jet)
        const big = rand(...C.size);
        // A wall or furniture that way: the puff stops short of it (it goes about speed / drag before it slows).
        const solids = this.world?.solids, hs = Math.hypot(vel.x, vel.z);
        if (solids && hs > 0.01) {
          _w.set(vel.x / hs, 0, vel.z / hs);
          const reach = hs / drag, room = big * 0.4, t = solids.ray(_u.copy(from).setY(from.y + 0.3), _w, reach + room);
          if (t < reach + room) { const k = Math.max(0, t - room) / reach; vel.x *= k; vel.z *= k; vel.y += 0.4 * (1 - k); }
        }
        this.p.spawn({
          pos: from.clone().add(new THREE.Vector3(rand(-0.05, 0.05), rand(0, 0.05), rand(-0.05, 0.05))),
          vel, drag, gravity: rand(0.02, 0.12),
          size: rand(0.25, 0.4), size1: big, grow: 0.32, life: rand(...C.life),
          frame0: rand(2, 8), frame1: rand(36, 46), color: C.color, color1: C.color1,
          alpha: C.alpha * rand(0.8, 1.1), fadeIn: 0.03, fadeOut: 0.5, wind: rand(0.3, 0.6), spin: rand(-0.35, 0.35),
          floor: s.at.y - 0.05,
        });
      }
      // A thin, fast, dense jet right at the spout.
      if (Math.random() < dt * 30 * strength) {
        const v = dir ? dir.clone().multiplyScalar(rand(2.5, 4)) : new THREE.Vector3(rand(-0.5, 0.5), rand(1.5, 2.5), rand(-0.5, 0.5));
        v.y += 0.3;
        this.p.spawn({
          pos: from.clone(), vel: v, drag: 3, gravity: 0.1, size: 0.08, size1: rand(0.6, 0.9), grow: 0.4, life: rand(0.8, 1.3),
          frame0: 4, frame1: 40, color: [1.7, 0.1, 0.1], color1: C.color, alpha: 0.8, fadeIn: 0.02, fadeOut: 0.4, spin: rand(-1, 1),
        });
      }
    }
    this.p.update(dt, camera);
  }
}
