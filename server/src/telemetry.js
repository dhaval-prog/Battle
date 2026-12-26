// POST /t: the game's anonymous statistics (src/net/telemetry.js). Checked against the shape the game sends; anything
// else is dropped. Written to the Worker's logs as one JSON line per report (Workers Logs / wrangler tail): no
// storage, no IP address, no headers kept.
const KINDS = { fps: ['fps', 'low', 'n', 'dpr', 'q'], err: ['msg', 'at'], quit: ['mode', 'secs', 'alive', 'place'], weap: ['mode', 'w'] };
const DEV = ['touch', 'cores', 'mem', 'dpr', 'gfx'];
export const MAX_BODY = 6000;

const scalar = (v) => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 160);
const pick = (o, keys) => { const r = {}; for (const k of keys) if (o && k in o && scalar(o[k])) r[k] = o[k]; return r; };

// The reports in a body, cleaned to the known fields, or null if it isn't one of ours.
export function readReports(text) {
  if (typeof text !== 'string' || text.length > MAX_BODY) return null;
  let b; try { b = JSON.parse(text); } catch { return null; }
  if (!b || b.v !== 1 || typeof b.sid !== 'string' || !/^[a-z0-9]{4,12}$/.test(b.sid) || !Array.isArray(b.r) || b.r.length > 20) return null;
  const dev = pick(b.dev, DEV), out = [];
  for (const r of b.r) {
    const keys = KINDS[r?.k];
    if (!keys) continue;
    const c = { k: r.k, ...pick(r, keys.filter((k) => k !== 'w')) };
    if (r.k === 'weap' && r.w && typeof r.w === 'object') {
      c.w = {};
      for (const [g, s] of Object.entries(r.w).slice(0, 8)) if (/^[a-z]{2,12}$/.test(g)) c.w[g] = pick(s, ['s', 'h', 'hs', 'k']);
    }
    out.push(c);
  }
  return { sid: b.sid, dev, reports: out };
}

// errors(reports, dev): the crash reports, if any, for the error dashboard (errors.js).
export async function telemetry(req, log = console.log, errors = null) {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const len = +(req.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return new Response('too big', { status: 413 });
  const r = readReports(await req.text());
  if (!r) return new Response('bad', { status: 400 });
  for (const rep of r.reports) log(JSON.stringify({ tel: rep.k, sid: r.sid, dev: r.dev, ...rep }));
  const errs = r.reports.filter((x) => x.k === 'err').map(({ msg, at }) => ({ msg, at }));
  if (errs.length) errors?.(errs, { touch: r.dev.touch, gfx: r.dev.gfx });
  return new Response(null, { status: 204 });
}
