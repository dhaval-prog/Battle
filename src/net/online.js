// Playing online: the connection to a room on the multiplayer server (server/, Cloudflare Durable Objects).
//  - connects to <server>/room/<CODE> over a WebSocket and keeps the connection (tries again a few times
//    if it drops);
//  - sends your state SEND_HZ times a second, and your shots, grenades, bandages, falls and respawns as they
//    happen (the server decides what they do: see server/src/room.js);
//  - keeps the snapshots of everyone that the server sends, and gives each other player's state as it was
//    INTERP_MS ago, eased between the two snapshots either side (so they move smoothly however the
//    messages arrive);
//  - measures the ping (round trip) every 2 s.
// What the game does with the messages is main.js's (onMessage).
import { SEND_HZ, INTERP_MS } from './protocol.js';

const SNAP_KEEP = 30; // snapshots kept (1.5 s at 20 a second)
const RETRIES = 5;

// A room code: 5 letters and digits that can't be mistaken for each other.
export function newRoomCode(random = Math.random) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[Math.floor(random() * A.length)];
  return s;
}

// The two snapshots either side of time t (server ms) and how far between them (0..1); or the last one.
export function bracket(snaps, t) {
  if (!snaps.length) return null;
  for (let i = snaps.length - 1; i > 0; i--) {
    const a = snaps[i - 1], b = snaps[i];
    if (a.ts <= t && t <= b.ts) return { a, b, u: (t - a.ts) / Math.max(1, b.ts - a.ts) };
  }
  const last = snaps[snaps.length - 1];
  return t > last.ts ? { a: last, b: last, u: 0 } : { a: snaps[0], b: snaps[0], u: 0 };
}

const lerpAngle = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;

// Player id's state at time t from the snapshots: { x, y, z, f, pi, c, u, k, a, g, hp, alive, hm, ar, sky, o (the scope on their gun), rp (their grappling rope: net/grapple.js) } or null.
export function stateAt(snaps, id, t) {
  const br = bracket(snaps, t);
  if (!br) return null;
  const pa = br.a.byId.get(id), pb = br.b.byId.get(id);
  if (!pa && !pb) return null;
  const A = pa ?? pb, B = pb ?? pa, u = br.u;
  // (Positions and turning are eased; the rest is taken from the nearer snapshot. A jump of over 5 m is a
  // respawn: no easing across it.)
  const far = Math.hypot(B[1] - A[1], B[3] - A[3]) > 5;
  const P = far ? (u < 0.5 ? A : B) : null, N = u < 0.5 ? A : B;
  return {
    x: P ? P[1] : A[1] + (B[1] - A[1]) * u, y: P ? P[2] : A[2] + (B[2] - A[2]) * u, z: P ? P[3] : A[3] + (B[3] - A[3]) * u,
    f: lerpAngle(A[4], B[4], u), pi: A[5] + (B[5] - A[5]) * u,
    c: N[6], u: N[7], k: N[8], a: N[9], g: N[10], hp: N[11], alive: !!N[12], hm: N[13] ?? null, ar: N[14] ?? null, sky: N[15] ?? 0, o: N[16] ?? 0, sh: N[17] ?? 0, rp: N[18] ?? null,
  };
}

export class Online {
  // server: 'wss://...' (no trailing slash); room: code; name; body (the character played); mode (the match type
  // asked for: the room keeps its first player's); onMessage(msg); onStatus(text).
  constructor({ server, room, name = '', body = '', look = '', mode = 'time', onMessage, onStatus }) {
    Object.assign(this, { server, room: room.toUpperCase(), name, body, look, mode, onMessage, onStatus });
    this.id = null;
    this.names = new Map(); // id -> name
    this.bodies = new Map(); // id -> the character they play (none from an older server)
    this.looks = new Map(); // id -> their look (player/look.js packLook; none from an older server)
    this.kills = new Map(); // id -> kills this match
    this.match = null; // { mode, start, end } (performance.now() ms) once the owner's Ready started it; null before
    this.owner = null; // the id of the room's owner (who made it: their Ready starts the match)
    this.snaps = []; // { ts, byId: Map(id -> row) }
    this.offset = null; // local time - server time (smallest seen: the least delayed snapshot)
    this.rtt = 0;
    this.sendT = 0; this.pingT = 0;
    this.tries = 0;
    this.closed = false;
    this.bytesIn = 0; this.bytesOut = 0; this.since = performance.now(); // (measured)
    this.connect();
  }

  get connected() { return this.ws?.readyState === 1 && this.id !== null; }

  connect() {
    const q = new URLSearchParams();
    if (this.name) q.set('name', this.name);
    if (this.body) q.set('body', this.body);
    if (this.mode) q.set('mode', this.mode);
    if (this.look) q.set('look', this.look);
    const url = `${this.server}/room/${this.room}${q.size ? `?${q}` : ''}`;
    this.onStatus?.('Connecting…');
    const ws = (this.ws = new WebSocket(url));
    ws.onmessage = (e) => {
      this.bytesIn += e.data.length;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      this._receive(m);
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.id = null;
      if (this.full) return;
      if (++this.tries > RETRIES) { this.onStatus?.('Disconnected'); this.onMessage?.({ t: 'lost' }); return; }
      this.onStatus?.('Reconnecting…');
      setTimeout(() => this.connect(), 1000 * this.tries);
    };
  }

  close() { this.closed = true; this.ws?.close(); }

  send(msg) {
    if (this.ws?.readyState !== 1) return;
    const s = JSON.stringify(msg);
    this.bytesOut += s.length;
    this.ws.send(s);
  }

  // (end: on this page's clock from when the message was read; sEnd: on the server's, turned into this page's with
  // the clock offset once snapshots have come, so a message read late, the page busy, doesn't shift it.)
  _match(m, now) { this.match = m ? { mode: m.mode, start: now + m.in, end: now + m.left, sEnd: m.end ?? null } : null; }
  // Time left in the match (ms; null: not started).
  get timeLeft() {
    const m = this.match;
    if (!m) return null;
    const end = m.sEnd !== null && this.offset !== null ? m.sEnd + this.offset : m.end;
    return Math.max(0, end - performance.now());
  }
  get isOwner() { return this.id !== null && this.owner === this.id; }
  // Everyone in the room, most kills first: [{ id, name, kills, me }].
  board() {
    return [...this.names].map(([id, name]) => ({ id, name, kills: this.kills.get(id) ?? 0, me: id === this.id })).sort((a, b) => b.kills - a.kills);
  }

  _receive(m) {
    const now = performance.now();
    switch (m.t) {
      case 'welcome':
        this.id = m.id; this.tries = 0; this.snaps = []; this.offset = null;
        this.names = new Map(m.players.map(([id, n]) => [id, n]));
        this.bodies = new Map(m.players.map(([id, , b]) => [id, b ?? null]));
        this.looks = new Map(m.players.map(([id, , , , l]) => [id, l ?? null]));
        this.kills = new Map(m.players.map(([id, , , k]) => [id, k ?? 0]));
        this._match(m.match, now);
        this.owner = m.owner ?? null;
        break;
      case 'full': this.full = true; break;
      case 'join':
        this.names.set(m.id, m.name); this.bodies.set(m.id, m.body ?? null); this.looks.set(m.id, m.look ?? null); this.kills.set(m.id, 0);
        break;
      case 'go': this._match(m.match, now); for (const id of this.kills.keys()) this.kills.set(id, 0); break; // (a new match: from 0)
      case 'owner': this.owner = m.id; break;
      case 'leave': this.names.delete(m.id); this.bodies.delete(m.id); this.looks.delete(m.id); this.kills.delete(m.id); break;
      case 'kill': if (m.by !== null && m.by !== m.target) this.kills.set(m.by, (this.kills.get(m.by) ?? 0) + 1); break;
      case 'over': this.match = null; break;
      case 'snap': {
        const off = now - m.ts;
        // (The clock offset follows the fastest-arriving snapshots: down at once, up by 0.5 ms a snapshot if
        // they all get slower, so one late snapshot doesn't move everyone back.)
        this.offset = this.offset === null ? off : Math.min(off, this.offset + 0.5);
        this.snaps.push({ ts: m.ts, byId: new Map(m.pl.map((r) => [r[0], r])) });
        if (this.snaps.length > SNAP_KEEP) this.snaps.shift();
        return; // (not passed on: read with stateAt)
      }
      case 'pong': {
        // The median of the last 5 (one slow answer, e.g. while the page was busy loading, doesn't count).
        (this._rtts ??= []).push(now - m.c);
        if (this._rtts.length > 5) this._rtts.shift();
        const r = [...this._rtts].sort((x, y) => x - y);
        this.rtt = r[Math.floor(r.length / 2)];
        return;
      }
      default: break;
    }
    this.onMessage?.(m);
  }

  // The server time others are shown at now (INTERP_MS behind the newest snapshots).
  viewTime(now = performance.now()) { return now - (this.offset ?? 0) - INTERP_MS; }

  // Each frame: your state (sent SEND_HZ times a second) and the ping now and then.
  update(dt, state) {
    if (!this.connected) return;
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT += 1 / SEND_HZ; if (this.sendT < 0) this.sendT = 0; this.send({ t: 'st', ...state, rtt: Math.round(this.rtt) }); }
    this.pingT -= dt;
    if (this.pingT <= 0) { this.pingT = 2; this.send({ t: 'ping', c: performance.now() }); }
  }

  // Others in the room (ids), from the newest snapshot.
  others() {
    const s = this.snaps[this.snaps.length - 1];
    return s ? [...s.byId.keys()].filter((id) => id !== this.id) : [];
  }

  // Your own row in the newest snapshot (the server's view of you).
  mine() { return this.snaps[this.snaps.length - 1]?.byId.get(this.id) ?? null; }

  // Data per second each way since the last call (for the readout).
  traffic() {
    const now = performance.now(), s = (now - this.since) / 1000;
    const r = { inKBs: this.bytesIn / 1024 / s, outKBs: this.bytesOut / 1024 / s };
    this.bytesIn = this.bytesOut = 0; this.since = now;
    return r;
  }
}
