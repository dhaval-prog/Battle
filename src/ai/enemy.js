// The CPU soldier: the same soldier as the player, with an M416 and a helmet, who starts at the far (red)
// house and comes to find you and kill you. It is moved by its own PlayerController (so it runs, climbs,
// is stopped by walls and trees, falls and dies exactly as you do); this file is only its "player":
//  - hunting: it always has a rough idea where you are (updated every few seconds), and runs there;
//    stuck against something, it steps aside and tries a jump (over a low wall, up a ledge);
//  - fighting: once it sees you (nothing solid or a tree in between, within SIGHT metres) it takes a
//    moment to react, then aims and fires short bursts, moving a little side to side, closing in from
//    far away and backing off when very close. Its shots are rolled for hits (less likely the further
//    away you are, the more you move, crouched or lying down), and stop at walls;
//  - hit: it turns to where the shot came from. Killed, it falls, and comes back at its house after
//    RESPAWN seconds.
// The game (main.js) gives it what it needs: see options below.
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { PlayerController } from '../player/controller.js';

export const ENEMY_HP = 100;
const SIGHT = 70; // m: it can see you this far
const FIGHT = 40; // m: within this it stops to shoot
const REACT = 0.6; // s from first seeing you to its first shot
const RESPAWN = 14; // s dead before it comes back
const RADIUS = 0.3; // its body, for shots
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Enemy {
  // gltf: { scene (a clone of the soldier, with its own materials), animations }; gear: { gun, helmet }.
  // opts: { scene, solids, felling: () => the trees (or null), home: { x, z, facing }, bounds,
  //         onShot(enemy, from, dir): its gun went off (the game rolls for the hit and does the effects),
  //         onDeath(enemy) }.
  constructor(gltf, gear, opts) {
    this.o = opts;
    this.c = new Character(gltf, { gun: gear.gun, helmet: gear.helmet, quality: 'low' });
    this.c.root.name = 'enemy';
    this.ctl = new PlayerController(this.c, { bounds: opts.bounds });
    this.ctl.solids = opts.solids;
    this.ctl.fireInterval = 0.12;
    this.hp = ENEMY_HP;
    this.yaw = 0; // where it looks (a character yaw)
    this.goal = new THREE.Vector3();
    this.lastSeen = new THREE.Vector3();
    this.spawn();
  }

  get root() { return this.c.root; }
  get dead() { return this.ctl.dead; }

  // Back at its house, whole.
  spawn() {
    const { home, solids } = this.o;
    if (this.ctl.dead) this.ctl.revive();
    this.ctl.cancel?.();
    this.ctl.move = null;
    this.ctl.vy = 0;
    this.hp = ENEMY_HP;
    this.c.wounds?.clearAll();
    if (this._gun) { this._gun.obj.removeFromParent(); this._gun = null; }
    this.c.rifle.visible = true;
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
  }

  // The player's shot along dir (normalised) from `from`, within max: { t, head } if it hits the body.
  hitTest(from, dir, max) {
    if (this.dead) return null;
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
  damage(amount, from = null) {
    if (this.dead) return false;
    this.hp -= amount;
    if (from) {
      this.c.wound(from, { kind: 'bullet' });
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
    this._dropGun(from);
    this.deadT = 0;
    this.o.onDeath?.(this);
    return true;
  }

  // Killed: the rifle falls out of its hands, tumbles to the ground and lies there (until it comes back).
  _dropGun(from) {
    const r = this.c.rifle;
    if (!r || this._gun || !this.o.scene) return;
    r.updateMatrixWorld(true);
    const g = r.clone();
    r.matrixWorld.decompose(g.position, g.quaternion, g.scale);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.o.scene.add(g);
    r.visible = false;
    // Away from the shot, a little up; spinning.
    const away = from ? _t.subVectors(this.c.root.position, from).setY(0).normalize() : _t.set(0, 0, 0);
    this._gun = { obj: g, v: new THREE.Vector3(away.x * 1.4 + rand(-0.5, 0.5), rand(1, 2), away.z * 1.4 + rand(-0.5, 0.5)), spin: new THREE.Vector3(rand(-5, 5), rand(-3, 3), rand(-5, 5)), rest: false };
  }

  _updateGun(dt) {
    const g = this._gun;
    if (!g || g.rest) return;
    const o = g.obj;
    g.v.y -= 9.8 * dt;
    o.position.addScaledVector(g.v, dt);
    o.rotation.x += g.spin.x * dt; o.rotation.y += g.spin.y * dt; o.rotation.z += g.spin.z * dt;
    const floor = this.o.solids.groundAt(o.position.x, o.position.z, o.position.y + 0.3) + 0.035;
    if (o.position.y > floor) return;
    // Down: lying on its side, the barrel the way it was pointing.
    const f = _d.set(0, 0, 1).applyQuaternion(o.quaternion).setY(0);
    if (f.lengthSq() < 1e-4) f.set(1, 0, 0);
    o.position.y = floor;
    o.quaternion.setFromAxisAngle(_m.set(0, 1, 0), Math.atan2(f.x, f.z)).multiply(_q.setFromAxisAngle(_e.set(0, 0, 1), Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1)));
    g.rest = true;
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
    const f = this.o.felling?.();
    if (f && f.hit(_e, _d, dist - 0.4)) return false;
    return true;
  }

  // player: { pos (feet), alive, crouched, prone, moving }; active: false outside play (it stands still).
  update(dt, player, active) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    Object.assign(inp, { moveX: 0, moveY: 0, aim: false, fire: false, sprint: false, walk: false, jump: false });
    if (ctl.dead) {
      this.deadT += dt;
      if (this.deadT > RESPAWN && active) this.spawn();
    } else if (active && player.alive) this._think(dt, player);
    ctl.update(dt, this.yaw);
    if (ctl.shotFired) {
      ctl.shotFired = false;
      this.c.muzzle.getWorldPosition(_m);
      _d.copy(this._aimAt).sub(_m).normalize();
      this.o.onShot?.(this, _m, _d);
    }
    this.c.update(dt);
    this._updateGun(dt);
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

    if (this._los && dist < FIGHT && !ctl.move) {
      // Fight: face you, aim, short bursts with pauses; a little side to side; closer if far, back if near.
      this.yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z);
      this.c.aimDir = (this.c.aimDir || new THREE.Vector3()).copy(tgt).sub(this.c.rifle.getWorldPosition(_t)).normalize();
      inp.aim = true;
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.8, 2); this.strafe = Math.random() < 0.35 ? 0 : Math.sign(Math.random() - 0.5) * rand(0.35, 0.6); }
      inp.moveX = this.strafe;
      inp.moveY = dist > 24 ? 0.45 : dist < 7 ? -0.45 : 0;
      if (this.seen > REACT) {
        this.burst -= dt;
        if (this.burst < -rand(0.45, 1.0)) this.burst = rand(0.3, 0.6);
        inp.fire = this.burst > 0;
      }
      return;
    }
    // Hunt: run to where it thinks you are (or turn to a shot that hit it).
    this.c.aimDir = null;
    this.goal.copy(this._los ? player.pos : this.lastSeen);
    const gx = this.goal.x - p.x, gz = this.goal.z - p.z, gd = Math.hypot(gx, gz);
    let want = Math.atan2(gx, gz);
    if (this.alerted > 0 && !this._los) { this.yaw = want; inp.aim = true; return; }
    if (gd < 2) { this.yaw = want; return; } // there, and you're not: look round
    // Stuck (hardly moved for a second while running): step aside for a moment and try a jump.
    this.stuckT += dt;
    if (this.stuckT > 1) {
      if (p.distanceTo(this._last) < 0.6 && !ctl.move) { this.dodge = Math.random() < 0.5 ? -1 : 1; this.dodgeT = rand(0.8, 1.6); inp.jump = true; }
      this._last.copy(p); this.stuckT = 0;
    }
    if (this.dodgeT > 0) { this.dodgeT -= dt; want += this.dodge * 1.2; }
    this.yaw += wrap(want - this.yaw) * Math.min(1, dt * 6);
    inp.moveY = 0.9; // run
  }
}
