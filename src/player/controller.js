// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, prone, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';
import { PRONE, PRONE_TOSS } from './prone.js';
import { DIRS, SPEED, AIM_STRAFE, pickGait, pickDir, locomotionClip } from './locomotion.js';


// Moving forward at an angle (up to 45° either side), the legs and hips turn into the way you go
// and the chest twists back to where you look (see Character.hipTwist).
const TWIST_MAX = Math.PI / 4;
const GRAVITY = 18;
const JUMP_SPEED = 6;
// The jetpack (world/jetpack.js), when worn: holding Jump in the air thrusts up, while there's fuel. lift: the
// upward pull over gravity (m/s²); up: the fastest climb (m/s); delay: how long Jump is held before it thrusts
// (so a tap is still an ordinary jump); burn: a full tank lasts 1 / burn s; refill: on the ground, after
// `rest` s, a full tank takes 1 / refill s; ceiling: the highest it lifts above the ground under it (m); glide:
// with the tank empty, Jump held still slows a fall to this (m/s), so running dry up high isn't the end.
export const JET = { lift: 13, up: 7, delay: 0.18, burn: 1 / 5, refill: 1 / 8, rest: 0.8, ceiling: 45, glide: 4 };
// The drop from the plane (world/skydrop.js). Falling face down: fall, the speed down (m/s), faster pushing
// forward (dive); glide, the most sideways. Under the parachute: sink, the speed down; fly, the speed it flies
// on its own; steer, the most added by pushing the stick; turn, how fast it turns towards the camera (rad/s).
// The parachute opens by itself `auto` m above the ground (if it hasn't been opened before).
// Under the canopy the stick's left / right steers (bank: -1..1, eased in at `bankIn` /s; it turns at up to
// `yaw` rad/s and sinks up to `turnSink` faster), forward flies faster, back brakes.
// Diving (the stick pushed up while falling): down at up to `dive` m/s and forward at up to `diveGlide`.
export const SKY = { diveGlide: 20, fall: 20, dive: 46, glide: 13, sink: 4.2, fly: 4, steer: 5, turn: 2.2, auto: 32, yaw: 0.95, bankIn: 2.2, turnSink: 0.35 };
// Parts of the drop's clips (public/models/skydive.glb) held to, played back and forth (s): the head-first
// dive (its first moments level out of the spread), and hanging under the canopy (after it has opened).
const SKY_WIN = { skydive_2: [0.8, 4], parachute: [3, 8.6] };
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)
// Grenade throw timing in the toss animation (clip seconds): the right hand
// reaches the belt at 0.45 s, the arm is drawn back at HOLD, lets go at RELEASE.
const GRAB_T = 0.45, HOLD_T = 1.5, RELEASE_T = 1.82;
// Thrown on the run (run_throw_grenade, rifle2.glb): started 0.6 s in, the right hand reaches the belt at
// 1.2 s and lets go at 1.72 s, the legs running all the while (no waiting with the arm drawn back: holding
// the button only shows the arc). The clip runs 3.27 m/s.
const RUN_TOSS = { grab: 1.2, hold: null, release: 1.72, start: 0.6, speed: 3.27 };
const TOSS = { toss_grenade: { grab: GRAB_T, hold: HOLD_T, release: RELEASE_T }, prone_throw_grenade: PRONE_TOSS, run_throw_grenade: RUN_TOSS };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Mixamo clip name suffix for each of the 8 directions, clockwise from forward.
// Standing still, the legs turn this much back towards the camera (Mixamo's
// rifle stance is ~50° sideways; the upper body still aims at the crosshair).
const STANCE = 25 * Math.PI / 180;

const LADDER_SPEED = 1.3; // m/s up or down a ladder
const STEP_UP = 0.55; // as world/solids.js
const ease = (x) => x * x * (3 - 2 * x);
// Along the points a, ...via, b (e 0..1, the same time for each leg).
const along = (out, a, via, b, e) => {
  const pts = [a, ...via, b], n = pts.length - 1, i = Math.min(n - 1, Math.floor(e * n));
  return out.lerpVectors(pts[i], pts[i + 1], e * n - i);
};
const _o = new THREE.Vector3(), _f = new THREE.Vector3(), _t = new THREE.Vector3();

export class PlayerController {
  constructor(character, { bounds = 190 } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.input = { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, jumpHeld: false, jetHeld: false, crouch: false, prone: false, reload: false, grenade: false, grenadeHeld: false, peek: 0 };
    this.crouched = false;
    this.prone = false; // lying down (prone.js); getting down and up are one-shots (busy)
    this._proneIdle = 0; // seconds lying still (a look round now and then)
    this.vy = 0;
    this.grounded = true;
    this.busy = null; // name of a one-shot (grenade, landing, death) blocking locomotion
    this.reloading = null; // reload clip playing on the upper body (the legs keep moving)
    this.dead = false;
    this.healing = null; // { t, dur } while putting on a bandage
    this.vitals = null; // ammo (set by the game); without it the rifle never runs dry
    this._peakY = 0; // highest point of the current jump or fall
    this.jetpack = false; // wearing one (set by whoever puts it on)
    this.fuel = 1; // its fuel, 0-1
    this.thrust = 0; // thrusting now, 0-1 (the flames)
    this._jetHeld = 0; // how long Jump has been held
    this._restT = 0; // how long it has been on the ground (the tank refills after a moment)
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
    this.exert = 0; // 0..1, out of breath after sprinting
    this._turning = false;
    this.solids = null; // houses: walls stop the player, floors and stairs carry them (world/solids.js)
    this.move = null; // climbing a ladder, over a ledge or out of a window: { kind, ... } (scripted)
    // The drop at the start of a match: { phase: 'plane' | 'fall' | 'chute', vel }, null on the ground.
    // 'plane': riding in it (the game puts you at its seat); 'fall': face down; 'chute': under the canopy.
    this.sky = null;
  }

  // ---- the drop from the plane ------------------------------------------------------------------------
  boardPlane() {
    this.cancel();
    this.crouched = this.prone = false; this.c.prone = false;
    this.busy = null; this.move = null;
    this.grounded = false; this.vy = 0; this.thrust = 0;
    this.sky = { phase: 'plane', vel: new THREE.Vector3(), bank: 0, dYaw: 0, dive: 0 }; // (dive: 0..1, eased) // (dYaw: how far it turned, for the camera)
  }

  // Out of the plane, at `vel` (its speed: it falls behind as the air slows it).
  jumpOut(vel) {
    if (this.sky?.phase !== 'plane') return false;
    this.sky.phase = 'fall';
    this.sky.vel.copy(vel);
    this._skyClip(this.c.has('skydive') ? 'skydive' : 'jump_loop', 0.3);
    this.onSky?.('fall');
    return true;
  }

  openChute() {
    if (this.sky?.phase !== 'fall') return false;
    this.sky.phase = 'chute';
    this.sky.dive = 0;
    // Reaching up for the lines, the jolt as it opens, then hanging there.
    if (this.c.has('parachute')) { this._skyClip('parachute', 0.25, SKY_WIN.parachute); this.c.actions.parachute.time = 0.8; }
    this.onSky?.('chute');
    return true;
  }

  _skyClip(name, fade, win = null) {
    this.c.play(name, { fade, restart: true });
    this._skyWin = win;
  }

  _updateSky(dt, camYaw) {
    const c = this.c, inp = this.input, root = c.root, s = this.sky;
    Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: 0, head: 0 });
    c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0; c.headTravelTarget = 0;
    inp.jump = inp.crouch = inp.prone = inp.reload = inp.grenade = false;
    this.state = 'sky ' + s.phase;
    if (s.phase === 'plane') { c.skyPose = 0; return; }
    // The stick, along the ground (as walking: forward is where the camera looks).
    const sn = Math.sin(camYaw), cs = Math.cos(camYaw);
    const wx = sn * inp.moveY - cs * inp.moveX, wz = cs * inp.moveY + sn * inp.moveX;
    const v = s.vel, k = (r) => 1 - Math.exp(-r * dt);
    let tx, tz, ty;
    if (s.phase === 'fall') {
      const dive = Math.max(0, inp.moveY);
      s.dive += (dive - s.dive) * k(2);
      const glide = SKY.glide + (SKY.diveGlide - SKY.glide) * s.dive;
      tx = wx * glide; tz = wz * glide;
      ty = -(SKY.fall + (SKY.dive - SKY.fall) * dive);
      v.x += (tx - v.x) * k(1.2); v.z += (tz - v.z) * k(1.2); v.y += (ty - v.y) * k(1.1);
      c.skyPose = 1 + dive; // 1: spread out, 2: head down
      // Flat and spread out (skydive); pushed forward, head first (skydive_2).
      const want = dive > 0.5 && c.has('skydive_2') ? 'skydive_2' : c.has('skydive') ? 'skydive' : null;
      if (want && c.currentName !== want) this._skyClip(want, 0.5, SKY_WIN[want]);
    } else {
      // Under the canopy: it always flies forward, faster pushing forward, slower pulled back. Left / right
      // pulls that side's line: it banks and turns that way (and the camera turns with it).
      s.bank += (THREE.MathUtils.clamp(inp.moveX, -1, 1) - s.bank) * k(SKY.bankIn);
      const yaw = -s.bank * SKY.yaw * dt;
      this.facing = wrap(this.facing + yaw);
      s.dYaw += yaw;
      const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
      const fwd = SKY.fly + SKY.steer * Math.max(0, inp.moveY) + SKY.fly * 0.6 * Math.min(0, inp.moveY);
      tx = fx * fwd; tz = fz * fwd;
      ty = -SKY.sink * (1 + 0.25 * Math.max(0, inp.moveY)) * (1 + SKY.turnSink * Math.abs(s.bank));
      v.x += (tx - v.x) * k(1.6); v.z += (tz - v.z) * k(1.6); v.y += (ty - v.y) * k(2.5);
      c.skyPose = -1;
      c.skySteer = s.bank;
      c.leanTarget = s.bank * 0.42; // (the body swings out with the canopy into the turn)
    }
    // A clip held to part of itself (SKY_WIN): it plays back and forth between the two times.
    const w = this._skyWin, act = c.actions[c.currentName];
    if (w && act) {
      if (act.time > w[1] && act.timeScale > 0) act.timeScale = -act.timeScale;
      else if (act.time < w[0] && act.timeScale < 0) act.timeScale = -act.timeScale;
    }
    // Falling, the body turns to face where the camera looks.
    if (s.phase === 'fall') {
      const before = this.facing;
      const turn = wrap(camYaw - this.facing);
      this.facing = wrap(this.facing + Math.sign(turn) * Math.min(Math.abs(turn), 4 * dt));
      c.leanTarget = THREE.MathUtils.clamp(-wrap(this.facing - before) / Math.max(dt, 1e-3) * 0.25, -0.5, 0.5);
    }
    root.rotation.y = this.facing;
    root.position.x = THREE.MathUtils.clamp(root.position.x + v.x * dt, -this.bounds, this.bounds);
    root.position.z = THREE.MathUtils.clamp(root.position.z + v.z * dt, -this.bounds, this.bounds);
    root.position.y += v.y * dt;
    const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y + 0.5) : 0;
    if (s.phase === 'fall' && root.position.y - floor < SKY.auto) this.openChute();
    if (root.position.y <= floor) {
      // Down: on your feet, ready (no harm from a landing under the canopy; a fall without one is a fall).
      const fell = s.phase === 'fall' ? -v.y * 0.6 : 0;
      root.position.y = floor;
      this.sky = null;
      c.skyPose = 0; c.skySteer = 0;
      c.leanTarget = 0;
      this.grounded = true; this.vy = 0; this._peakY = 0;
      c.play('idle', { fade: 0.25 });
      c.land(1.2);
      this.onSky?.('landed');
      if (fell > 0) this.onLand?.(fell);
    }
  }

  // ---- climbing ---------------------------------------------------------------------------
  // What Jump would do right now in front of the character: { kind: 'climb' | 'vault', ... } for a
  // ledge, low wall or window sill 0.5-1.75 m high within reach, or null (an ordinary jump).
  ledge() {
    const w = this.solids;
    if (!w || !this.grounded || this.busy || this.move || this.dead || this.prone) return null;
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
    // (A window sill can be only a few cm deep, so look at a few depths and take the highest.)
    let top = -Infinity, ax = 0, az = 0;
    for (const k of [0.04, 0.1, 0.2]) {
      const x = p.x + f.x * (d + k), z = p.z + f.z * (d + k), y = w.groundAt(x, z, p.y + 1.95);
      if (y > top + 0.01) { top = y; ax = x; az = z; }
    }
    const rise = top - p.y;
    if (rise < 0.5 || rise > 1.75) return null;
    for (const h of [0.25, 0.75]) if (w.raycast(_o.set(p.x, top + h, p.z), f, d + 0.7)) return null;
    // Over it and down (a sill or low wall with a drop behind: out of a window), or up onto it.
    const bx = p.x + f.x * (d + 0.95), bz = p.z + f.z * (d + 0.95);
    const beyond = w.groundAt(bx, bz, top + 0.3);
    const room = w.ceilingAt(ax, az, top + 0.05) - top;
    if (top - beyond > 0.4 && !w.raycast(_o.set(p.x, top + 0.3, p.z), f, d + 1.2)) {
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
    for (const l of this.solids?.ladders ?? []) {
      // At the bottom, walking into it.
      if (wx * l.dir.x + wz * l.dir.z > 0.6 && Math.abs(p.y - l.y0) < 0.5 && Math.hypot(p.x - l.stand.x, p.z - l.stand.z) < 0.6) return { l, down: false };
      // At the top, walking from where it lets you off back towards it.
      const st = l.standTop ?? l.stand, tx = st.x - l.exit.x, tz = st.z - l.exit.z, tl = Math.hypot(tx, tz);
      if ((wx * tx + wz * tz) / tl > 0.6 && Math.abs(p.y - l.top) < 0.5 && Math.hypot(p.x - l.exit.x, p.z - l.exit.z) < 0.6) return { l, down: true };
    }
    return null;
  }

  _startLadder({ l, down }) {
    const p = this.c.root.position;
    this.move = { kind: 'ladder', l, phase: down ? 'onto' : 'on', t: 0, from: p.clone(), rung: p.y };
    if (down) this.c.climbPose = null;
    this.busy = 'ladder';
    this.crouched = false;
    this.vy = 0;
    this.facing = Math.atan2(l.dir.x, l.dir.z);
    // Both hands for the rungs: the gun goes onto the back, and comes back when you're off.
    this._drawAfter = this.c.armed && this.c.holster(true);
    this.c.play('walk_forward', { fade: 0.15 });
  }

  _endMove() {
    this.move = null; this.busy = null; this.grounded = true; this._peakY = 0;
    if (this._drawAfter) { this._drawAfter = false; this.c.holster(false); }
  }

  // Scripted movement while climbing. Returns true while it lasts.
  _updateMove(dt) {
    const m = this.move, root = this.c.root, p = root.position, inp = this.input, w = this.solids;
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
        // Out of a window with a long drop below: over the sill, then a real fall.
        if (m.kind === 'vault' && m.over - m.to.y > 1.2) {
          p.y = m.over + 0.05 * Math.sin(e * Math.PI);
          if (s >= 0.8) {
            this.move = null; this.busy = null; this.grounded = false; this.vy = 0; this._peakY = p.y;
            const v = 2.2 / Math.max(0.05, m.T * (1 - k)); // keep going out
            this._fling = { x: m.dir.x * Math.min(v, 2.5), z: m.dir.z * Math.min(v, 2.5), t: 0.35 };
            return false;
          }
        } else p.y = m.over + (m.to.y - m.over) * (m.kind === 'vault' ? e * e : e);
      }
      if (s >= 1) {
        p.y = w.groundAt(p.x, p.z, p.y + STEP_UP);
        this._endMove();
        if (m.kind === 'vault' && m.from.y - p.y > 0.6) this.onLand?.(Math.max(0, m.over - p.y));
        return false;
      }
      return true;
    }
    // Ladder. On it you face the wall; forward climbs, back goes down, Jump lets go.
    const l = m.l, exitY = l.top + l.over;
    // Where the climber is: in front of the rungs (a ladder that leans or steps out follows its rungs up).
    const st = l.standAt ? l.standAt(m.phase === 'onto' ? exitY : p.y, _t) : l.stand, bx = st.x, bz = st.z;
    if (m.phase === 'onto') { // from the top: back over onto the rungs
      m.t += dt / 1.1;
      const e = ease(Math.min(1, m.t));
      along(p, m.from, [...l.via].reverse(), _o.set(bx, exitY - 0.2, bz), e);
      if (m.t >= 1) { m.phase = 'on'; m.rung = p.y; }
      this.c.climbPose = { kind: 'ladder', foot: l.foot, footAt: l.footAt, dir: l.dir, y0: l.y0, rung: l.rung };
      return true;
    }
    if (m.phase === 'off') { // stepping off at the top
      m.t += dt / 1.1;
      const e = ease(Math.min(1, m.t));
      along(p, m.from, l.via, l.exit, e);
      if (m.t >= 1) { p.y = w.groundAt(p.x, p.z, p.y + STEP_UP); this._endMove(); return false; }
      return true;
    }
    if (inp.jump) { // let go
      inp.jump = false;
      p.x -= l.dir.x * 0.3; p.z -= l.dir.z * 0.3;
      this._endMove();
      this.grounded = false; this.vy = 0; this._peakY = p.y;
      return false;
    }
    this.c.climbPose = { kind: 'ladder', foot: l.foot, footAt: l.footAt, dir: l.dir, y0: l.y0, rung: l.rung }; // hands and feet on the rungs
    const v = Math.abs(inp.moveY) > 0.3 ? Math.sign(inp.moveY) * LADDER_SPEED : 0;
    p.x += (bx - p.x) * Math.min(1, dt * 12); p.z += (bz - p.z) * Math.min(1, dt * 12);
    p.y += v * dt;
    const a = this.c.actions?.walk_forward;
    if (a) a.timeScale = v ? Math.sign(v) * 1.1 : 0;
    if (Math.abs(p.y - m.rung) >= l.rung) { m.rung = p.y; this.onRung?.(); }
    // Up level with where it lets you off: off you go.
    if (v > 0 && p.y >= exitY) {
      m.phase = 'off'; m.t = 0; m.from = p.clone();
    } else if (p.y <= l.y0 && v < 0) {
      p.y = l.y0;
      this._endMove();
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
    if (this.dead) {
      this.state = 'dead'; this.move = null; this.thrust = 0;
      // Killed in the air (flying, or mid-jump): the body falls to the ground.
      if (!this.grounded) {
        const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
        this.vy -= GRAVITY * dt;
        root.position.y = Math.max(floor, root.position.y + this.vy * dt);
        if (root.position.y <= floor) { this.vy = 0; this.grounded = true; this._peakY = 0; }
      }
      return;
    }
    if (this.sky) { this._updateSky(dt, camYaw); return; }
    if (this.move) {
      if (this._updateMove(dt)) {
        root.rotation.y = this.facing;
        Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: this.move.kind === 'ladder' ? 0 : 1, head: 0.5 });
        c.stanceTarget = 0; c.peekTarget = 0; c.hipTwistTarget = 0;
        this.state = this.move.kind;
        return;
      }
      root.rotation.y = this.facing;
    }

    // ---- triggers ------------------------------------------------------------------
    // Prone: Z lies down, and from lying down gets up into a crouch; Crouch gets up into a crouch too,
    // Jump all the way up.
    if (inp.prone) {
      inp.prone = false;
      if (this.prone) this._getUp(true);
      else this._goProne();
    }
    if (inp.crouch) {
      inp.crouch = false;
      if (this.prone) this._getUp(true);
      else if (this.grounded) this.crouched = !this.crouched;
    }
    if (inp.jump && this.prone) { inp.jump = false; this._getUp(false); }
    if (inp.jump) {
      inp.jump = false;
      const l = this.ledge();
      if (l) { this._startLedge(l); return; }
      if (this.grounded && !this.busy) {
        if (this.crouched) this.crouched = false;
        else {
          this.vy = JUMP_SPEED;
          this.grounded = false;
          c.play('jump_up', { fade: 0.08, once: true, timeScale: 1.4 });
        }
      }
    }
    if (inp.reload) {
      inp.reload = false;
      // Reloading plays on the upper body only, so you can keep walking
      // (or crouch-walking) while you reload.
      if (!this.busy && !this.reloading && !this.healing && this.c.armed !== false && (!this.vitals || this.vitals.canReload())) {
        if (this.prone) {
          // Lying down the whole body reloads (the clip rolls onto its side).
          if (!this.busy && c.play('prone_reloading', { fade: 0.25, once: true, timeScale: 1.6, restart: true, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = 'prone_reloading';
        } else {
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
    if (this._toss && this.busy === this._toss.clip) {
      const a = c.actions[this._toss.clip], T = TOSS[this._toss.clip];
      const t = a.time;
      if (!this._toss.grabbed && t >= T.grab) { this._toss.grabbed = true; this.onGrenadeGrab?.(); }
      if (!this._toss.released) {
        if (inp.grenadeHeld && T.hold !== null && t >= T.hold) a.paused = true;
        else if (a.paused && !inp.grenadeHeld) { a.paused = false; a.timeScale = 1.6; }
      }
      if (!this._toss.released && t >= T.release) { this._toss.released = true; this.onGrenadeRelease?.(); }
    }

    // ---- movement ------------------------------------------------------------------
    let mx = inp.moveX, my = inp.moveY;
    // Throwing on the run: keep running straight ahead until the throw is over.
    const runToss = this._toss?.clip === 'run_throw_grenade' && this.busy === 'run_throw_grenade';
    if (runToss) { mx = 0; my = 1; }
    let amount = Math.min(1, Math.hypot(mx, my));
    // Bandaging: slow, and pulling the trigger stops it.
    if (this.healing) {
      if (inp.fire) this.cancelHeal();
      else if ((this.healing.t += dt) >= this.healing.dur) { this.healing = null; this.onHealDone?.(); }
    }
    if (amount < 0.15 || (this.busy && !runToss)) amount = 0;
    let moving = amount > 0;

    // Walk / run / sprint (with hysteresis: see locomotion.js).
    const gait = this._gaitNow = pickGait(this._gaitNow ?? null, {
      amount, aim: inp.aim, walk: inp.walk, sprint: inp.sprint, crouched: this.crouched, prone: this.prone, runToss,
      fire: inp.fire, forward: my, busy: !!(this.reloading || this.healing), peek: inp.peek, handsEmpty: !!(this.c.rifleGone || this.c.holstered),
    });

    // The character faces where the camera looks while moving, aiming or
    // shooting (strafing uses the 8-way clips). Standing still the upper body
    // follows the camera, and the feet only turn once it has looked far away.
    const prevFacing = this.facing;
    let dirName = 'forward', twist = 0, crawl = 0, turn = 0;
    if (this.prone) {
      ({ crawl, turn } = this._proneMove(dt, camYaw, amount, mx, my));
      moving = crawl !== 0;
    } else {
      const d = wrap(camYaw - this.facing);
      if (Math.abs(d) > 0.75) this._turning = true;
      else if (Math.abs(d) < 0.1) this._turning = false;
      if (moving || inp.aim || inp.fire || this._toss || this._turning) {
        this.facing += d * (1 - Math.exp(-(this._turning && !moving ? 8 : 14) * dt));
      }
    }
    if (!moving) this._dirIdx = null;
    root.rotation.y = this.facing;
    const turnRate = dt > 0 ? Math.atan2(Math.sin(this.facing - prevFacing), Math.cos(this.facing - prevFacing)) / dt : 0;

    if (moving && !this.prone) {
      // World move direction from camera-relative input.
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -fz, rz = fx; // right of the camera
      const wx = (fx * my + rx * mx) / Math.hypot(mx, my);
      const wz = (fz * my + rz * mx) / Math.hypot(mx, my);
      if (this.grounded && !this.busy && this.solids?.ladders.length) {
        const lad = this._ladderAt(wx, wz);
        if (lad) { this._startLadder(lad); return; }
      }
      // Direction relative to where the character faces -> which 8-way clip.
      const ang = Math.atan2(mx, my) + (this.facing - camYaw);
      this._dirIdx = pickDir(this._dirIdx ?? null, Math.atan2(Math.sin(ang), Math.cos(ang)));
      dirName = DIRS[this._dirIdx];
      const aimSide = gait === 'walk' && (inp.aim || inp.fire) && (dirName === 'left' || dirName === 'right') && this.c.has('strafe_aim_' + dirName);
      const speed = runToss ? RUN_TOSS.speed : (aimSide ? AIM_STRAFE.speed : SPEED[gait]) * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount)) * (this.healing ? 0.5 : 1);
      root.position.x = THREE.MathUtils.clamp(root.position.x + wx * speed * dt, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + wz * speed * dt, -this.bounds, this.bounds);
      this.solids?.push(root.position, this.crouched);
      // Forward and forward-left / forward-right: the forward clip with the hips turned that way.
      const a = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (dirName.startsWith('forward')) { twist = THREE.MathUtils.clamp(-a, -TWIST_MAX, TWIST_MAX); dirName = 'forward'; }
    }

    // ---- vertical --------------------------------------------------------------------
    // On a floor: up a step, down a step, or off the edge.
    if (this.grounded && this.solids) {
      const g = this.solids.ground(root.position.x, root.position.z, root.position.y);
      if (g >= root.position.y - 0.3) root.position.y = g;
      else { this.grounded = false; this.vy = 0; this._peakY = root.position.y; }
    }
    if (this._fling) { // carried on out of a window
      if (this.grounded || (this._fling.t -= dt) <= 0) this._fling = null;
      else { root.position.x += this._fling.x * dt; root.position.z += this._fling.z * dt; this.solids?.push(root.position); }
    }
    // Jetpack: Jump held in the air thrusts up, burning fuel; landing a short burst before the ground is soft
    // (a fall counts from where it last thrusted). On the ground the tank slowly fills again.
    // (the Jetpack button, or F: flies at once, lifting off the ground too)
    this._jetHeld = inp.jumpHeld ? this._jetHeld + dt : 0;
    const jetOn = this.jetpack && !this.busy && !this.prone && (this._jetHeld >= JET.delay || inp.jetHeld);
    if (jetOn && inp.jetHeld && this.grounded && this.fuel > 0 && !this.move) {
      this.grounded = false; this.crouched = false; this.vy = Math.max(this.vy, 1.5); this._peakY = root.position.y;
      c.play('jump_up', { fade: 0.08, once: true, timeScale: 1.4 });
    }
    this.thrust = 0;
    if (jetOn && !this.grounded && this.fuel > 0) {
      const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
      const high = root.position.y - floor > JET.ceiling;
      this.vy = Math.min(this.vy + (GRAVITY + (high ? 0 : JET.lift)) * dt, (high ? 0 : JET.up) + GRAVITY * dt);
      this.fuel = Math.max(0, this.fuel - JET.burn * dt);
      this._peakY = root.position.y;
      this.thrust = 1;
    } else if (jetOn && !this.grounded && this.vy < -JET.glide) {
      this.vy = Math.min(this.vy + (GRAVITY + JET.lift) * dt, -JET.glide + GRAVITY * dt); // (gravity comes off below)
      this._peakY = root.position.y;
      this.thrust = 0.3; // sputtering
    }
    if (this.grounded) { this._restT += dt; if (this._restT > JET.rest) this.fuel = Math.min(1, this.fuel + JET.refill * dt); }
    else this._restT = 0;
    if (!this.grounded) {
      const floor = this.solids ? this.solids.ground(root.position.x, root.position.z, root.position.y) : 0;
      this.vy -= GRAVITY * dt;
      root.position.y += this.vy * dt;
      this._peakY = Math.max(this._peakY, root.position.y);
      if (root.position.y <= floor) {
        root.position.y = floor;
        this.vy = 0;
        this.grounded = true;
        const fell = this._peakY - floor;
        this._peakY = 0;
        this.onLand?.(fell); // how far it fell (fall damage)
        this.c.land?.(fell); // the body dips and springs back
        if (this.dead) return;
        if (!moving) this._oneShot('jump_down', 0.1, 1.6);
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const empty = this.vitals && this.vitals.mag <= 0;
    // Magazine empty: pulling the trigger reloads instead.
    const armed = this.c.armed !== false; // not with the rifle on the back
    // The pistol is semi-automatic: one shot for each pull of the trigger (the Thompson fires while held).
    const semi = c.rifle?.userData.gun === 'pistol';
    const pressed = inp.fire && !this._prevFire;
    this._prevFire = inp.fire;
    if (inp.fire && empty && armed && !this.reloading && !this.busy && !this.healing && this.vitals.canReload()) inp.reload = true;
    if (!inp.fire) this._semiDone = false;
    const shooting = inp.fire && armed && !empty && !this.busy && !this.reloading && !this.healing && gait !== 'sprint' && !(this.prone && moving) && !(semi && this._semiDone && !pressed);
    if (shooting && this.fireTimer <= 0) {
      this._semiDone = semi;
      this.fireTimer = this.fireInterval ?? FIRE_INTERVAL;
      this._lastShot = 0;
      if (this.vitals) this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

    // ---- procedural posture -------------------------------------------------------------
    const t = c.aimTarget;
    const sprinting = moving && gait === 'sprint';
    this._lastShot = (this._lastShot ?? 9) + dt;
    c.prone = this.prone;
    if (this.prone) {
      // Lying down: the clips hold the gun; the body (not the spine) turns to aim, only a little
      // correction on top, and none while crawling, reloading or throwing.
      if (this.busy || this.reloading) Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.3 });
      else if (inp.aim || shooting) Object.assign(t, { yaw: 1, pitch: 0.55, ik: 1, head: 1 });
      else if (moving) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.5 });
      else Object.assign(t, { yaw: 0.3, pitch: 0.2, ik: 1, head: 0.9 });
      c.stanceTarget = 0; c.hipTwistTarget = 0; c.headTravelTarget = 0; c.peekTarget = 0; c.leanTarget = 0;
      c.breathRate = 0.28 + this.exert * 0.55;
      this.exert = THREE.MathUtils.clamp(this.exert - 0.06 * dt, 0, 1);
      if (!this.busy) this._proneAnim(dt, crawl, turn, shooting, inp.aim, semi);
      return;
    }
    if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
    else if (this.healing) Object.assign(t, { yaw: 0.4, pitch: 0, ik: 1, head: 0.3 });
    else if (this._toss) Object.assign(t, { yaw: 0, pitch: 0, ik: 0, head: 0.6 });
    else if (sprinting) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.7 });
    else if (!this.grounded) Object.assign(t, { yaw: 1, pitch: 0.5, ik: 1, head: 1 });
    else Object.assign(t, { yaw: 1, pitch: inp.aim || shooting ? 1 : 0.75, ik: 1, head: 1 });
    c.stanceTarget = !moving && this.grounded && !this.busy && !this.reloading ? STANCE : 0;
    c.hipTwistTarget = this.grounded && !this.busy ? twist : 0;
    c.headTravelTarget = inp.aim || shooting ? 0 : 1;
    // Peeking round a corner: lean the upper body (not while sprinting, jumping or busy).
    c.peekTarget = !sprinting && this.grounded && !this.busy ? inp.peek || 0 : 0;
    const speedK = moving ? Math.min(1, SPEED[gait] / 4.6) : 0;
    c.leanTarget = THREE.MathUtils.clamp(-turnRate * 0.05, -0.14, 0.14) * speedK;
    this.exert = THREE.MathUtils.clamp(this.exert + (sprinting ? 0.2 : -0.06) * dt, 0, 1);
    c.breathRate = 0.28 + this.exert * 0.55;

    // ---- animation ---------------------------------------------------------------------
    this._moving = moving; this._gait = gait; this._dir = dirName; // for startGrenade (a throw on the run)
    if (this.busy) return;
    const { clip, timeScale: scale } = locomotionClip({
      grounded: this.grounded, vy: this.thrust ? 0 : this.vy, current: c.currentName, moving, gait, dir: dirName, crouched: this.crouched,
      aim: inp.aim, fire: inp.fire, shooting, turning: this._turning, turnRate, has: (n) => c.has(n),
    });
    if (clip !== c.currentName) c.play(clip, { fade: clip.startsWith('jump') ? 0.1 : 0.2, timeScale: scale });
    this.state = this.reloading ? this.reloading : clip;
  }

  // ---- prone ------------------------------------------------------------------------------------
  // Lie down: from standing or crouching, through the crouch-to-prone clip.
  _goProne() {
    if (!this.grounded || this.busy || this.move || this.reloading || this.healing || this.dead) return false;
    this.crouched = false;
    this.prone = true;
    this._proneIdle = 0;
    this._oneShot('crouch_to_prone', 0.3, 1.3);
    this.onProne?.(true);
    return true;
  }

  // Get up (into a crouch, or all the way up): the same clip backwards.
  _getUp(crouch) {
    if (!this.prone || this.busy || this.reloading || this.dead) return false;
    this.busy = 'prone_up';
    this.c.play('crouch_to_prone', { fade: 0.2, once: true, timeScale: 1.5, reverse: true, restart: true, onDone: () => {
      this.busy = null;
      this.prone = false;
      this.c.prone = false;
      this.crouched = crouch;
    } });
    this.onProne?.(false);
    return true;
  }

  // Lying down: turn the body and crawl. Returns { crawl: 1 forwards / -1 backwards / 0, turn: 1 left / -1 right / 0 }.
  // Still, the body turns to where you look only once you look well away (or aim or shoot), slowly, as
  // you'd shuffle round on your elbows; crawling, it turns into the way you go (backwards: it crawls back).
  _proneMove(dt, camYaw, amount, mx, my) {
    const inp = this.input, root = this.c.root;
    const aimYaw = camYaw - (this.c.proneAimOffset || 0); // facing that puts the rifle on the crosshair
    const still = inp.aim || inp.fire || this.reloading || this.busy || this.healing || this._toss;
    let want = this.facing, crawl = 0;
    if (amount > 0 && !still) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw), wx = fx * my - fz * mx, wz = fz * my + fx * mx;
      const moveYaw = Math.atan2(wx, wz);
      crawl = Math.abs(wrap(moveYaw - camYaw)) > 1.9 ? -1 : 1;
      want = crawl > 0 ? moveYaw : moveYaw + Math.PI;
      this._turning = false;
    } else {
      const d = wrap(aimYaw - this.facing);
      if (inp.aim || inp.fire || this._toss || Math.abs(d) > 0.6) this._turning = true;
      else if (Math.abs(d) < 0.04) this._turning = false;
      if (this._turning && !this.reloading && this.busy !== 'prone_up') want = aimYaw;
    }
    const dd = wrap(want - this.facing), step = THREE.MathUtils.clamp(dd, -PRONE.turnRate * dt, PRONE.turnRate * dt);
    this.facing += step;
    // Crawl only once lined up with the way you go (pivot first).
    if (crawl && Math.abs(dd) < 0.5) {
      const v = crawl * PRONE.crawl * (this.healing ? 0.5 : 1) * dt;
      root.position.x = THREE.MathUtils.clamp(root.position.x + Math.sin(this.facing) * v, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + Math.cos(this.facing) * v, -this.bounds, this.bounds);
      this.solids?.push(root.position, true);
    } else crawl = 0;
    return { crawl, turn: !crawl && Math.abs(dd) > 0.02 ? Math.sign(dd) : 0 };
  }

  // Lying down: which clip.
  _proneAnim(dt, crawl, turn, shooting, aim, semi) {
    const c = this.c;
    if (this.reloading === 'prone_reloading') { this.state = 'prone_reloading'; return; }
    let clip = 'prone_idle', ts = 1;
    if (crawl) { clip = 'prone_forward'; ts = crawl * (PRONE.crawl / PRONE.clipCrawl); }
    else if (turn) clip = turn > 0 ? 'prone_left_turn' : 'prone_right_turn';
    else if (shooting || this._lastShot < 0.35) clip = semi ? 'prone_firing_rifle_2' : 'prone_firing_rifle';
    // A look round now and then while lying still, not aiming.
    if (clip === 'prone_idle' && !aim) {
      this._proneIdle += dt;
      if (this._proneIdle > PRONE.lookEvery) this._proneIdle = -(c.clips.prone_lookaround_left_turn?.duration ?? 1);
      if (this._proneIdle < 0) clip = 'prone_lookaround_left_turn';
    } else this._proneIdle = 0;
    if (clip !== c.currentName) c.play(clip, { fade: 0.25, timeScale: ts });
    else c.actions[clip].timeScale = ts;
    this.state = this.reloading ? this.reloading : clip;
  }

  // Pull out a grenade (returns false if the player can't right now).
  startGrenade() {
    if (!this.grounded || this.busy || this.reloading || this.healing || this.dead) return false;
    // Lying down: thrown from the ground. Running (or sprinting) forwards: thrown on the run.
    const onRun = !this.prone && !this.crouched && this._moving && this._dir === 'forward' && (this._gait === 'run' || this._gait === 'sprint') && this.c.has('run_throw_grenade');
    const clip = this.prone && this.c.has('prone_throw_grenade') ? 'prone_throw_grenade' : onRun ? 'run_throw_grenade' : 'toss_grenade';
    if (!this.prone) this.crouched = false;
    this._toss = { clip, grabbed: false, released: false };
    // Hand the rifle to the left hand now, while both hands are still on it.
    this.onGrenadeStart?.();
    this._oneShot(clip, 0.2, onRun ? 1 : 1.2, () => { this._toss = null; this.onGrenadeEnd?.(); });
    if (onRun) this.c.actions[clip].time = RUN_TOSS.start;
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
    this.c.actions[this._toss.clip].paused = false;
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
    if (this._toss) { this.c.actions[this._toss.clip].paused = false; this._toss = null; this.onGrenadeEnd?.(); }
    this.busy = null;
    this.reloading = null;
    this.cancelHeal();
    this.c.stopUpper();
  }

  // Killed (e.g. a grenade going off in the hand): fall down and stay down.
  die(clip = 'death_from_the_front') {
    if (this.dead) return;
    this.cancel();
    this.dead = true;
    if (this.sky) { this.sky = null; this.c.skyPose = 0; this.onSky?.('dead'); }
    this.crouched = false;
    this.prone = false;
    this.c.prone = false;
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
    if (this.sky) { this.sky = null; this.c.skyPose = 0; this.onSky?.('off'); }
    this.fuel = 1; this.thrust = 0;
    this.busy = null;
    this.state = 'idle';
    this.c.play('idle', { fade: 0.3 });
  }
}
