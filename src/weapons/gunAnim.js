// The gun in the player's hands, animated on its own (on top of what the body's clips do with the hands):
//  - Reloads, each gun its own, timed to the reload clip (p: how far through it, 0..1), each step with its sound:
//    the Thompson's drum pulled out and dropped (it falls and clunks on the floor), a new one pushed up and
//    snapped in, then the bolt pulled back and let go; the slime gun's tank pulled off, taken to the hip and locked
//    back in, the dials turned with a rising whine (its own clip moves the tank: player/character.js SLIME).
//  - Each shot: the bolt (the Thompson's knob) or the slide (the pistol's) snapping back and forward.
//  - Inspect (I, or a double tap of 1 / 2): the gun turned in the hand to show it off: one side, up, the other.
//  - Draw: the gun swung up into the hands when it's picked up or changed to.
// The gun's own pose from these (pose: an offset in metres and a turn, in its frame) and how much the left hand
// lets go of it (ikOff) go to the body (player/character.js gunPose), which adds the shot's kick.
import * as THREE from 'three';
import { splitGun } from './gunParts.js';
import { pumpShotgun } from '../world/newGuns.js';
import { reloadKeys } from '../player/gunGrip.js';

export const RELOAD_STEPS = {
  // p: when (through the clip); s: the sound (fx/audio.js), with its volume and pitch.
  tommy: [
    { p: 0.12, s: 'magOut', v: 0.7 }, { p: 0.24, drop: 'mag' }, { p: 0.56, s: 'magIn', v: 0.85, jolt: 1 },
    { p: 0.68, s: 'rackBack', v: 0.75 }, { p: 0.78, s: 'rackFwd', v: 0.8, jolt: 0.6 },
  ],
  // The pistol: the magazine out of the grip and a new one slapped in, the slide let go.
  pistol: [
    { p: 0.16, s: 'magOut', v: 0.55, rate: 1.35 }, { p: 0.55, s: 'magIn', v: 0.75, rate: 1.3, jolt: 0.6 },
    { p: 0.7, s: 'rackFwd', v: 0.65, rate: 1.45, jolt: 0.4 },
  ],
  // The SMG: the straight magazine out and in, the bolt pulled back and let go.
  smg: [
    { p: 0.14, s: 'magOut', v: 0.65, rate: 1.15 }, { p: 0.52, s: 'magIn', v: 0.8, rate: 1.15, jolt: 0.8 },
    { p: 0.68, s: 'rackBack', v: 0.7, rate: 1.2 }, { p: 0.77, s: 'rackFwd', v: 0.75, rate: 1.2, jolt: 0.5 },
  ],
  // The Toastanator: a loaf's worth of slices slid in through its side hatch, the knob on top pressed down, the core humming up.
  toaster: [
  // (s: what the step is, as the other guns' - slices in like shells, the lever like a pump; snd: its own sound)
    // hand: the left hand's own path round the step ([p after it, mark]: gunGrip.js marksNow); full: only an empty
    // one (the old crusts tipped out; the lever pushed down to start it).
    { p: 0.08, s: 'hatchOpen', snd: 'magOut', v: 0.6, rate: 1.45, hand: [[-0.05, 'hatch'], [0.03, 'well']] },
    { p: 0.2, s: 'trayOut', snd: 'rackBack', v: 0.4, rate: 1.6, full: true, hand: [[-0.03, 'well'], [0.05, 'tray']] },
    { p: 0.27, s: 'trayTip', snd: 'gear', v: 0.45, rate: 0.8, full: true, hand: [[0.04, 'tray']] },
    { p: 0.48, s: 'shellIn', snd: 'toastIn', v: 0.8, hand: [[-0.15, 'pouch'], [-0.07, 'pouch'], [-0.01, 'well'], [0.04, 'well']] },
    { p: 0.6, s: 'hatchShut', snd: 'magIn', v: 0.85, rate: 1.3, jolt: 0.6, hand: [[-0.035, 'hatch'], [0.02, 'hatch']] },
    { p: 0.71, s: 'rackLever', snd: 'leverDown', v: 0.85, jolt: 0.5, hand: [[-0.05, 'charge'], [0.025, 'charge']] },
    { p: 0.8, s: 'hum', snd: 'toastHum', v: 0.6 },
  ],
  // The sniper rifle: the bolt up and back, the magazine out and in, the bolt home.
  sniper: [
    { p: 0.1, s: 'boltUp', v: 0.8 }, { p: 0.26, s: 'magOut', v: 0.6, rate: 1.2 }, { p: 0.52, s: 'magIn', v: 0.8, rate: 1.15, jolt: 0.7 },
    { p: 0.74, s: 'boltDown', v: 0.85, jolt: 0.6 },
  ],
  // The pump shotgun: three shells pushed one by one into the loading port under it, then the pump racked back
  // and forward to chamber one (its pump: SHOTGUN_PUMP).
  shotgun: [
    { p: 0.18, s: 'shellIn', v: 0.8, jolt: 0.25 }, { p: 0.36, s: 'shellIn', v: 0.8, rate: 1.05, jolt: 0.25 },
    { p: 0.54, s: 'shellIn', v: 0.8, rate: 0.97, jolt: 0.25 }, { p: 0.74, s: 'rackBack', v: 0.9, rate: 0.8 },
    { p: 0.84, s: 'rackFwd', v: 0.95, rate: 0.8, jolt: 0.8 },
  ],
};
// A reload with rounds still in the gun (a tactical reload) leaves out what only an empty gun needs: the bolt,
// slide or pump worked to chamber a round (one is already in), and the old magazine is kept, not dropped (into
// the pouch: a soft sound where the drop was). An empty gun gets the full reload. The clip plays faster for a
// tactical one (TACTICAL.rate: player/controller.js), so the steps left still land on its hand moves.
export const TACTICAL = { rate: 1.2 };
const CHAMBER = /^(rack|bolt)/;
const _steps = new Map();
export function reloadSteps(kind, tactical = false) {
  const all = RELOAD_STEPS[kind] ?? [];
  if (!tactical) return all;
  if (!_steps.has(kind)) _steps.set(kind, all.filter((s) => !CHAMBER.test(s.s ?? '') && !s.full).map((s) => (s.drop ? { p: s.p, s: 'gear', v: 0.3, rate: 1.4 } : s)));
  return _steps.get(kind);
}
// The magazine check (MAG_CHECK, from inspect with rounds missing: main.js inspectGun): the left hand to the
// magazine well, the magazine let down a little and the gun tipped to see it, held a moment, pushed back home.
export const MAG_CHECK = { dur: 1.5, out: 0.3, back: 0.72 }; // s; when (0..1) it's out and back in
const MAG_KEYS = [[0, 'grip'], [0.06, 'grip'], [0.22, 'well'], [0.8, 'well'], [0.96, 'grip'], [1, 'grip']];
// The shotgun's pump through its reload: racked back and forward at the end. After a shot: back and forward again.
const SHOTGUN_PUMP = (p) => seg(p, 0.7, 0.78) * (1 - seg(p, 0.81, 0.88));
const PUMP_SHOT = { start: 0.12, back: 0.1, fwd: 0.12 }; // s: after the shot, how long back, how long forward
const INSPECT = 2.4; // s
// The Toastanator, jammed: the left palm slapped on its side (SLAP.hit: when it lands, 0..1 of dur s); and its own
// inspect: turned over, raised to blow the crumbs off its top slot, then the dial tapped.
export const SLAP = { dur: 0.55, hit: 0.42 };
const SLAP_KEYS = [[0, 'grip'], [0.08, 'grip'], [0.36, 'slapUp'], [0.42, 'slap'], [0.62, 'slap'], [0.95, 'grip'], [1, 'grip']];
export const TOAST_INSPECT = { dur: 2.8, blow: 0.5, tap: 0.8 };
const TOAST_INSPECT_KEYS = [[0, 'grip'], [0.1, 'grip'], [0.66, 'grip'], [0.74, 'dial'], [0.84, 'dial'], [0.94, 'grip'], [1, 'grip']];
const DRAW = 0.55; // s
const CYCLE = 0.07; // s: a bolt or slide going back and forward with a shot

const ease = (x) => x * x * (3 - 2 * x);
const seg = (p, a, b) => (p <= a ? 0 : p >= b ? 1 : ease((p - a) / (b - a)));
const bump = (p, a, m, b) => (p <= a || p >= b ? 0 : p < m ? ease((p - a) / (m - a)) : 1 - ease((p - m) / (b - m))); // (up then down)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

export class GunAnim {
  // o: { scene, play(name, opts), floorAt(x, z, y), ammo() (rounds in it now) }
  constructor(hero, o) {
    this.hero = hero; this.o = o;
    this.pose = { pos: new THREE.Vector3(), rot: new THREE.Quaternion(), ikOff: 0 };
    hero.gunPose = this.pose;
    this.reload = null; // { kind, p, next }
    this.cycle = 0; // s since the last shot's bolt cycle (CYCLE: done)
    this.inspectT = -1;
    this.drawT = -1;
    this.checkT = -1; // the magazine check (MAG_CHECK), s in
    this.slapT = -1; // the Toastanator's slap (SLAP), s in
    this.falling = []; // dropped mags and cells: { obj, v, spin, t, landed }
    this.jolt = 0;
  }

  get busy() { return this.inspectT >= 0 || this.drawT >= 0 || this.checkT >= 0; }
  // The slap on the jammed Toastanator (onHit: as the palm lands). False if it can't now.
  slap(onHit) { if (this.reload || this.drawT >= 0 || this.slapT >= 0) return false; this.inspectT = this.checkT = -1; this.slapT = 0; this._slapHit = onHit; return true; }
  // How far through the inspect (0..1; -1 not inspecting).
  get inspectP() { return this.inspectT < 0 ? -1 : this.inspectT / (this.hero.rifle?.userData.gun === 'toaster' ? TOAST_INSPECT.dur : INSPECT); }
  fired() { this.cycle = 0; this.inspectT = this.checkT = -1; this._shotN = (this._shotN ?? 0) + 1; }
  inspect() { if (this.reload || this.drawT >= 0 || this.checkT >= 0 || this.slapT >= 0) return false; this.inspectT = 0; this._blown = this._tapped = false; this.o.play('gear', { volume: 0.35, rate: 1.25 }); return true; }
  // The magazine check (a gun with a magazine: not the shotgun's tube, nor the slime gun).
  magCheck() {
    const kind = this.hero.rifle?.userData.gun;
    if (this.reload || this.drawT >= 0 || this.inspectT >= 0 || this.checkT >= 0 || !RELOAD_STEPS[kind] || kind === 'shotgun') return false;
    this.checkT = 0; this._chk = 0; return true;
  }
  stopInspect() { this.inspectT = -1; this.checkT = -1; }
  draw() { this.drawT = 0; this.inspectT = this.checkT = -1; this.o.play('draw', { volume: 0.55 }); }

  // Each frame (after the body's pose is set, before the body applies the gun pose).
  // reloadP: how far through the reload clip (null: not reloading); tactical: rounds were left in it (reloadSteps).
  update(dt, reloadP, tactical = false) {
    const rifle = this.hero.rifle, kind = rifle?.userData.gun;
    const parts = kind ? splitGun(rifle, kind) : null;
    const P = this.pose;
    P.pos.set(0, 0, 0); P.rot.identity(); P.ikOff = 0; P.reload = null;
    // Reload.
    if (reloadP !== null && reloadP !== undefined && kind) {
      if (!this.reload || this.reload.kind !== kind || reloadP < this.reload.p - 0.2 || this.reload.tactical !== !!tactical) this.reload = { kind, p: 0, next: 0, tactical: !!tactical };
      const R = this.reload, steps = reloadSteps(kind, R.tactical);
      this.checkT = -1;
      R.p = reloadP;
      while (R.next < steps.length && steps[R.next].p <= reloadP) this._step(steps[R.next++], rifle, parts, kind);
      // the left hand's path through it (gunGrip.js: the well, the pouch, the charging handle; character.js follows it)
      R.keys ??= steps.length ? reloadKeys(steps) : null;
      if (R.keys) P.reload = { p: reloadP, keys: R.keys, kind };
    } else if (this.reload) { this.reload = null; this._home(parts, kind); }
    // The magazine check: the hand's path (as a reload's: character.js follows P.reload), its sounds.
    let chk = -1;
    if (this.checkT >= 0) {
      chk = (this.checkT += dt) / MAG_CHECK.dur;
      if (chk >= 1 || !kind) { this.checkT = -1; chk = -1; this._home(parts, kind); }
      else {
        P.reload = { p: chk, keys: MAG_KEYS, kind };
        if (this._chk === 0 && chk >= MAG_CHECK.out - 0.08) { this._chk = 1; this.o.play('magOut', { volume: 0.3, rate: 1.3 }); }
        if (this._chk === 1 && chk >= MAG_CHECK.back) { this._chk = 2; this.o.play('magIn', { volume: 0.45, rate: 1.25 }); this.jolt = Math.max(this.jolt, 0.35); }
        // (tipped over to look at the magazine, raised a little towards the eyes)
        const k = bump(chk, 0.1, 0.35, 0.92);
        P.pos.y += 0.03 * k; P.rot.multiply(_q.setFromEuler(_e.set(0.2 * k, 0.25 * k, -0.75 * k)));
      }
    }
    this._chkP = chk;
    // The slap: the palm up and down onto the side, a jolt as it lands.
    if (this.slapT >= 0) {
      const t = (this.slapT += dt) / SLAP.dur;
      if (t >= 1 || kind !== 'toaster') this.slapT = -1;
      else {
        P.reload = { p: t, keys: SLAP_KEYS, kind };
        if (this._slapHit !== null && t >= SLAP.hit) { const f = this._slapHit; this._slapHit = null; this.jolt = Math.max(this.jolt, 0.9); this.o.play('magIn', { volume: 0.75, rate: 0.75 }); f?.(); }
        const k = bump(t, 0, 0.3, 1);
        P.rot.multiply(_q.setFromEuler(_e.set(0.05 * k, 0, -0.3 * k))); // (tipped to bring its side to the hand)
      }
    }
    this._parts(parts, kind, rifle);
    if (kind === 'shotgun') {
      const c = this.cycle - PUMP_SHOT.start, k = c < 0 ? 0 : c < PUMP_SHOT.back ? ease(c / PUMP_SHOT.back) : 1 - ease(Math.min(1, (c - PUMP_SHOT.back) / PUMP_SHOT.fwd));
      if (!this.reload && this._pumpT !== this._shotN && c >= 0) { this._pumpT = this._shotN; this.o.play('rackBack', { volume: 0.55, rate: 0.85 }); this._pumpFwd = true; }
      if (this._pumpFwd && c >= PUMP_SHOT.back) { this._pumpFwd = false; this.o.play('rackFwd', { volume: 0.6, rate: 0.85 }); }
      pumpShotgun(rifle, this.reload ? SHOTGUN_PUMP(this.reload.p) : this._shotN ? k : 0);
    }
    // A jolt (a part snapping home): a quick shake of the whole gun.
    if (this.jolt > 0) {
      this.jolt = Math.max(0, this.jolt - dt * 6);
      const j = this.jolt * this.jolt;
      P.pos.y += -0.012 * j; P.rot.multiply(_q.setFromEuler(_e.set(0.06 * j, 0, -0.04 * j)));
    }
    // Something of its own laid on (the Toastanator's rattle and buzz: weapons/toasterRig.js pose).
    if (this.extra) { P.pos.add(this.extra.pos); P.rot.multiply(this.extra.rot); }
    // Reloading: the gun tipped a little so the side being worked on shows.
    if (this.reload) {
      const k = bump(this.reload.p, 0.04, 0.3, 0.95);
      P.rot.multiply(_q.setFromEuler(_e.set(0.12 * k, 0, -0.35 * k)));
    }
    // Inspect: turned to show its right side, raised a little, the left side, back.
    if (this.inspectT >= 0 && kind === 'toaster') {
      const t = (this.inspectT += dt) / TOAST_INSPECT.dur;
      if (t >= 1) this.inspectT = -1;
      else {
        // turned right over (its belly up), back; raised to the face, tipped to blow across the top slot; back down
        // and turned to show the dial to the left hand, which taps it.
        const over = bump(t, 0.04, 0.2, 0.38), up = bump(t, 0.36, 0.5, 0.64), dial = bump(t, 0.64, 0.76, 0.96);
        P.pos.add(_a.set(-0.03 * up, 0.05 * over + 0.12 * up + 0.03 * dial, -0.06 * over - 0.16 * up - 0.05 * dial));
        P.rot.multiply(_q.setFromEuler(_e.set(0.3 * over + 0.55 * up + 0.15 * dial, 0.35 * over - 0.2 * up + 0.5 * dial, -2.6 * over + 0.2 * up + 0.35 * dial, 'YXZ')));
        P.ikOff = Math.max(P.ikOff, Math.max(over, up));
        if (dial > 0.05) P.reload = { p: t, keys: TOAST_INSPECT_KEYS, kind };
        if (!this._blown && t >= TOAST_INSPECT.blow) { this._blown = true; this.o.play('toastBlow', { volume: 0.5, rate: 0.9 + Math.random() * 0.2 }); }
        if (!this._tapped && t >= TOAST_INSPECT.tap) { this._tapped = true; this.o.play('dryFire', { volume: 0.45, rate: 1.3 }); this.jolt = Math.max(this.jolt, 0.25); }
      }
    } else if (this.inspectT >= 0) {
      const t = (this.inspectT += dt) / INSPECT;
      if (t >= 1) this.inspectT = -1;
      else {
        const show = bump(t, 0, 0.18, 1), flip = seg(t, 0.4, 0.62) - seg(t, 0.8, 0.97), heavy = 1;
        const roll = (-1.15 * (show - flip) + 1.0 * flip) * heavy;
        const yaw = (0.55 * show - 0.9 * flip) * heavy;
        P.pos.add(_a.set(0.05 * flip, 0.07 * show, -0.08 * show).multiplyScalar(heavy));
        P.rot.multiply(_q.setFromEuler(_e.set(0.35 * show * heavy, yaw, roll, 'YXZ')));
        P.ikOff = Math.max(P.ikOff, show);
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
    if (st.s) this.o.play(st.snd ?? st.s, { volume: st.v ?? 0.7, rate: (st.rate ?? 1) * (0.97 + Math.random() * 0.06) });
    if (st.jolt) this.jolt = Math.max(this.jolt, st.jolt);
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
    for (const p of Object.values(parts)) { p.obj.position.copy(p.home); p.obj.visible = true; }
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
        } else if (this._chkP >= 0) down = this._checkDown(0.05);
        mag.obj.visible = show;
        this._move(mag, rifle, 0, -down, -down * 0.2);
        mag.rx ??= mag.obj.rotation.x;
        mag.obj.rotation.x = mag.rx;
        mag.obj.rotateX(-1.6 * down); // (tipped as it comes out and goes in)
      }
      if (bolt) {
        const back = (p >= 0 && !R.tactical ? bump(p, 0.66, 0.72, 0.78) : 0) * 0.075 + cyc * 0.04;
        this._move(bolt, rifle, 0, 0, -back);
      }
    } else if (kind === 'pistol') {
      const { slide, cell } = parts;
      if (slide) {
        const locked = p >= 0 && !R.tactical ? seg(p, 0.08, 0.14) * (1 - seg(p, 0.71, 0.75)) : 0; // (empty: the slide held back until let go)
        this._move(slide, rifle, 0, 0, -(Math.max(locked, cyc) * 0.035));
      }
      if (cell) {
        let down = 0, show = true;
        if (p >= 0) {
          if (p < 0.26) down = seg(p, 0.16, 0.26) * 0.07;
          else if (p < 0.42) show = false;
          else down = (1 - seg(p, 0.42, 0.56)) * 0.09;
        } else if (this._chkP >= 0) down = this._checkDown(0.025);
        cell.obj.visible = show;
        this._move(cell, rifle, 0, -down * 1.6, 0);
      }
    }
  }

  // How far the magazine is let down in the check (m, up to `most`).
  _checkDown(most) { const c = this._chkP; return most * seg(c, MAG_CHECK.out - 0.08, MAG_CHECK.out) * (1 - seg(c, MAG_CHECK.back - 0.06, MAG_CHECK.back)); }
  clear() { for (const f of this.falling) f.obj.removeFromParent(); this.falling.length = 0; this.reload = null; this.inspectT = this.drawT = this.checkT = this.slapT = -1; }
}
