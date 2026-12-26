// Anonymous play statistics and crash reports (Settings › Share anonymous stats; on unless turned off).
// What is sent, and only this:
//  device: a coarse class (touch or desktop, CPU cores and memory rounded into buckets, pixel ratio, graphics
//    preset); never the GPU's name, the user agent, the screen size or anything else that singles a device out;
//  fps: each minute of play, the frame rate's median and its slowest 5% (1% low), and the resolution scale;
//  errors: a page error's message and where in the game's own code (file:line, trimmed of the site's address),
//    each different one once a session;
//  quit: when a page is closed or hidden mid-match: the mode, how far into the match, alive or not;
//  weapons: at the end of a match, per gun: shots, hits, head shots, kills.
// No name, account, address, IP (the server doesn't keep it), position or chat. A random id ties one page
// load's reports together and is never stored. Sent with sendBeacon to the multiplayer server's /t, which writes
// them to its logs (server/src/telemetry.js); with no server set up nothing is sent.
export const TELEMETRY = { every: 60, maxErrors: 8, maxBytes: 6000 };

const bucket = (v, steps) => (v == null ? null : steps.reduce((b, s) => (v >= s ? s : b), steps[0]));
// The device class (no fingerprinting detail).
export function deviceClass(nav = globalThis.navigator ?? {}, win = globalThis) {
  return {
    touch: !!(win.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in win),
    cores: bucket(nav.hardwareConcurrency, [1, 2, 4, 6, 8, 12, 16]),
    mem: bucket(nav.deviceMemory, [0.5, 1, 2, 4, 8]),
    dpr: Math.round((win.devicePixelRatio || 1) * 4) / 4,
  };
}
// Frame times (ms) → { fps (median), low (the slowest 5%'s frame rate), n }.
export function fpsSummary(ms) {
  if (!ms.length) return null;
  const s = [...ms].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { fps: Math.round(1000 / at(0.5)), low: Math.round(1000 / at(0.95)), n: s.length };
}
// A page error, trimmed to the game's own code: message (120 chars) and the first frame "file.js:line".
export function errorReport(message, stack = '', origin = globalThis.location?.origin ?? '') {
  const clean = (t) => String(t ?? '').split(origin).join('').replace(/https?:\/\/[^\s)]+/g, (u) => u.replace(/^https?:\/\/[^/]+/, '')).replace(/\?[^\s:)]*/g, '');
  const frame = clean(stack).split('\n').map((l) => l.match(/([\w./-]+\.js):(\d+)/)).find(Boolean);
  return { msg: clean(message).slice(0, 120), at: frame ? `${frame[1].replace(/^.*\/(src|assets)\//, '$1/')}:${frame[2]}` : null };
}

export function createTelemetry({ server = '', enabled = () => true, context = () => ({}) } = {}) {
  const url = server ? server.replace(/^ws/, 'http').replace(/\/$/, '') + '/t' : '';
  const sid = Math.random().toString(36).slice(2, 10);
  const frames = [];
  let t = 0, seenErr = new Set(), queue = [];
  const weapons = {};
  const send = (kind, data) => {
    if (!enabled()) return;
    queue.push({ k: kind, ...data });
    if (kind !== 'fps') flush();
  };
  function flush() {
    if (!queue.length || !enabled()) { queue = []; return; }
    const body = JSON.stringify({ v: 1, sid, dev: { ...deviceClass(), ...context().dev }, r: queue });
    queue = [];
    if (!url || body.length > TELEMETRY.maxBytes) return;
    try { navigator.sendBeacon?.(url, new Blob([body], { type: 'text/plain' })); } catch { /* (never let reporting break the game) */ }
  }
  const onError = (msg, stack) => {
    const r = errorReport(msg, stack), key = r.msg + r.at;
    if (seenErr.has(key) || seenErr.size >= TELEMETRY.maxErrors) return;
    seenErr.add(key);
    send('err', r);
  };
  addEventListener('error', (e) => onError(e.message, e.error?.stack));
  addEventListener('unhandledrejection', (e) => onError(e.reason?.message ?? String(e.reason), e.reason?.stack));
  // Closing or hiding the page mid-match: where it was left.
  addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    const c = context();
    if (c.match) send('quit', c.match);
    flush();
  });
  return {
    // Each frame: its time (ms) while playing.
    frame(ms, playing) {
      if (!playing || !enabled()) return;
      frames.push(ms);
      if ((t += ms / 1000) >= TELEMETRY.every) {
        const f = fpsSummary(frames);
        frames.length = 0; t = 0;
        if (f) { send('fps', { ...f, ...context().perf }); flush(); }
      }
    },
    // A shot from your gun (hit: 0 miss, 1 body, 2 head; kill).
    shot(gun, hit = 0, kill = false) {
      const w = (weapons[gun] ??= { s: 0, h: 0, hs: 0, k: 0 });
      w.s++; if (hit) w.h++; if (hit === 2) w.hs++; if (kill) w.k++;
    },
    // Online, the server's confirm of a hit (the shot was counted as fired already).
    hit(gun, head = false, kill = false) {
      const w = (weapons[gun] ??= { s: 0, h: 0, hs: 0, k: 0 });
      w.h++; if (head) w.hs++; if (kill) w.k++;
    },
    // A match ended: its weapon numbers.
    matchEnd(info = {}) {
      if (Object.keys(weapons).length) send('weap', { ...info, w: { ...weapons } });
      for (const k in weapons) delete weapons[k];
    },
    error: onError,
    flush,
    get sid() { return sid; },
  };
}
