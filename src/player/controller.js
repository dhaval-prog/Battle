// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, prone, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';
import { SHELL_LOAD } from './character.js';
import { PRONE, PRONE_TOSS } from './prone.js';

const _chest = new THREE.Vector3(), _fwd = new THREE.Vector3();

const SPEED = { walk: 1.71, run: 4.2, sprint: 6.2, crouch: 1.7 };
// The walk, run and sprint clips were made for 1.9, 4.6 and 6.6 m/s: played slower to match, so the feet
// don't slide.
const CLIP_SPEED = { walk: 1.9, run: 4.6, sprint: 6.6 };
const clipScale = (clip) => { const k = clip.split('_')[0]; return CLIP_SPEED[k] && !clip.includes('crouch') ? SPEED[k] / CLIP_SPEED[k] : 1; };
// Moving forward at an angle (up to 45° either side), the legs and hips turn into the way you go
// and the chest twists back to where you look (see Character.hipTwist).
const TWIST_MAX = Math.PI / 4;
const GRAVITY = 18;
const JUMP_SPEED = 6;
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)
// Grenade throw timing in the toss animation (clip seconds): the right hand
// reaches the belt at 0.45 s, the arm is drawn back at HOLD, lets go at RELEASE.
const GRAB_T = 0.45, HOLD_T = 1.5, RELEASE_T = 1.82;
const TOSS = { toss_grenade: { grab: GRAB_T, hold: HOLD_T, release: RELEASE_T }, prone_throw_grenade: PRONE_TOSS };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// The shotgun loads one shell at a time (seconds): the gun turns onto its side, then each shell
// (counted in at SHELL_LOAD.push of the way through), then back into the firing position. Loaded
// from empty, the first shell goes in through the ejection port with the action open (port).
const SHELLS = { start: 0.25, each: 0.45, end: 0.3, port: 0.9 };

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

const DIRS = ['forward', 'forward_right', 'right', 'backward_right', 'backward', 'backward_left', 'left', 'forward_left'];

// The death fall for a shot from `from` (world) at a body facing `facing`: falling back from the front,
// forward from behind, sideways from the right; a head shot has its own.
export function deathClip(c, facing, rootPos, from, head = false) {
  if (!from) return 'death_from_the_front';
  const rel = Math.atan2(Math.sin(Math.atan2(from.x - rootPos.x, from.z - rootPos.z) - facing), Math.cos(Math.atan2(from.x - rootPos.x, from.z - rootPos.z) - facing));
  const pick = (...names) => names.find((n) => c.has(n)) ?? 'death_from_the_front';
  if (Math.abs(rel) > 2.2) return head ? pick('death_from_back_headshot', 'death_from_the_back') : pick('death_from_the_back');
  if (rel < -0.8) return pick('death_from_right', 'death_from_the_front'); // (from the right: + yaw is to the left)
  return head ? pick('death_from_front_headshot', 'death_from_the_front') : pick('death_from_the_front');
}

export class PlayerController {
  constructor(character, { bounds = 190 } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.input = { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, crouch: false, prone: false, reload: false, grenade: false, grenadeHeld: false, peek: 0 };
    this.crouched = false;
    this.prone = false; // lying down (prone.js); getting down and up are one-shots (busy)
    this._proneIdle = 0; // seconds lying still (a look round now and then)
    this.vy = 0;
    this._vx = 0; this._vz = 0; // moving (m/s, world), eased towards what the stick asks for
    this._step = null; // stepping round on the spot: { dir, t, dur, clip }
    this.grounded = true;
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
    this.solids = null; // houses: walls stop the player, floors and stairs carry them (world/solids.js)
    this.move = null; // climbing a ladder, over a ledge or out of a window: { kind, ... } (scripted)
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
    this._vx = this._vz = 0; this._step = null;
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
    this._vx = this._vz = 0; this._step = null;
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
    } else if (v < 0 && p.y <= Math.max(l.y0, w.groundAt(p.x, p.z, p.y + 0.3)) + 0.02) { // down at the bottom (or on the ground)
      p.y = Math.max(l.y0, w.groundAt(p.x, p.z, p.y + 0.3));
      this._endMove();
      return false;
    }
    return true;
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  // A frame in steps of at most 1/60 s (up to three): a slow frame moves, falls and collides the same
  // way as three quick ones, so the body doesn't move differently on a slower phone.
  step(dt, camYaw) {
    const n = Math.max(1, Math.min(3, Math.ceil(dt * 60 - 0.05)));
    let shot = false;
    for (let i = 0; i < n; i++) { this.update(dt / n, camYaw); shot ||= this.shotFired; }
    this.shotFired = shot;
  }

  update(dt, camYaw) {
    const c = this.c;
    const inp = this.input;
    const root = c.root;
    c.climbPose = null;
    // Feet on the ground: the floor's height where each foot is (character.js).
    if (this.solids && !c.ground) c.ground = (x, z, y) => this.solids.ground(x, z, y);
    c.dead = this.dead;
    c.footIK = this.grounded && !this.move && !this.dead && !this.prone;
    if (this.dead) { this.state = 'dead'; this.move = null; return; }
    if (this.move) {
      if (this._updateMove(dt)) {
        root.rotation.y = this.facing;
        Object.assign(c.aimTarget, { yaw: 0, pitch: 0, ik: this.move.kind === 'ladder' ? 0 : 1, head: 0.5 });
        c.stanceTarget = 0; c.peekTarget = 0; c.pocketTarget = 0; c.carryTarget = 0; c.hipTwistTarget = 0;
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
        if (this.vitals?.gun === 'shotgun') this._startShells();
        else if (this.prone) {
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
        if (inp.grenadeHeld && t >= T.hold) a.paused = true;
        else if (a.paused && !inp.grenadeHeld) { a.paused = false; a.timeScale = 1.6; }
      }
      if (!this._toss.released && t >= T.release) { this._toss.released = true; this.onGrenadeRelease?.(); }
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
    let moving = amount > 0;

    let gait = 'run';
    if (this.prone) gait = 'prone';
    else if (this.crouched) gait = 'crouch';
    else if (inp.aim || inp.walk || amount < 0.55) gait = 'walk';
    else if (inp.sprint || amount > 0.97) gait = 'sprint';
    // Loading shells: Fire or Aim pressed, or trying to sprint, stops it after the shell in hand.
    if (this.shells) this._updateShells(dt, gait === 'sprint' && my >= 0.3 && !inp.fire && !inp.peek);
    if (gait === 'sprint' && (inp.fire || my < 0.3 || this.reloading || this.healing || inp.peek)) gait = 'run'; // sprint only forwards, not while shooting or reloading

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
      // Standing still and looking far round: the feet step round a quarter turn with the turn clip
      // (instead of the body spinning on the spot); the upper body keeps looking where you look.
      const st = this._step, canStep = !moving && !inp.aim && !inp.fire && !this._toss && this.grounded && !this.busy && !this.reloading && !this.healing && !this.shells;
      if (st) {
        st.t += dt / st.dur;
        if (st.t >= 1 || !canStep) {
          // Done (or cut short: as far round as it got).
          this.facing += st.dir * (Math.PI / 2) * (st.t >= 1 ? 1 : st.t * st.t * (3 - 2 * st.t));
          this._step = null;
          if (st.t >= 1) c.play(this.crouched ? 'idle_crouching' : 'idle', { fade: 0 });
        }
      } else if (canStep && Math.abs(d) > 1.0 && c.has('turn_90_left')) {
        const dir = Math.sign(d), clip = `${this.crouched ? 'crouching_' : ''}turn_90_${dir > 0 ? 'left' : 'right'}`;
        if (c.has(clip)) {
          const ts = 1.45;
          c.play(clip, { fade: 0.15, once: true, timeScale: ts, restart: true });
          this._step = { dir, t: 0, dur: c.clips[clip].duration / ts, clip };
        }
      }
      if (moving || inp.aim || inp.fire || this._toss || (this._turning && !this._step && Math.abs(d) <= 1.0 && !c.has('turn_90_left')) || (this._turning && moving)) {
        this.facing += d * (1 - Math.exp(-(this._turning && !moving ? 8 : 14) * dt));
      }
    }
    root.rotation.y = this.facing;
    const turnRate = dt > 0 ? Math.atan2(Math.sin(this.facing - prevFacing), Math.cos(this.facing - prevFacing)) / dt : 0;

    let tvx = 0, tvz = 0, wantSpeed = 0; // the velocity the stick asks for (world, m/s)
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
      const speed = SPEED[gait] * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount)) * (this.healing ? 0.5 : 1);
      tvx = wx * speed; tvz = wz * speed; wantSpeed = speed;
      // Direction relative to where the character faces -> which 8-way clip.
      const ang = Math.atan2(mx, my) + (this.facing - camYaw);
      dirName = DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
      // Forward and forward-left / forward-right: the forward clip with the hips turned that way.
      const a = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (dirName.startsWith('forward')) { twist = THREE.MathUtils.clamp(-a, -TWIST_MAX, TWIST_MAX); dirName = 'forward'; }
    }
    // Getting going and pulling up take a moment (about 0.15 s each way), in the air longer: the
    // speed eases to what the stick asks, so the feet don't snap from still to running or slide on stopping.
    if (!this.prone) {
      const k = 1 - Math.exp(-(this.grounded ? (tvx || tvz ? 11 : 14) : 3) * dt);
      this._vx += (tvx - this._vx) * k; this._vz += (tvz - this._vz) * k;
      if (Math.abs(this._vx) + Math.abs(this._vz) > 1e-3) {
        root.position.x = THREE.MathUtils.clamp(root.position.x + this._vx * dt, -this.bounds, this.bounds);
        root.position.z = THREE.MathUtils.clamp(root.position.z + this._vz * dt, -this.bounds, this.bounds);
        this.solids?.push(root.position, this.crouched);
      } else this._vx = this._vz = 0;
    } else this._vx = this._vz = 0;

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
    const shooting = inp.fire && armed && !empty && !this.busy && !this.reloading && !this.healing && gait !== 'sprint' && !this._shortStroked && !c.pumping && !(this.prone && moving);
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
    c.pocketTarget = sprinting || !this.grounded || this.prone ? 0 : inp.aim || shooting || this._lastShot < 1.2 ? 1 : 0.35;
    c.carryTarget = sprinting && !this.reloading ? 1 : 0;
    c.prone = this.prone;
    if (this.prone) {
      // Lying down: the clips hold the gun; the body (not the spine) turns to aim, only a little
      // correction on top, and none while crawling, reloading or throwing.
      if (this.busy || this.reloading) Object.assign(t, { yaw: 0, pitch: 0, ik: this.reloading === 'shells' ? 1 : 0, head: 0.3 });
      else if (inp.aim || shooting) Object.assign(t, { yaw: 1, pitch: 0.55, ik: 1, head: 1 });
      else if (moving) Object.assign(t, { yaw: 0, pitch: 0, ik: 1, head: 0.5 });
      else Object.assign(t, { yaw: 0.3, pitch: 0.2, ik: 1, head: 0.9 });
      c.stanceTarget = 0; c.hipTwistTarget = 0; c.headTravelTarget = 0; c.peekTarget = 0; c.leanTarget = 0;
      c.breathRate = 0.28 + this.exert * 0.55;
      this.exert = THREE.MathUtils.clamp(this.exert - 0.06 * dt, 0, 1);
      if (!this.busy) this._proneAnim(dt, crawl, turn, shooting, inp.aim, pump);
      return;
    }
    // Face up against a wall: the gun comes up across the chest instead of going through it.
    if (this.solids && !inp.aim && !shooting && !this.reloading) {
      _chest.copy(root.position).y += this.crouched ? 0.9 : 1.3;
      if (this.solids.ray(_chest, _fwd.set(Math.sin(this.facing), 0, Math.cos(this.facing)), 0.85) < 0.85) c.carryTarget = 1;
    }
    if (this.shells) Object.assign(t, { yaw: 0.85, pitch: 0.35, ik: 1, head: 0.8 }); // the gun stays up, the left hand does the work
    else if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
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
    if (this._step && !moving && this.grounded) clip = this._step.clip; // stepping round
    if (clip !== c.currentName) c.play(clip, { fade: clip.startsWith('jump') ? 0.1 : 0.2, timeScale: clipScale(clip) });
    // The steps keep time with the speed while it builds up (so the feet don't slide).
    if (moving && this.grounded && wantSpeed > 0) {
      const a = c.actions[clip];
      if (a) a.timeScale = clipScale(clip) * THREE.MathUtils.clamp(Math.hypot(this._vx, this._vz) / wantSpeed, 0.55, 1);
    }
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
  _proneAnim(dt, crawl, turn, shooting, aim, pump) {
    const c = this.c;
    if (this.reloading === 'prone_reloading') { this.state = 'prone_reloading'; return; }
    let clip = 'prone_idle', ts = 1;
    if (crawl) { clip = 'prone_forward'; ts = crawl * (PRONE.crawl / PRONE.clipCrawl); }
    else if (turn) clip = turn > 0 ? 'prone_left_turn' : 'prone_right_turn';
    else if (shooting || this._lastShot < 0.35) clip = pump ? 'prone_firing_rifle_2' : 'prone_firing_rifle';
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
    const clip = this.prone && this.c.has('prone_throw_grenade') ? 'prone_throw_grenade' : 'toss_grenade'; // lying down: thrown from the ground
    if (!this.prone) this.crouched = false;
    this._toss = { clip, grabbed: false, released: false };
    // Hand the rifle to the left hand now, while both hands are still on it.
    this.onGrenadeStart?.();
    this._oneShot(clip, 0.2, 1.2, () => { this._toss = null; this.onGrenadeEnd?.(); });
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
    if (this.shells) this._endShells();
    this.cancelHeal();
    this.c.stopUpper();
  }

  // Killed (e.g. a grenade going off in the hand): fall down and stay down.
  die(clip = 'death_from_the_front') {
    if (this.dead) return;
    this.cancel();
    this.dead = true;
    this._vx = this._vz = 0;
    this._step = null;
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
    this._vx = this._vz = 0;
    this._step = null;
    this.busy = null;
    this.state = 'idle';
    this.c.play('idle', { fade: 0.3 });
  }
}
