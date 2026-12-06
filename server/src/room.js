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
//  - Not yet checked here: walls between shooter and target (the shooter's game stops the shot at the
//    first wall and says how far it went; the server has no map yet). See docs/OVERHAUL.md section 11.
import { MAX_PLAYERS, MAX_HP, HEAD_MULT, HEAL, GUN, POSTURE, MOVE, SPAWNS, RESPAWN_MS, MAX_REWIND_MS, INTERP_MS, bodyHit, isVec } from '../../src/net/protocol.js';
import { blastDamage } from '../../src/player/vitals.js';

const HISTORY_MS = 1000; // positions kept for looking back
const GRENADES = 4; // a life
const CLIPS = /^[a-z_]{1,40}$/; // clip names (shown to others; nothing else is done with them)
const r2 = (v) => Math.round(v * 100) / 100;

export class Room {
  constructor({ now = () => Date.now(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.players = new Map(); // id -> player
    this.nextId = 1;
  }

  // A new player: { player, welcome } or null if the room is full.
  join(name = '') {
    if (this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.num));
    let num = 1;
    while (used.has(num)) num++;
    const id = this.nextId++;
    const clean = String(name).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
    const [x, z] = this.spawnPoint();
    const p = {
      id, num, name: clean || `Player ${num}`,
      pos: [x, 0, z], f: 0, pi: 0, c: 'idle', u: null, k: POSTURE.stand, a: 0, g: 'tommy',
      hp: MAX_HP, alive: true, diedAt: 0, rtt: 100,
      last: this.now(), // when its position was last accepted
      placed: false, // its first position after a spawn is taken as it is (the ground's height is the client's)
      history: [], shots: [], grenades: GRENADES, bandages: HEAL.count, healedAt: -1e9,
    };
    this.players.set(id, p);
    return { player: p, welcome: { t: 'welcome', id, name: p.name, spawn: [x, z], players: [...this.players.values()].map((q) => [q.id, q.name]) } };
  }

  leave(id) { this.players.delete(id); }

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
      case 'boom': this._boom(p, msg, out); break;
      case 'self': this._self(p, msg, out); break;
      case 'heal': this._heal(p, out); break;
      case 'respawn': this._respawn(p, out); break;
      case 'ping': out.reply.push({ t: 'pong', c: msg.c }); break;
      default: break;
    }
    return out;
  }

  _state(p, m, out) {
    if (!isVec(m.p)) return;
    const now = this.now();
    if (p.alive) {
      if (p.placed) {
        const dt = Math.max(0.001, (now - p.last) / 1000);
        const flat = Math.hypot(m.p[0] - p.pos[0], m.p[2] - p.pos[2]);
        if (flat > MOVE.speed * Math.min(dt, 1) + MOVE.slack || Math.abs(m.p[1] - p.pos[1]) > 40 * Math.min(dt, 1) + MOVE.slack) {
          out.reply.push({ t: 'fix', p: p.pos.map(r2) });
          return;
        }
      } else {
        // The first position after a spawn: near the spawn point (any height: the client puts it on the ground).
        if (Math.hypot(m.p[0] - p.pos[0], m.p[2] - p.pos[2]) > 3) { out.reply.push({ t: 'fix', p: p.pos.map(r2) }); return; }
        p.placed = true;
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
    if (Number.isFinite(m.rtt)) p.rtt = Math.max(0, Math.min(1000, m.rtt));
    p.history.push({ t: now, pos: p.pos.slice(), k: p.k });
    while (p.history.length && p.history[0].t < now - HISTORY_MS) p.history.shift();
  }

  // Where q was at time t (from its history, eased between the two nearest), or now.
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
    if (p.shots.length >= Math.ceil(1 / gun.interval * 1.15) + 1) return;
    p.shots.push(now);
    const wall = Number.isFinite(m.wall) ? Math.max(0, Math.min(300, m.wall)) : 300;
    out.all.push({ t: 'shot', id: p.id, from: m.from.map(r2), dir: dir.map((v) => Math.round(v * 1e4) / 1e4), end: r2(wall), gun: m.g ?? m.gun });
    if (m.hit === null || m.hit === undefined) return;
    const q = this.players.get(m.hit);
    if (!q || !q.alive || q === p) return;
    // Where the target was on the shooter's screen: its ping and the delay others are shown behind.
    const back = Math.min(MAX_REWIND_MS, p.rtt / 2 + INTERP_MS);
    const at = this.posAt(q, now - back);
    const hit = bodyHit(at.pos, at.k, m.from, dir, wall + 0.5, 0.2) || bodyHit(q.pos, q.k, m.from, dir, wall + 0.5, 0.2);
    if (!hit) return;
    const head = !!m.head && hit.head !== false && at.k !== POSTURE.prone;
    this._damage(q, gun.damage * (head ? HEAD_MULT : 1), p, { head, from: m.from }, out);
  }

  _boom(p, m, out) {
    if (!isVec(m.at) || p.grenades <= 0) return;
    if (Math.hypot(m.at[0] - p.pos[0], m.at[2] - p.pos[2]) > 45) return; // (further than a throw goes)
    p.grenades--;
    out.all.push({ t: 'boom', id: p.id, at: m.at.map(r2) });
    for (const q of this.players.values()) {
      if (!q.alive) continue;
      const chest = [q.pos[0], q.pos[1] + (q.k === POSTURE.prone ? 0.3 : q.k === POSTURE.crouch ? 0.7 : 1.1), q.pos[2]];
      const d = blastDamage(Math.hypot(chest[0] - m.at[0], chest[1] - m.at[1], chest[2] - m.at[2]));
      if (d > 0) this._damage(q, d, p, { from: m.at, why: 'grenade' }, out);
    }
  }

  _self(p, m, out) {
    if (!p.alive || !Number.isFinite(m.dmg) || m.dmg <= 0) return;
    this._damage(p, Math.min(m.dmg, MAX_HP * 10), null, { why: m.why === 'fall' ? 'fall' : 'self' }, out);
  }

  _damage(q, dmg, by, { head = false, from = null, why = 'bullet' }, out) {
    q.hp = Math.max(0, q.hp - dmg);
    const hit = { t: 'hit', target: q.id, by: by?.id ?? null, dmg: Math.round(dmg * 10) / 10, hp: Math.round(q.hp * 10) / 10, head, from: from?.map(r2) ?? null, why };
    // (To everyone: the target, the shooter for its hit marker, and the rest for the kill feed. The sender of
    // the message that caused it is the shooter or, hurting itself, the target: it gets it as a reply.)
    out.all.push(hit); out.reply.push(hit);
    if (q.hp <= 0) {
      q.alive = false;
      q.diedAt = this.now();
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
    Object.assign(p, { pos: [x, 0, z], hp: MAX_HP, alive: true, placed: false, history: [], shots: [], grenades: GRENADES, bandages: HEAL.count, healedAt: -1e9, last: this.now() });
    const msg = { t: 'spawn', id: p.id, spawn: [x, z] };
    out.reply.push(msg);
    out.all.push(msg);
  }

  // Everyone's state, for the snapshot sent to all.
  snapshot() {
    const pl = [];
    for (const p of this.players.values()) pl.push([p.id, r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2]), r2(p.f), r2(p.pi), p.c, p.u, p.k, p.a, p.g, Math.round(p.hp), p.alive ? 1 : 0]);
    return { t: 'snap', ts: this.now(), pl };
  }
}
