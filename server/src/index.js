// The multiplayer server: a Cloudflare Worker with one Durable Object per room (a match of up to 20).
//   wss://<worker>/room/<CODE>   joins the room named CODE (letters and digits), made the first time it's asked for
//   https://<worker>/health      answers "ok"
//   POST https://<worker>/t      the game's anonymous statistics (telemetry.js): written to the logs; crash reports
//                                also added up for the error dashboard (errors.js)
//   GET  https://<worker>/errors the error dashboard's data (with its key only: errors.js; public/errors.html)
// The game's rules for a room are in room.js; this file is only the connection to it: each player's
// WebSocket, its messages in, the replies out, and a snapshot of everyone to everyone SNAP_HZ times a second
// while anyone is in the room. A room keeps nothing once it's empty (no storage is used).
import { Room } from './room.js';
import { MapCollision } from './map.js';
import { Forest } from './forest.js';
import MAP_FILE from '../map/collision.bin'; // (the map's collision: tools/export-map.cjs)
import FOREST from '../map/forest.json'; // (the forest's pieces in it, that break: tools/export-map.cjs)
import { SNAP_HZ } from '../../src/net/protocol.js';
import { telemetry } from './telemetry.js';
import { errorsRoute, ErrorLogObject } from './errors.js';

export { ErrorLogObject };

const ROOM = /^\/room\/([A-Za-z0-9]{3,16})$/;
const MAX_MSG = 2048; // bytes: anything longer isn't one of ours
// (each room its own copy of the map: grenades blow holes in its furniture, room by room)

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok');
    if (url.pathname === '/errors') {
      const o = req.headers.get('Origin'), ok = (env.ALLOWED_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean);
      const allow = o && (ok.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
      return errorsRoute(req, env, allow ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin' } : {});
    }
    if (url.pathname === '/t') { // (the same pages as may play; a beacon has no preflight)
      const o = req.headers.get('Origin'), ok = (env.ALLOWED_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (o && ok.length && !ok.includes(o) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return new Response('forbidden', { status: 403 });
      // (crash reports also to the error dashboard's store, after the answer: errors.js)
      const toLog = env.ERRORS ? (errs, dev) => ctx?.waitUntil?.(env.ERRORS.get(env.ERRORS.idFromName('all')).fetch('https://errors/add', { method: 'POST', body: JSON.stringify({ reports: errs, dev }) }).catch(() => {})) : null;
      return telemetry(req, console.log, toLog);
    }
    const m = url.pathname.match(ROOM);
    if (!m) return new Response('not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected a WebSocket', { status: 426 });
    // Pages on other sites may not connect (a browser always says which page it's on). Local development
    // may, and so may programs that aren't browsers (they send no Origin; tests, tools).
    const origin = req.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (origin && allowed.length && !allowed.includes(origin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return new Response('forbidden', { status: 403 });
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1].toUpperCase()));
    return stub.fetch(req);
  },
};

export class RoomObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    const map = new MapCollision(MAP_FILE);
    // (the forest's table goes with the map it was made with: without it, the forest stays whole)
    this.room = new Room({ map, forest: FOREST.hash === map.hash ? new Forest(FOREST, map) : null });
    this.sockets = new Map(); // id -> WebSocket
    this.timer = null;
    this.bytesOut = 0; // (bytes sent, for measuring)
  }

  async fetch(req) {
    const url = new URL(req.url);
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const joined = this.room.join(url.searchParams.get('name') || '', url.searchParams.get('body') || '', url.searchParams.get('mode') || '', url.searchParams.get('look') || '');
    if (!joined) {
      server.send(JSON.stringify({ t: 'full' }));
      server.close(1013, 'room full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const { player, welcome } = joined;
    const id = player.id;
    this.sockets.set(id, server);
    // (map: the fingerprint of the server's map, for the game to compare with its own.)
    this.send(server, { ...welcome, room: url.pathname.split('/').pop().toUpperCase(), map: this.room.map.hash });
    this.broadcast({ t: 'join', id, name: player.name, body: player.body, look: player.look }, id);
    server.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || e.data.length > MAX_MSG) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      const out = this.room.receive(id, msg);
      for (const r of out.reply) this.send(server, r);
      for (const a of out.all) this.broadcast(a, id);
    });
    const gone = () => {
      if (!this.sockets.has(id)) return;
      this.sockets.delete(id);
      const after = this.room.leave(id);
      this.broadcast({ t: 'leave', id });
      for (const m of after) this.broadcast(m);
      if (!this.sockets.size) { clearInterval(this.timer); this.timer = null; }
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    if (!this.timer) this.timer = setInterval(() => {
      this.broadcast(this.room.snapshot());
      const over = this.room.checkMatch();
      if (over) this.broadcast(over);
    }, 1000 / SNAP_HZ);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(ws, msg) {
    try { const s = JSON.stringify(msg); ws.send(s); this.bytesOut += s.length; } catch { /* (closing) */ }
  }

  // To everyone (but `except`).
  broadcast(msg, except = null) {
    const s = JSON.stringify(msg);
    for (const [id, ws] of this.sockets) {
      if (id === except) continue;
      try { ws.send(s); this.bytesOut += s.length; } catch { /* (closing) */ }
    }
  }
}
