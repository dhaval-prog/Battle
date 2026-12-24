// The third-person camera's own motion (used by updateFocus and updatePlay in main.js):
//  - CameraHeight: how high the camera's pivot is, following the feet smoothly instead of copying them
//    frame by frame, so steps and stairs don't jolt the view, a jump doesn't jerk it up, and a landing dips
//    it a little (more for a harder landing) and springs back.
//  - Shoulder: which side of the player the camera sits on (the player left or right of the crosshair).
//  - TOO_CLOSE: how close to the head (m) the camera may be pushed by a wall before the head is hidden.
// Kept apart from the page so it can be tested (tests/camera.test.mjs).

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export const HEIGHT = {
  ground: 14, // per second: steps and stairs ease in over about 0.16 s
  air: 6, // a jump's rise: what the camera hasn't followed eases in more slowly
  rise: 0.6, // share of a jump's rise the camera follows at once (the rest lags, so it doesn't jerk up)
  maxLag: 0.35, // m: never further from the feet's height than this
  snap: 3, // m: a jump this big at once is a teleport (respawn): no easing
  dipPerSpeed: 0.014, // m of dip per m/s of landing speed above dipMinSpeed (a plain jump: about 5 cm)
  dipMax: 0.08, // m: the deepest dip (a fall of about 4 m or more)
  dipBig: 0.2, // m: the deepest with Camera shake on (CameraHeight.big): a long fall lands harder (about 0.17 m from 10 m)
  dipMinSpeed: 2.5, // m/s: softer landings (a small hop, a step down) don't dip
  spring: 18, // the dip's spring (critically damped): back in about 0.3 s
  vault: 0.35, // share of a vault's rise and fall the camera follows (the rest held back, so it glides over: no pop up and drop)
  vaultLag: 0.8, // m: the most held back over a vault
  climb: 0.6, // share of a climb up onto a wall the camera follows as it goes (the rest eased in after, at `air`'s rate)
};

// The camera's height is the feet's plus an offset that eases back to 0. Of each frame's movement of the
// feet, a share goes straight to the camera and the rest becomes offset: none on the ground (a step up is
// eased), most of a jump's rise, and all of a fall and a climb (no lag: a landing is crisp, and climbing
// stays with the hands).
export class CameraHeight {
  constructor(y = 0) { this.reset(y); }
  reset(y) { this.feet = y; this.off = 0; this.dip = this.dipV = 0; this._air = false; this._vy = 0; }
  get y() { return this.feet + this.off; }
  // y: the feet's height; grounded, climbing: the body's state; vy: its vertical speed (m/s, + up).
  // Returns the height the camera follows.
  // A landing's dip from outside (a vault's landing: the controller carries the body down, so it never looks like a fall here).
  kick(speed) {
    if (speed > HEIGHT.dipMinSpeed) this.dipV -= Math.min(HEIGHT.dipMax, (speed - HEIGHT.dipMinSpeed) * HEIGHT.dipPerSpeed) * HEIGHT.spring * Math.E;
  }
  // vaulting: over a barrier or a low wall (HEIGHT.vault: only some of the rise and fall followed).
  // follow: over a vault or a climb, the share of the move followed (HEIGHT.vault by default).
  update(dt, y, { grounded = true, climbing = false, vy = 0, vaulting = false, follow = HEIGHT.vault } = {}) {
    if (!(dt > 0)) return this.y + this.dip;
    if (Math.abs(y - this.feet) > HEIGHT.snap) { this.reset(y); return y; }
    const wasAir = this._air;
    // Landing: a dip, by how fast it came down.
    if (wasAir && grounded && !climbing) {
      const speed = -this._vy;
      // A critically damped spring kicked with velocity v peaks at v / (k e): kick so the low point is the dip.
      if (speed > HEIGHT.dipMinSpeed) this.dipV -= Math.min(this.big ? HEIGHT.dipBig : HEIGHT.dipMax, (speed - HEIGHT.dipMinSpeed) * HEIGHT.dipPerSpeed) * HEIGHT.spring * Math.E;
    }
    this._air = !grounded && !climbing;
    this._vy = vy;
    const dy = y - this.feet;
    this.feet = y;
    // A fall (including the frame that lands) passes straight through; a step on the ground eases.
    const falling = dy < 0 && (wasAir || !grounded);
    const pass = vaulting ? follow : climbing || falling ? 1 : grounded ? 0 : HEIGHT.rise;
    this.off -= dy * (1 - pass);
    // (over a vault or a climb: held, eased back once it's done, a big lag at a jump's rate, not a step's)
    if (!vaulting) this.off *= 1 - ease(Math.abs(this.off) > HEIGHT.maxLag ? HEIGHT.air : grounded || climbing ? HEIGHT.ground : HEIGHT.air, dt);
    const lag = vaulting || Math.abs(this.off) > HEIGHT.maxLag ? Math.max(HEIGHT.maxLag, Math.min(HEIGHT.vaultLag, Math.abs(this.off))) : HEIGHT.maxLag;
    this.off = Math.min(lag, Math.max(-lag, this.off));
    // The dip's spring (critically damped: down and back without bouncing).
    // Stepped exactly (not by Euler), so it behaves the same at 30 fps and 120 fps.
    const k = HEIGHT.spring, e = Math.exp(-k * dt), c = this.dipV + k * this.dip;
    this.dip = (this.dip + c * dt) * e;
    this.dipV = (this.dipV - k * c * dt) * e;
    if (Math.abs(this.dip) < 1e-4 && Math.abs(this.dipV) < 1e-3) this.dip = this.dipV = 0;
    return this.y + this.dip;
  }
}

// Which shoulder: 1 right (the player left of the crosshair, as before), -1 left. side eases between them
// (so the view glides across instead of jumping).
export class Shoulder {
  constructor() { this.want = 1; this.side = 1; }
  toggle() { this.want = -this.want; return this.want; }
  update(dt) { this.side += (this.want - this.side) * ease(8, dt); return this.side; }
}

export const TOO_CLOSE = 0.5;
