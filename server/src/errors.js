// The error dashboard's store: the game's crash reports (POST /t, kind 'err': a message and where in the game's
// own code) added up by kind of error, so the most common ones show first. One Durable Object (ErrorLogObject,
// named 'all') keeps it, saved in its storage. GET /errors gives it to the dashboard page (public/errors.html),
// only with the dashboard's key (the DASH_TOKEN secret: npx wrangler secret put DASH_TOKEN); without one set the
// dashboard is off.
//
// Kept per error: the message, where, how many times, the first and last time (ms), how many reports from touch
// devices and from each graphics preset, and the count in each of the last ERRORS.hours hours. No session id, no
// device detail beyond those two, nothing about who sent it.
export const ERRORS = { keep: 300, hours: 48 };
const HOUR = 3600e3;

export class ErrorLog {
  constructor(saved = null) {
    this.items = new Map(); // key -> entry
    this.hourly = { start: 0, n: [] }; // all errors, an hour a bucket, the last ERRORS.hours
    if (saved) this.load(saved);
  }
  load(o) {
    for (const e of o.items ?? []) this.items.set(e.msg + '\u0000' + e.at, e);
    if (o.hourly) this.hourly = o.hourly;
  }
  save() { return { items: [...this.items.values()], hourly: this.hourly }; }
  // A report { msg, at }, from a device { touch, gfx }, at `now` (ms).
  add(r, dev = {}, now = Date.now()) {
    if (!r || typeof r.msg !== 'string') return null;
    const msg = r.msg.slice(0, 160), at = typeof r.at === 'string' ? r.at.slice(0, 160) : '', key = msg + '\u0000' + at;
    let e = this.items.get(key);
    if (!e) {
      if (this.items.size >= ERRORS.keep) { // (room for it: the one seen longest ago goes)
        let old = null;
        for (const x of this.items.values()) if (!old || x.last < old.last) old = x;
        this.items.delete(old.msg + '\u0000' + old.at);
      }
      e = { msg, at, n: 0, first: now, last: now, touch: 0, gfx: {}, hours: { start: 0, n: [] } };
      this.items.set(key, e);
    }
    e.n++; e.last = now;
    if (dev.touch === true) e.touch++;
    if (typeof dev.gfx === 'string' && /^[a-z]{1,12}$/.test(dev.gfx)) e.gfx[dev.gfx] = (e.gfx[dev.gfx] ?? 0) + 1;
    bump(e.hours, now); bump(this.hourly, now);
    return e;
  }
  // For the dashboard: the errors, most reported first, each with its hourly counts lined up to `now`.
  summary(now = Date.now()) {
    const items = [...this.items.values()].sort((a, b) => b.n - a.n || b.last - a.last)
      .map((e) => ({ ...e, hours: lineUp(e.hours, now) }));
    return { now, total: items.reduce((s, e) => s + e.n, 0), kinds: items.length, hourly: lineUp(this.hourly, now), items };
  }
}
// The hour buckets: { start (the first bucket's hour), n: [counts] }, kept to the last ERRORS.hours.
function bump(h, now) {
  const hr = Math.floor(now / HOUR);
  if (!h.n.length) { h.start = hr; h.n = [0]; }
  while (h.start + h.n.length - 1 < hr) h.n.push(0);
  if (hr >= h.start) h.n[hr - h.start]++;
  const extra = h.n.length - ERRORS.hours;
  if (extra > 0) { h.n.splice(0, extra); h.start += extra; }
}
// The last ERRORS.hours hours' counts, oldest first, the last one this hour (0 where none).
function lineUp(h, now) {
  const hr = Math.floor(now / HOUR), out = new Array(ERRORS.hours).fill(0);
  for (let i = 0; i < h.n.length; i++) { const k = ERRORS.hours - 1 - (hr - (h.start + i)); if (k >= 0 && k < ERRORS.hours) out[k] = h.n[i]; }
  return out;
}

// The Durable Object: POST /add { reports: [{ msg, at }], dev } adds them; GET /summary gives the summary.
export class ErrorLogObject {
  constructor(ctx) {
    this.ctx = ctx;
    this.log = new ErrorLog();
    ctx.blockConcurrencyWhile?.(async () => { const s = await ctx.storage.get('log'); if (s) this.log.load(s); });
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/add') {
      let b; try { b = await req.json(); } catch { return new Response('bad', { status: 400 }); }
      for (const r of (b.reports ?? []).slice(0, 20)) this.log.add(r, b.dev ?? {});
      await this.ctx.storage.put('log', this.log.save());
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/summary') return Response.json(this.log.summary());
    return new Response('not found', { status: 404 });
  }
}

// GET /errors: the summary, with the dashboard's key only (Authorization: Bearer <DASH_TOKEN>). Off without a key set.
export async function errorsRoute(req, env, cors) {
  if (!env.DASH_TOKEN || !env.ERRORS) return new Response('not found', { status: 404 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Allow-Methods': 'GET' } });
  if (!sameKey(req.headers.get('Authorization') ?? '', 'Bearer ' + env.DASH_TOKEN)) return new Response('no', { status: 401, headers: cors });
  const r = await env.ERRORS.get(env.ERRORS.idFromName('all')).fetch('https://errors/summary');
  return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
// (compared in time that doesn't depend on where they differ)
function sameKey(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
