// A crash report for phones. When a phone runs out of memory it closes the page without a word, and the browser
// opens it again on the home screen: nothing is left to say what happened. So, while the game is on screen, a short
// note of what it's doing (in a match or loading, in the plane, falling, how much has loaded, what the graphics
// hold) is written down every second; and anything that goes wrong (an error, the graphics reset by the phone) as
// it happens. If the page was then closed without the game leaving the screen first, the next time it opens it shows
// that note on the home screen, to send in (Copy), and forgets it.
const KEY = 'battle.crashlog';
const EVENTS = 12;

let state = () => ({});
let rec = { at: Date.now(), events: [], clean: false };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch { /* (storage full: the report goes) */ } };
const note = (what) => {
  rec.events.push(`${((Date.now() - rec.at) / 1000).toFixed(1)}s ${String(what).slice(0, 160)}`);
  if (rec.events.length > EVENTS) rec.events.shift();
  save();
};

// What was left by the last time the page was open, if it ended without leaving the screen first.
function lastCrash() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null');
    localStorage.removeItem(KEY);
    if (!r || r.clean || !r.s || !r.s.active) return null;
    return r;
  } catch { return null; }
}

export function startCrashLog(getState, canvas) {
  const prev = lastCrash();
  state = getState;
  const tick = () => {
    try { rec.s = state(); rec.s.up = Math.round((Date.now() - rec.at) / 1000); } catch (e) { rec.s = { err: String(e) }; }
    rec.clean = document.visibilityState !== 'visible'; // (sent to the background: the phone may close it, that's not a crash)
    save();
  };
  setInterval(tick, 1000);
  addEventListener('error', (e) => note(`error: ${e.message} @${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => note(`rejection: ${e.reason?.message ?? e.reason}`));
  addEventListener('pagehide', () => { rec.clean = true; save(); });
  addEventListener('visibilitychange', tick);
  canvas?.addEventListener('webglcontextlost', () => note('GRAPHICS RESET BY THE PHONE (webgl context lost)'));
  canvas?.addEventListener('webglcontextrestored', () => note('graphics back'));
  if (prev) setTimeout(() => show(prev), 1500);
  return { note };
}

function describe(r) {
  const s = r.s || {}, lost = r.events?.some((e) => e.includes('GRAPHICS RESET'));
  const why = lost
    ? 'The phone reset the graphics, and the game restarted.'
    : 'The phone closed the page (most likely it ran out of memory) and opened it again.';
  const lines = [
    why,
    `When: ${s.what ?? '?'}, ${s.up ?? '?'} s after the page opened.`,
    `Map loaded: ${s.loaded ?? '?'}`,
    `Graphics: ${s.gfx ?? '?'}, ${s.px ?? '?'} pixels; ${s.prog ?? '?'} shaders, ${s.tex ?? '?'} textures, ${s.geo ?? '?'} models`,
    s.mem ? `Memory: ${s.mem}` : null,
    `Device: ${s.dev ?? '?'}`,
    ...(r.events?.length ? ['Last events:', ...r.events.slice(-6)] : []),
  ];
  return lines.filter(Boolean).join('\n');
}

function show(r) {
  const text = describe(r);
  console.warn('[crash report]\n' + text);
  const box = document.createElement('div');
  box.id = 'crashReport';
  box.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:100000;max-width:min(560px,94vw);'
    + 'background:rgba(20,22,28,.94);color:#fff;font:12px/1.45 system-ui,sans-serif;padding:12px 14px;border-radius:12px;'
    + 'box-shadow:0 6px 24px rgba(0,0,0,.4);white-space:pre-wrap;pointer-events:auto';
  const h = document.createElement('div');
  h.textContent = 'The last game ended unexpectedly';
  h.style.cssText = 'font-weight:700;font-size:14px;margin-bottom:6px';
  const body = document.createElement('div');
  body.textContent = text;
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;margin-top:10px;justify-content:flex-end';
  const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.style.cssText = 'font:600 13px system-ui;padding:7px 14px;border-radius:8px;border:0;background:#ffd54a;color:#222'; b.addEventListener('click', fn); row.append(b); return b; };
  const copy = btn('Copy', async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { copy.textContent = 'Take a screenshot'; } });
  btn('Close', () => box.remove());
  box.append(h, body, row);
  document.body.append(box);
}
