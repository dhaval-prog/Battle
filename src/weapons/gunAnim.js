// The gun in the player's hands, animated on its own (on top of what the body's clips do with the hands):
//  - Reloads, each gun its own, timed to the reload clip (p: how far through it, 0..1), each step with its sound:
//    the Thompson's drum pulled out and dropped (it falls and clunks on the floor), a new one pushed up and
//    snapped in, then the bolt pulled back and let go; the pistol's spent cell dropping out of the butt with the
//    slide locked back, a new one clicked in, the slide let forward with a rising whine; the laser's cooling vent
//    flipping open in a gush of steam, the spent cell sliding out, a fresh glowing one sliding in, the vent
//    clanging shut and the gun powering up.
//  - Each shot: the bolt (the Thompson's knob) or the slide (the pistol's) snapping back and forward.
//  - Inspect (I, or a double tap of 1 / 2): the gun turned in the hand to show it off: one side, up, the other.
//  - Draw: the gun swung up into the hands when it's picked up or changed to.
// The gun's own pose from these (pose: an offset in metres and a turn, in its frame) and how much the left hand
// lets go of it (ikOff) go to the body (player/character.js gunPose), which adds the shot's kick.
import * as THREE from 'three';
import { splitGun } from './gunParts.js';

export const RELOAD_STEPS = {
  // p: when (through the clip); s: the sound (fx/audio.js), with its volume and pitch.
  tommy: [
    { p: 0.12, s: 'magOut', v: 0.7 }, { p: 0.24, drop: 'mag' }, { p: 0.56, s: 'magIn', v: 0.85, jolt: 1 },
    { p: 0.68, s: 'rackBack', v: 0.75 }, { p: 0.78, s: 'rackFwd', v: 0.8, jolt: 0.6 },
  ],
  pistol: [
    { p: 0.1, s: 'slideBack', v: 0.6 }, { p: 0.18, s: 'cellOut', v: 0.6 }, { p: 0.26, drop: 'cell' }, { p: 0.56, s: 'cellIn', v: 0.8, jolt: 0.8 },
    { p: 0.72, s: 'rackFwd', v: 0.7, rate: 1.35, jolt: 0.5 }, { p: 0.76, s: 'powerUp', v: 0.35, rate: 1.4 },
  ],
  laser: [
    { p: 0.08, s: 'ventOpen', v: 0.7, steam: 1 }, { p: 0.24, s: 'cellOut', v: 0.55, rate: 0.75 }, { p: 0.5, s: 'cellIn', v: 0.75, rate: 0.85, jolt: 0.6 },
    { p: 0.72, s: 'ventClose', v: 0.8, jolt: 0.8 }, { p: 0.8, s: 'powerUp', v: 0.5 },
  ],
  // The pump shotgun: shells pushed into the tube one by one, then the pump racked.
  shotgun: [
    { p: 0.12, s: 'shellIn', v: 0.8, jolt: 0.3 }, { p: 0.24, s: 'shellIn', v: 0.8, rate: 1.05, jolt: 0.3 }, { p: 0.36, s: 'shellIn', v: 0.8, jolt: 0.3 },
    { p: 0.48, s: 'shellIn', v: 0.8, rate: 0.95, jolt: 0.3 }, { p: 0.7, s: 'pump', v: 0.9, jolt: 0.9 },
  ],
  // The sniper rifle: the bolt up and back, the magazine out and in, the bolt home.
  sniper: [
    { p: 0.1, s: 'boltUp', v: 0.8 }, { p: 0.26, s: 'magOut', v: 0.6, rate: 1.2 }, { p: 0.52, s: 'magIn', v: 0.8, rate: 1.15, jolt: 0.7 },
    { p: 0.74, s: 'boltDown', v: 0.85, jolt: 0.6 },
  ],
  // The rocket launcher: the tube tipped off the shoulder, a new rocket slid in and clamped (weapons/heldPose.js).
  rocket: [{ p: 0.3, s: 'tubeSlide', v: 0.8 }, { p: 0.56, s: 'clamp', v: 0.9, jolt: 1 }],
  // The slingshot: a handful of stones from the pouch at the hip, the band tried.
  sling: [{ p: 0.3, s: 'gear', v: 0.5, rate: 1.4 }, { p: 0.7, s: 'stretch', v: 0.7 }],
};
const INSPECT = 2.4; // s
const DRAW = 0.55; // s
const CYCLE = 0.07; // s: a bolt or slide going back and forward with a shot

const ease = (x) => x * x * (3 - 2 * x);
const seg = (p, a, b) => (p <= a ? 0 : p >= b ? 1 : ease((p - a) / (b - a)));
const bump = (p, a, m, b) => (p <= a || p >= b ? 0 : p < m ? ease((p - a) / (m - a)) : 1 - ease((p - m) / (b - m))); // (up then down)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

export class GunAnim {
  // o: { scene, play(name, opts), floorAt(x, z, y), steam(gun, n) (the laser's vents), ammo() (rounds in it now) }
  constructor(hero, o) {
    this.hero = hero; this.o = o;
    this.pose = { pos: new THREE.Vector3(), rot: new THREE.Quaternion(), ikOff: 0 };
    hero.gunPose = this.pose;
    this.reload = null; // { kind, p, next }
    this.cycle = 0; // s since the last shot's bolt cycle (CYCLE: done)
    this.inspectT = -1;
    this.drawT = -1;
    this.falling = []; // dropped mags and cells: { obj, v, spin, t, landed }
    this.jolt = 0;
  }

  get busy() { return this.inspectT >= 0 || this.drawT >= 0; }
  fired() { this.cycle = 0; this.inspectT = -1; }
  inspect() { if (this.reload || this.drawT >= 0) return false; this.inspectT = 0; this.o.play('gear', { volume: 0.35, rate: 1.25 }); return true; }
  stopInspect() { this.inspectT = -1; }
  draw() { this.drawT = 0; this.inspectT = -1; this.o.play('draw', { volume: 0.55 }); }

  // Each frame (after the body's pose is set, before the body applies the gun pose).
  // reloadP: how far through the reload clip (null: not reloading).
  update(dt, reloadP) {
    const rifle = this.hero.rifle, kind = rifle?.userData.gun;
    const parts = kind ? splitGun(rifle, kind) : null;
    const P = this.pose;
    P.pos.set(0, 0, 0); P.rot.identity(); P.ikOff = 0;
    // Reload.
    if (reloadP !== null && reloadP !== undefined && kind) {
      if (!this.reload || this.reload.kind !== kind || reloadP < this.reload.p - 0.2) this.reload = { kind, p: 0, next: 0 };
      const R = this.reload, steps = RELOAD_STEPS[kind] ?? [];
      R.p = reloadP;
      while (R.next < steps.length && steps[R.next].p <= reloadP) this._step(steps[R.next++], rifle, parts, kind);
    } else if (this.reload) { this.reload = null; this._home(parts, kind); }
    this._parts(parts, kind, rifle);
    // A jolt (a part snapping home): a quick shake of the whole gun.
    if (this.jolt > 0) {
      this.jolt = Math.max(0, this.jolt - dt * 6);
      const j = this.jolt * this.jolt;
      P.pos.y += -0.012 * j; P.rot.multiply(_q.setFromEuler(_e.set(0.06 * j, 0, -0.04 * j)));
    }
    // Reloading: the gun tipped a little so the side being worked on shows.
    if (this.reload) {
      const k = bump(this.reload.p, 0.04, 0.3, 0.95);
      P.rot.multiply(_q.setFromEuler(_e.set(0.12 * k, 0, kind === 'laser' ? 0.1 * k : -0.35 * k)));
    }
    // Inspect: turned to show its right side, raised a little, the left side, back.
    if (this.inspectT >= 0) {
      const t = (this.inspectT += dt) / INSPECT;
      if (t >= 1) this.inspectT = -1;
      else {
        const show = bump(t, 0, 0.18, 1), flip = seg(t, 0.4, 0.62) - seg(t, 0.8, 0.97), heavy = kind === 'laser' ? 0.35 : 1;
        const roll = (-1.15 * (show - flip) + 1.0 * flip) * heavy;
        const yaw = (0.55 * show - 0.9 * flip) * heavy;
        P.pos.add(_a.set(0.05 * flip, 0.07 * show, -0.08 * show).multiplyScalar(heavy));
        P.rot.multiply(_q.setFromEuler(_e.set(0.35 * show * heavy, yaw, roll, 'YXZ')));
        P.ikOff = Math.max(P.ikOff, show * (kind === 'laser' ? 0 : 1));
      }
    }
    // Draw: swung up from low and turned, overshooting a little.
    if (this.drawT >= 0) {
      const t = (this.drawT += dt) / DRAW;
      if (t >= 1) this.drawT = -1;
      else {
        const k = 1 - ease(Math.min(1, t * 1.25)), over = Math.sin(Math.min(1, t) * Math.PI) * (1 - t);
        P.pos.add(_a.set(0.02 * k, -0.22 * k + 0.02 * over, -0.12 * k));
        P.rot.multiply(_q.setFromEuler(_e.set(-0.9 * k + 0.12 * over, 0.5 * k, 0.7 * k)));
        P.ikOff = Math.max(P.ikOff, k);
      }
    }
    this.cycle += dt;
    this._fall(dt);
  }

  _step(st, rifle, parts, kind) {
    if (st.s) this.o.play(st.s, { volume: st.v ?? 0.7, rate: (st.rate ?? 1) * (0.97 + Math.random() * 0.06) });
    if (st.jolt) this.jolt = Math.max(this.jolt, st.jolt);
    if (st.steam) this.o.steam?.(rifle, 14);
    if (st.drop && parts?.[st.drop]) this._drop(parts[st.drop], rifle);
  }

  // A part let go of: a copy of it falls from where it is, tumbling, and clunks on the floor.
  _drop(part, rifle) {
    part.obj.updateMatrixWorld(true);
    const c = part.obj.clone(true);
    part.obj.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    this.o.scene.add(c);
    const v = _a.set(-0.6, -0.4, -0.2).applyQuaternion(rifle.getWorldQuaternion(_q)).clone();
    this.falling.push({ obj: c, v, spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9), t: 0, bounces: 0 });
  }
  _fall(dt) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      if (f.t > 4) { f.obj.removeFromParent(); this.falling.splice(i, 1); continue; }
      if (f.rest) { if (f.t > 3.4) f.obj.scale.multiplyScalar(Math.max(0, 1 - dt * 5)); continue; }
      f.v.y -= 9.8 * dt;
      f.obj.position.addScaledVector(f.v, dt);
      f.obj.quaternion.multiply(_q.setFromEuler(_e.set(f.spin.x * dt, f.spin.y * dt, f.spin.z * dt))).normalize();
      const floor = (this.o.floorAt?.(f.obj.position.x, f.obj.position.z, f.obj.position.y + 0.3) ?? 0) + 0.03;
      if (f.obj.position.y < floor) {
        f.obj.position.y = floor;
        if (f.bounces++ < 2 && f.v.y < -1) { this.o.play('magDrop', { volume: Math.min(0.6, -f.v.y * 0.2), rate: 0.9 + Math.random() * 0.2, pos: f.obj.position }); f.v.y *= -0.3; f.v.x *= 0.5; f.v.z *= 0.5; f.spin.multiplyScalar(0.4); }
        else f.rest = true;
      }
    }
  }

  // Moves a part by (x, y, z) m along the gun's own axes from its home.
  _move(part, rifle, x, y, z) {
    const par = part.obj.parent;
    const o = rifle.localToWorld(_a.set(0, 0, 0)), d = rifle.localToWorld(_b.set(x, y, z));
    par.worldToLocal(o); par.worldToLocal(d);
    part.obj.position.copy(part.home).add(d.sub(o));
  }
  _home(parts, kind) {
    if (!parts) return;
    for (const p of Object.values(parts)) { p.obj.position.copy(p.home); p.obj.visible = !(kind === 'laser' && p === parts.cell); if (p.obj.name === 'part-vent') p.obj.rotation.set(0, 0, 0); }
  }

  // Where the parts are this frame: the reload's steps, and the shot's bolt cycle.
  _parts(parts, kind, rifle) {
    if (!parts) return;
    const R = this.reload, p = R ? R.p : -1;
    const cyc = this.cycle < CYCLE ? Math.sin((this.cycle / CYCLE) * Math.PI) : 0; // (back and forward)
    if (kind === 'tommy') {
      const { mag, bolt } = parts;
      if (mag) {
        // out (down), gone; a new one from below, pushed up, snapped in.
        let down = 0, show = true;
        if (p >= 0) {
          if (p < 0.24) down = seg(p, 0.1, 0.24) * 0.2;
          else if (p < 0.4) show = false;
          else down = (1 - seg(p, 0.4, 0.56)) * 0.24;
        }
        mag.obj.visible = show;
        this._move(mag, rifle, 0, -down, -down * 0.2);
        mag.rx ??= mag.obj.rotation.x;
        mag.obj.rotation.x = mag.rx;
        mag.obj.rotateX(-1.6 * down); // (tipped as it comes out and goes in)
      }
      if (bolt) {
        const back = (p >= 0 ? bump(p, 0.66, 0.72, 0.78) : 0) * 0.075 + cyc * 0.04;
        this._move(bolt, rifle, 0, 0, -back);
      }
    } else if (kind === 'pistol') {
      const { slide, cell } = parts;
      if (slide) {
        const locked = p >= 0 ? seg(p, 0.08, 0.14) * (1 - seg(p, 0.71, 0.75)) : 0;
        this._move(slide, rifle, 0, 0, -(Math.max(locked, cyc) * 0.035));
      }
      if (cell) {
        let down = 0, show = true;
        if (p >= 0) {
          if (p < 0.26) down = seg(p, 0.16, 0.26) * 0.07;
          else if (p < 0.42) show = false;
          else down = (1 - seg(p, 0.42, 0.56)) * 0.09;
        }
        cell.obj.visible = show;
        this._move(cell, rifle, 0, -down * 1.6, 0);
      }
    } else if (kind === 'laser') {
      const { vent, cell } = parts;
      const open = p >= 0 ? seg(p, 0.06, 0.16) * (1 - seg(p, 0.66, 0.74)) : 0;
      if (vent) vent.obj.rotation.x = -1.35 * open;
      if (cell) {
        // the spent one out backwards (dimmed), the new one in from behind (bright), then in out of sight
        let x = 0, show = false, bright = 1;
        if (p >= 0.18 && p < 0.36) { show = true; x = -seg(p, 0.18, 0.34) * 0.24; bright = 0.25; }
        else if (p >= 0.38 && p < 0.62) { show = true; x = -(1 - seg(p, 0.38, 0.56)) * 0.24; bright = 1.4; }
        cell.obj.visible = show;
        cell.obj.position.copy(cell.home).x += x;
        cell.glass.material.color.setRGB(0.45 * bright, 1.6 * bright, 0.7 * bright);
      }
    }
  }

  clear() { for (const f of this.falling) f.obj.removeFromParent(); this.falling.length = 0; this.reload = null; this.inspectT = this.drawT = -1; }
}
