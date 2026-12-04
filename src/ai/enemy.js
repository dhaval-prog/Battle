// The CPU soldier: the same soldier as the player, with an M416 and a helmet, starting at the far (red) house.
// It is moved by its own PlayerController (so it runs, climbs, is stopped by walls and trees, falls and dies
// exactly as you do); this file is its "player", a small mind that only knows what it could know:
//  - senses: it sees in front of it (a cone; less far at dusk and much less at night; you are harder to see
//    crouched, lying down or standing still) and only when nothing solid or a tree is in between; it takes a
//    moment to notice you, longer far away. It hears your shots (far), your grenades going off, your running
//    (near) and walking (very near), and knows where a bullet that hit it came from;
//  - memory: where it last saw or heard you, which grows stale. With nothing to go on it patrols the map (now
//    and then climbing a tower to look out), and after a long quiet it gets a rough idea where you are;
//  - moving: along the routes in nav.js (the road, between the towers, in through house doors, up ladders);
//  - fighting: it takes cover (a trunk, a wall, a tower leg) and peeks out to shoot in short bursts, crouching
//    back to reload. Its aim is readable: the first shots of each sighting crack past you on purpose, then the
//    aim tightens the longer it keeps you in sight (and is worse when you move). Low on health it falls back
//    out of sight and puts a bandage on. If you hide it waits, then throws a grenade where you were, or goes
//    round to come at you from the side, or comes to look;
//  - weaknesses: it has to reload (30 rounds), stops to throw, is slow to notice you in the dark, and runs from
//    grenades that land near it;
//  - difficulty (DIFFICULTY): how quickly it reacts, how fast its aim tightens, how hard it hits.
// The game (main.js) gives it what it needs: see the options below; it calls hear() for noises.
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { PlayerController, deathClip } from '../player/controller.js';
import { GRAVITY } from '../weapons/grenades.js';
import { getNav } from './nav.js';

const _proj = new THREE.Matrix4(), _frus = new THREE.Frustum(), _sph = new THREE.Sphere();
export const ENEMY_HP = 100;
export const DIFFICULTY = {
  // react: s from noticing you to the first shot; err0 / errMin: aim error (radians) at first sight and at its
  // best; tighten: how fast it gets there (per second in sight); warn: shots that go wide on purpose each time
  // it finds you; damage: times a rifle round; sight / hear: how far it sees and hears; grenades: per life.
  easy: { react: 1.0, err0: 0.1, errMin: 0.03, tighten: 0.3, warn: 3, damage: 0.65, sight: 0.8, hear: 0.75, grenades: 1, hide: 1.5, burst: [0.18, 0.35] },
  normal: { react: 0.6, err0: 0.085, errMin: 0.018, tighten: 0.55, warn: 2, damage: 1, sight: 1, hear: 1, grenades: 2, hide: 1, burst: [0.25, 0.5] },
  hard: { react: 0.32, err0: 0.07, errMin: 0.011, tighten: 0.95, warn: 1, damage: 1.25, sight: 1.15, hear: 1.25, grenades: 3, hide: 0.75, burst: [0.3, 0.6] },
};
const SIGHT = 75; // m it can see in daylight, at most
const MAG = 30; // rounds in a magazine
const HEAL_TIME = 4; // s a bandage takes
const HEAL_HP = 45;
const RESPAWN = 14; // s dead before it comes back
const RADIUS = 0.3; // its body, for shots
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a, b) => a + Math.random() * (b - a);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3(), _q = new THREE.Quaternion();
const _s = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// Where a shot along dir (normalised) from `from` within max goes into an upright body standing at p
// (feet) of height h and radius r: { t, head } or null.
export function hitBody(p, h, r, from, dir, max) {
  const ox = from.x - p.x, oz = from.z - p.z, a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-8) return null;
  const b = 2 * (ox * dir.x + oz * dir.z), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  let t0 = (-b - Math.sqrt(disc)) / (2 * a), t1 = (-b + Math.sqrt(disc)) / (2 * a);
  const y0 = p.y, y1 = p.y + h;
  if (Math.abs(dir.y) > 1e-6) {
    let a0 = (y0 - from.y) / dir.y, a1 = (y1 - from.y) / dir.y;
    if (a0 > a1) [a0, a1] = [a1, a0];
    t0 = Math.max(t0, a0); t1 = Math.min(t1, a1);
  } else if (from.y < y0 || from.y > y1) return null;
  if (t0 > t1 || t1 < 0 || t0 > max) return null;
  const t = Math.max(0, t0), y = from.y + dir.y * t;
  return { t, head: h > 1 && y > y0 + h * 0.86 };
}

export class Enemy {
  // gltf: { scene (a clone of the soldier, with its own materials), animations }; gear: { gun, helmet, bandage }.
  // opts: { scene, solids, felling: () => the trees (or null), grenades: () => the grenades, home: { x, z, facing },
  //         bounds, light: () => how well it can see (1 by day, less at night),
  //         onShot(enemy, from, dir): its gun went off along dir (the game traces it, hits you or not, and does the
  //         effects), onDeath(enemy) }.
  constructor(gltf, gear, opts) {
    this._animT = 0;
    this.o = opts;
    this.c = new Character(gltf, { gun: gear.gun, helmet: gear.helmet, bandage: gear.bandage, quality: 'low' });
    this.c.root.name = 'enemy';
    const ctl = this.ctl = new PlayerController(this.c, { bounds: opts.bounds });
    ctl.solids = opts.solids;
    ctl.fireInterval = 0.12;
    // Its magazine: when it runs dry the controller reloads (and it ducks for it).
    this.ammo = { mag: MAG, canReload: () => true, finishReload: () => { this.ammo.mag = MAG; } };
    ctl.vitals = this.ammo;
    ctl.onHealDone = () => { this.hp = Math.min(ENEMY_HP, this.hp + HEAL_HP); this.c.wounds?.clearBlood?.(); };
    ctl.onHealCancel = () => this.c.cancelBandage?.();
    // Throwing: rifle to the left hand, grenade in the right, let go at the top of the swing.
    ctl.onGrenadeStart = () => { this.c.handsBusy = true; this.c.drawNow?.(); this.c.rifleTo('left'); };
    ctl.onGrenadeGrab = () => {
      const g = this.o.grenades?.();
      if (!g) return;
      this._held = g.makeMesh();
      this.c.holdInRightHand(this._held);
    };
    ctl.onGrenadeRelease = () => {
      const g = this.o.grenades?.();
      if (!this._held || !g) return;
      const from = this.c.root.localToWorld(this.c.throwOrigin.clone());
      g.throw(this._held, this._throwVel(from, this._throwAt), { from, owner: 'enemy' });
      this._held = null;
      this.grenadesLeft--;
    };
    ctl.onGrenadeEnd = () => {
      this.c.handsBusy = false;
      this.c.rifleTo('right');
      if (this._held) { this._held.removeFromParent(); this._held = null; }
    };
    this.level = DIFFICULTY.normal;
    this.yaw = 0; // where it looks (a character yaw)
    this.mem = { pos: new THREE.Vector3(), age: Infinity, kind: null }; // where it thinks you are
    this._aimAt = new THREE.Vector3();
    this._throwAt = new THREE.Vector3();
    this._last = new THREE.Vector3();
    this.spawn();
  }

  get root() { return this.c.root; }
  get dead() { return this.ctl.dead; }

  setDifficulty(name) { this.level = DIFFICULTY[name] ?? DIFFICULTY.normal; }

  // Back at its house, whole.
  spawn() {
    const { home, solids } = this.o;
    if (this.ctl.dead) this.ctl.revive();
    this.ctl.cancel?.();
    this.ctl.cancelHeal?.();
    this.ctl.move = null;
    this.ctl.vy = 0;
    if (this.ctl.crouched) this.ctl.crouched = false;
    this.hp = ENEMY_HP;
    this.c.wounds?.clearAll();
    if (this._gun) { this._gun.obj.removeFromParent(); this._gun = null; }
    if (this._held) { this._held.removeFromParent(); this._held = null; }
    this.c.rifle.visible = true;
    const p = this.c.root.position;
    p.set(home.x, solids.groundAt(home.x, home.z, 50), home.z);
    this.yaw = this.ctl.facing = this.c.root.rotation.y = home.facing;
    this.c.aimDir = null;
    this.ammo.mag = MAG;
    this.grenadesLeft = this.level.grenades;
    this.bandages = 2;
    this.deadT = 0;
    this.mem.age = Infinity; this.mem.kind = null;
    this.quiet = 0; // s with no sign of you
    this.seen = 0; // s it has had you in view (noticing)
    this.engaged = 0; // s left of "in a fight" (kept up while it sees you)
    this.aimT = 0; // s its aim has had to settle on you
    this.warn = 0; // shots still to go wide on purpose
    this.hidden = 0; // s since it last saw you, in a fight
    this.burst = 0;
    this.strafe = 0; this.strafeT = 0;
    this.stuckT = 0; this.stuck = 0; this.dodge = 0; this.dodgeT = 0;
    this._last.copy(p);
    this._senseT = 0; this._vis = false; this._light = 1; this._react = 0; this._danger = null;
    this.route = null; this.routeI = 0; this.routeGoal = null; this._replanT = 0; this._directT = 0; this._direct = false; this._wasLadder = false;
    this.task = null; // a job that runs over time: { kind: 'patrol' | 'look' | 'search' | 'flank' | 'retreat' | 'watch', ... }
    this.cover = null; this._coverT = 0; this.peek = { phase: 'hide', t: 0 };
    this.grenadeCD = rand(6, 10);
    this.alertT = 0;
  }

  // The player's shot along dir (normalised) from `from`, within max: { t, head } if it hits the body.
  hitTest(from, dir, max) {
    if (this.dead) return null;
    const ctl = this.ctl;
    return hitBody(this.c.root.position, ctl.prone ? 0.5 : ctl.crouched ? 1.25 : 1.78, ctl.prone ? 0.45 : RADIUS, from, dir, max);
  }

  // A noise at `pos` that carries `range` metres (a gunshot far, footsteps near): if it hears it, it knows
  // roughly where (less exactly the further away), unless it can see you anyway.
  hear(pos, range) {
    if (this.dead) return;
    const d = flat(pos, this.c.root.position);
    if (d > range * this.level.hear) return;
    if (this._vis && this.engaged > 0) return;
    if (this.mem.kind === 'seen' && this.mem.age < 2) return;
    const err = Math.min(10, d * 0.12);
    this.mem.pos.set(pos.x + rand(-err, err), pos.y, pos.z + rand(-err, err));
    this.mem.age = 0; this.mem.kind = 'heard';
    this.quiet = 0;
    this.alertT = 1.2; // it turns its head to the noise
  }

  // Took damage (from: where it came from). Returns true if that killed it.
  damage(amount, from = null, head = false) {
    if (this.dead) return false;
    this.hp -= amount;
    if (from) {
      this.c.wound(from, { kind: 'bullet' });
      this.c.hitKick(from, Math.min(1.6, amount / 22));
      // It knows where that came from.
      if (!(this._vis && this.engaged > 0)) { this.mem.pos.copy(from); this.mem.age = 0; this.mem.kind = 'hit'; this.alertT = 2; }
      this.quiet = 0;
      if (this.ctl.healing) this.ctl.cancelHeal();
    }
    if (this.hp > 0) {
      if (!this.ctl.reloading && !this.ctl.busy) this.c.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
      return false;
    }
    this.ctl.input.fire = false;
    if (this.ctl._toss) this.ctl.cancelGrenade?.();
    this.ctl.cancelHeal?.();
    this.ctl.die(deathClip(this.c, this.ctl.facing, this.c.root.position, from, head));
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

  // Is the straight line from a to b blocked (by a wall, the ground or a tree)?
  _blocked(a, b) {
    _d.subVectors(b, a);
    const L = _d.length();
    if (L < 0.01) return false;
    _d.divideScalar(L);
    if (this.o.solids.ray(a, _d, L, 'see') < L - 0.3) return true;
    const f = this.o.felling?.();
    return !!(f && f.hit(a, _d, L - 0.3));
  }

  // Its eyes (world).
  _eye(out) {
    const p = this.c.root.position;
    return out.set(p.x, p.y + (this.ctl.prone ? 0.4 : this.ctl.crouched ? 1.05 : 1.55), p.z);
  }

  // Could it see you now? In front of it (or very close), near enough for the light and how you stand, and
  // nothing in between.
  _canSee(P, tgt, dist) {
    const light = this._light;
    let range = SIGHT * this.level.sight * light * (P.prone ? 0.45 : P.crouched ? 0.7 : 1) * (P.moving ? 1.2 : 1) * (P.firing ? 1.6 : 1);
    if (this.engaged > 0) range = Math.max(range, 45 * light); // once it's fighting you it keeps track
    if (dist > Math.min(SIGHT, range)) return false;
    if (dist > 3.5 && this.engaged <= 0) {
      const off = Math.abs(wrap(Math.atan2(tgt.x - this.c.root.position.x, tgt.z - this.c.root.position.z) - this.yaw));
      if (off > (dist < 12 ? 1.5 : 1.05)) return false; // a cone in front, wider close by
    }
    return !this._blocked(this._eye(_e), tgt);
  }

  // player: { pos (feet), alive, crouched, prone, moving, sprinting, firing }; active: false outside play.
  update(dt, player, active) {
    const ctl = this.ctl, inp = ctl.input;
    Object.assign(inp, { moveX: 0, moveY: 0, aim: false, fire: false, sprint: false, walk: false, jump: false });
    if (ctl.dead) {
      this.deadT += dt;
      if (this.deadT > RESPAWN && active) this.spawn();
    } else if (active && player.alive) this._think(dt, player);
    else if (active && !player.alive) { this.c.aimDir = null; this.engaged = 0; this._vis = false; }
    ctl.step(dt, this.yaw);
    if (ctl.shotFired) {
      ctl.shotFired = false;
      this.c.muzzle.getWorldPosition(_m);
      this._shotDir(_m, _d);
      this.o.onShot?.(this, _m, _d);
    }
    // Animation level of detail: posing the skeleton (blending clips, IK, the aim and the foot placement) is
    // most of what the body costs. Close by and on screen it is posed every frame; 35 m and more away,
    // 30 times a second; beyond 70 m, 15; off the screen, 8 (it is still there to be seen turning round).
    this._animT += dt;
    if (this._animT >= this._animEvery()) { this.c.update(this._animT); this._animT = 0; }
    this._updateGun(dt);
  }

  _animEvery() {
    const cam = this.o.camera;
    if (!cam) return 0;
    const p = this.root.position, d = cam.position.distanceTo(p);
    _proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frus.setFromProjectionMatrix(_proj);
    _sph.center.set(p.x, p.y + 0.9, p.z); _sph.radius = 1.3;
    if (!_frus.intersectsSphere(_sph)) return 1 / 8;
    return d < 35 ? 0 : d < 70 ? 1 / 30 : 1 / 15;
  }

  // Where this shot goes: at you, off by its aim error. Each time it finds you the first shots go wide on
  // purpose (they crack past: your warning); then the error shrinks the longer it keeps you in sight.
  _shotDir(from, out) {
    const L = this.level;
    out.subVectors(this._aimAt, from);
    const dist = out.length();
    out.divideScalar(dist);
    let err = L.errMin * (1 + dist / 45) + (L.err0 - L.errMin) * Math.exp(-L.tighten * this.aimT);
    if (this._pMoving) err *= 1.5;
    if (this._light < 0.9) err *= 1.25;
    if (this.ctl.crouched) err *= 0.85;
    _s.crossVectors(out, UP).normalize();
    _u.crossVectors(_s, out);
    const a = Math.random() * Math.PI * 2;
    let r = err * Math.sqrt(Math.random());
    if (this.warn > 0) { this.warn--; r = Math.max(r, 0.75 / Math.max(4, dist) + err * 0.3); } // a near miss
    out.addScaledVector(_s, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r * 0.7).normalize();
    return out;
  }

  // A throw from `from` that lands near `at` (a little off, more so on easy): the velocity.
  _throwVel(from, at) {
    const miss = this.level === DIFFICULTY.easy ? 3 : this.level === DIFFICULTY.hard ? 1 : 1.8;
    const tx = at.x + rand(-miss, miss), tz = at.z + rand(-miss, miss);
    const dx = tx - from.x, dz = tz - from.z, d = Math.hypot(dx, dz);
    const T = THREE.MathUtils.clamp(0.55 + d * 0.045, 0.7, 1.7); // flight time to the first bounce
    return new THREE.Vector3(dx / T * 0.7, (at.y - from.y + 0.5 * GRAVITY * T * T) / T, dz / T * 0.7); // short: it bounces and rolls the rest
  }

  // ---- the mind --------------------------------------------------------------------------------
  _think(dt, P) {
    const ctl = this.ctl, p = this.c.root.position, L = this.level;
    const nav = getNav(this.o.solids, this.o.felling?.());
    if (nav !== this.nav) { this.nav = nav; this.route = null; }
    const tgt = this._aimAt.copy(P.pos);
    tgt.y += P.prone ? 0.3 : P.crouched ? 0.85 : 1.25;
    const dist = flat(P.pos, p);

    // Senses, 8 times a second.
    this._senseT -= dt;
    if (this._senseT <= 0) {
      this._senseT = 0.125;
      this._light = this.o.light?.() ?? 1;
      this._vis = this._canSee(P, tgt, dist);
      this._pMoving = P.moving;
      // Footsteps: running carries, walking only very close; crouching and crawling are silent.
      if (!P.crouched && !P.prone && P.moving && dist < (P.sprinting ? 18 : 6) * L.hear && !this._vis) this.hear(P.pos, Infinity);
      this._danger = this._grenadeNear();
    }
    this.mem.age += dt;
    this.engaged = Math.max(0, this.engaged - dt);
    this.alertT = Math.max(0, this.alertT - dt);
    this.grenadeCD -= dt;

    // Noticing: it takes a moment (longer far away, in the dark, if you're low); once fighting, at once.
    if (this._vis) {
      const notice = this.engaged > 0 ? 0 : (0.12 + dist / 38) / this._light * (P.prone ? 1.7 : P.crouched ? 1.25 : 1) * (P.firing ? 0.4 : 1);
      this.seen += dt;
      if (this.seen >= notice) {
        if (this.engaged <= 0) { this.warn = L.warn; this.aimT = Math.min(this.aimT, 0.2); this.seen = notice; this._react = 0; this.task = null; this.cover = null; }
        this.engaged = 5;
        this.mem.pos.copy(P.pos); this.mem.age = 0; this.mem.kind = 'seen';
        this.aimT += dt;
        this.hidden = 0;
        this.quiet = 0;
      } else if (this.seen > notice * 0.4) { // something moved over there: it looks
        this.yaw += wrap(Math.atan2(P.pos.x - p.x, P.pos.z - p.z) - this.yaw) * Math.min(1, dt * 4);
      }
    } else {
      this.seen = Math.max(0, this.seen - dt * 0.6);
      this.aimT = Math.max(0, this.aimT - dt * 0.4);
      this.hidden += dt;
    }
    this.quiet += dt;
    // A long quiet: word of roughly where you are (so it never just wanders).
    if (this.quiet > 35 && this.mem.age > 30) {
      this.quiet = 0;
      this.mem.pos.set(P.pos.x + rand(-14, 14), P.pos.y, P.pos.z + rand(-14, 14));
      this.mem.age = 0; this.mem.kind = 'hint';
      this.task = null;
    }

    // Busy with its hands (a throw, a bandage): stay put, keep looking.
    if (ctl._toss) { this._stance(false); return; }
    if (ctl.healing) {
      this._stance(true);
      if (this._vis && this.engaged > 0 && dist < 25) ctl.cancelHeal(); // found while patching up: fight
      else { this.yaw = Math.atan2(this.mem.pos.x - p.x, this.mem.pos.z - p.z); return; }
    }
    // A grenade near it: get away from it before anything else.
    if (this._danger) { this._evade(dt, this._danger); return; }
    if (ctl.move?.kind === 'ladder') { this._follow(dt, null, 1); return; } // on a ladder: finish the climb

    // Fighting: while it sees you, or while it ducks behind its own cover (that's part of the fight).
    if (this.engaged > 0 && (this._vis || (this.cover && this.hidden < 6))) { this._fight(dt, P, tgt, dist, this._vis); return; }
    this.c.aimDir = null;
    this.burst = 0;
    if (this.task?.kind === 'retreat' || this.task?.kind === 'flank') { this._doTask(dt, P); return; }
    if (this.engaged > 0 && this.mem.kind === 'seen') { this._lost(dt, P); return; }
    if (this.mem.age < 30) { this._investigate(dt); return; }
    this._patrol(dt, P);
  }

  // Crouched (true) or standing (false); crouching is a one-press toggle on the controller.
  _stance(crouch) {
    const ctl = this.ctl;
    if (ctl.prone || ctl.busy || ctl.move) return;
    if (ctl.crouched !== crouch) ctl.input.crouch = true;
  }

  // Moves towards world direction (wx, wz) at `pace` (0..1), whatever way it is looking.
  _moveWorld(wx, wz, pace) {
    const L = Math.hypot(wx, wz);
    if (L < 1e-4 || pace <= 0) return;
    wx /= L; wz /= L;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.ctl.input.moveY = (wx * fx + wz * fz) * pace;
    this.ctl.input.moveX = (wx * -fz + wz * fx) * pace;
  }

  // Turns its look towards `want` (a yaw), at most `rate` rad/s.
  _turn(want, dt, rate = 6) {
    this.yaw += wrap(want - this.yaw) * Math.min(1, dt * rate);
  }

  // ---- fighting -------------------------------------------------------------------------------
  // vis: it can see you now (if not, it's behind its cover: it aims at where you were and peeks to look).
  _fight(dt, P, tgt, dist, vis) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position, L = this.level;
    // Face you (or where you were) and aim.
    const at = vis ? tgt : _f.copy(this.mem.pos).setY(this.mem.pos.y + 1.1);
    this.yaw = Math.atan2(at.x - p.x, at.z - p.z);
    this.c.aimDir = (this.c.aimDir || new THREE.Vector3()).copy(at).sub(this.c.rifle.getWorldPosition(_t)).normalize();
    inp.aim = true;
    if (vis) this._react += dt;
    if (!vis && this._maybeGrenade(dt)) return;

    // Hurt: get out of sight and put a bandage on.
    if (this.hp < 45 && this.bandages > 0 && dist > 7 && this.task?.kind !== 'retreat') {
      const c = this._findCover(P, 16, true);
      if (c) { this.task = { kind: 'retreat', pos: c.pos, t: 0 }; this.cover = null; }
    }
    if (this.task?.kind === 'retreat') { this._doTask(dt, P); return; }
    this.task = null;

    // Cover: find some (not too close to you), go there, then hide and peek.
    this._coverT -= dt;
    if (this._coverT <= 0) {
      this._coverT = rand(1.2, 1.8);
      if (this.cover && !this._coverHolds(this.cover, P)) this.cover = null;
      if (!this.cover && dist > 9) this.cover = this._findCover(P, 9, false);
    }
    const wantReload = this.ammo.mag < 8;
    let canShoot = vis && this._react > L.react;
    if (this.cover) {
      const c = this.cover, at = flat(p, c.pos) < 0.55;
      if (!at && this.peek.phase !== 'peek') {
        // On the way: moving, shooting only once it's nearly there.
        this._stance(false);
        _d.subVectors(c.pos, p);
        this._moveWorld(_d.x, _d.z, 0.85);
        if (this._stuckCheck(dt)) this.cover = null;
        canShoot = canShoot && flat(p, c.pos) < 2.5;
      } else {
        const pk = this.peek;
        pk.t -= dt;
        if (pk.phase === 'hide') {
          this._stance(true);
          _d.subVectors(c.pos, p); if (_d.lengthSq() > 0.04) this._moveWorld(_d.x, _d.z, 0.5);
          if (wantReload && !ctl.reloading) inp.reload = true;
          canShoot = false;
          if (pk.t <= 0 && !ctl.reloading) { pk.phase = 'peek'; pk.t = rand(1.4, 2.8); pk.out = 0; }
        } else {
          // Out: stand up over low cover, or step out to the side of a trunk or wall.
          if (c.peek.stand) this._stance(false);
          else { this._stance(c.peek.crouch); _d.subVectors(c.peek.pos, p); if (_d.lengthSq() > 0.04) this._moveWorld(_d.x, _d.z, 0.6); }
          pk.out = vis ? 0 : (pk.out ?? 0) + dt;
          if (pk.out > 1.2) { this.cover = null; return; } // out, and you're not there: lost you
          if (pk.t <= 0 || ctl.reloading || this.ammo.mag <= 2) { pk.phase = 'hide'; pk.t = rand(0.8, 1.6) * L.hide; }
        }
      }
    } else {
      // Out in the open: a little side to side; closer if far, back if very near.
      this._stance(false);
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.8, 2); this.strafe = Math.random() < 0.35 ? 0 : Math.sign(Math.random() - 0.5) * rand(0.35, 0.6); }
      inp.moveX = this.strafe;
      inp.moveY = dist > 26 ? 0.45 : dist < 7 ? -0.45 : 0;
      if (ctl.reloading) { inp.moveY = -0.5; canShoot = false; } // backs off while it reloads
    }
    // Short bursts with pauses, once it has reacted and its body has come round to you.
    if (canShoot && !ctl.reloading && Math.abs(wrap(this.yaw - ctl.facing)) < 0.35) {
      this.burst -= dt;
      if (this.burst < -rand(0.45, 1.0)) this.burst = rand(...L.burst);
      inp.fire = this.burst > 0;
    }
  }

  // Lost sight of you in a fight: hold and watch where you went, then a grenade, a flank, or go and look.
  _lost(dt, P) {
    const p = this.c.root.position, inp = this.ctl.input;
    const m = this.mem.pos;
    this.yaw = Math.atan2(m.x - p.x, m.z - p.z);
    inp.aim = true;
    if (!this.ctl.reloading && this.ammo.mag < MAG * 0.6 && this.hidden > 0.6) inp.reload = true;
    if (this.cover) this._stance(this.hidden > 0.8);
    if (this._maybeGrenade(dt)) return;
    if (this.hidden < 2.8) return;
    // Round to the side, or straight in.
    const d = flat(m, p);
    if (d > 9 && Math.random() < 0.6) {
      const a = Math.atan2(p.x - m.x, p.z - m.z) + (Math.random() < 0.5 ? -1 : 1) * rand(0.9, 1.3), r = THREE.MathUtils.clamp(d, 10, 20);
      const n = this.nav.reach(_f.set(m.x + Math.sin(a) * r, m.y, m.z + Math.cos(a) * r));
      if (n) { this.task = { kind: 'flank', pos: new THREE.Vector3(n.x, n.y, n.z), t: 0 }; this.cover = null; this.engaged = 0; return; }
    }
    this.engaged = 0; this.cover = null; // go and look
  }

  // A grenade where you were, if you've been out of sight a while but it knows about where you are.
  _maybeGrenade(dt) {
    if (this.grenadesLeft <= 0 || this.grenadeCD > 0 || this.hidden < 1.6 || this.mem.age > 6 || !this.o.grenades) return false;
    const p = this.c.root.position, d = flat(this.mem.pos, p);
    if (d < 9 || d > 28) return false;
    if (Math.random() > dt * 2) return false; // not every time
    this.grenadeCD = rand(14, 22);
    this._throwAt.copy(this.mem.pos);
    this.yaw = Math.atan2(this.mem.pos.x - p.x, this.mem.pos.z - p.z);
    this._stance(false);
    this.c.aimDir = null;
    return this.ctl.startGrenade();
  }

  // A live grenade within reach of the blast (its own only once it's about to go): its position, or null.
  _grenadeNear() {
    const g = this.o.grenades?.();
    if (!g) return null;
    const p = this.c.root.position;
    for (const l of g.live) if (l.pos.distanceTo(p) < 7.5 && (l.owner !== 'enemy' || l.fuse < 2.5)) return l.pos;
    return null;
  }

  // Run straight away from a grenade.
  _evade(dt, at) {
    const p = this.c.root.position, inp = this.ctl.input;
    if (this.ctl.healing) this.ctl.cancelHeal();
    this._stance(false);
    let wx = p.x - at.x, wz = p.z - at.z;
    if (this.dodgeT > 0) { this.dodgeT -= dt; const a = Math.atan2(wx, wz) + this.dodge * 1.2; wx = Math.sin(a); wz = Math.cos(a); }
    this._turn(Math.atan2(wx, wz), dt, 10);
    this._moveWorld(wx, wz, 1);
    inp.sprint = true;
    this.c.aimDir = null;
    this._stuckCheck(dt);
  }

  // ---- cover -----------------------------------------------------------------------------------
  // A place near it (within r m) that hides it from you, crouched (deep: standing too). Not deep: with somewhere
  // to shoot from (standing up over it, or a step to the side). { pos, peek: { pos, stand, crouch } } or null.
  _findCover(P, r, deep) {
    const p = this.c.root.position, nav = this.nav;
    const eye = _c.copy(P.pos).setY(P.pos.y + (P.prone ? 0.35 : P.crouched ? 1.0 : 1.5));
    const cands = [];
    // Behind trunks near it (the side away from you)...
    const cx = Math.floor(p.x / 4), cz = Math.floor(p.z / 4), n = Math.ceil(r / 4);
    for (let i = cx - n; i <= cx + n; i++) for (let j = cz - n; j <= cz + n; j++) for (const tr of nav.tgrid.get(`${i},${j}`) ?? []) {
      if (tr.state !== 'stand' && tr.state !== 'sway') continue;
      const ax = tr.wx - P.pos.x, az = tr.wz - P.pos.z, al = Math.hypot(ax, az) || 1;
      cands.push({ x: tr.wx + ax / al * 0.85, z: tr.wz + az / al * 0.85 });
    }
    // ...and round it, by walls, tower legs, the lie of the ground.
    for (let k = 0; k < 12; k++) for (const rr of [2.5, 5.5]) {
      const a = (k / 12) * Math.PI * 2;
      cands.push({ x: p.x + Math.sin(a) * rr, z: p.z + Math.cos(a) * rr });
    }
    const here = flat(p, P.pos);
    for (const c of cands) {
      c.dMe = Math.hypot(c.x - p.x, c.z - p.z); c.dYou = Math.hypot(c.x - P.pos.x, c.z - P.pos.z);
      // Near it; for a fight, about as far from you as it is now (not much closer), for falling back, further.
      c.score = c.dMe + (deep ? -0.4 * (c.dYou - here) : 0.5 * Math.max(0, here - c.dYou) + 0.1 * Math.abs(c.dYou - 20));
    }
    cands.sort((a, b) => a.score - b.score);
    let tried = 0;
    for (const c of cands) {
      if (c.dMe > r || c.dYou < 7) continue;
      if (++tried > 26) break;
      const y = this.o.solids.groundAt(c.x, c.z, p.y + 1.2);
      if (Math.abs(y - p.y) > 1.2) continue;
      const pos = new THREE.Vector3(c.x, y, c.z);
      if (!nav.walkable(p, pos, 0.35)) continue;
      // Hidden crouched (and standing, to hide for good)?
      if (!this._blocked(_t.set(c.x, y + 1.0, c.z), eye)) continue;
      const tall = this._blocked(_t.set(c.x, y + 1.5, c.z), eye);
      let peek = null;
      if (deep) { if (!tall) continue; }
      else if (!tall) peek = { pos, stand: true, crouch: false }; // low cover: stand up to shoot
      else {
        // Step out to the side: a metre or so across the line to you.
        const ax = eye.x - c.x, az = eye.z - c.z, al = Math.hypot(ax, az) || 1;
        for (const s of [1.1, -1.1, 1.6, -1.6]) {
          const sx = c.x - az / al * s, sz = c.z + ax / al * s, sy = this.o.solids.groundAt(sx, sz, y + 1.2);
          if (Math.abs(sy - y) > 0.6) continue;
          const sp = new THREE.Vector3(sx, sy, sz);
          if (this._blocked(_t.set(sx, sy + 1.45, sz), eye) || !nav.walkable(pos, sp, 0.3)) continue;
          peek = { pos: sp, stand: false, crouch: !this._blocked(_t.set(sx, sy + 1.0, sz), eye) && Math.random() < 0.5 };
          break;
        }
        if (!peek) continue;
      }
      if (!deep) { this.peek.phase = 'hide'; this.peek.t = rand(0.2, 0.5); }
      return { pos, peek, deep };
    }
    return null;
  }

  // Does this cover still hide it from where you are now?
  _coverHolds(c, P) {
    const eye = _c.copy(P.pos).setY(P.pos.y + (P.prone ? 0.35 : P.crouched ? 1.0 : 1.5));
    return flat(c.pos, P.pos) > 5 && this._blocked(_t.copy(c.pos).setY(c.pos.y + 1.0), eye);
  }

  // ---- jobs over time ---------------------------------------------------------------------------
  _doTask(dt, P) {
    const t = this.task;
    t.t += dt;
    if (t.kind === 'retreat') {
      // Run (not shooting) to the hiding place, then the bandage.
      this.c.aimDir = null;
      this._stance(false);
      const d = this._follow(dt, t.pos, 1);
      if (d < 0.7 || t.t > 12) {
        this.task = null;
        if (this.bandages > 0 && this.ctl.startHeal(HEAL_TIME)) { this.c.startBandage?.(HEAL_TIME); this.bandages--; }
      }
      return;
    }
    if (t.kind === 'flank') {
      // Round to the side, quickly; then go to where it last saw you.
      this.c.aimDir = null;
      this._stance(false);
      const d = this._follow(dt, t.pos, 1);
      if (d < 1.5 || t.t > 14) { this.task = null; this.mem.kind = 'heard'; this.mem.age = Math.min(this.mem.age, 5); }
    }
  }

  // Go and look where it last saw or heard you; there, look round; then give up.
  _investigate(dt) {
    const p = this.c.root.position, m = this.mem.pos;
    this._stance(false);
    if (this.task?.kind !== 'search') {
      if (this.alertT > 0) { // a noise just now: look that way first
        this._turn(Math.atan2(m.x - p.x, m.z - p.z), dt, 8);
        this.ctl.input.aim = true;
        return;
      }
      if (this.task) this.task = null;
      const d = this._follow(dt, m, this.mem.kind === 'hint' ? 0.75 : 0.95);
      this.ctl.input.aim = this.mem.kind !== 'hint' && d < 15; // gun up as it gets near
      if (d < 2.5 || this.route === false) this.task = { kind: 'search', t: 0, base: this.yaw, dur: rand(4, 7) };
      return;
    }
    // Look round, then on to somewhere else.
    const t = this.task;
    t.t += dt;
    this.yaw = t.base + Math.sin(t.t * 1.1) * 1.4;
    this.ctl.input.aim = true;
    if (t.t > t.dur) { this.task = null; this.mem.age = Infinity; this.mem.kind = null; }
  }

  // Nothing to go on: on round the map, one point after another, now and then up a tower to look out.
  _patrol(dt, P) {
    const p = this.c.root.position;
    this._stance(false);
    let t = this.task;
    if (!t || (t.kind !== 'patrol' && t.kind !== 'look' && t.kind !== 'watch')) {
      // Somewhere in the half of the map you're in, more often than not; or a tower top close by.
      let n = null;
      if (Math.random() < 0.25) n = this.nav.pick(p, 35, 'top');
      if (!n) n = Math.random() < 0.65 ? this.nav.pick(P.pos, 45) : this.nav.pick(p, 60);
      if (!n) return;
      t = this.task = { kind: 'patrol', pos: new THREE.Vector3(n.x, n.y, n.z), top: n.tag === 'top', t: 0 };
    }
    t.t += dt;
    if (t.kind === 'patrol') {
      const d = this._follow(dt, t.pos, t.top ? 0.9 : 0.7);
      if ((d < 1.2 && Math.abs(p.y - t.pos.y) < 1.5) || t.t > 45 || this.route === false) this.task = t.top && d < 1.2 ? { kind: 'watch', t: 0, base: this.yaw, dur: rand(16, 26) } : { kind: 'look', t: 0, base: this.yaw, dur: rand(1.5, 3.5) };
      return;
    }
    // Stop and look round (up a tower: a slow sweep, for longer, rifle up).
    this.yaw = t.base + Math.sin(t.t * (t.kind === 'watch' ? 0.35 : 0.9)) * (t.kind === 'watch' ? 2.2 : 1.1);
    this.ctl.input.aim = t.kind === 'watch';
    if (t.kind === 'watch') this._stance(t.t % 10 > 6);
    if (t.t > t.dur) this.task = null;
  }

  // ---- moving along a route -----------------------------------------------------------------------
  // Heads for `goal` (world; null: just carry on with the climb it's on) along a route, at `pace`, looking
  // where it goes. Returns how far it still is from the goal (flat).
  _follow(dt, goal, pace) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    // On a ladder: keep climbing the way the route goes.
    if (ctl.move?.kind === 'ladder') {
      // Which way: as the route says, or (stepped onto it on the way somewhere) towards the goal.
      if (!this._wasLadder) this._ladderDown = this._onto ? this._onto.down : (goal ?? this.routeGoal ?? p).y < p.y - 1;
      inp.moveY = ctl.move.phase === 'on' ? (this._ladderDown ? -1 : 1) : 0; // getting on and off is automatic
      this._wasLadder = true;
      return goal ? flat(p, goal) : 0;
    }
    if (ctl.move) return goal ? flat(p, goal) : 0;
    if (this._wasLadder) { this._wasLadder = false; this._onto = null; this.route = null; this._replanT = 0; } // off: a fresh route from here
    if (!goal) return 0;
    const dGoal = flat(p, goal);
    // A new route when the goal moves, or after getting stuck.
    this._replanT -= dt;
    if ((!this.route || !this.routeGoal || flat(this.routeGoal, goal) > 2.5) && this._replanT <= 0) {
      this._replanT = 0.8;
      this.route = this.nav.route(p, goal) ?? false;
      this.routeI = 0;
      this.routeGoal = goal.clone();
      // Skip the first point if it's back the way (the nearest point can be behind).
      if (this.route && this.route.length > 1 && !this.route[1].ladder && flat(p, this.route[1]) < flat(this.route[0], this.route[1])) this.routeI = 1;
    }
    // Close, level and nothing in the way: straight there.
    this._directT -= dt;
    if (this._directT <= 0) {
      this._directT = 0.4;
      this._direct = dGoal < 18 && Math.abs(goal.y - p.y) < 1.2 && this.nav.walkable(p, goal, 0.4);
    }
    let wp = goal;
    if (!this._direct && this.route) {
      // Past each point it reaches (a ladder next: walk onto it from this one).
      while (this.routeI < this.route.length - 1) {
        const w = this.route[this.routeI], next = this.route[this.routeI + 1];
        if (flat(p, w) < 1.0 && Math.abs(p.y - w.y) < 1.6) {
          if (next.ladder) { this._onto = next; this.routeI++; break; }
          this.routeI++; continue;
        }
        break;
      }
      wp = this.route[this.routeI];
    }
    if (this._onto && !this._direct) {
      // Onto the ladder: walk into it (from the bottom, into the rungs; from the top, back over the edge).
      const lad = this._onto, l = lad.ladder;
      let wx, wz, gx, gz;
      if (!lad.down) { gx = l.stand.x; gz = l.stand.z; wx = l.dir.x; wz = l.dir.z; }
      else { const st = l.standTop ?? l.stand; gx = l.exit.x; gz = l.exit.z; wx = st.x - l.exit.x; wz = st.z - l.exit.z; }
      const dx = gx - p.x, dz = gz - p.z, dd = Math.hypot(dx, dz);
      if (dd > 0.4) { this._turn(Math.atan2(dx, dz), dt, 10); this._moveWorld(dx, dz, 0.45); }
      else { this.yaw = Math.atan2(wx, wz); this._moveWorld(wx, wz, 0.6); }
      if (this._stuckCheck(dt) && this.stuck > 2) { this._onto = null; this.route = null; }
      return dGoal;
    }
    const wx = wp.x - p.x, wz = wp.z - p.z;
    let want = Math.atan2(wx, wz);
    if (this._stuckCheck(dt)) { this._replanT = this.stuck > 1 ? 0 : 0.8; if (this.stuck > 1) this.route = null; }
    if (this.dodgeT > 0) { this.dodgeT -= dt; want += this.dodge * 1.1; }
    if (!inp.aim) this._turn(want, dt, 6);
    this._moveWorld(Math.sin(want), Math.cos(want), pace);
    return dGoal;
  }

  // Stuck (hardly moved for a second while trying to): step aside for a moment and try a jump. True if so.
  _stuckCheck(dt) {
    const p = this.c.root.position, inp = this.ctl.input;
    this.stuckT += dt;
    if (this.stuckT < 1) return false;
    const stuck = flat(p, this._last) < 0.5 && !this.ctl.move && !this.ctl.busy && Math.hypot(inp.moveX, inp.moveY) > 0.2;
    this._last.copy(p); this.stuckT = 0;
    if (!stuck) { this.stuck = 0; return false; }
    this.stuck++;
    this.dodge = Math.random() < 0.5 ? -1 : 1; this.dodgeT = rand(0.6, 1.3);
    inp.jump = true;
    return true;
  }
}
