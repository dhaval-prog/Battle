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
//    its own moment, skydives towards a spot near the middle, lands in a roll, then runs to the nearest loot box
//    with a gun in it (world/lootbox.js) and takes a gun, grenades and bandages (or, with no box near, to a
//    Thompson lying near where it came down). Only then does it fight.
//  - its squad (ai/tactics.js sets .tac): the enemy its side goes for, its part (assault: closes in; flank: goes
//    round the side; support: hangs back and shoots) and the side's stance (push, hold, regroup); it keeps the
//    range its part calls for, and regroups with the others when its side is losing;
//  - fighting from cover: on first seeing an enemy that isn't close (and not leading a push), or while its side
//    holds and it isn't the one moving up, it gets to cover first; behind something low it pops up over it to
//    shoot, behind something tall it leans out to where it could see them, fires a few bursts and steps back in
//    (a few times, reloading in cover), rather than standing in the open trading shots;
//  - moving up by turns (tac.move): while it isn't its turn it holds where it is, crouched and watching where the
//    enemy was; near where they were last seen it walks rather than runs; its side behind (regroup), it waits for
//    them in cover; a battle royale's zone (o.zone) it keeps inside, moving to the next circle before it closes;
//  - thinking for itself: hurt and out of sight, it crouches and puts a bandage on (if it has one); an enemy
//    gone behind cover not far off gets a grenade lobbed at it (if it has one, and none of its own side is near
//    there); low on grenades or bandages with nobody about, it goes to a loot box near it for more.
// The game (main.js) gives it what it needs: see options below.
import * as THREE from 'three';
import { Character } from '../player/character.js';
import { PlayerController, deathClip } from '../player/controller.js';
const _deathV = new THREE.Vector3();
import { GUN_AMMO } from '../player/vitals.js';
import { TACTICS, flankPoint, lobVelocity } from './tactics.js';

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
  between: [0.9, 1.8], // s back in cover between leaning out
  out: [1.3, 2.4], // s leaning out of tall cover, shooting
  outMax: 3, // s to get back to where it could see them before it gives up leaning out
  cycles: 3, // times it leans out before it moves on
  contact: 9, // m: an enemy first seen further than this sends it to cover first
  peek: [3, 5], // s behind low cover, popping up to shoot
  duck: 1.2, // s it ducks when hit while peeking
  again: 7, // s at least between one trip to cover and the next
  maxR: 14, // m: how far it looks for cover
};
const BAG = { heal: 2, healHp: 42, reach: 1.5, box: 32, resupply: 20 }; // s an injection takes, hp it gives back; m to a box to loot it, m it looks for a box after landing / for more
const PATH = { every: [2.5, 3.5], moved: 3, reach: 0.7 }; // s between new paths, m the goal moves before one, m at a point
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Melee (player/melee.js): someone within `near` m, in front of it (within `cone` rad): it strikes, then not again
// for `cool` s (give or take); o.onMeleeHit(enemy, strike) lands it.
const BOT_MELEE = { near: 1.45, cone: 1.2, cool: 1.3 };
const rand = (a, b) => a + Math.random() * (b - a);
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Vector3();

const GRASS_HIDE = { near: 6, moving: 0.5, crouched: 0.15 };
export class Enemy {
  // gltf: { scene (a copy of the player's character, with its own materials), animations }; gear: { gun, look (Character options) }.
  // opts: { solids, home: { x, z, facing }, bounds, nav (ai/navgrid.js, shared by all the soldiers; used once ready),
  //         onShot(enemy, from, dir): its gun went off (the game rolls for the hit and does the effects),
  //         onDeath(enemy) }.
  constructor(gltf, gear, opts) {
    this.o = opts;
    this.c = new Character(gltf, { gun: gear.gun, quality: 'low', sharedFlash: true, ...gear.look });
    this.c.root.name = 'enemy';
    this.ctl = new PlayerController(this.c, { bounds: opts.bounds, roof: opts.roof, skyTop: opts.skyTop, skyK: opts.skyK, glideK: opts.glideK });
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
    this.bag = { grenades: 0, bandages: 0 }; // what it has picked up (from loot boxes)
    this.armed = true; // (false from boarding the plane until it has picked up a gun)
    this.tac = null; // its part in its squad's plan (ai/tactics.js), or null (on its own)
    this.ctl.onMeleeHit = (M) => this.o.onMeleeHit?.(this, M);
    this.ctl.onHealDone = () => { this.bag.bandages = Math.max(0, this.bag.bandages - 1); this.hp = Math.min(ENEMY_HP, this.hp + BAG.healHp); };
    // Its grenade throw: the controller's toss (as yours), the grenade into the right hand, let go at the top.
    this.ctl.onGrenadeStart = () => { this.c.handsBusy = true; if (!this.c.rifleGone) { this.c.drawNow?.(); this.c.rifleTo('left'); } };
    this.ctl.onGrenadeGrab = () => { this._held = this.o.makeGrenade?.() ?? null; if (this._held) this.c.holdInRightHand(this._held); };
    this.ctl.onGrenadeRelease = () => {
      const m = this._held; this._held = null;
      if (!m || !this._nadeAt) { m?.removeFromParent(); return; }
      const from = this.c.root.localToWorld(this.c.throwOrigin.clone());
      const v = lobVelocity(from, this._nadeAt);
      this.o.throwGrenade?.(this, m, new THREE.Vector3(v.x, v.y, v.z), from);
    };
    this.ctl.onGrenadeEnd = () => { this.c.handsBusy = false; if (!this.c.rifleGone) this.c.rifleTo('right'); if (this._held) { this._held.removeFromParent(); this._held = null; } };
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
    this.useGun(this.o.pickGun?.(this) ?? 'tommy'); // (some carry the Toastanator: main.js BOT_TOAST)
    this.holdFire = 0;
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
    this.staggerT = 0; this.meleeT = 0; // s left staggered by a strike (no moving or shooting); before its own next strike
    this.hitBy = null; this.following = false;
    this.armed = true;
    this.bag.grenades = 0; this.bag.bandages = 0;
    this.nadeT = rand(2, 5); // s before its first grenade
    this.supplyT = 0; // s before it looks for a box for more again
    this.lostT = 1e9; // s since it last had its target in sight
    this.ctl.healing = null;
  }

  // The start of a match: into the plane (o.skyDrop), with nothing in its hands; it jumps out `at` s into the
  // run and heads for (x, z).
  board(at, x, z) {
    this.spawn();
    this.ctl.boardPlane();
    this.c.root.visible = false;
    this.c.hideRifle(true);
    this.armed = false;
    this.drop = { at, x, z };
  }

  // The nearest loot box within r m with something it wants (want(stock): true), or null.
  _nearBox(r, want) {
    const L = this.o.lootBoxes?.(), p = this.c.root.position;
    if (!L) return null;
    let best = null, bd = r;
    for (const b of L.boxes) {
      if (Math.abs(b.pos.y - p.y) > 3) continue; // (not one up on the furniture)
      const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z);
      if (d < bd && want(L.stock(b))) { bd = d; best = b; }
    }
    return best;
  }
  // At a box: opens it and takes a gun (if it hasn't one), grenades and bandages. Returns true if it got a gun
  // (or already had one).
  _raid(b) {
    const L = this.o.lootBoxes?.();
    if (!L) return this.armed;
    if (!b.opened) L.openBox(b);
    if (!this.armed && L.take(b, 'toaster')) { this.useGun('toaster'); this._arm(); }
    if (!this.armed && (L.take(b, 'tommy') || L.take(b, 'pistol'))) { this.useGun('tommy'); this._arm(); }
    if (this.bag.grenades < 2 && L.take(b, 'grenades')) this.bag.grenades += 2;
    if (this.bag.bandages < 2 && L.take(b, 'bandages')) this.bag.bandages += 2;
    return this.armed;
  }
  _arm() { this.armed = true; this.c.hideRifle(false); this.ammo.mag = MAG; }
  // The gun in its hands: 'tommy' (the body's own model) or 'toaster' (the Toastanator: its slices fly, main.js
  // enemyToast; it jams like yours and holds its fire for that long: holdFire s).
  useGun(kind) {
    const c = this.c;
    this.gun = kind === 'toaster' && this.o.canToast?.() !== false && c.gunObj('toaster') ? 'toaster' : 'tommy';
    if ((c.rifle?.userData.gun ?? 'tommy') === this.gun || !c.gunObj(this.gun)) return;
    const hid = c.rifleGone;
    if ((hid || c.setRifleCarried(false)) && c.setGunKind('hand', this.gun) && !hid) c.setRifleCarried(true);
  }

  _landed() {
    // The nearest loot box with a gun in it, if there's one not far off...
    const box = this._nearBox(BAG.box, (s) => s.tommy + s.pistol + (s.toaster ?? 0) > 0);
    if (box) { this.loot = { box, x: box.pos.x, z: box.pos.z, model: null }; return; }
    this._gunNear();
  }
  _gunNear() {
    // ...else a Thompson lies a few metres away, the way it was going.
    // (Not inside the furniture: o.free(x, z), if given; another way round if it is.)
    const p = this.c.root.position, at = () => {
      const a = this.ctl.facing + rand(-0.8, 0.8) + (k > 8 ? rand(-Math.PI, Math.PI) : 0), d = rand(5, 9);
      const b = this.ctl.box; return [THREE.MathUtils.clamp(p.x + Math.sin(a) * d, b.x0, b.x1), THREE.MathUtils.clamp(p.z + Math.cos(a) * d, b.z0, b.z1)];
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
    return { t, head: !this.ctl.prone && y > y0 + h * 0.86, limb: !this.ctl.prone && y < y0 + h * 0.48 }; // (limb: the legs, for the hit's sound)
  }

  // Took damage (from: where it came from). Returns true if that killed it.
  damage(amount, from = null, by = null, at = null) {
    if (this.dead) return false;
    this.hp -= amount;
    this.hitT = 0;
    if (by) { this.hitBy = by; this.hitByT = 0; }
    if (this.peekT > 0) this.duckT = COVER.duck;
    else if (this.hp > 0) this.ctl.coverDuck?.(); // (behind something low, waiting: ducking right down, its arms over its head)
    if (this.ctl.healing && this.hp - amount > 0 && amount > 4) { this.ctl.cancelHeal(); this.c.cancelInject?.(); } // (hit: it stops to fight back)
    if (from) {
      this.lastSeen.copy(from); this.know = 2.5; this.alerted = 2; // it turns to the shooter
    }
    if (this.hp > 0) {
      if (!this.ctl.reloading && !this.ctl.busy) this.c.playUpper('hit_reaction', { timeScale: 1.4, fade: 0.15 });
      this.c.hitKick?.(from, amount / 25, at); // (the body gives the way the shot pushes it, the part hit on its own: character.js)
      return false;
    }
    this.ctl.input.fire = false;
    // (the fall away from the hit: ahead, behind, either side, a head hit its own: controller deathClip)
    const neck = this.c.bones?.Neck, head = !!(at && at.isVector3 && neck && at.y > neck.getWorldPosition(_deathV).y - 0.02);
    this.ctl.die(deathClip(this.ctl, from, head), from, amount >= 60 ? 2 : 1); // (a big hit, a blast: thrown harder)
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
    else if (active && this._zone(dt, player)) { /* (to the safe zone first) */ }
    else if (active && this.armed && !this.loot && !player.alive && this.o.zone?.()) this._roam(dt); // (a battle royale, nobody near: on through the zone)
    else if (!this.armed && !this.loot && !ctl.move && ctl.grounded) this._landed(); // (down without a gun and nothing to go for: find one)
    else if (this.loot && !(this.armed && active && player.alive && this._checkLos(dt, player))) {
      // Landed with nothing (or out for more): to the box (or the gun on the ground) and take it. (Armed, it
      // drops that the moment an enemy shows up.)
      const l = this.loot, d = Math.hypot(l.x - p.x, l.z - p.z);
      if (l.box) {
        if (d < BAG.reach || (d < 2.4 && this.stuckT > 0.8)) {
          this.loot = null;
          if (!this._raid(l.box)) this._landed(); // (no gun left in it: the next box, or one on the ground)
        } else this._goTo(dt, l.x, l.y ?? p.y, l.z, d);
      } else if (d < 1.1) { this._dropLoot(); this._arm(); }
      else this._runTo(dt, l.x, l.z, 1);
    } else if (active && player.alive) { if (this.loot && this.armed) this.loot = null; this._think(dt, player); }
    // (done with cover, or off somewhere else: away from the wall, with the clip for it unless it's in a hurry)
    if (ctl.cover && !(this.cover && this.inCover) && !this.dead) ctl.leaveCover(!this.cover && !ctl.input.sprint);
    // Struck: staggered (BOT_MELEE). Right on top of whoever it's after: a strike of its own.
    this.meleeT -= dt;
    if (this.staggerT > 0) { this.staggerT -= dt; this.yaw = ctl.facing; Object.assign(inp, { moveX: 0, moveY: 0, fire: false, sprint: false, jump: false }); } // (reeling: not turning either)
    else if (active && !ctl.dead && !ctl.sky && player?.alive && player.pos && this.meleeT <= 0 && !ctl.melee) {
      const dx = player.pos.x - p.x, dz = player.pos.z - p.z, d = Math.hypot(dx, dz), face = Math.atan2(dx, dz);
      if (d < BOT_MELEE.near && d > 0.05 && Math.abs(player.pos.y - p.y) < 1.2 && Math.abs(wrap(face - ctl.facing)) < BOT_MELEE.cone
        && ctl.startMelee({ kind: this.armed ? 'butt' : 'punch', fin: false, lx: dx / d, lz: dz / d, dist: Math.max(0, d - 1.05), face, target: player })) {
        this.meleeT = BOT_MELEE.cool * (0.8 + Math.random() * 0.6);
        inp.fire = false;
        this.o.onMeleeStart?.(this);
      }
    }
    if (this.holdFire > 0) { this.holdFire -= dt; inp.fire = false; } // (its toaster jammed)
    ctl.coarse = this.lod >= 2; // (far from the camera: the cheaper push out of the walls, world/solids.js)
    // The sprint's bar (player/controller.js STAMINA): once it has run out, a soldier waits for it to be 60% full
    // before sprinting again (one long sprint, not short bursts as it fills), and lets go of the sprint meanwhile
    // (the controller sprints again only once it's asked for afresh).
    if (ctl.sprintOut) this._stamWait = true; else if (this._stamWait && ctl.stamina >= 0.6) this._stamWait = false;
    if (this._stamWait) ctl.input.sprint = false;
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
    if (++this._animN > this.lod) { this.c.update(this._animDt); this._animDt = 0; this._animN = 0; Enemy.afterPose?.(this.c, this.root.position); } // (a hook after the pose: main.js wades legs through the sofa's gutter)
  }

  // A battle royale's safe zone (o.zone(): { x, z, r, nx, nz, nr, wait, closing }): outside it, or outside the next
  // circle with it about to close, it heads in (shooting back on the way only if the enemy is close). Returns
  // true while it's doing that.
  _zone(dt, player) {
    const z = this.o.zone?.(), p = this.c.root.position;
    if (!z || this.ctl.healing) return false;
    const now = Math.hypot(p.x - z.x, p.z - z.z), next = Math.hypot(p.x - z.nx, p.z - z.nz);
    const out = now > z.r - 1.5, soon = (z.closing || z.wait < 12) && next > z.nr - 1.5;
    if (!out && !soon) { this._zoneGo = null; return false; }
    // (a point well inside the circle it's making for, the same one until it gets there)
    const [cx, cz, cr] = out ? [z.x, z.z, z.r] : [z.nx, z.nz, z.nr];
    if (!this._zoneGo || Math.hypot(this._zoneGo.x - cx, this._zoneGo.z - cz) > cr * 0.7) {
      const a = Math.atan2(p.x - cx, p.z - cz), d = cr * rand(0.2, 0.55);
      this._zoneGo = { x: cx + Math.sin(a) * d, z: cz + Math.cos(a) * d };
    }
    const g = this._zoneGo, gd = Math.hypot(g.x - p.x, g.z - p.z);
    if (gd < 2) { this._zoneGo = null; return false; }
    this.cover = null;
    if (this.armed && player?.alive && this._checkLos(dt, player) && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 12) return false; // (fight off whoever's right there)
    this.c.aimDir = null;
    this._crouch(false);
    this._goTo(dt, g.x, p.y, g.z, gd);
    this.ctl.input.sprint = out && gd > 6;
    return true;
  }

  // Nobody near in a battle royale: on, walking, to somewhere inside the next circle, a pause there, then on again
  // (a box on the way with something it lacks first).
  _roam(dt) {
    const z = this.o.zone(), p = this.c.root.position;
    this.roamWait = (this.roamWait ?? 0) - dt;
    if (this.bag.grenades === 0 || this.bag.bandages === 0) {
      this.supplyT -= dt;
      if (this.supplyT <= 0) {
        this.supplyT = 6;
        const b = this._nearBox(BAG.box, (st) => (this.bag.grenades === 0 && st.grenades > 0) || (this.bag.bandages === 0 && st.bandages > 0));
        if (b) { this.loot = { box: b, x: b.pos.x, y: b.pos.y, z: b.pos.z, model: null }; return; }
      }
    }
    if (!this._roamTo || Math.hypot(this._roamTo.x - z.nx, this._roamTo.z - z.nz) > z.nr) {
      const a = rand(0, Math.PI * 2), d = z.nr * Math.sqrt(Math.random()) * 0.8;
      this._roamTo = { x: z.nx + Math.sin(a) * d, z: z.nz + Math.cos(a) * d };
      if (this.o.free && !this.o.free(this._roamTo.x, this._roamTo.z)) this._roamTo = null;
      return;
    }
    const g = this._roamTo, gd = Math.hypot(g.x - p.x, g.z - p.z);
    if (gd < 2 || this.roamWait > 0) {
      if (this.roamWait <= 0) { this.roamWait = rand(3, 7); this._roamTo = null; }
      this._crouch(true); this.ctl.input.aim = true; // (a pause, low, looking about)
      this.yaw += dt * 0.6;
      return;
    }
    this.c.aimDir = null;
    this._crouch(false);
    this._goTo(dt, g.x, p.y, g.z, gd);
    this.ctl.input.walk = gd < 12;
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

  // Someone low in the forest's grass (crouched or prone, opts.grassAt): hard to make out from more than
  // GRASS_HIDE.near m away, unless they're moving about or shooting, or it has already got them in sight.
  _hidden(player) {
    if (!(player.crouched || player.prone) || !this.o.grassAt) return false;
    const deep = this.o.grassAt(player.pos);
    if (deep < 0.35) return false;
    const d = Math.hypot(player.pos.x - this.c.root.position.x, player.pos.z - this.c.root.position.z);
    if (d < GRASS_HIDE.near || (this._los && this.seen > 0.3)) return false; // (already spotted: it keeps them)
    const show = (player.moving ? GRASS_HIDE.moving : 0) + (player.firing ? 1 : 0) + (player.prone ? 0 : GRASS_HIDE.crouched);
    return Math.random() > show * (GRASS_HIDE.near / d) + (1 - deep) * 0.5;
  }

  // Its target in sight? (Checked 8 times a second; also sets _aimAt, the point on it to shoot at.)
  _checkLos(dt, player) {
    const tgt = (this._aimAt ??= new THREE.Vector3()).copy(player.pos);
    tgt.y += player.prone ? 0.3 : player.crouched ? 0.85 : 1.25;
    this._losT -= dt;
    if (this._losT <= 0) { this._losT = 0.125; this._los = this._sees(tgt) && !this._hidden(player); }
    return this._los;
  }

  // Run to the goal (x, y, z), gd m away: along the path (once the grid is ready), else straight at it; stuck
  // (hardly moved for a second while running), it steps aside for a moment, tries a jump and finds the way again.
  _goTo(dt, x, y, z, gd, speed = 0.9) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position;
    let fresh = false;
    this.stuckT += dt;
    if (this.stuckT > 1) {
      if (p.distanceTo(this._last) < 0.6 && !ctl.move) { this.dodge = Math.random() < 0.5 ? -1 : 1; this.dodgeT = rand(0.8, 1.6); inp.jump = true; fresh = true; }
      this._last.copy(p); this.stuckT = 0;
    }
    const w = this._waypoint(dt, _t.set(x, y, z), fresh);
    let want = w ? Math.atan2(w.x - p.x, w.z - p.z) : Math.atan2(x - p.x, z - p.z);
    if (this.dodgeT > 0) { this.dodgeT -= dt; want += this.dodge * 1.2; }
    const off = wrap(want - this.yaw);
    this.yaw += off * Math.min(1, dt * (w ? 7 : 6));
    inp.moveY = w && Math.abs(off) > 1 ? 0.4 : speed; // (slowing for a sharp corner on the path)
    if (gd < 2.5) inp.moveY = Math.min(inp.moveY, 0.5);
  }

  _think(dt, player) {
    const ctl = this.ctl, inp = ctl.input, p = this.c.root.position, tac = this.tac;
    const tgt = this._aimAt ??= new THREE.Vector3();
    this._checkLos(dt, player);
    const dist = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (this._los) { this.seen += dt; this.lastSeen.copy(player.pos); this.know = 3; this.lostT = 0; }
    else { this.seen = Math.max(0, this.seen - dt * 0.5); this.lostT += dt; }
    // Where the enemy is: what its side saw last (ai/tactics.js: shared eyes), else roughly, every few seconds
    // (so it always comes for you).
    this.know -= dt;
    if (this.know <= 0) {
      this.know = rand(3, 5);
      if (tac?.seenAt && tac.focus === player && tac.seenAgo < 6) this.lastSeen.set(tac.seenAt.x, tac.seenAt.y, tac.seenAt.z);
      else { const r = tac ? 9 : 6; this.lastSeen.set(player.pos.x + rand(-r, r), player.pos.y, player.pos.z + rand(-r, r)); }
    }
    this.alerted = Math.max(0, this.alerted - dt);
    this.hitT += dt; this.coverAgain -= dt; this.nadeT -= dt; this.supplyT -= dt;
    const role = tac?.role ?? 'assault', stance = tac?.stance ?? 'hold';

    // Bandaging (crouched, still): it finishes unless the enemy turns up close.
    if (ctl.healing) {
      if (this._los && dist < 14) { ctl.cancelHeal(); this.c.cancelInject?.(); }
      else { this.c.aimDir = null; this._crouch(true); this.yaw = Math.atan2(this.lastSeen.x - p.x, this.lastSeen.z - p.z); return; }
    }
    // Hurt, out of sight, a bandage in its bag: it stops and puts it on.
    if (this.bag.bandages > 0 && this.hp < TACTICS.heal && !this._los && this.lostT > 1 && this.hitT > 1.5 && !ctl.busy && !ctl.reloading && !ctl.move && ctl.grounded) {
      if (ctl.startHeal(BAG.heal)) { this.c.startInject(BAG.heal); this._crouch(true); this.cover = null; return; }
    }
    // A grenade: at an enemy gone behind cover (seen not long ago, not too near or far), or one crouched or
    // lying behind something low in sight. Never where its own side is.
    if (this.bag.grenades > 0 && this.nadeT <= 0 && !ctl.busy && !ctl.reloading && !ctl.move && ctl.grounded && !this.cover) {
      let at = null;
      const seenAt = tac?.focus === player && tac.seenAt && tac.seenAgo < TACTICS.nade.seen ? tac.seenAt : this.lostT < TACTICS.nade.seen ? this.lastSeen : null;
      if (!this._los && seenAt) at = seenAt;
      else if (this._los && (player.crouched || player.prone) && dist > 9 && dist < 20 && Math.random() < dt * 0.4) at = player.pos;
      if (at) {
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d > TACTICS.nade.min && d < TACTICS.nade.max && !this.o.friendsNear?.(this, at, 6)) {
          (this._nadeAt ??= new THREE.Vector3()).set(at.x, this.o.solids.groundAt(at.x, at.z, (at.y ?? p.y) + 1.5) + 0.2, at.z);
          this._crouch(false);
          this.yaw = Math.atan2(at.x - p.x, at.z - p.z);
          this.c.aimDir = null;
          if (ctl.startGrenade()) { this.bag.grenades--; this.nadeT = TACTICS.nade.again * rand(0.8, 1.3); return; }
        }
        this.nadeT = 1.5; // (not now: it looks again in a moment)
      }
    }
    if (ctl.busy === 'toss_grenade' || ctl.busy === 'run_throw_grenade' || ctl.busy === 'prone_throw_grenade') return;

    // Cover: hurt badly or low on ammo in a fight, it looks for somewhere out of your sight. (Regrouping, sooner;
    // with a bandage and badly hurt, without waiting to be hit again.)
    const hurtCover = stance === 'regroup' ? COVER.hurt + 20 : COVER.hurt;
    const leading = stance === 'push' && role === 'assault';
    // (an enemy just seen, not close: to cover first, then fight from it; or holding while another moves up)
    const tactical = !leading && dist > COVER.contact && (this.seen < 0.7 || tac?.move === false || stance === 'regroup');
    if (!this.cover && this._los && dist < FIGHT && this.coverAgain <= 0 && !ctl.move &&
        (tactical || (this.hitT < 0.5 && this.hp < hurtCover) || this.ammo.mag <= COVER.lowMag || (this.hp < TACTICS.heal - 20 && this.bag.bandages > 0))) { // (badly hurt with a bandage: out of sight to put it on)
      this.coverAgain = COVER.again; // (found or not: it doesn't look again straight away)
      const eye = _e.copy(player.pos);
      eye.y += player.prone ? 0.4 : player.crouched ? 1.05 : 1.55;
      const c = this._findCover(eye);
      if (c) {
        this.cover = c; this.coverT = rand(...COVER.wait) * (tactical && this.hp > hurtCover ? 0.35 : 1); this.coverRun = 0; this.inCover = false; this.path = null;
        // (where it could see them from: it leans back out there to shoot, from tall cover not far off)
        c.from = Math.hypot(c.x - p.x, c.z - p.z) < 9 ? { x: p.x, z: p.z } : null;
        c.cycles = COVER.cycles;
      }
    }
    if (this.cover && this._takeCover(dt, player, tgt)) return;

    if (this._los && dist < FIGHT && !ctl.move) {
      // Fight: face the enemy, aim, short bursts with pauses; a little side to side; it keeps the range its
      // part calls for (assault and flank close in, support hangs back; regrouping, everyone hangs back).
      const band = TACTICS.band[stance === 'regroup' ? 'support' : role];
      this._crouch(role === 'support' && stance !== 'push' && dist > band[0] + 4); // (hanging back: crouched, a smaller target, steadier)
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.8, 2); this.strafe = Math.random() < 0.35 ? 0 : Math.sign(Math.random() - 0.5) * rand(0.35, 0.6) * (role === 'assault' && stance === 'push' ? 1.3 : 1); }
      inp.moveX = ctl.crouched ? 0 : this.strafe;
      inp.moveY = dist > band[1] ? 0.45 : dist < band[0] ? -0.45 : 0;
      this._shoot(dt, tgt);
      return;
    }
    // Hunt: to where it thinks the enemy is (or turn to a shot that hit it), as its part has it.
    this.c.aimDir = null;
    this._crouch(false);
    this.goal.copy(this._los ? player.pos : this.lastSeen);
    if (tac && !this._los) {
      if (stance === 'regroup' && Math.hypot(tac.rally.x - p.x, tac.rally.z - p.z) > 5) this.goal.set(tac.rally.x, p.y, tac.rally.z); // (back together)
      else if (stance === 'regroup' || (tac.move === false && !this.following && Math.hypot(tac.rally.x - p.x, tac.rally.z - p.z) < 16)) {
        // Waiting (regrouping), or holding while another moves up: in cover if there's some near (out of sight
        // of where the enemy was), crouched, watching that way.
        if (!this.cover && this.coverAgain <= 0 && !ctl.move && this.lostT > 0.5) {
          this.coverAgain = COVER.again;
          const eye = _e.copy(this.lastSeen); eye.y += 1.55;
          const c = this._findCover(eye);
          if (c && Math.hypot(c.x - p.x, c.z - p.z) < 7) { this.cover = c; this.coverT = rand(3, 5); this.coverRun = 0; this.inCover = false; this.path = null; c.from = null; c.cycles = 0; return; }
        }
        this.yaw = Math.atan2(this.lastSeen.x - p.x, this.lastSeen.z - p.z); this._crouch(true); inp.aim = true; return;
      }
      else if (role === 'flank' && Math.hypot(this.goal.x - p.x, this.goal.z - p.z) > TACTICS.flank.until) {
        const f = flankPoint(this.goal, tac.rally, tac.flank);
        if (!this.o.free || this.o.free(f.x, f.z)) this.goal.set(f.x, this.goal.y, f.z); // (round the side)
      }
    }
    // Low on grenades or bandages with nobody about: a box near it for more.
    if (!this._los && this.lostT > 4 && this.supplyT <= 0 && (this.bag.grenades === 0 || this.bag.bandages === 0)) {
      this.supplyT = 6;
      const b = this._nearBox(BAG.resupply, (st) => (this.bag.grenades === 0 && st.grenades > 0) || (this.bag.bandages === 0 && st.bandages > 0));
      if (b) { this.loot = { box: b, x: b.pos.x, y: b.pos.y, z: b.pos.z, model: null }; return; }
    }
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
    if (gd < 2) { this.yaw = Math.atan2(this.lastSeen.x - p.x, this.lastSeen.z - p.z); return; } // there, and they're not: look round
    this._goTo(dt, this.goal.x, this.goal.y, this.goal.z, gd);
    if (stance === 'push' && gd > 18 && role !== 'support') inp.sprint = true; // (ahead: it hurries)
    // (near where the enemy was, not pushing: it walks, quieter and steadier, ready for them)
    else if (!this.following && this.lostT > 1.5 && Math.hypot(this.lastSeen.x - p.x, this.lastSeen.z - p.z) < 16 && stance !== 'push') inp.walk = true;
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
      // Against a wall or something low between it and you there: taken as the player takes cover (the controller's
      // cover, with its clips: the walk up and turn, the back to it, popping up over low cover to shoot).
      if (!ctl.cover && !ctl.busy && ctl.grounded) ctl.takeCover(Math.atan2(player.pos.x - p.x, player.pos.z - p.z));
    }
    const wall = !!ctl.cover; // (in the controller's cover: it crouches and stands, and faces, by itself)
    // There: crouched, turned your way, reloading if the drum isn't full.
    if (this.coverT > 0) {
      this.coverT -= dt;
      this.c.aimDir = null;
      this.yaw = Math.atan2(player.pos.x - p.x, player.pos.z - p.z);
      if (!wall) this._crouch(true);
      if (this.ammo.mag < MAG && !ctl.reloading) inp.reload = true;
      if (this.coverT <= 0) {
        if (c.low) this.peekT = rand(...COVER.peek);
        else if (c.from && c.cycles > 0 && player.alive) { c.out = 0; c.shootT = rand(...COVER.out); this.peekT = 1e9; } // (lean back out)
        else { this.cover = null; return false; } // (out again: the fight or the hunt goes on)
      }
      return true;
    }
    // Leaning out of tall cover: back towards where it could see them, a few bursts, back in.
    if (c.out !== undefined) {
      c.out += dt;
      const back = () => { c.cycles--; c.out = undefined; this.inCover = false; this.coverRun = 0; this.coverT = rand(...COVER.between); this.peekT = 0; return true; };
      if (this.hitT < 0.25 && this.hp < COVER.hurt) return back(); // (hit hard out there: straight back in)
      if (ctl.cover) ctl.leaveCover(); // (out round it: on its feet, not against the wall)
      this._crouch(false);
      if (this._los) {
        c.shootT -= dt;
        this._shoot(dt, tgt);
        if (c.shootT <= 0 || this.ammo.mag <= 3) return back();
        return true;
      }
      if (c.out > COVER.outMax) { this.cover = null; return false; } // (can't see them from there any more: on with the hunt)
      this.c.aimDir = null;
      this._runTo(dt, c.from.x, c.from.z, 0.55);
      inp.aim = true;
      return true;
    }
    // Behind something low: up over it to shoot, ducking for a moment when hit.
    this.peekT -= dt;
    if (this.peekT <= 0 || ctl.reloading) { this.cover = null; return false; }
    if (this.duckT > 0) { this.duckT -= dt; if (!wall) this._crouch(true); return true; }
    if (!wall) this._crouch(false);
    if (this._los) this._shoot(dt, tgt);
    else { this.yaw = Math.atan2(player.pos.x - p.x, player.pos.z - p.z); if (wall) inp.aim = true; } // (in cover: up over it, looking)
    return true;
  }
}
