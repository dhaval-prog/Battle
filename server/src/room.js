// One match: who is in it, where they are, their health, and the rules the server keeps. Plain JavaScript
// (no Cloudflare APIs), so it is tested on its own (server/test/room.test.mjs); index.js connects it to
// the WebSockets of a Durable Object.
//
// What the server decides, and what it takes from the players:
//  - Movement: each player's game moves them (so it answers at once on their phone); the server accepts a
//    new position only if it could have been reached from the last one (MOVE: speed, plus slack for a jump
//    or fall), and otherwise puts the player back ('fix').
//  - Health: only the server changes it. A shot that a player says hit someone is checked: the shooter is
//    alive and near where it fired from, the gun can fire that fast, and the line of the shot really meets
//    the target's body where the target was when the shooter saw it (looked back up to MAX_REWIND_MS: the
//    shooter's ping plus the INTERP_MS the shooter sees others behind). The damage is the server's (GUN).
//  - Grenades: the thrower says where it went off (near enough to where they are, at most 4 a life); the
//    damage to everyone round it is the server's (blastDamage).
//  - The map (map.js, the game's own collision; optional, so the rules can be tested without it): a shot
//    stops at the first wall, as in the game, and can't start on the far side of a wall from its shooter;
//    a move may not pass through a wall too high to climb, or leave the ground for longer, or higher, than
//    a jump, a climb or a fall can (climbs aside); a move that does is put back ('fix'). Without a map the
//    shooter's own game says how far the shot went (`wall`). See docs/OVERHAUL.md sections 11 and 12.
import { findHole, BLAST } from '../../src/world/blastHole.js';
import { MAX_PLAYERS, BODIES, MODES, MIN_START, DROP_MS, MAX_HP, HEAD_MULT, HEAL, GUN, TOAST, TOAST_FLY, toastFire, toastSlap, toastAt, cleanToast, cleanLean, toastDamage, POSTURE, MOVE, SPAWNS, RESPAWN_MS, MAX_REWIND_MS, INTERP_MS, bodyHit, isVec, cleanLook } from '../../src/net/protocol.js';
import { blastDamage, blastCover } from '../../src/player/vitals.js';
import { MELEE, isBehind, meleeDamage } from '../../src/player/melee.js';
import { FOREST_RULES, shotDamage } from '../../src/world/forestRules.js';
const HELMET = /^helmet[268]$/, ARMOR = /^armor[2-6]$/; // (world/gearDrops.js GEAR)

const VT_SLACK_MS = 80; // how much further back than its ping says a client's view may claim to be
const HISTORY_MS = 1000; // positions kept for looking back
const GRENADES = 4; // a life
const PROPS_MAX = 40, PROPS_IDS = 4096; // a 'props' message's most entries; the most loose things a room keeps
const r3 = (v) => Math.round(v * 1000) / 1000;
const CLIPS = /^[a-z_]{1,40}$/; // clip names (shown to others; nothing else is done with them)
const r2 = (v) => Math.round(v * 100) / 100;
// With the map:
const CHEST = [0.95, 0.95, 0.6]; // (by POSTURE) the height above the feet a move is checked for walls at: the
// game's body spheres (world/solids.js BODY), lying down above a step's height
const EYE = [1.45, 1.0, 0.45]; // (by POSTURE) where a shooter's gun can't be through a wall from
const SLACK = 0.3; // m a hit may be past where the server's map stops the shot (the file's rounding)
// m off the ground a player may rise: a jump goes up 1.6 m (JUMP_SPEED 7.6 m/s, gravity 18: player/controller.js),
// and a ledge caught out of a jump (HANG) is climbed with the body carried up to its top, at most about 3.8 m
const RISE = 4.0;
const AIR_MAX = 4; // s off the ground at most (a fall from the highest tower takes 2)
const OVER = 2.0; // m above the feet: a wall that stops a body there too is too high to climb (the game
// climbs ledges up to 1.75 m, and its climbs carry the body over their top edge)
const ON_FLOOR = 0.3; // m above the floor under the feet that still counts as standing on it

export class Room {
  constructor({ now = () => Date.now(), random = Math.random, map = null, forest = null } = {}) {
    this.now = now;
    this.random = random;
    this.map = map; // map.js MapCollision, or null
    this.forest = forest; // forest.js Forest (its trees, stumps, log and rocks: they break), or null
    this.woods = { camp: 0, traps: new Map(), open: new Set() }; // the forest's life (world/forestLife.js): its campfire lit, the traps set (id -> trap), the chests opened
    this.tunnel = { fan: 0, brk: 0, wheel: -Infinity, tags: new Map() }; // the sofa tunnel: its drain fan, its lights out, the last early surge (ms), the tags on its walls (player id -> tag)
    this.props = new Map(); // the kit buildings' loose things where someone's game left them at rest (id -> [id, x, y, z, qx, qy, qz, qw, s])
    this.holes = []; // where grenades went off since the match started (the holes they blew in the furniture)
    this.players = new Map(); // id -> player
    this.nextId = 1;
  }

  // A new player: { player, welcome } or null if the room is full.
  join(name = '', body = '', mode = '', look = '') {
    if (this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.num));
    let num = 1;
    while (used.has(num)) num++;
    const id = this.nextId++;
    const clean = String(name).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
    const [x, z] = this.spawnPoint();
    const p = {
      id, num, name: clean || `Player ${num}`, body: BODIES.includes(body) ? body : BODIES[0], look: cleanLook(look), kills: 0,
      pos: [x, 0, z], f: 0, pi: 0, c: 'idle', u: null, k: POSTURE.stand, a: 0, g: 'tommy', hm: null, ar: null,
      hp: MAX_HP, alive: true, diedAt: 0, rtt: 100,
      last: this.now(), // when its position was last accepted
      placed: false, // its first position after a spawn is taken as it is (the ground's height is the client's)
      history: [], shots: [], grenades: GRENADES, bandages: HEAL.count, healedAt: -1e9,
      air: 0, groundY: 0, lastGround: [x, 0, z], // (with the map: time off the ground, the floor last stood on)
      drop: 0, sky: 0, landing: false, skyMin: null, // (until when it may come in by plane; 1 in the plane, 2 falling from it)
    };
    this.players.set(id, p);
    // The room's type and owner are its first player's (the owner's Ready starts the match); joining a match that's
    // on, you come in by plane.
    if (!this.mode) this.mode = MODES[mode] ? mode : 'time';
    if (this.owner == null) this.owner = id;
    if (this.match) p.drop = this.now() + DROP_MS;
    return { player: p, welcome: { t: 'welcome', id, name: p.name, spawn: [x, z], owner: this.owner, match: this.matchInfo(), players: [...this.players.values()].map((q) => [q.id, q.name, q.body, q.kills, q.look]), holes: this.holes, trees: this.forest?.state() ?? [], props: [...this.props.values()], tunnel: this.tunnelState(), woods: this.woodsState() } };
  }

  // The match as the players are told it: { mode, in, left } (ms from now) and its start and end on the server's
  // clock (the snapshots' ts), or null.
  matchInfo() {
    const m = this.match, now = this.now();
    return !m ? null : { mode: m.mode, in: Math.max(0, m.start - now), left: Math.max(0, m.end - now), start: m.start, end: m.end };
  }

  // Everyone, most kills first: [[id, name, kills], ...].
  board() {
    return [...this.players.values()].sort((a, b) => b.kills - a.kills).map((q) => [q.id, q.name, q.kills]);
  }

  _over(why) {
    this.match = null;
    return { t: 'over', why, board: this.board() };
  }

  // Ready, from the room's owner: the match starts (kills from 0), everyone in by plane.
  _start(p, out) {
    if (p.id !== this.owner || this.match || this.players.size < MIN_START) return;
    const now = this.now();
    this.match = { mode: this.mode, start: now, end: now + MODES[this.mode].ms };
    for (const q of this.players.values()) { q.kills = 0; q.drop = now + DROP_MS; }
    this.map?.solids?.uncarve(); this.holes = []; this.props.clear(); this.tunnelReset(); this.woodsReset(); // (the furniture whole again)
    this.forest?.reset(); // (and the forest)
    const go = { t: 'go', match: this.matchInfo() };
    out.all.push(go); out.reply.push(go);
  }

  // A player gone: the messages for those left (a new owner; 'over' if one player is left in a match).
  leave(id) {
    this.players.delete(id);
    if (!this.players.size) { this.match = null; this.mode = null; this.owner = null; this.forest?.reset(); this.props.clear(); this.tunnelReset(); this.woodsReset(); return []; } // (the forest grows back)
    const out = [];
    if (id === this.owner) { this.owner = this.players.keys().next().value; out.push({ t: 'owner', id: this.owner }); }
    if (this.match && this.players.size === 1) out.push(this._over('alone'));
    return out;
  }

  // Each server tick: the 'over' message when the match's time is up, else null.
  checkMatch() {
    return this.match && this.now() >= this.match.end ? this._over('time') : null;
  }

  // A spawn point away from the other players (the furthest of a few tried).
  spawnPoint() {
    let best = SPAWNS[0], bd = -1;
    for (let k = 0; k < 4; k++) {
      const s = SPAWNS[Math.floor(this.random() * SPAWNS.length)];
      let d = Infinity;
      for (const p of this.players.values()) if (p.alive) d = Math.min(d, Math.hypot(p.pos[0] - s[0], p.pos[2] - s[1]));
      if (d > bd) { bd = d; best = s; }
    }
    return best;
  }

  // A message from player id. Returns { reply: [messages to it], all: [messages to everyone else] }.
  receive(id, msg) {
    const p = this.players.get(id), out = { reply: [], all: [] };
    if (!p || !msg || typeof msg !== 'object') return out;
    switch (msg.t) {
      case 'st': this._state(p, msg, out); break;
      case 'shot': this._shot(p, msg, out); break;
      case 'toastHit': this._toastHit(p, msg, out); break;
      case 'toastWall': this._toastWall(p, msg, out); break;
      case 'toastSlap': if (p.toast) toastSlap(p.toast, this.now() / 1000, 0.3); break; // (a slap on its side: a jam clears sooner)
      case 'boom': this._boom(p, msg, out); break;
      case 'melee': this._melee(p, msg, out); break;
      case 'smoke': this._smoke(p, msg, out); break;
      case 'props': this._props(p, msg, out); break;
      case 'tun': this._tun(p, msg, out); break;
      case 'fl': this._fl(p, msg, out); break;
      case 'self': this._self(p, msg, out); break;
      case 'heal': this._heal(p, out); break;
      case 'respawn': this._respawn(p, out); break;
      case 'ping': out.reply.push({ t: 'pong', c: msg.c }); break;
      case 'start': this._start(p, out); break;
      default: break;
    }
    return out;
  }

  _state(p, m, out) {
    if (!isVec(m.p)) return;
    const now = this.now();
    // Coming in by plane: in the plane (sky 1) only within the drop's time; falling from it (sky 2) until down, however
    // long that takes on a slow device, but only ever down (no higher than the lowest it's been, give or take).
    const inPlane = m.sky === 1 && p.drop > now;
    const falling = m.sky === 2 && (p.drop > now || p.landing) && (p.skyMin === null || m.p[1] <= p.skyMin + 0.5);
    if (p.alive && (inPlane || falling)) {
      // Anywhere in the air, as fast as the plane and the fall go; walls aren't checked.
      if (p.placed && Math.hypot(m.p[0] - p.pos[0], m.p[2] - p.pos[2]) > 30 * Math.max(0.05, Math.min((now - p.last) / 1000, 1)) + 3) {
        out.reply.push({ t: 'fix', p: p.pos.map(r2) }); return;
      }
      p.skyMin = inPlane ? null : Math.min(p.skyMin ?? Infinity, Number(m.p[1]));
      p.sky = m.sky; p.placed = true; p.landing = true;
      p.pos = m.p.map(Number); p.last = now;
    } else if (p.alive && p.landing && m.sky) {
      out.reply.push({ t: 'fix', p: p.pos.map(r2) }); // (in the air from the drop, but not as it allows: back)
      return;
    } else if (p.alive) {
      p.sky = 0;
      if (p.landing) { p.landing = false; p.skyMin = null; p.placed = false; p.pos = m.p.map(Number); } // (down: the next checks start here)
      if (p.placed) {
        const dt = Math.max(0.001, (now - p.last) / 1000);
        const flat = Math.hypot(m.p[0] - p.pos[0], m.p[2] - p.pos[2]);
        if (flat > MOVE.speed * Math.min(dt, 1) + MOVE.slack || Math.abs(m.p[1] - p.pos[1]) > 40 * Math.min(dt, 1) + MOVE.slack) {
          out.reply.push({ t: 'fix', p: p.pos.map(r2) });
          return;
        }
        const back = this.map && this._mapMove(p, m, dt);
        if (back) { out.reply.push({ t: 'fix', p: back.map(r2) }); return; }
      } else {
        // The first position after a spawn: near the spawn point (any height: the client puts it on the ground).
        if (Math.hypot(m.p[0] - p.pos[0], m.p[2] - p.pos[2]) > 3) { out.reply.push({ t: 'fix', p: p.pos.map(r2) }); return; }
        p.placed = true;
        p.air = 0; p.groundY = this.map ? this.map.ground(m.p[0], m.p[2], m.p[1]) : 0; p.lastGround = m.p.map(Number);
      }
      p.pos = m.p.map(Number);
      p.last = now;
    }
    if (Number.isFinite(m.f)) p.f = m.f;
    if (Number.isFinite(m.pi)) p.pi = Math.max(-1.6, Math.min(1.6, m.pi));
    if (typeof m.c === 'string' && CLIPS.test(m.c)) p.c = m.c;
    p.u = typeof m.u === 'string' && CLIPS.test(m.u) ? m.u : null;
    if (m.k === POSTURE.stand || m.k === POSTURE.crouch || m.k === POSTURE.prone) p.k = m.k;
    p.a = m.a ? 1 : 0;
    p.g = m.g in GUN ? m.g : null;
    // What they wear (the client fits it to its body): a helmet and an armour vest, each one of the set or none.
    p.hm = typeof m.hm === 'string' && HELMET.test(m.hm) ? m.hm : null;
    p.ar = typeof m.ar === 'string' && ARMOR.test(m.ar) ? m.ar : null;
    // The scope on the gun in their hands (a loot box's 2x, 4x or 8x; 0 none): shown on it to the others.
    p.o = m.o === 2 || m.o === 4 || m.o === 8 ? m.o : 0;
    p.ts = p.g === 'toaster' ? cleanToast(m.ts) : null; // (the Toastanator working: others see it)
    p.pk = cleanLean(m.pk); // (leaning round a corner: others see it)
    if (Number.isFinite(m.rtt)) p.rtt = Math.max(0, Math.min(1000, m.rtt));
    p.history.push({ t: now, pos: p.pos.slice(), k: p.k });
    while (p.history.length && p.history[0].t < now - HISTORY_MS) p.history.shift();
  }

  // A move from p.pos to m.p checked against the map: where to put the player back to, or null if it's fine.
  _mapMove(p, m, dt) {
    const M = this.map, np = m.p.map(Number);
    if (np[1] < -2) return p.lastGround; // (under the field)
    // On or by a climb (an ascender), climbers go up walls, over edges and through the hatches in floors: only the speed
    // counts there.
    // (A climb counts as standing where you are on it: what a climber does next is measured from there.)
    if (M.nearPath(p.pos) || M.nearPath(np)) { p.air = 0; p.groundY = np[1]; p.lastGround = np; return null; }
    // Through a wall: one that stops the body (at its height), and a climb couldn't have gone over.
    const k = m.k === POSTURE.prone || m.k === POSTURE.crouch ? m.k : POSTURE.stand, h = CHEST[k];
    const line = (y) => M.clear([p.pos[0], p.pos[1] + y, p.pos[2]], [np[0], np[1] + y, np[2]], 'body');
    if (!line(h) && !line(OVER)) return p.pos;
    const g = M.ground(np[0], np[2], np[1]);
    if (np[1] <= g + ON_FLOOR) {
      p.air = 0; p.groundY = g; p.lastGround = np;
    } else {
      // Off the ground: no higher than a jump or a climb takes you, and not for long.
      p.air += Math.min(dt, 1);
      if (np[1] - p.groundY > RISE || p.air > AIR_MAX) { p.air = 0; return p.lastGround; }
    }
    return null;
  }

  // Where q was at time t (from its history, eased between the two nearest), or now.
  // How far back to look for a shot or a strike: the server time the shooter's screen showed when it fired (vt, sent
  // by the client: its clock offset to the server's minus the INTERP_MS it shows others behind), when that is
  // believable: in the past, no further than MAX_REWIND_MS, and not much further than its ping says it can be (a
  // client claiming an old view to land shots from behind cover). Otherwise the estimate from its ping.
  _rewind(p, vt, now) {
    const guess = Math.min(MAX_REWIND_MS, p.rtt / 2 + INTERP_MS);
    if (typeof vt !== 'number' || !Number.isFinite(vt)) return guess;
    const back = now - vt;
    if (back < 0 || back > MAX_REWIND_MS || back > guess + VT_SLACK_MS) return guess;
    return back;
  }

  posAt(q, t) {
    const h = q.history;
    if (!h.length || t >= h[h.length - 1].t) return { pos: q.pos, k: q.k };
    if (t <= h[0].t) return { pos: h[0].pos, k: h[0].k };
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= t) {
        const u = (t - a.t) / Math.max(1, b.t - a.t);
        return { pos: a.pos.map((v, j) => v + (b.pos[j] - v) * u), k: u < 0.5 ? a.k : b.k };
      }
    }
    return { pos: q.pos, k: q.k };
  }

  _shot(p, m, out) {
    const gun = GUN[m.g ?? m.gun];
    if (!p.alive || !gun || !isVec(m.from) || !isVec(m.dir)) return;
    const len = Math.hypot(...m.dir);
    if (len < 0.5 || len > 1.5) return;
    const dir = m.dir.map((v) => v / len);
    // Fired from near where it is (the muzzle: within reach of its body).
    if (Math.hypot(m.from[0] - p.pos[0], m.from[2] - p.pos[2]) > 2.5 || Math.abs(m.from[1] - p.pos[1] - 1) > 2) return;
    // No faster than the gun fires (over the last second, with a little slack for jitter).
    const now = this.now();
    p.shots = p.shots.filter((t) => t > now - 1000);
    const per = gun.pellets ?? 1; // (a gun with pellets: each a message; none now)
    if (p.shots.length >= Math.ceil(per / gun.interval * 1.15) + per) return;
    p.shots.push(now);
    // The Toastanator: the server keeps its heat too (net/protocol.js TOAST): jammed, nothing is fired; the slice's
    // stage (cold, hot, burnt) sets its damage. (The jam a little shorter here: shots still on their way.)
    let toast = -1;
    if ((m.g ?? m.gun) === 'toaster') { toast = toastFire(p.toast ??= {}, now / 1000, TOAST.jam - 0.35); if (toast < 0) return; }
    // How far it goes: with the map, to the first wall or the ground (nowhere, if the gun is through a wall
    // from its shooter); without, as far as the shooter's game says.
    let wall, reach, stopId = -1;
    if (this.map) {
      const eye = [p.pos[0], p.pos[1] + EYE[p.k], p.pos[2]];
      if (!this.map.clear(eye, m.from, 'wall')) { wall = 0; reach = -1; }
      else { const r = this.map.shotRange(m.from, dir); wall = Math.min(300, r.t); reach = r.graze ? 300 : wall + SLACK; stopId = r.id; }
    } else {
      wall = Number.isFinite(m.wall) ? Math.max(0, Math.min(300, m.wall)) : 300;
      reach = wall + 0.5;
    }
    if (gun.range) { wall = Math.min(wall, gun.range); reach = Math.min(reach, gun.range + SLACK); }
    const sent = { t: 'shot', id: p.id, from: m.from.map(r2), dir: dir.map((v) => Math.round(v * 1e4) / 1e4), end: r2(wall), gun: m.g ?? m.gun };
    if (toast >= 0) sent.h = toast; // (which slice it was: everyone sees that toast)
    out.all.push(sent);
    if (reach < 0 || !(gun.damage > 0)) return;
    // The Toastanator's slice really flies: kept (n: the shooter's number for it) until its shooter's game says it
    // reached someone (_toastHit), or it's too old to.
    if (toast >= 0) {
      const list = (p.slices ??= []).filter((s) => now - s.at < TOAST_FLY.life * 1000);
      if (Number.isInteger(m.n)) list.push({ n: m.n, from: m.from.slice(), dir, at: now, stage: toast, reach });
      p.slices = list.slice(-40);
      return;
    }
    // Into a tree, a stump, the log or a rock (the shooter's game says which; the server's map must stop it there too).
    if ((m.hit === null || m.hit === undefined) && Number.isInteger(m.tree) && this.forest && wall < 300) {
      const end = m.from.map((v, j) => v + dir[j] * wall);
      if (this.forest.shotOn(m.tree, stopId, end)) { const it = this.forest.items[m.tree]; this._trees(this.forest.damage(m.tree, shotDamage(it, gun.damage)), m.from, end, false, out, p); }
    }
    if (m.hit === null || m.hit === undefined) return;
    const q = this.players.get(m.hit);
    if (!q || !q.alive || q === p || q.sky === 1) return; // (nobody can be shot in the plane)
    // Where the target was on the shooter's screen: the server time the shooter's view showed (vt), else its ping
    // and the delay others are shown behind.
    const at = this.posAt(q, now - this._rewind(p, m.vt, now));
    const hit = bodyHit(at.pos, at.k, m.from, dir, reach, 0.2) || bodyHit(q.pos, q.k, m.from, dir, reach, 0.2);
    if (!hit) return;
    const head = !!m.head && hit.head !== false && at.k !== POSTURE.prone;
    const dmg = toast >= 0 ? toastDamage(toast) * (head ? HEAD_MULT : 1) + (toast === 2 ? TOAST.burn : 0) : gun.damage * (head ? HEAD_MULT : 1);
    this._damage(q, dmg, p, { head, from: m.from }, out);
  }

  // A Toastanator slice reached someone (its shooter's game says so: n, hit, head, vt as for a shot). It counts if
  // that slice was fired and not yet used, if it has flown about as long as it takes to get that far (TOAST_FLY:
  // early / late s of slack), and if its path, dropping as it does, passes through where the target was on the
  // shooter's screen then.
  _toastHit(p, m, out) {
    const i = (p.slices ?? []).findIndex((s) => s.n === m.n);
    if (i < 0 || !p.alive) return;
    const s = p.slices[i];
    p.slices.splice(i, 1); // (a slice hits once)
    const q = this.players.get(m.hit);
    if (!q || !q.alive || q === p || q.sky === 1) return;
    const now = this.now(), flown = (now - s.at) / 1000;
    if (flown > TOAST_FLY.life) return;
    const at = this.posAt(q, now - this._rewind(p, m.vt, now));
    const hd = Math.hypot(s.dir[0], s.dir[2]);
    if (hd < 0.05) return;
    // How far along its path it meets the target, how long that takes, how far it has dropped by then.
    const along = ((at.pos[0] - s.from[0]) * s.dir[0] + (at.pos[2] - s.from[2]) * s.dir[2]) / (hd * hd);
    if (along < 0 || along > s.reach) return;
    const T = along / TOAST_FLY.speed;
    if (flown < T - TOAST_FLY.early - 0.1 || flown > T + TOAST_FLY.late) return;
    const from = [s.from[0], s.from[1] - 0.5 * TOAST_FLY.drop * T * T, s.from[2]];
    const hit = bodyHit(at.pos, at.k, from, s.dir, s.reach, TOAST_FLY.pad) || bodyHit(q.pos, q.k, from, s.dir, s.reach, TOAST_FLY.pad);
    if (!hit) return;
    const head = !!m.head && hit.head !== false && at.k !== POSTURE.prone;
    this._damage(q, toastDamage(s.stage) * (head ? HEAD_MULT : 1) + (s.stage === 2 ? TOAST.burn : 0), p, { head, from: s.from }, out);
  }

  // A Toastanator slice landed on a tree, a stump, the log, a rock or a piece of the town (its shooter's game says
  // which: n, tree, and where: at). It counts once per slice, if that point is on the piece, on the slice's path
  // (dropping as it does) after about as long as it takes to get there, and the map has nothing else in the way.
  _toastWall(p, m, out) {
    if (!this.forest || !Number.isInteger(m.tree) || !isVec(m.at)) return;
    const i = (p.slices ?? []).findIndex((s) => s.n === m.n);
    if (i < 0) return;
    const s = p.slices[i];
    p.slices.splice(i, 1); // (it's done flying)
    const flown = (this.now() - s.at) / 1000, hd = Math.hypot(s.dir[0], s.dir[2]);
    if (flown > TOAST_FLY.life || hd < 0.05) return;
    const along = ((m.at[0] - s.from[0]) * s.dir[0] + (m.at[2] - s.from[2]) * s.dir[2]) / (hd * hd);
    if (along < 0 || along > s.reach) return;
    const T = along / TOAST_FLY.speed;
    if (flown < T - TOAST_FLY.early - 0.1 || flown > T + TOAST_FLY.late) return;
    const on = toastAt(s.from, s.dir, T);
    if (Math.hypot(on[0] - m.at[0], on[1] - m.at[1], on[2] - m.at[2]) > 1) return;
    if (this.map) { const r = this.map.shotRange(s.from, s.dir); if (r.t < along - 1.5 && !this.forest.shotOn(m.tree, r.id, null)) return; }
    if (!this.forest.shotOn(m.tree, -1, m.at)) return;
    const it = this.forest.items[m.tree];
    this._trees(this.forest.damage(m.tree, shotDamage(it, toastDamage(s.stage))), s.from, m.at, false, out, p);
  }

  // A Red Smoke grenade went off: nobody is hurt, everyone else sees the smoke. (At most one every 2 s each.)
  // What a player's game moved in the kit buildings' rooms (a cup shot off a table, a chair shoved, a picture
  // knocked crooked, a bottle broken), where it came to rest: kept for those who join later and passed on.
  // [id, x, y, z, qx, qy, qz, qw, s] each, s 0 at rest, 1 hanging crooked, 2 fallen, 3 broken; PROPS_MAX a message.
  // The sofa tunnel (world/sofaExtras.js): someone switched its drain fan or its lights, turned the sluice wheel
  // (an early surge for everyone, at most every 60 s), or sprayed a tag (one each, on its walls); passed on to the
  // others, and kept for anyone coming in later.
  _tun(p, m, out) {
    const T = this.tunnel;
    if (m.k === 'fan' || m.k === 'brk') { const v = m.v ? 1 : 0; if (T[m.k] === v) return; T[m.k] = v; out.all.push({ t: 'tun', k: m.k, v, id: p.id }); return; }
    if (m.k === 'wheel') { const now = this.now(); if (now - T.wheel < 60000) return; T.wheel = now; out.all.push({ t: 'tun', k: 'wheel', id: p.id }); return; }
    if (m.k === 'tag') {
      if (!isVec(m.p) || !m.p.every((v) => Math.abs(v) < 2000) || !Number.isInteger(m.f) || m.f < 0 || m.f > 3 || !Number.isInteger(m.c) || m.c < 0 || m.c > 0xffffff) return;
      const tag = { id: p.id, p: m.p.map(r2), f: m.f, c: m.c, s: String(m.s ?? '').replace(/[^\w .!?'-]/g, '').slice(0, 12) || p.name.slice(0, 12) };
      T.tags.set(p.id, tag); out.all.push({ t: 'tun', k: 'tag', ...tag });
    }
  }
  // The forest (world/forestLife.js): its campfire lit or put out, a trap set (six each, forty in all), sprung
  // or taken up, a chest or a hiding place opened; passed on to everyone, and kept for anyone coming in later.
  _fl(p, m, out) {
    const W = this.woods;
    if (m.k === 'camp') { const v = m.v ? 1 : 0; if (W.camp === v) return; W.camp = v; out.all.push({ t: 'fl', k: 'camp', v, id: p.id }); return; }
    if (m.k === 'open') { const o = String(m.o ?? '').replace(/[^\w-]/g, '').slice(0, 16); if (!o || W.open.has(o) || W.open.size > 64) return; W.open.add(o); out.all.push({ t: 'fl', k: 'open', o, id: p.id }); return; }
    if (m.k === 'set') {
      if (!['wire', 'net'].includes(m.kind) || ![m.x, m.z, m.yaw].every((v) => Number.isFinite(v) && Math.abs(v) < 2000) || !Number.isInteger(m.n) || m.n < 0 || m.n > 999) return;
      const mine = [...W.traps.values()].filter((q) => q.by === p.id);
      if (mine.length >= 6 || W.traps.size >= 40) return;
      const trap = { id: `${p.id}-${m.n}`, by: p.id, kind: m.kind, x: r2(m.x), z: r2(m.z), yaw: r2(m.yaw) };
      if (W.traps.has(trap.id)) return;
      W.traps.set(trap.id, trap); out.all.push({ t: 'fl', k: 'set', ...trap }); return;
    }
    if (m.k === 'spring' || m.k === 'take') {
      const id = String(m.id ?? '').slice(0, 40);
      if (W.traps.has(id)) W.traps.delete(id); // (a player's trap)
      else if (/^w\d+$/.test(id) && !W.open.has('t' + id)) W.open.add('t' + id); // (one of the forest's own: w0, w1, ...)
      else return;
      out.all.push({ t: 'fl', k: m.k, id, by: p.id });
    }
  }
  woodsState() { const W = this.woods; return { camp: W.camp, traps: [...W.traps.values()], open: [...W.open] }; }
  woodsReset() { const W = this.woods; W.camp = 0; W.traps.clear(); W.open.clear(); }
  tunnelState() { const T = this.tunnel; return { fan: T.fan, brk: T.brk, tags: [...T.tags.values()] }; }
  tunnelReset() { const T = this.tunnel; T.fan = 0; T.brk = 0; T.tags.clear(); }

  _props(p, m, out) {
    if (!Array.isArray(m.d) || !m.d.length) return;
    const d = [];
    for (const e of m.d.slice(0, PROPS_MAX)) {
      if (!Array.isArray(e) || e.length !== 9 || !e.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      const [id, x, y, z, qx, qy, qz, qw, s] = e;
      if (!Number.isInteger(id) || id < 0 || id >= PROPS_IDS || !Number.isInteger(s) || s < 0 || s > 3) continue;
      if (Math.abs(x) > 2000 || Math.abs(z) > 2000 || y < -50 || y > 200 || [qx, qy, qz, qw].some((q) => Math.abs(q) > 1.01)) continue;
      const v = [id, r2(x), r2(y), r2(z), r3(qx), r3(qy), r3(qz), r3(qw), s];
      if (!this.props.has(id) && this.props.size >= PROPS_IDS) continue;
      this.props.set(id, v); d.push(v);
    }
    if (d.length) out.all.push({ t: 'props', d });
  }

  _smoke(p, m, out) {
    if (!isVec(m.at) || !p.alive) return;
    if (Math.hypot(m.at[0] - p.pos[0], m.at[2] - p.pos[2]) > 45) return; // (further than a throw goes)
    const now = this.now();
    if (now - (p.smokedAt ?? -1e9) < 2000) return;
    p.smokedAt = now;
    out.all.push({ t: 'smoke', id: p.id, at: m.at.map(r2) });
  }

  // A melee strike (player/melee.js MELEE): shown to everyone; a hit counts if the one struck was within reach
  // (where the striker saw them: its ping and the delay others are shown behind, as for a shot), with no wall
  // between the chests, and not sooner after the last strike than one can be made. From behind: a takedown.
  _melee(p, m, out) {
    if (!p.alive || p.sky === 1 || p.sky === 2) return;
    const kind = m.kind === 'butt' ? 'butt' : 'punch', fin = !!m.fin, now = this.now();
    if (now - (p.meleeAt ?? -1e9) < MELEE.cool * 1000 * 0.8) return;
    p.meleeAt = now;
    out.all.push({ t: 'melee', id: p.id, kind, fin: fin ? 1 : 0 });
    if (m.hit === null || m.hit === undefined) return;
    const q = this.players.get(m.hit);
    if (!q || !q.alive || q === p || q.sky === 1 || q.sky === 2) return;
    const at = this.posAt(q, now - this._rewind(p, m.vt, now));
    const near = (pos) => Math.hypot(pos[0] - p.pos[0], pos[2] - p.pos[2]) <= MELEE.reach + MELEE.slack && Math.abs(pos[1] - p.pos[1]) < 1.6;
    if (!near(at.pos) && !near(q.pos)) return;
    if (this.map) {
      const a = [p.pos[0], p.pos[1] + CHEST[p.k ?? 0], p.pos[2]], b = [q.pos[0], q.pos[1] + CHEST[q.k ?? 0], q.pos[2]];
      if (!this.map.clear(a, b, 'shot')) return;
    }
    const behind = isBehind(q.f ?? 0, q.pos[0], q.pos[2], p.pos[0], p.pos[2]);
    this._damage(q, meleeDamage(kind, fin, behind), p, { from: [p.pos[0], p.pos[1] + 1.1, p.pos[2]], why: 'melee', fin: behind ? 2 : fin ? 1 : 0 }, out);
  }

  _boom(p, m, out) {
    if (!isVec(m.at) || p.grenades <= 0) return;
    if (Math.hypot(m.at[0] - p.pos[0], m.at[2] - p.pos[2]) > 45) return; // (further than a throw goes)
    p.grenades--;
    this._blast(p, m.at, out, 'grenade');
  }

  // A blast at `at` (a grenade's): everyone sees it, the furniture breaks, everyone near is hurt.
  _blast(p, at, out, why, B) {
    const m = { at };
    out.all.push({ t: 'boom', id: p.id, at: m.at.map(r2) });
    // The furniture it breaks into: holes you can go into from now on (as each player's game cuts them).
    this.holes.push(m.at.map(r2)); // (for those who join later)
    if (this.map?.solids) { const h = findHole(this.map.solids, m.at.map(r2)); if (h) this.map.solids.carve(h.c, h.r, BLAST.grain, h.bump, h.mat); }
    this.forest?.hole(m.at.map(r2)); // (a hole in a building's wall: world/wallHole.js)
    if (this.forest) { const d = this.forest.blast(m.at, B); if (d.length) this._trees(d, m.at, null, true, out, p); } // (the forest round it, and the town)
    for (const q of this.players.values()) {
      if (!q.alive || q.sky === 1) continue;
      const chest = [q.pos[0], q.pos[1] + (q.k === POSTURE.prone ? 0.3 : q.k === POSTURE.crouch ? 0.7 : 1.1), q.pos[2]];
      let d = blastDamage(Math.hypot(chest[0] - m.at[0], chest[1] - m.at[1], chest[2] - m.at[2]));
      if (d > 0 && this.map) d *= blastCover((a, b) => this.map.clear(a, b, 'shot'), m.at, chest); // (walls and furniture shield)
      if (d <= 0) continue;
      this._damage(q, d, p, { from: m.at, why }, out);
    }
  }

  // The forest hurt: [[i, health now], ...] (or one, or null) from a shot (from, at) or a blast at `from`; to everyone.
  // The fuel stop broken goes up (world/townBreak.js): a blast at it, by whoever broke it.
  _trees(d, from, at, blast, out, p = null) {
    if (!d || !d.length) return;
    const msg = { t: 'tree', d: Array.isArray(d[0]) ? d : [d], from: from.map(r2) };
    if (at) msg.at = at.map(r2);
    if (blast) msg.b = 1;
    out.all.push(msg); out.reply.push(msg);
    for (const [i, hp] of msg.d) {
      const it = this.forest.items[i];
      if (hp <= 0 && it?.kind === 'station' && p) this._blast(p, [it.pos.x, it.pos.y + 1.2, it.pos.z], out, 'grenade', FOREST_RULES.station);
    }
  }

  _self(p, m, out) {
    if (!p.alive || !Number.isFinite(m.dmg) || m.dmg <= 0) return;
    this._damage(p, Math.min(m.dmg, MAX_HP * 10), null, { why: m.why === 'fall' ? 'fall' : 'self' }, out);
  }

  _damage(q, dmg, by, { head = false, from = null, why = 'bullet', fin }, out) {
    if (why === 'melee') dmg = Math.min(dmg, q.hp); // (a takedown: all that's left)
    q.hp = Math.max(0, q.hp - dmg);
    const hit = { t: 'hit', target: q.id, by: by?.id ?? null, dmg: Math.round(dmg * 10) / 10, hp: Math.round(q.hp * 10) / 10, head, from: from?.map(r2) ?? null, why };
    if (fin !== undefined) hit.fin = fin;
    // (To everyone: the target, the shooter for its hit marker, and the rest for the kill feed. The sender of
    // the message that caused it is the shooter or, hurting itself, the target: it gets it as a reply.)
    out.all.push(hit); out.reply.push(hit);
    if (q.hp <= 0) {
      q.alive = false;
      q.diedAt = this.now();
      if (by && by !== q) by.kills++;
      const kill = { t: 'kill', target: q.id, by: by?.id ?? null, head, why };
      out.all.push(kill); out.reply.push(kill);
    }
  }

  _heal(p, out) {
    const now = this.now();
    if (!p.alive || p.bandages <= 0 || now - p.healedAt < HEAL.gap) return;
    p.bandages--; p.healedAt = now;
    p.hp = Math.min(MAX_HP, p.hp + HEAL.hp);
    out.reply.push({ t: 'hp', hp: Math.round(p.hp * 10) / 10 });
  }

  _respawn(p, out) {
    if (p.alive || this.now() - p.diedAt < RESPAWN_MS) return;
    const [x, z] = this.spawnPoint();
    Object.assign(p, { drop: this.now() + DROP_MS, pos: [x, 0, z], hp: MAX_HP, alive: true, placed: false, history: [], shots: [], grenades: GRENADES, bandages: HEAL.count, healedAt: -1e9, last: this.now(), air: 0, lastGround: [x, 0, z] });
    const msg = { t: 'spawn', id: p.id, spawn: [x, z] };
    out.reply.push(msg);
    out.all.push(msg);
  }

  // Everyone's state, for the snapshot sent to all.
  snapshot() {
    const pl = [];
    for (const p of this.players.values()) pl.push([p.id, r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2]), r2(p.f), r2(p.pi), p.c, p.u, p.k, p.a, p.g, Math.round(p.hp), p.alive ? 1 : 0, p.hm ?? null, p.ar ?? null, p.sky, p.o ?? 0, 0, p.ts ?? null, p.pk ?? 0]);
    return { t: 'snap', ts: this.now(), pl };
  }
}
