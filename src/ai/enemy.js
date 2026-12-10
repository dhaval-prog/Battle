// The CPU soldier: the same soldier as the player, with a Thompson, who starts at the far (red)
// house and comes to find you and kill you. It is moved by its own PlayerController (so it runs, climbs,
// is stopped by walls and trees, falls and dies exactly as you do); this file is only its "player":
//  - hunting: it always has a rough idea where you are (updated every few seconds), and runs there, the
//    way round walls, houses and trees (a path on the walkable grid, ai/navgrid.js, once that is built;
//    straight there until then); stuck against something anyway, it steps aside, tries a jump and finds
//    the way again;
//  - fighting: once it sees you (nothing solid or a tree in between, within SIGHT metres) it takes a
//    moment to react, then aims and fires short bursts, moving a little side to side, closing in from
//    far away and backing off when very close. Its shots are rolled for hits (less likely the further
//    away you are, the more you move, crouched or lying down), and stop at walls. Its Thompson holds a
//    drum (MAG rounds) and it reloads when it's empty;
//  - cover: hurt badly, or with the drum running low, it runs to the nearest spot out of your sight
//    (behind a wall, a house, a tree) and crouches there; it reloads, waits a moment, then comes out again.
//    Behind something low it pops up over it to shoot and ducks back down when hit;
//  - hit: it turns to where the shot came from. Killed, it falls, and comes back at its house after
//    RESPAWN seconds.
//  - the drop: at the start of a match it rides in the plane with you (board), with nothing; it jumps out at
//    its own moment, skydives towards a spot near the middle, lands in a roll, then runs to a Thompson lying
//    near where it came down and picks it up. Only then does it fight.
// The game (main.js) gives it what it needs: see options below.
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { PlayerController } from '../player/controller.js';
import { GUN_AMMO } from '../player/vitals.js';

export const ENEMY_HP = 100;
const SIGHT = 70; // m: it can see you this far
const FIGHT = 40; // m: within this it stops to shoot
const REACT = 0.6; // s from first seeing you to its first shot
const RESPAWN = 14; // s dead before it comes back
const RADIUS = 0.3; // its body, for shots
const MAG = GUN_AMMO.tommy.mag; // rounds in its drum (as yours); it has as many drums as it needs
const COVER = {
  hurt: 55, // hp: below this, a hit sends it to cover
  lowMag: 8, // rounds left: fighting with fewer, it goes to cover to reload
  wait: [2.2, 3.6], // s crouched in cover (reloading meanwhile)
  peek: [3, 5], // s behind low cover, popping up to shoot
  duck: 1.2, // s it ducks when hit while peeking
  again: 7, // s at least between one trip to cover and the next
  maxR: 14, // m: how far it looks for cover
};
const PATH = { every: [2.5, 3.5], moved: 3, reach: 0.7 }; // s between new paths, m the goal moves before one, m at a point
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3();

export class Enemy {
  // gltf: { scene (a copy of the player's character, with its own materials), animations }; gear: { gun, look (Character options) }.
  // opts: { solids, home: { x, z, facing }, bounds, keepIn (PlayerController), nav (ai/navgrid.js, shared by all the soldiers; used once ready),
  //         onShot(enemy, from, dir): its gun went off (the game rolls for the hit and does the effects),
  //         onDeath(enemy) }.
  constructor(gltf, gear, opts) {
    this.o = opts;
    this.c = new Character(gltf, { gun: gear.gun, quality: 'low', ...gear.look });
    this.c.root.name = 'enemy';
    this.ctl = new PlayerController(this.c, { bounds: opts.bounds, roof: opts.roof, skyTop: opts.skyTop, skyK: opts.skyK, keepIn: opts.keepIn });
    this.ctl.solids = opts.solids;
    this.ctl.fireInterval = 0.12;
    // Its ammo (what PlayerController reads and counts down): a full drum after each reload.
    this.ammo = { mag: MAG, magSize: MAG, canReload: () => this.ammo.mag < MAG, finishReload: () => { this.ammo.mag = MAG; } };
    this.ctl.vitals = this.ammo;
    this.hp = ENEMY_HP;
    this.yaw = 0; // where it looks (a character yaw)
    this.followOff = new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3));
    this.goal = new THREE.Vector3();
    this.lastSeen = new THREE.Vector3();
    this.drop = null; // in the drop: { at (s into the plane's run it jumps), x, z (where it heads) }
    this.loot = null; // landed with nothing: { x, z, model } the gun on the ground it goes for
    this.ctl.onSky = (what) => { if (what === 'landed') this._landed(); };
    // A team match (main.js, ai/teams.js): its side, its name, whoever hit it last (by: the shooter, for a few
    // seconds), no coming back once killed, and a leader (you) it keeps loosely near.
    this.team = null; this.name = 'Enemy'; this.noRespawn = false; this.leader = null; this.hitBy = null; this.hitByT = 0;
    this.lod = 0; this._animN = 0; this._animDt = 0; // (far away: animated every lod+1 frames)
    this.spawn();
  }

  get root() { return this.c.root; }
  get dead() { return this.ctl.dead; }

  // Back at its house, whole (and armed).
  spawn() {
    const { home, solids } = this.o;
    this._dropLoot();
    this.drop = null;
    if (this.ctl.sky) this.ctl.sky = null;
    this.c.skyPose = 0;
    this.c.root.visible = true;
    this.c.hideRifle(false);
    if (this.ctl.dead) this.ctl.revive();
    this.ctl.cancel?.();
    this.ctl.move = null;
    this.ctl.vy = 0;
    this.hp = ENEMY_HP;
    const p = this.c.root.position;
    p.set(home.x, solids.groundAt(home.x, home.z, 50), home.z);
    this.yaw = this.ctl.facing = this.c.root.rotation.y = home.facing;
    this.seen = 0; // s it has had you in sight
    this.know = 0; // s until it next "hears" where you are
    this.deadT = 0;
    this.burst = 0; // s left in this burst (> 0) or pause (< 0)
    this.strafe = 0; this.strafeT = 0;
    this.stuckT = 0; this.dodge = 0; this.dodgeT = 0;
    this._last = p.clone();
    this._losT = 0; this._los = false;
    this.alerted = 0;
    this.ctl.crouched = false;
    this.ammo.mag = MAG;
    this.path = null; this.wp = 0; this.pathT = 0; this.pathGoal = new THREE.Vector3(1e9, 0, 0);
    this.cover = null; // { x, z, y, low } it's going to or in
    this.inCover = false;
    this.coverT = 0; // s left there (crouched), then...
    this.peekT = 0; // ...s left popping up over low cover
    this.duckT = 0; // s ducked after a hit while peeking
    this.coverAgain = 0; // s before it looks for cover again
    this.hitT = 0; // s since it was last hit
    this.hitBy = null; this.following = false;
  }

  // The start of a match: into the plane (o.skyDrop), with nothing in its hands; it jumps out `at` s into the
  // run and heads for (x, z).
  board(at, x, z) {
    this.spawn();
    this.ctl.boardPlane();
    this.c.root.visible = false;
    this.c.hideRifle(true);
    this.drop = { at, x, z };
  }

  _landed() {
    // A Thompson lies a few metres away, the way it was going.
    // (Not inside the furniture: o.free(x, z), if given; another way round if it is.)
    const p = this.c.root.position, at = () => {
      const a = this.ctl.facing + rand(-0.8, 0.8) + (k > 8 ? rand(-Math.PI, Math.PI) : 0), d = rand(5, 9);
      return [THREE.MathUtils.clamp(p.x + Math.sin(a) * d, -this.o.bounds, this.o.bounds), THREE.MathUtils.clamp(p.z + Math.cos(a) * d, -this.o.bounds, this.o.bounds)];
    };
    let k = 0, [x, z] = at();
    while (this.o.free && !this.o.free(x, z) && ++k < 30) [x, z] = at();
    const m = this.o.gunModel?.clone() ?? null;
    if (m) {
      m.position.set(x, this.o.solids.groundAt(x, z, p.y + 2) + 0.06, z);
      m.rotation.set(0, rand(0, Math.PI * 2), Math.PI / 2); // (on its side)
      this.o.scene?.add(m);
    }
    this.loot = { x, z, model: m };
  }

  _dropLoot() { if (this.loot?.model) this.loot.model.removeFromParent(); this.loot = null; }

  // The player's shot along dir (normalised) from `from`, within max: { t, head } if it hits the body.
  hitTest(from, dir, max) {
    if (this.dead || !this.c.root.visible) return null;
    const p = this.c.root.position, h = this.ctl.prone ? 0.5 : this.ctl.crouched ? 1.25 : 1.78;
    // Its body: an upright cylinder; where the shot's line is inside it (seen from above)...
    const ox = from.x - p.x, oz = from.z - p.z, a = dir.x * dir.x + dir.z * dir.z;
    if (a < 1e-8) return null;
    const r = this.ctl.prone ? 0.45 : RADIUS, b = 2 * (ox * dir.x + oz * dir.z), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    let t0 = (-b - Math.sqrt(disc)) / (2 * a), t1 = (-b + Math.sqrt(disc)) / (2 * a);
    // ...and between its feet and the top of its head.
    const y0 = p.y, y1 = p.y + h;
    if (Math.abs(dir.y) > 1e-6) {
      let a0 = (y0 - from.y) / dir.y, a1 = (y1 - from.y) / dir.y;
      if (a0 > a1) [a0, a1] = [a1, a0];
      t0 = Math.max(t0, a0); t1 = Math.min(t1, a1);
    } else if (from.y < y0 || from.y > y1) return null;
    if (t0 > t1 || t1 < 0 || t0 > max) return null;
    const t = Math.max(0, t0), y = from.y + dir.y * t;
    return { t, head: !this.ctl.prone && y > y0 + h * 0.86 };
  }

  // Took damage (from: where it came from). Returns true if that killed it.
  damage(amount, from = null, by = null) {
    if (this.dead) return false;
    this.hp -= amount;
    this.hitT = 0;
    if (by) { this.hitBy = by; this.hitByT = 0; }
    if (this.peekT > 0) this.duckT = COVER.duck;
    if (from) {
      this.lastSeen.copy(from); this.know = 2.5; this.alerted = 2; // it turns to the shooter
    }
    if (this.hp > 0) {
      if (!this.ctl.reloading && !this.ctl.busy) this.c.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
      return false;
    }
    let behind = false;
    if (from) behind = Math.abs(wrap(Math.atan2(from.x - this.c.root.position.x, from.z - this.c.root.position.z) - this.ctl.facing)) > Math.PI / 2;
    this.ctl.input.fire = false;
    this.ctl.die(behind ? 'death_from_the_back' : 'death_from_the_front');
    this.deadT = 0;
    this.o.onDeath?.(this);
    return true;
  }

  // Its chest (world), for grenades.
  chest(out) {
    return out.copy(this.c.root.position).setY(this.c.root.position.y + (this.ctl.prone ? 0.3 : this.ctl.crouched ? 0.7 : 1.1));
  }

  // Can it see the point `to` from its eyes? (Walls, the ground and the trees stop it.)
  _sees(to) {
    const p = this.c.root.position;
    _e.set(p.x, p.y + (this.ctl.crouched ? 1.05 : 1.55), p.z);
    _d.subVectors(to, _e);
    const dist = _d.length();
    if (dist > SIGHT) return false;
    _d.divideScalar(dist);
    if (this.o.solids.ray(_e, _d, dist, 'see') < dist - 0.4) return false;
    return true;
  }

  // player: { pos (feet), alive, crouched, prone, moving }; active: false outside play (it stands still).
  update(dt, player, active) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    Object.assign(inp, { moveX: 0, moveY: 0, aim: false, fire: false, sprint: false, walk: false, jump: false });
    if (ctl.dead) {
      this.deadT += dt;
      if (this.deadT > RESPAWN && active && !this.noRespawn) { if (this.o.respawn) this.o.respawn(this); else this.spawn(); } // (main.js: in by the plane)
    } else if (ctl.sky) this._skyThink(dt);
    else if (this.loot) {
      // Landed with nothing: run to the gun and pick it up.
      _runTo: {
        const l = this.loot;
        if (Math.hypot(l.x - p.x, l.z - p.z) < 1.1) { this._dropLoot(); this.c.hideRifle(false); this.ammo.mag = MAG; break _runTo; }
        this._runTo(dt, l.x, l.z, 1);
      }
    } else if (active && player.alive) this._think(dt, player);
    ctl.update(dt, this.yaw);
    if (ctl.shotFired) {
      ctl.shotFired = false;
      this.c.muzzle.getWorldPosition(_m);
      _d.copy(this._aimAt).sub(_m).normalize();
      this.o.onShot?.(this, _m, _d);
    }
    this.hitByT += dt;
    // (Far from the camera, animated every 2nd or 3rd frame with the time saved up.)
    this._animDt += dt;
    if (++this._animN > this.lod) { this.c.update(this._animDt); this._animDt = 0; this._animN = 0; }
  }

  // In the drop: seated in the plane until its moment, then out; falling, it turns and dives towards its spot,
  // easing off as it gets near.
  _skyThink(dt) {
    const ctl = this.ctl, s = ctl.sky, sky = this.o.skyDrop, p = this.c.root.position;
    if (s.phase === 'plane') {
      if (!sky?.flying && !sky?.done) { this.spawn(); return; } // (no plane: just back at its house)
      sky.seat(p);
      if (sky.t >= this.drop.at || sky.done) { if (ctl.jumpOut(sky.velocity(_t))) this.c.root.visible = true; }
      return;
    }
    if (s.phase !== 'fall' || !this.drop) return;
    const dx = this.drop.x - p.x, dz = this.drop.z - p.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    this.yaw += wrap(want - this.yaw) * Math.min(1, dt * 2);
    this.ctl.input.moveY = d > 20 ? 1 : d > 2.5 ? 0.45 : 0;
  }

  // Crouched or not (the crouch input is a toggle).
  _crouch(want) { if (this.ctl.crouched !== want && !this.ctl.prone) this.ctl.input.crouch = true; }

  // Turn towards and run to (x, z); slower round a sharp corner.
  _runTo(dt, x, z, speed = 0.9) {
    const p = this.c.root.position, want = Math.atan2(x - p.x, z - p.z), off = wrap(want - this.yaw);
    this.yaw += off * Math.min(1, dt * 7);
    this.ctl.input.moveY = Math.abs(off) > 1 ? speed * 0.45 : speed;
  }

  // On along the way to the goal: a new path when the goal has moved, every few seconds, or when told
  // (stuck). Returns the point to run to now ({ x, z }), or null with no grid yet / no way (straight on).
  _waypoint(dt, goal, fresh = false) {
    const nav = this.o.nav, p = this.c.root.position;
    if (!nav?.ready) return null;
    this.pathT -= dt;
    if ((fresh || this.pathT <= 0 || !this.path || Math.hypot(goal.x - this.pathGoal.x, goal.z - this.pathGoal.z) > PATH.moved) &&
        !(performance.now() - (nav.lastPathAt ?? -1e9) < 4)) { // (one soldier's new path a frame: the others wait for the next)
      nav.lastPathAt = performance.now();
      this.path = nav.findPath(p.x, p.z, goal.x, goal.z, p.y, goal.y);
      this.wp = 0; this.pathT = rand(...PATH.every); this.pathGoal.copy(goal);
    }
    const path = this.path;
    if (!path) return null;
    while (this.wp < path.length - 1 && Math.hypot(path[this.wp][0] - p.x, path[this.wp][1] - p.z) < PATH.reach) this.wp++;
    const w = path[this.wp];
    // At the path's end (the nearest walkable spot to a goal off the grid: up a tower, upstairs): straight on.
    if (this.wp === path.length - 1 && Math.hypot(w[0] - p.x, w[1] - p.z) < PATH.reach) return null;
    return { x: w[0], z: w[1] };
  }

  // Somewhere near out of sight of the player's eye `eye` (or null).
  _findCover(eye) {
    const nav = this.o.nav, p = this.c.root.position;
    if (!nav?.ready) return null;
    const solids = this.o.solids;
    const hidden = (x, y, z) => {
      _d.set(x - eye.x, y - eye.y, z - eye.z);
      const dist = _d.length();
      _d.divideScalar(dist);
      return solids.ray(eye, _d, dist, 'see') < dist - 0.3;
    };
    return nav.findCover(p.x, p.z, eye.x, eye.z, hidden, { maxR: COVER.maxR, fy: p.y });
  }

  _think(dt, player) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    const tgt = (this._aimAt ??= new THREE.Vector3()).copy(player.pos);
    tgt.y += player.prone ? 0.3 : player.crouched ? 0.85 : 1.25;
    // Line of sight, 8 times a second.
    this._losT -= dt;
    if (this._losT <= 0) { this._losT = 0.125; this._los = this._sees(tgt); }
    const dist = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (this._los) { this.seen += dt; this.lastSeen.copy(player.pos); this.know = 3; }
    else this.seen = Math.max(0, this.seen - dt * 0.5);
    // Where you are, roughly, every few seconds (so it always comes for you).
    this.know -= dt;
    if (this.know <= 0) {
      this.know = rand(3, 5);
      this.lastSeen.set(player.pos.x + rand(-6, 6), player.pos.y, player.pos.z + rand(-6, 6));
    }
    this.alerted = Math.max(0, this.alerted - dt);
    this.hitT += dt; this.coverAgain -= dt;

    // Cover: hurt badly or low on ammo in a fight, it looks for somewhere out of your sight.
    if (!this.cover && this._los && dist < FIGHT && this.coverAgain <= 0 && !ctl.move &&
        ((this.hitT < 0.5 && this.hp < COVER.hurt) || this.ammo.mag <= COVER.lowMag)) {
      this.coverAgain = COVER.again; // (found or not: it doesn't look again straight away)
      const eye = _e.copy(player.pos);
      eye.y += player.prone ? 0.4 : player.crouched ? 1.05 : 1.55;
      const c = this._findCover(eye);
      if (c) { this.cover = c; this.coverT = rand(...COVER.wait); this.coverRun = 0; this.inCover = false; this.path = null; }
    }
    if (this.cover && this._takeCover(dt, player, tgt)) return;

    if (this._los && dist < FIGHT && !ctl.move) {
      // Fight: face you, aim, short bursts with pauses; a little side to side; closer if far, back if near.
      this._crouch(false);
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.8, 2); this.strafe = Math.random() < 0.35 ? 0 : Math.sign(Math.random() - 0.5) * rand(0.35, 0.6); }
      inp.moveX = this.strafe;
      inp.moveY = dist > 24 ? 0.45 : dist < 7 ? -0.45 : 0;
      this._shoot(dt, tgt);
      return;
    }
    // Hunt: run to where it thinks you are (or turn to a shot that hit it).
    this.c.aimDir = null;
    this._crouch(false);
    this.goal.copy(this._los ? player.pos : this.lastSeen);
    // A teammate strays no further than a set distance from you: out of sight of the enemy, it comes back
    // towards you (until it's close again).
    const L = this.leader;
    if (L?.alive && !this._los) {
      const ld = Math.hypot(L.pos.x - p.x, L.pos.z - p.z);
      if (ld > L.far) this.following = true; else if (ld < L.near) this.following = false;
      if (this.following) this.goal.set(L.pos.x + this.followOff.x, L.pos.y, L.pos.z + this.followOff.z);
    } else this.following = false;
    const gx = this.goal.x - p.x, gz = this.goal.z - p.z, gd = Math.hypot(gx, gz);
    if (this.alerted > 0 && !this._los) { this.yaw = Math.atan2(gx, gz); inp.aim = true; return; }
    if (gd < 2) { this.yaw = Math.atan2(gx, gz); return; } // there, and you're not: look round
    // Stuck (hardly moved for a second while running): step aside for a moment, try a jump, and find the
    // way again.
    let fresh = false;
    this.stuckT += dt;
    if (this.stuckT > 1) {
      if (p.distanceTo(this._last) < 0.6 && !ctl.move) { this.dodge = Math.random() < 0.5 ? -1 : 1; this.dodgeT = rand(0.8, 1.6); inp.jump = true; fresh = true; }
      this._last.copy(p); this.stuckT = 0;
    }
    // The way there: along the path (once the grid is ready), else straight at it.
    const w = this._waypoint(dt, this.goal, fresh);
    let want = w ? Math.atan2(w.x - p.x, w.z - p.z) : Math.atan2(gx, gz);
    if (this.dodgeT > 0) { this.dodgeT -= dt; want += this.dodge * 1.2; }
    const off = wrap(want - this.yaw);
    this.yaw += off * Math.min(1, dt * (w ? 7 : 6));
    inp.moveY = w && Math.abs(off) > 1 ? 0.4 : 0.9; // run (slowing for a sharp corner on the path)
  }

  // Aim at tgt and fire short bursts with pauses (once it has had you in sight a moment).
  _shoot(dt, tgt) {
    const p = this.c.root.position, inp = this.ctl.input;
    this.yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z);
    this.c.aimDir = (this.c.aimDir || new THREE.Vector3()).copy(tgt).sub(this.c.rifle.getWorldPosition(_t)).normalize();
    inp.aim = true;
    if (this.seen > REACT) {
      this.burst -= dt;
      if (this.burst < -rand(0.45, 1.0)) this.burst = rand(0.3, 0.6);
      inp.fire = this.burst > 0;
    }
  }

  // Going to cover, crouched in it, or popping up over it. Returns false once it's done with it (or gives
  // up getting there), and the usual fight / hunt goes on.
  _takeCover(dt, player, tgt) {
    const c = this.cover, ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    if (!this.inCover) {
      this.coverRun += dt;
      if (this.coverRun > 8) { this.cover = null; return false; } // (can't get there)
      const left = Math.hypot(c.x - p.x, c.z - p.z);
      if (left > 0.3) { // (right onto the spot: half a metre aside can be in sight again)
        this.c.aimDir = null;
        this._crouch(false);
        const w = this._waypoint(dt, _t.set(c.x, c.y, c.z)) || c;
        this._runTo(dt, w.x, w.z, Math.max(0.3, Math.min(1, left / 2))); // (slowing onto it)
        return true;
      }
      this.inCover = true;
    }
    // There: crouched, turned your way, reloading if the drum isn't full.
    if (this.coverT > 0) {
      this.coverT -= dt;
      this.c.aimDir = null;
      this.yaw = Math.atan2(player.pos.x - p.x, player.pos.z - p.z);
      this._crouch(true);
      if (this.ammo.mag < MAG && !ctl.reloading) inp.reload = true;
      if (this.coverT <= 0) {
        if (c.low) this.peekT = rand(...COVER.peek);
        else { this.cover = null; return false; } // (out again: the fight or the hunt goes on)
      }
      return true;
    }
    // Behind something low: up over it to shoot, ducking for a moment when hit.
    this.peekT -= dt;
    if (this.peekT <= 0 || ctl.reloading) { this.cover = null; return false; }
    if (this.duckT > 0) { this.duckT -= dt; this._crouch(true); return true; }
    this._crouch(false);
    if (this._los) this._shoot(dt, tgt);
    else this.yaw = Math.atan2(player.pos.x - p.x, player.pos.z - p.z);
    return true;
  }
}
