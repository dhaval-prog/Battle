// Turns player input into movement + the right animation.
//
// Input (filled by keyboard/mouse or touch each frame):
//   moveX, moveY  -1..1 (right, forward; relative to the camera)
//   walk, sprint, aim, fire  (held)
//   jump, crouch, reload, grenade  (one-press triggers, cleared after use)
import * as THREE from 'three';

const SPEED = { walk: 1.9, run: 4.6, sprint: 6.6, crouch: 1.7 };
const GRAVITY = 18;
const JUMP_SPEED = 6;
const FIRE_INTERVAL = 0.1; // seconds between shots (~600 rpm)

// Mixamo clip name suffix for each of the 8 directions, clockwise from forward.
const DIRS = ['forward', 'forward_right', 'right', 'backward_right', 'backward', 'backward_left', 'left', 'forward_left'];

export class PlayerController {
  constructor(character, { bounds = 190 } = {}) {
    this.c = character;
    this.bounds = bounds;
    this.input = { moveX: 0, moveY: 0, walk: false, sprint: false, aim: false, fire: false, jump: false, crouch: false, reload: false, grenade: false };
    this.crouched = false;
    this.vy = 0;
    this.grounded = true;
    this.busy = null; // name of a one-shot (reload, grenade, landing) blocking locomotion
    this.fireTimer = 0;
    this.facing = 0; // yaw of the character
    this.state = '';
  }

  // camYaw: direction the camera looks, as a character yaw (0 = +Z).
  update(dt, camYaw) {
    const c = this.c;
    const inp = this.input;
    const root = c.root;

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
      if (this.grounded && !this.busy) this._oneShot('reloading', 0.2, 1.15);
    }
    if (inp.grenade) {
      inp.grenade = false;
      if (this.grounded && !this.busy && !this.crouched) {
        this._toss = { grabbed: false, released: false };
        // Hand the rifle to the left hand now, while both hands are still on it.
        this.onGrenadeStart?.();
        this._oneShot('toss_grenade', 0.2, 1.2, () => { this._toss = null; this.onGrenadeEnd?.(); });
      }
    }
    // Grenade timing inside the throw animation (clip seconds): the right hand
    // reaches the belt at ~0.45 s and lets go at the top of the swing, ~1.82 s.
    if (this._toss && this.busy === 'toss_grenade') {
      const t = c.actions.toss_grenade.time;
      if (!this._toss.grabbed && t >= 0.45) { this._toss.grabbed = true; this.onGrenadeGrab?.(); }
      if (!this._toss.released && t >= 1.82) { this._toss.released = true; this.onGrenadeRelease?.(); }
    }

    // ---- movement ------------------------------------------------------------------
    let mx = inp.moveX, my = inp.moveY;
    let amount = Math.min(1, Math.hypot(mx, my));
    if (amount < 0.15 || this.busy) amount = 0;
    const moving = amount > 0;

    let gait = 'run';
    if (this.crouched) gait = 'crouch';
    else if (inp.aim || inp.walk || amount < 0.55) gait = 'walk';
    else if (inp.sprint || amount > 0.97) gait = 'sprint';
    if (gait === 'sprint' && (inp.fire || my < 0.3)) gait = 'run'; // sprint only forwards, not while shooting

    // The character faces where the camera looks while moving, aiming or
    // shooting (strafing uses the 8-way clips); otherwise it stays put.
    if (moving || inp.aim || inp.fire || this.busy === 'toss_grenade') {
      let d = camYaw - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * (1 - Math.exp(-14 * dt));
    }
    root.rotation.y = this.facing;

    let dirName = 'forward';
    if (moving) {
      // World move direction from camera-relative input.
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -fz, rz = fx; // right of the camera
      const wx = (fx * my + rx * mx) / Math.hypot(mx, my);
      const wz = (fz * my + rz * mx) / Math.hypot(mx, my);
      const speed = SPEED[gait] * (gait === 'walk' || gait === 'crouch' ? 1 : Math.max(0.6, amount));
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
      if (root.position.y <= 0) {
        root.position.y = 0;
        this.vy = 0;
        this.grounded = true;
        if (!moving) this._oneShot('jump_down', 0.1, 1.6);
      }
    }

    // ---- shooting ----------------------------------------------------------------------
    this.fireTimer -= dt;
    const shooting = inp.fire && !this.busy && gait !== 'sprint';
    if (shooting && this.fireTimer <= 0) {
      this.fireTimer = FIRE_INTERVAL;
      c.muzzleFlash();
      this.shotFired = true; // read by main.js for camera kick
    }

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
    this.state = clip;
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
    if (this._toss) { this._toss = null; this.onGrenadeEnd?.(); }
    this.busy = null;
  }
}
