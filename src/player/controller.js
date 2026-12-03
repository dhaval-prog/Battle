// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, reload, grenade  (one-press triggers, cleared after use)
//   peek  -1 / 0 / 1 (lean left / upright / right)
import * as THREE from 'three';

const SPEED = { walk: 1.9, run: 4.6, sprint: 6.6, crouch: 1.7 };
const GRAVITY = 18;
const JUMP_SPEED = 6;
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)
// Grenade throw timing in the toss animation (clip seconds): the right hand
// reaches the belt at 0.45 s, the arm is drawn back at HOLD, lets go at RELEASE.
const GRAB_T = 0.45, HOLD_T = 1.5, RELEASE_T = 1.82;

// Mixamo clip name suffix for each of the 8 directions, clockwise from forward.
// Standing still, the legs turn this much back towards the camera (Mixamo's
// rifle stance is ~50° sideways; the upper body still aims at the crosshair).
const STANCE = 25 * Math.PI / 180;

const DIRS = ['forward', 'forward_right', 'right', 'backward_right', 'backward', 'backward_left', 'left', 'forward_left'];

export class PlayerController {
  constructor(character, { bounds = 190 } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.input = { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, crouch: false, reload: false, grenade: false, grenadeHeld: false, peek: 0 };
    this.crouched = false;
    this.vy = 0;
    this.grounded = true;
    this.busy = null; // name of a one-shot (grenade, landing, death) blocking locomotion
    this.reloading = null; // reload clip playing on the upper body (the legs keep moving)
    this.dead = false;
    this.healing = null; // { t, dur } while putting on a bandage
    this.gearing = null; // { t, dur } while taking the body armour off
    this.vitals = null; // ammo (set by the game); without it the rifle never runs dry
    this._peakY = 0; // highest point of the current jump or fall
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
    this.exert = 0; // 0..1, out of breath after sprinting
    this._turning = false;
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  update(dt, camYaw) {
    const c = this.c;
    const inp = this.input;
    const root = c.root;
    if (this.dead) { this.state = 'dead'; return; }

    // ---- triggers ------------------------------------------------------------------
    if (inp.crouch) {
      inp.crouch = false;
      if (this.grounded) this.crouched = !this.crouched;
    }
    if (inp.jump) {
      inp.jump = false;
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
      if (!this.busy && !this.reloading && !(this.healing || this.gearing) && (!this.vitals || this.vitals.canReload())) {
        const name = this.crouched && c.has('crouch_reload') ? 'crouch_reload' : 'reloading';
        if (c.playUpper(name, { timeScale: name === 'crouch_reload' ? 1.8 : 1.15, fade: 0.25, onDone: () => { this.reloading = null; this.vitals?.finishReload(); this.onReloaded?.(); } })) this.reloading = name;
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
    if (this.gearing && (this.gearing.t += dt) >= this.gearing.dur) this.gearing = null;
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
    if (gait === 'sprint' && (inp.fire || my < 0.3 || this.reloading || this.healing || this.gearing || inp.peek)) gait = 'run'; // sprint only forwards, not while shooting or reloading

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
      const speed = SPEED[gait] * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount)) * (this.healing ? 0.5 : 1);
      root.position.x = THREE.MathUtils.clamp(root.position.x + wx * speed * dt, -this.bounds, this.bounds);
      root.position.z = THREE.MathUtils.clamp(root.position.z + wz * speed * dt, -this.bounds, this.bounds);
      // Direction relative to where the character faces -> which 8-way clip.
      const ang = Math.atan2(mx, my) + (this.facing - camYaw);
      dirName = DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    }

    // ---- vertical --------------------------------------------------------------------
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      root.position.y += this.vy * dt;
      this._peakY = Math.max(this._peakY, root.position.y);
      if (root.position.y <= 0) {
        root.position.y = 0;
        this.vy = 0;
        this.grounded = true;
        const fell = this._peakY;
        this._peakY = 0;
        this.onLand?.(fell); // how far it fell (fall damage)
        if (this.dead) return;
        if (!moving) this._oneShot('jump_down', 0.1, 1.6);
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const empty = this.vitals && this.vitals.mag <= 0;
    // Magazine empty: pulling the trigger reloads instead.
    if (inp.fire && empty && !this.reloading && !this.busy && !(this.healing || this.gearing) && this.vitals.canReload()) inp.reload = true;
    const shooting = inp.fire && !empty && !this.busy && !this.reloading && !(this.healing || this.gearing) && gait !== 'sprint';
    if (shooting && this.fireTimer <= 0) {
      this.fireTimer = FIRE_INTERVAL;
      if (this.vitals) this.vitals.mag--;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

    // ---- procedural posture -------------------------------------------------------------
    const t = c.aimTarget;
    const sprinting = moving && gait === 'sprint';
    if (this.reloading) Object.assign(t, { yaw: 0.5, pitch: 0, ik: 0, head: 0.6 });
    else if (this.healing || this.gearing) Object.assign(t, { yaw: 0.4, pitch: 0, ik: 1, head: 0.3 });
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

  // Pull out a grenade (returns false if the player can't right now).
  startGrenade() {
    if (!this.grounded || this.busy || this.reloading || (this.healing || this.gearing) || this.dead) return false;
    this.crouched = false;
    this._toss = { grabbed: false, released: false };
    // Hand the rifle to the left hand now, while both hands are still on it.
    this.onGrenadeStart?.();
    this._oneShot('toss_grenade', 0.2, 1.2, () => { this._toss = null; this.onGrenadeEnd?.(); });
    return true;
  }

  // Start putting on a bandage (takes `dur` seconds; you can walk slowly).
  startHeal(dur) {
    if (this.dead || this.busy || this.reloading || (this.healing || this.gearing) || !this.grounded) return false;
    this.healing = { t: 0, dur };
    return true;
  }

  // Take the body armour off (`dur` s): no shooting, reloading or grenades meanwhile.
  startGear(dur) {
    if (this.dead || this.busy || this.reloading || this.healing || this.gearing || !this.grounded) return false;
    this.gearing = { t: 0, dur };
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
