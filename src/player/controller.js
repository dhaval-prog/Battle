// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';
import { SHELL_LOAD } from './character.js';
import { STEP_UP, STEP_DOWN, RUNG } from '../world/village.js';

const SPEED = { walk: 1.9, run: 4.6, sprint: 6.6, crouch: 1.7 };
const GRAVITY = 18;
const JUMP_SPEED = 6;
// The body for walls: a 0.3 m upright capsule, 1.7 m tall standing, 1.1 m crouched.
const BODY_R = 0.3, BODY_H = 1.7, BODY_H_CROUCH = 1.1;
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)
// Grenade throw timing in the toss animation (clip seconds): the right hand
// reaches the belt at 0.45 s, the arm is drawn back at HOLD, lets go at RELEASE.
const GRAB_T = 0.45, HOLD_T = 1.5, RELEASE_T = 1.82;
// The shotgun loads one shell at a time (seconds): the gun turns onto its side, then each shell
// (counted in at SHELL_LOAD.push of the way through), then back into the firing position. Loaded
// from empty, the first shell goes in through the ejection port with the action open (port).
const SHELLS = { start: 0.25, each: 0.45, end: 0.3, port: 0.9 };

// Mixamo clip name suffix for each of the 8 directions, clockwise from forward.
// Standing still, the legs turn this much back towards the camera (Mixamo's
// rifle stance is ~50° sideways; the upper body still aims at the crosshair).
const STANCE = 25 * Math.PI / 180;

const LADDER_SPEED = 1.6; // m/s up or down a ladder
const ease = (x) => x * x * (3 - 2 * x);
const _o = new THREE.Vector3(), _f = new THREE.Vector3(), _w = new THREE.Vector3();

const DIRS = ['forward', 'forward_right', 'right', 'backward_right', 'backward', 'backward_left', 'left', 'forward_left'];

export class PlayerController {
  constructor(character, { bounds = 190 } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.input = { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, crouch: false, reload: false, grenade: false, grenadeHeld: false, peek: 0 };
    this.crouched = false;
    this.vy = 0;
    this.grounded = true;
    this.world = null; // the village (walls, floors), if any
    this.floorY = 0; // height of what the feet stand on (or would land on)
    this.busy = null; // name of a one-shot (grenade, landing, death) blocking locomotion
    this.reloading = null; // reload clip playing on the upper body (the legs keep moving), or 'shells'
    this.shells = null; // the shotgun's shell-by-shell reload: { phase, t, stop, empty, ... }
    this.dead = false;
    this.healing = null; // { t, dur } while putting on a bandage
    this.vitals = null; // ammo (set by the game); without it the rifle never runs dry
    this._peakY = 0; // highest point of the current jump or fall
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
    this.exert = 0; // 0..1, out of breath after sprinting
    this._turning = false;
    this.move = null; // climbing over a ledge or up a ladder: { kind, ... } (locomotion is scripted)
  }

  // ---- climbing ---------------------------------------------------------------------------
  // What Jump would do right now in front of the character: { kind: 'climb' | 'vault', ... } for a
  // ledge, low wall or window sill 0.5-1.7 m high within reach, or null (an ordinary jump).
  ledge() {
    const w = this.world;
    if (!w || !this.grounded || this.busy || this.move || this.dead) return null;
    const p = this.c.root.position;
    const f = _f.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    // A wall in front, somewhere between the knees and the chest.
    let d = Infinity;
    for (const h of [0.55, 0.85, 1.15, 1.45]) {
      const hit = w.raycast(_o.set(p.x, p.y + h, p.z), f, 0.95);
      if (hit && Math.abs(hit.normal.y) < 0.5) d = Math.min(d, hit.distance);
    }
    if (d === Infinity) return null;
    // Its top, just past the face; and open air above it (a window, or nothing).
    const ax = p.x + f.x * (d + 0.2), az = p.z + f.z * (d + 0.2);
    const top = w.groundAt(ax, az, p.y + 1.95);
    const rise = top - p.y;
    if (rise < 0.5 || rise > 1.75) return null;
    for (const h of [0.25, 0.75]) if (w.raycast(_o.set(p.x, top + h, p.z), f, d + 0.7)) return null;
    // Over it and down (a sill or low wall with floor behind), or up onto it.
    const bx = p.x + f.x * (d + 0.95), bz = p.z + f.z * (d + 0.95);
    const beyond = w.groundAt(bx, bz, top + 0.3);
    const room = w.ceilingAt(ax, az, top + 0.05) - top;
    if (top - beyond > 0.4 && top - beyond < 3.2 && !w.raycast(_o.set(p.x, top + 0.3, p.z), f, d + 1.2)) {
      return { kind: 'vault', d, top, to: new THREE.Vector3(bx, beyond, bz) };
    }
    if (room < 1.2) return null; // no room to get up there
    return { kind: 'climb', d, top, to: new THREE.Vector3(p.x + f.x * (d + 0.4), top, p.z + f.z * (d + 0.4)) };
  }

  _startLedge(l) {
    const p = this.c.root.position;
    const rise = l.top - p.y;
    const face = new THREE.Vector3(p.x + _f.x * Math.max(0, l.d - 0.32), 0, p.z + _f.z * Math.max(0, l.d - 0.32));
    const T = l.kind === 'vault' ? 0.5 + rise * 0.15 : 0.45 + rise * 0.35;
    // edge: the top of the wall's face, where the hands go.
    const edge = new THREE.Vector3(p.x + _f.x * l.d, l.top, p.z + _f.z * l.d);
    this.move = { kind: l.kind, t: 0, T, from: p.clone(), face, over: l.top + (l.kind === 'vault' ? 0.12 : 0.04), to: l.to, edge, dir: _f.clone() };
    this.busy = 'climb';
    this.vy = 0;
    this.c.play('jump_up', { fade: 0.08, once: true, timeScale: 1.2 / T });
    this.onClimb?.(l.kind);
  }

  // A ladder to get on from here, given the way you're moving (wx, wz): { l, down } or null.
  _ladderAt(wx, wz) {
    const p = this.c.root.position;
    for (const l of this.world?.ladders ?? []) {
      const along = wx * l.dir.x + wz * l.dir.z;
      // At the bottom, walking into it.
      const bx = l.foot.x - l.dir.x * 0.4, bz = l.foot.z - l.dir.z * 0.4;
      if (along > 0.6 && Math.abs(p.y - l.y0) < 0.5 && Math.hypot(p.x - bx, p.z - bz) < 0.55) return { l, down: false };
      // At the top, walking back over the edge.
      const tx = l.foot.x + l.dir.x * 0.55, tz = l.foot.z + l.dir.z * 0.55;
      if (along < -0.6 && Math.abs(p.y - l.top) < 0.5 && Math.hypot(p.x - tx, p.z - tz) < 0.55) return { l, down: true };
    }
    return null;
  }

  _startLadder({ l, down }) {
    const p = this.c.root.position;
    this.move = { kind: 'ladder', l, phase: down ? 'onto' : 'climb', t: 0, from: p.clone(), rung: p.y };
    this.busy = 'ladder';
    this.crouched = false;
    this.vy = 0;
    this.facing = Math.atan2(l.dir.x, l.dir.z);
    this.c.play('walk_forward', { fade: 0.15 });
  }

  // Scripted movement while climbing. Returns true while it lasts.
  _updateMove(dt) {
    const m = this.move, root = this.c.root, p = root.position, inp = this.input;
    if (m.kind !== 'ladder') {
      m.t += dt;
      const s = Math.min(1, m.t / m.T), k = 0.55; // up to the top by k of the way, then over
      this.c.climbPose = { kind: m.kind, edge: m.edge, dir: m.dir, s };
      if (s < k) {
        const e = ease(s / k);
        p.x = m.from.x + (m.face.x - m.from.x) * e;
        p.z = m.from.z + (m.face.z - m.from.z) * e;
        p.y = m.from.y + (m.over - m.from.y) * Math.sin(e * Math.PI / 2);
      } else {
        const e = ease((s - k) / (1 - k));
        p.x = m.face.x + (m.to.x - m.face.x) * e;
        p.z = m.face.z + (m.to.z - m.face.z) * e;
        p.y = m.over + (m.to.y - m.over) * (m.kind === 'vault' ? e * e : e);
      }
      if (s >= 1) {
        p.y = this.world.groundAt(p.x, p.z, p.y + STEP_UP);
        this.floorY = p.y;
        this.move = null; this.busy = null; this.grounded = true; this._peakY = 0;
        if (m.kind === 'vault' && m.from.y - p.y > 0.6) this.onLand?.(Math.max(0, m.over - p.y));
        return false;
      }
      return true;
    }
    // Ladder. On it you face the wall; forward climbs, back goes down, Jump lets go.
    const l = m.l, bx = l.foot.x - l.dir.x * 0.38, bz = l.foot.z - l.dir.z * 0.38;
    const exitY = l.top + l.over + 0.03;
    if (m.phase === 'onto') { // from the top: step back over the edge onto the rungs
      m.t += dt / 0.45;
      const e = ease(Math.min(1, m.t));
      p.x = m.from.x + (bx - m.from.x) * e; p.z = m.from.z + (bz - m.from.z) * e;
      p.y = m.from.y + (exitY - 0.4 - m.from.y) * e + Math.sin(e * Math.PI) * (l.over + 0.2);
      if (m.t >= 1) { m.phase = 'climb'; m.rung = p.y; }
      return true;
    }
    if (m.phase === 'off') { // stepping off the top onto the floor
      m.t += dt / 0.45;
      const e = ease(Math.min(1, m.t));
      p.x = m.from.x + (m.to.x - m.from.x) * e; p.z = m.from.z + (m.to.z - m.from.z) * e;
      p.y = m.from.y + (m.to.y - m.from.y) * e + Math.sin(e * Math.PI) * 0.15;
      if (m.t >= 1) {
        p.y = this.world.groundAt(p.x, p.z, p.y + STEP_UP);
        this.move = null; this.busy = null; this.grounded = true; this.floorY = p.y;
        return false;
      }
      return true;
    }
    if (inp.jump) { // let go
      inp.jump = false;
      p.x -= l.dir.x * 0.3; p.z -= l.dir.z * 0.3;
      this.move = null; this.busy = null; this.grounded = false; this.vy = 0; this._peakY = p.y;
      return false;
    }
    this.c.climbPose = { kind: 'ladder', foot: l.foot, dir: l.dir, y0: l.y0 }; // hands and feet on the rungs
    const v = Math.abs(inp.moveY) > 0.3 ? Math.sign(inp.moveY) * LADDER_SPEED : 0;
    p.x += (bx - p.x) * Math.min(1, dt * 12); p.z += (bz - p.z) * Math.min(1, dt * 12);
    p.y += v * dt;
    const a = this.c.actions?.walk_forward;
    if (a) a.timeScale = v ? Math.sign(v) * 1.3 : 0;
    if (Math.abs(p.y - m.rung) >= RUNG) { m.rung = p.y; this.onRung?.(); }
    if (p.y >= exitY) {
      p.y = exitY;
      m.phase = 'off'; m.t = 0; m.from = p.clone();
      m.to = new THREE.Vector3(l.foot.x + l.dir.x * 0.6, l.top, l.foot.z + l.dir.z * 0.6);
    } else if (p.y <= l.y0 && v < 0) {
      p.y = l.y0;
      this.move = null; this.busy = null; this.grounded = true; this.floorY = p.y;
      return false;
    }
    return true;
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  update(dt, camYaw) {
    const c = this.c;
    const inp = this.input;
    const root = c.root;
    c.climbPose = null;
    if (this.dead) { this.state = 'dead'; this.move = null; return; }
    if (this.move) {
      if (this._updateMove(dt)) {
        root.rotation.y = this.facing;
        Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: this.move?.kind === 'ladder' ? 0 : 1, head: 0.5 });
        c.stanceTarget = 0; c.peekTarget = 0; c.pocketTarget = 0; c.carryTarget = 0;
        this.state = this.move.kind;
        return;
      }
      root.rotation.y = this.facing;
    }

    // ---- triggers ------------------------------------------------------------------
    if (inp.crouch) {
      inp.crouch = false;
      if (this.grounded) this.crouched = !this.crouched;
    }
    if (inp.jump) {
      inp.jump = false;
      const l = this.ledge();
      if (l) { this._startLedge(l); return; }
      if (this.grounded && !this.busy) {
        if (this.crouched) this.crouched = false;
        else {
          this.vy = JUMP_SPEED;
          this.grounded = false;
          this._peakY = root.position.y;
          c.play('jump_up', { fade: 0.08, once: true, timeScale: 1.4 });
        }
      }
    }
    if (inp.reload) {
      inp.reload = false;
      // Reloading plays on the upper body only, so you can keep walking
      // (or crouch-walking) while you reload.
      if (!this.busy && !this.reloading && !this.healing && this.c.armed !== false && (!this.vitals || this.vitals.canReload())) {
        if (this.vitals?.gun === 'shotgun') this._startShells();
        else {
          const name = this.crouched && c.has('crouch_reload') ? 'crouch_reload' : 'reloading';
          if (c.playUpper(name, { timeScale: name === 'crouch_reload' ? 1.8 : 1.15, fade: 0.25, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = name;
        }
      }
    }
    if (inp.grenade) {
      inp.grenade = false;
      this.startGrenade();
    }
    // While the grenade button is held the throw waits with the arm drawn
    // back; letting go finishes the throw (a little faster).
    if (this._toss && this.busy === 'toss_grenade') {
      const a = c.actions.toss_grenade;
      const t = a.time;
      if (!this._toss.grabbed && t >= GRAB_T) { this._toss.grabbed = true; this.onGrenadeGrab?.(); }
      if (!this._toss.released) {
        if (inp.grenadeHeld && t >= HOLD_T) a.paused = true;
        else if (a.paused && !inp.grenadeHeld) { a.paused = false; a.timeScale = 1.6; }
      }
      if (!this._toss.released && t >= RELEASE_T) { this._toss.released = true; this.onGrenadeRelease?.(); }
    }

    // ---- movement ------------------------------------------------------------------
    let mx = inp.moveX, my = inp.moveY;
    let amount = Math.min(1, Math.hypot(mx, my));
    // Bandaging: slow, and pulling the trigger stops it.
    if (this.healing) {
      if (inp.fire) this.cancelHeal();
      else if ((this.healing.t += dt) >= this.healing.dur) { this.healing = null; this.onHealDone?.(); }
    }
    if (amount < 0.15 || this.busy) amount = 0;
    const moving = amount > 0;

    let gait = 'run';
    if (this.crouched) gait = 'crouch';
    else if (inp.aim || inp.walk || amount < 0.55) gait = 'walk';
    else if (inp.sprint || amount > 0.97) gait = 'sprint';
    // Loading shells: Fire or Aim pressed, or trying to sprint, stops it after the shell in hand.
    if (this.shells) this._updateShells(dt, gait === 'sprint' && my >= 0.3 && !inp.fire && !inp.peek);
    if (gait === 'sprint' && (inp.fire || my < 0.3 || this.reloading || this.healing || inp.peek)) gait = 'run'; // sprint only forwards, not while shooting or reloading

    // The character faces where the camera looks while moving, aiming or
    // shooting (strafing uses the 8-way clips). Standing still the upper body
    // follows the camera, and the feet only turn once it has looked far away.
    let d = Math.atan2(Math.sin(camYaw - this.facing), Math.cos(camYaw - this.facing));
    if (Math.abs(d) > 0.75) this._turning = true;
    else if (Math.abs(d) < 0.1) this._turning = false;
    const prevFacing = this.facing;
    if (moving || inp.aim || inp.fire || this.busy === 'toss_grenade' || this._turning) {
      this.facing += d * (1 - Math.exp(-(this._turning && !moving ? 8 : 14) * dt));
    }
    root.rotation.y = this.facing;
    const turnRate = dt > 0 ? Math.atan2(Math.sin(this.facing - prevFacing), Math.cos(this.facing - prevFacing)) / dt : 0;

    let dirName = 'forward';
    if (moving) {
      // World move direction from camera-relative input.
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -fz, rz = fx; // right of the camera
      const wx = (fx * my + rx * mx) / Math.hypot(mx, my);
      const wz = (fz * my + rz * mx) / Math.hypot(mx, my);
      if (this.grounded && !this.busy && this.world?.ladders?.length) {
        const lad = this._ladderAt(wx, wz);
        if (lad) { this._startLadder(lad); return; }
      }
      const speed = SPEED[gait] * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount)) * (this.healing ? 0.5 : 1);
      root.position.x = THREE.MathUtils.clamp(root.position.x + wx * speed * dt, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + wz * speed * dt, -this.bounds, this.bounds);
      // Direction relative to where the character faces -> which 8-way clip.
      const ang = Math.atan2(mx, my) + (this.facing - camYaw);
      dirName = DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    }

    // ---- walls ------------------------------------------------------------------------
    const world = this.world;
    if (world) world.pushOut(root.position, BODY_R, this.crouched ? BODY_H_CROUCH : BODY_H, moving);

    // ---- vertical --------------------------------------------------------------------
    // What's underfoot: the field (0) or the top of a floor, slab or heap of rubble.
    const y0 = root.position.y;
    const floor = world ? world.groundAt(root.position.x, root.position.z, y0 + (this.grounded ? STEP_UP : 0.05)) : 0;
    this.floorY = floor;
    if (this.grounded) {
      if (floor >= y0 - STEP_DOWN) {
        // Up a step or down a small drop: the feet follow the floor (quickly, not in one jump).
        root.position.y = floor > y0 ? y0 + (floor - y0) * Math.min(1, dt * 18) : Math.max(floor, y0 - 6 * dt);
      } else {
        // Walked off an edge: fall.
        this.grounded = false;
        this.vy = 0;
        this._peakY = y0;
      }
    }
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      root.position.y += this.vy * dt;
      // Head against a ceiling: stop going up.
      if (world && this.vy > 0 && root.position.y + (this.crouched ? BODY_H_CROUCH : BODY_H) > world.ceilingAt(root.position.x, root.position.z, y0 + 1)) this.vy = 0;
      this._peakY = Math.max(this._peakY, root.position.y);
      if (root.position.y <= floor) {
        root.position.y = floor;
        this.vy = 0;
        this.grounded = true;
        const fell = this._peakY - floor;
        this._peakY = 0;
        this.onLand?.(fell); // how far it fell (fall damage)
        if (this.dead) return;
        if (!moving) this._oneShot('jump_down', 0.1, 1.6);
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const empty = this.vitals && this.vitals.mag <= 0;
    // Magazine empty: pulling the trigger reloads instead. The shotgun only clicks on an empty
    // chamber (dryFire); its reload button pulses until the player reloads.
    const armed = this.c.armed !== false; // not with the rifle on the back
    const pump = c.rifle?.userData.gun === 'shotgun';
    const pressed = inp.fire && !this._prevFire;
    this._prevFire = inp.fire;
    if (pump && pressed && empty && armed && !this.reloading && !this.busy && !this.healing) { this.dryFired = true; this.onDryFire?.(); }
    if (!pump && inp.fire && empty && armed && !this.reloading && !this.busy && !this.healing && this.vitals.canReload()) inp.reload = true;
    if (!empty || this.reloading) this.dryFired = false;
    // The shotgun: a new press of the trigger while the pump is still being worked does nothing but
    // click (short-stroking); held through, the next shot comes when the pump is done.
    if (!inp.fire) this._shortStroked = false;
    if (pressed && armed && c.pumping) { this._shortStroked = true; this.onShortStroke?.(); }
    const shooting = inp.fire && armed && !empty && !this.busy && !this.reloading && !this.healing && gait !== 'sprint' && !this._shortStroked && !c.pumping;
    if (shooting && this.fireTimer <= 0) {
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      if (this.vitals) this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

    // ---- procedural posture -------------------------------------------------------------
    const t = c.aimTarget;
    const sprinting = moving && gait === 'sprint';
    // Shotgun: pulled into the shoulder while aiming and for a moment after a shot; a little at rest.
    this._lastShot = (this._lastShot ?? 9) + dt;
    c.pocketTarget = sprinting || !this.grounded ? 0 : inp.aim || shooting || this._lastShot < 1.2 ? 1 : 0.35;
    c.carryTarget = sprinting && !this.reloading ? 1 : 0;
    if (this.shells) Object.assign(t, { yaw: 0.85, pitch: 0.35, ik: 1, head: 0.8 }); // the gun stays up, the left hand does the work
    else if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
    else if (this.healing) Object.assign(t, { yaw: 0.4, pitch: 0, ik: 1, head: 0.3 });
    else if (this.busy === 'toss_grenade') Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.6 });
    else if (sprinting) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.7 });
    else if (!this.grounded) Object.assign(t, { yaw: 1, pitch: 0.5, ik: 1, head: 1 });
    else Object.assign(t, { yaw: 1, pitch: inp.aim || shooting ? 1 : 0.75, ik: 1, head: 1 });
    c.stanceTarget = !moving && this.grounded && !this.busy && !this.reloading ? STANCE : 0;
    // Peeking round a corner: lean the upper body (not while sprinting, jumping or busy).
    c.peekTarget = !sprinting && this.grounded && !this.busy ? inp.peek || 0 : 0;
    const speedK = moving ? Math.min(1, SPEED[gait] / 4.6) : 0;
    c.leanTarget = THREE.MathUtils.clamp(-turnRate * 0.05, -0.14, 0.14) * speedK;
    this.exert = THREE.MathUtils.clamp(this.exert + (sprinting ? 0.2 : -0.06) * dt, 0, 1);
    c.breathRate = 0.28 + this.exert * 0.55;

    // ---- animation ---------------------------------------------------------------------
    if (this.busy) return;
    let clip;
    if (!this.grounded) {
      clip = this.vy > 1.5 && c.currentName === 'jump_up' ? 'jump_up' : 'jump_loop';
    } else if (!moving) {
      if (this.crouched) clip = inp.aim || shooting ? 'idle_crouching_aiming' : 'idle_crouching';
      else if (shooting) clip = 'firing_rifle';
      else clip = inp.aim ? 'idle_aiming' : 'idle';
    } else {
      clip = gait === 'crouch' ? `walk_crouching_${dirName}` : `${gait}_${dirName}`;
    }
    if (clip !== c.currentName) c.play(clip, { fade: clip.startsWith('jump') ? 0.1 : 0.2 });
    this.state = this.reloading ? this.reloading : clip;
  }

  // ---- the shotgun: one shell at a time ------------------------------------------------------
  _startShells() {
    const inp = this.input;
    this.reloading = 'shells';
    this.c.cancelPump?.();
    // fire / aim: held when it started (only a new press stops it).
    const empty = this.vitals.mag === 0;
    this.shells = { phase: empty ? 'port' : 'start', t: 0, stop: false, loaded: false, stage: 0, fire: inp.fire, aim: inp.aim };
    this.c.shellLoad = { phase: this.shells.phase, p: 0 };
  }
  _updateShells(dt, sprint) {
    const s = this.shells, inp = this.input, v = this.vitals;
    if ((inp.fire && !s.fire) || (inp.aim && !s.aim) || sprint) s.stop = true;
    s.fire = inp.fire;
    s.aim = inp.aim;
    s.t += dt;
    if (s.phase === 'port') {
      // Action back (0.2), shell in through the port (0.65), action forward (1).
      const p = s.t / SHELLS.port;
      if (s.stage === 0 && p >= 0.18) { s.stage = 1; this.c.onCycle?.('back', false); }
      if (s.stage === 1 && p >= 0.65) { s.stage = 2; if (v.loadShell()) this.onShell?.(v.mag); }
      if (s.stage === 2 && p >= 0.97) { s.stage = 3; this.c.onCycle?.('forward'); }
      if (p >= 1) { s.t = 0; s.phase = s.stop || !v.canReload() ? 'done' : 'start'; }
    }
    if (s.phase === 'start' && s.t >= SHELLS.start) { s.phase = 'shell'; s.t = 0; }
    if (s.phase === 'shell') {
      if (!s.loaded && s.t >= SHELLS.each * SHELL_LOAD.push) {
        s.loaded = true;
        if (v.loadShell()) this.onShell?.(v.mag);
      }
      if (s.t >= SHELLS.each) {
        s.t = 0;
        s.loaded = false;
        if (s.stop || !v.canReload()) s.phase = 'end';
      }
    }
    if (s.phase === 'end' && s.t >= SHELLS.end) s.phase = 'done';
    if (s.phase === 'done') { this._endShells(); this.onReloaded?.(); return; }
    const dur = SHELLS[s.phase === 'shell' ? 'each' : s.phase];
    this.c.shellLoad = { phase: s.phase, p: Math.min(1, s.t / dur) };
  }
  _endShells() {
    this.shells = null;
    this.reloading = null;
    this.c.shellLoad = null;
  }

  // Pull out a grenade (returns false if the player can't right now).
  startGrenade() {
    if (!this.grounded || this.busy || this.reloading || this.healing || this.dead) return false;
    this.crouched = false;
    this._toss = { grabbed: false, released: false };
    // Hand the rifle to the left hand now, while both hands are still on it.
    this.onGrenadeStart?.();
    this._oneShot('toss_grenade', 0.2, 1.2, () => { this._toss = null; this.onGrenadeEnd?.(); });
    return true;
  }

  // Start putting on a bandage (takes `dur` seconds; you can walk slowly).
  startHeal(dur) {
    if (this.dead || this.busy || this.reloading || this.healing || !this.grounded) return false;
    this.healing = { t: 0, dur };
    return true;
  }

  cancelHeal() {
    if (!this.healing) return;
    this.healing = null;
    this.onHealCancel?.();
  }

  // Put the grenade away without throwing; the rifle goes back in both hands.
  cancelGrenade() {
    if (!this._toss || this._toss.released) return false;
    this.c.actions.toss_grenade.paused = false;
    this.c._onFinished = null;
    this._toss = null;
    this.busy = null;
    this.input.grenadeHeld = false;
    this.onGrenadeEnd?.();
    return true;
  }

  _oneShot(name, fade, timeScale, done) {
    this.busy = name;
    this.c.play(name, {
      fade, once: true, timeScale, restart: true,
      onDone: () => { this.busy = null; done?.(); },
    });
  }

  // Abandon any one-shot (e.g. leaving play mode mid-throw).
  cancel() {
    if (this._toss) { this.c.actions.toss_grenade.paused = false; this._toss = null; this.onGrenadeEnd?.(); }
    this.busy = null;
    this.reloading = null;
    if (this.shells) this._endShells();
    this.cancelHeal();
    this.c.stopUpper();
  }

  // Killed (e.g. a grenade going off in the hand): fall down and stay down.
  die(clip = 'death_from_the_front') {
    if (this.dead) return;
    this.cancel();
    this.dead = true;
    this.crouched = false;
    this.vy = 0;
    this.busy = 'dead';
    Object.assign(this.c.aimTarget, { yaw: 0, pitch: 0, ik: 0, head: 0 });
    this.c.stanceTarget = 0;
    this.c.leanTarget = 0;
    this.c.peekTarget = 0;
    this.c.play(this.c.has(clip) ? clip : 'death_from_the_back', { fade: 0.15, once: true });
  }

  revive() {
    this.dead = false;
    this.busy = null;
    this.state = 'idle';
    this.c.play('idle', { fade: 0.3 });
  }
}
