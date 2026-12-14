import './charSelect.css';
import { qrSvg } from './qr.js';
// Character select ("1A Arena Poster"): shown when the app opens. Pick a body, then Deploy (against the CPU) or Play online.
// showCharacterSelect({ equipped, base, mode, onDeploy(key), onOnline(key), onJoin(code, key), onScan(key), onReady(), onMode(key),
// onSwitch(key), onInvite(), onLeave(), onSettings() }) builds the screen in document.body and removes it when Deploy is pressed
// (unless onDeploy returns false: then it stays, showing Loading…; or 'keep': the caller closes it). Play online turns the screen into the online lobby of a new
// room: the buttons give way to one row (the room's QR code · Ready, only for the room's owner · Invite · Leave) under a status
// line and Match Type; picking another card there calls onSwitch(key) (the game changes body, keeping the room). Join room asks
// for a room: Scan QR (onScan) or its code typed in (onJoin). The game drives the lobby with el.lobby({ link, text, ready })
// (ready: { on } shows Ready, on: it can be pressed; el.lobby(null): back to the buttons) and closes the screen with el.close().
// Tapping the QR code shows it big, for a friend's phone to scan. Two layouts:
// desktop (landscape, a 1280×720 stage) and mobile (portrait, 390×844); each stage is scaled to fit the window.
// The pictures are in public/charsel/: <key>.webp (the big one), thumb-<key>.webp (the card) or, for a
// character with pop: true, card-<key>.webp (wider art that reaches out past the card's edges).

export const CHARACTERS = [
  { key: 'cyborg', name: 'Cyborg', pop: true, role: 'Assault', look: 'Tattoos, robot arm and leg',
    desc: 'Half machine, all nerve. The robot arm and leg carry the same rifle and sights as any soldier — with a lot more attitude.',
    th: { bg: 'linear-gradient(115deg,#5a86ea 0%,#5a49d8 42%,#4a2cb4 100%)', ink: '#1a1442', btn: '#2a1f7a', panel: 'rgba(28,18,104,.6)', bar: '#4fd6ff',
      on: 'linear-gradient(165deg,#ff7a9a 0%,#c4398e 100%)', off: '#2c2480', lock: 'rgba(22,14,70,.55)' } },
  { key: 'sayan', name: 'Sayan', pop: true, role: 'Brawler', look: 'Torn orange gi, white sash',
    desc: 'An old master with iron fists. The same Thompson and sights as the cyborg, but he would rather you came closer.',
    th: { bg: 'linear-gradient(115deg,#e9b65c 0%,#d4683a 45%,#9c2f36 100%)', ink: '#3a0f12', btn: '#7a1f22', panel: 'rgba(92,22,26,.5)', bar: '#ffe27a',
      on: 'linear-gradient(165deg,#ffd76e 0%,#e08a2e 100%)', off: 'rgba(92,22,26,.6)', lock: 'rgba(70,16,20,.45)' } },
  // A light background: the text that sits on it is dark (txt), the big name pink (name); milk bottles and bubbles float round her (baby).
  { key: 'nini', name: 'Nini', pop: true, baby: true, role: 'Speedster', look: 'Mech suit, pigtails, pacifier',
    desc: 'The smallest pilot on the field, strapped into a full roller-mech. Pacifier in, wheels down — she is gone before you can blink.',
    th: { bg: 'linear-gradient(115deg,#fff0f5 0%,#ffd3e3 45%,#ffb0cc 100%)', ink: '#7a1f4d', btn: '#b0306c', panel: 'rgba(160,40,96,.78)', bar: '#ff5d9e',
      on: 'linear-gradient(165deg,#ff8fb8 0%,#d9467f 100%)', off: 'rgba(160,40,96,.7)', lock: 'rgba(160,40,96,.32)', name: '#ff7fae', txt: '#5a1538' } },
];
const LOCKED = 6, TOTAL = CHARACTERS.length + LOCKED;
const pad = (n) => String(n).padStart(2, '0');

const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
const TOMMY = '<svg viewBox="0 0 64 24"><path d="M3 10.5h6.5l1.6-2.2h25.5l1.3-1.8h3.2l.6 1.8h9.8v1.6h-3v2.4l-7.2.4-1.2 1.7H34l-1.4 3.9c-.3.8-1.1 1.3-2 1.3h-2.4l1.4-5.2h-3.4l-.9 2.4h-4.5l.4-2.4h-3.6l-3.2 3.2c-.6.6-1.5.8-2.3.6L3.6 17.6c-.8-.2-1.3-1-1.1-1.8z"/><path d="M41.5 12.6h4.6v8.9c0 .7-.6 1.2-1.3 1.2h-2.1c-.7 0-1.2-.5-1.2-1.2z" opacity=".75"/><path d="M49.5 9.3h11.8v1.9H49.5z"/></svg>';
const PISTOL = '<svg viewBox="0 0 64 24"><path d="M17 6.2h27.5c.9 0 1.6.7 1.6 1.6v1.8h2.1v2.2h-2.1v.6c0 .8-.6 1.4-1.4 1.4H30.4l-1 1.9h-3l.4 1.3c.3 1.1-.1 2.3-1.1 2.9l-3.3 2.1c-.7.4-1.6.3-2.1-.4L16.9 18c-.6-.8-.6-1.8-.1-2.6l2-3.1-2.3-.9c-.6-.2-.9-.8-.9-1.4V7.8c0-.9.6-1.6 1.4-1.6z"/></svg>';
const LOADOUT = [
  { name: 'Thompson SMG', art: TOMMY, wide: true },
  { name: 'Pistol', art: PISTOL, wide: true },
  { name: 'Grenade', art: '<img src="/icons/grenade.png" alt="">' },
];
const LOCK = '<i class="cs-lock"></i>';
const SCAN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>';
// Match types (the lobby's Match Type menu): only Time based can be played yet; the rest show locked.
export const MATCH_TYPES = [
  { key: 'time', name: 'Time based', sub: '6 min · most kills wins' },
  { key: '2v2', name: '2v2', lock: true }, { key: '4v4', name: '4v4', lock: true },
  { key: 'br10', name: '10 Battle Royale', lock: true }, { key: 'br15', name: '15 Battle Royale', lock: true },
];
const typeName = (k) => { const m = MATCH_TYPES.find((x) => x.key === k) ?? MATCH_TYPES[0]; return m.sub ? `${m.name} · ${m.sub.split(' · ')[0]}` : m.name; };
// The online lobby: a status line and Match Type over one row of Scan QR, the room's QR code, Invite and Leave.
const LOBBY = `<div class="cs-lobby" hidden><div class="cs-lhead"><div class="cs-lstat"></div>
  <div class="cs-mode"><button type="button" class="cs-modeb" data-l="mode"><span>Match type</span><b></b><i>▾</i></button>
  <div class="cs-menu" hidden>${MATCH_TYPES.map((m) => `<button type="button" data-mode="${m.key}"${m.lock ? ' disabled' : ''}><b>${m.name}</b><small>${m.lock ? '🔒 Locked · coming soon' : m.sub}</small></button>`).join('')}</div></div></div>
  <div class="cs-lrow">
  <button type="button" class="cs-qr" data-l="qr" aria-label="Room QR code (tap to enlarge)"></button>
  <button type="button" class="cs-lb cs-ready" data-l="ready" hidden><span>Ready</span></button>
  <button type="button" class="cs-lb" data-l="invite"><span>Invite</span></button>
  <button type="button" class="cs-lb cs-leave" data-l="leave"><span>Leave</span></button></div></div>`;
// Nini's floating milk bottles and bubbles: [left, top, scale, base tilt (deg), seconds, delay] and [left, top, size, seconds, delay]
// (in each stage's own pixels).
const BABY = {
  desk: { bottles: [[196, 130, 1, -125, 4.2, 0], [720, 80, 0.85, 35, 5, 1.2], [770, 380, 1.1, 150, 4.6, 0.6], [236, 430, 0.8, -60, 5.4, 2]],
    bubbles: [[320, 600, 22, 7, 0], [460, 640, 14, 6, 1.5], [600, 620, 28, 8, 3], [250, 560, 12, 5.5, 2.5], [720, 600, 18, 7.5, 4], [540, 680, 10, 6.5, 0.8]] },
  mob: { bottles: [[300, 130, 0.7, 110, 4.2, 0], [96, 300, 0.6, -40, 5, 1.2], [318, 360, 0.8, -150, 4.6, 0.6]],
    bubbles: [[120, 470, 16, 7, 0], [220, 500, 10, 6, 1.5], [300, 480, 20, 8, 3], [180, 440, 12, 6.5, 2]] },
};
const baby = (base, k) => `<div class="cs-baby">${BABY[k].bottles.map(([x, y, sc, a, d, dl]) =>
  `<i class="cs-bottle" style="left:${x}px;top:${y}px;transform:scale(${sc}) rotate(${a}deg)"><img src="${base}fx-milk-bottle.webp" alt="" draggable="false" style="animation-duration:${d}s;animation-delay:${dl}s"></i>`).join('')
  }${BABY[k].bubbles.map(([x, y, z, d, dl]) => `<i class="cs-bubble" style="left:${x}px;top:${y}px;width:${z}px;height:${z}px;background-image:url(${base}fx-bubble.webp);animation-duration:${d}s;animation-delay:${dl}s"></i>`).join('')}</div>`;

export function showCharacterSelect({ equipped = 'cyborg', base = '/charsel/', mode = 'time', onDeploy, onOnline, onJoin, onReady, onSwitch, onMode, onScan, onInvite, onLeave, onSettings } = {}) {
  let view = Math.max(0, CHARACTERS.findIndex((c) => c.key === equipped));
  const eq = CHARACTERS[view].key; // (the body loaded now)
  const el = document.createElement('div');
  el.id = 'charSelect';
  const shards = (n) => Array.from({ length: n }, () => '<i class="cs-shard"></i>').join('');
  const layers = (cls, fn) => CHARACTERS.map((c, j) => `<div class="${cls}" data-i="${j}">${fn(c, j)}</div>`).join('');
  const loadout = LOADOUT;
  el.innerHTML = `
    ${layers('cs-bg', () => '')}<div class="cs-shards">${shards(7)}</div><div class="cs-scan"></div>
    <div class="cs-stage cs-desk">
      ${baby(base, 'desk')}
      <div class="cs-title">CHARACTER</div>
      ${layers('cs-name', (c) => c.name.toUpperCase())}
      ${layers("cs-hero", (c) => `<div class="cs-bob cs-k-${c.key}"><img src="${base}${c.key}.webp" alt="${c.name}" draggable="false"></div>`)}
      <div class="cs-panel">
        <div class="cs-row1"><div class="cs-tag"></div><button type="button" class="cs-gear" aria-label="Settings" title="Settings">${GEAR}</button></div>
        <p class="cs-desc"></p>
        <div class="cs-stats"><div class="cs-stat"><span>LOOK</span><em class="cs-look"></em></div>
        <div class="cs-stat"><span>GEAR SLOTS</span><strong>◇ 0/2</strong></div></div>
        <div class="cs-lo-h">LOADOUT</div>
        <div class="cs-lo">${loadout.map((w) => `<div><div class="cs-hex${w.wide ? ' wide' : ''}">${w.art}</div><span>${w.name}</span></div>`).join('')}</div>
      </div>
      <button class="cs-cta" type="button"></button>
      ${onOnline ? '<button class="cs-online cs-join" type="button">Join room</button><button class="cs-online" type="button">Play online ›</button>' : ''}
      ${LOBBY}
      <div class="cs-roster"></div>
    </div>
    <div class="cs-stage cs-mob">
      <div class="cs-mhead"><span class="cs-title">CHARACTER</span><span class="cs-mright"><span class="cs-count">${pad(CHARACTERS.length)} / ${pad(TOTAL)}</span><button type="button" class="cs-gear" aria-label="Settings" title="Settings">${GEAR}</button></span></div>
      ${baby(base, 'mob')}
      <div class="cs-mhero">
        ${layers('cs-name', (c) => c.name.toUpperCase())}
        ${layers("cs-hero", (c) => `<div class="cs-bob cs-k-${c.key}"><img src="${base}${c.key}.webp" alt="${c.name}" draggable="false"></div>`)}
      </div>
      <div class="cs-minfo">
        <div class="cs-mrow"><div class="cs-tag"></div></div>
        <p class="cs-desc"></p>
        <div class="cs-chips">${loadout.map((w) => `<span>${w.name}</span>`).join('')}</div>
      </div>
      <div class="cs-roster"></div>
      <div class="cs-mfoot">${onOnline ? '<button class="cs-online cs-join" type="button">Join room</button><button class="cs-online" type="button">Play online</button>' : ''}<button class="cs-cta" type="button"></button>${LOBBY}</div>
    </div>`;
  document.body.appendChild(el);

  const rosters = el.querySelectorAll('.cs-roster');
  rosters.forEach((r, m) => {
    r.innerHTML = CHARACTERS.map((c, j) => `
      <button type="button" class="cs-card" data-i="${j}"><div class="cs-ct"><span>LV 1</span><span class="cs-mark"></span></div>
        <div class="cs-thumb${c.pop ? ' cs-pop' : ''}"><img src="${base}${c.pop ? 'card' : 'thumb'}-${c.key}.webp" alt="" draggable="false"></div>
        <div class="cs-cb"><span>${c.name.toUpperCase()}</span>${m ? '' : '<div class="cs-cxp"><i></i></div>'}</div></button>`).join('')
      + Array.from({ length: LOCKED }, (_, k) => m
        ? '<div class="cs-card cs-locked"><span>SOON</span></div>'
        : `<div class="cs-card cs-locked">${LOCK}<span>COMING SOON</span><small>Slot ${pad(CHARACTERS.length + k + 1)}</small></div>`).join('');
  });
  el.querySelectorAll('.cs-card[data-i]').forEach((b) => b.addEventListener('click', () => {
    const was = view;
    view = +b.dataset.i;
    render();
    if (view !== was && el.classList.contains('cs-inlobby')) onSwitch?.(CHARACTERS[view].key);
  }));
  el.querySelectorAll('.cs-gear').forEach((b) => b.addEventListener('click', () => onSettings?.()));
  el.querySelectorAll('.cs-cta').forEach((b) => b.addEventListener('click', () => {
    const r = onDeploy?.(CHARACTERS[view].key);
    if (r === false) { el.querySelectorAll('.cs-cta').forEach((n) => { n.textContent = 'Loading…'; n.disabled = true; }); return; }
    if (r !== 'keep') el.close(); // ('keep': the caller closes it, under its own transition)
  }));
  // Play online (shown with the character equipped): this screen becomes the lobby of a new online room.
  el.querySelectorAll('.cs-online:not(.cs-join)').forEach((b) => b.addEventListener('click', () => {
    el.lobby({ link: '', text: 'Connecting…' });
    onOnline?.(CHARACTERS[view].key);
  }));
  // Join room: a box with Scan QR, or the room's code typed in and Join.
  el.querySelectorAll('.cs-join').forEach((b) => b.addEventListener('click', () => {
    el.querySelector('.cs-joinbox')?.remove();
    const box = document.createElement('div');
    box.className = 'cs-joinbox';
    box.innerHTML = `<form class="cs-jcard"><h3>Join a room</h3>
      <button type="button" class="cs-lb" data-j="scan">${SCAN}<span>Scan QR</span></button>
      <div class="cs-jor">or enter the room code</div>
      <div class="cs-jrow"><input name="code" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="e.g. 9XW5D" /><button type="submit" class="cs-lb">Join</button></div>
      <p class="cs-jerr"></p><button type="button" class="cs-jx" data-j="close">Cancel</button></form>`;
    const close = () => box.remove(), input = box.querySelector('input');
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    box.addEventListener('keydown', (e) => e.stopPropagation()); // (typing doesn't change character)
    box.addEventListener('pointerup', (e) => e.stopPropagation()); // (nor does a swipe in it)
    box.querySelector('[data-j="close"]').addEventListener('click', close);
    box.querySelector('[data-j="scan"]').addEventListener('click', () => { close(); onScan?.(CHARACTERS[view].key); });
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (code.length < 3) { box.querySelector('.cs-jerr').textContent = 'Enter the room code (letters and numbers).'; return; }
      close();
      el.lobby({ link: '', text: 'Connecting…' });
      onJoin?.(code, CHARACTERS[view].key);
    });
    el.appendChild(box);
    input.focus();
  }));
  let link = '';
  const zoom = () => {
    if (!link) return;
    const z = document.createElement('div');
    z.className = 'cs-qrbig';
    z.innerHTML = `<div>${qrSvg(link)}<p>Scan to join this room</p></div>`;
    z.addEventListener('click', () => z.remove());
    el.appendChild(z);
  };
  el.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.l;
    if (k === 'mode') { const m = b.nextElementSibling, show = m.hidden; menus(false); m.hidden = !show; return; }
    if (k === 'ready') onReady?.(); else if (k === 'invite') onInvite?.(); else if (k === 'leave') onLeave?.(); else zoom();
  }));
  // Match Type: the menu (one open at a time; a tap anywhere else closes it) and the type picked.
  const menus = (show) => el.querySelectorAll('.cs-menu').forEach((m) => { m.hidden = !show; });
  const setMode = (k) => {
    mode = k;
    el.querySelectorAll('.cs-modeb b').forEach((n) => { n.textContent = typeName(k); });
    el.querySelectorAll('[data-mode]').forEach((n) => n.classList.toggle('on', n.dataset.mode === k));
  };
  setMode(mode);
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (b.disabled) return;
    setMode(b.dataset.mode);
    menus(false);
    onMode?.(mode);
  }));
  el.addEventListener('click', (e) => { if (!e.target.closest('.cs-mode')) menus(false); });
  el.setMode = setMode;
  // The lobby: { link, text } shows it (the QR code of link, text above the row); null puts the buttons back.
  el.lobby = (st) => {
    el.classList.toggle('cs-inlobby', !!st);
    el.querySelectorAll('.cs-lobby').forEach((n) => { n.hidden = !st; });
    if (!st) { link = ''; menus(false); el.querySelector('.cs-qrbig')?.remove(); render(); return; }
    el.querySelectorAll('.cs-lstat').forEach((n) => { if (n.textContent !== st.text) n.textContent = st.text; });
    el.querySelectorAll('.cs-ready').forEach((n) => { n.hidden = !st.ready; n.disabled = !st.ready?.on; });
    if (st.link !== link) {
      link = st.link;
      el.querySelectorAll('.cs-qr').forEach((n) => { n.innerHTML = link ? qrSvg(link) : '<i></i>'; n.disabled = !link; });
    }
  };
  el.close = () => {
    if (el.classList.contains('cs-out')) return;
    el.classList.add('cs-out');
    setTimeout(() => el.remove(), 450);
  };
  // Swipe / arrow keys to change character.
  let sx = null;
  el.addEventListener('pointerdown', (e) => { sx = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 60 && !e.target.closest('.cs-roster')) { view = (view + (e.clientX < sx ? 1 : -1) + CHARACTERS.length) % CHARACTERS.length; render(); } sx = null; });
  const key = (e) => {
    if (!el.isConnected) return removeEventListener('keydown', key);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { view = (view + (e.key === 'ArrowRight' ? 1 : -1) + CHARACTERS.length) % CHARACTERS.length; render(); }
    if (e.key === 'Enter' && !el.classList.contains('cs-inlobby')) el.querySelector('.cs-stage:not([hidden]) .cs-cta')?.click();
  };
  addEventListener('keydown', key);

  function render() {
    const c = CHARACTERS[view], t = c.th;
    const s = el.style;
    s.setProperty('--txt', t.txt ?? '#fff'); s.setProperty('--desc', t.txt ?? '#f1efff');
    el.classList.toggle('cs-light', !!t.txt);
    el.querySelectorAll('.cs-baby').forEach((n) => { n.style.opacity = c.baby ? 1 : 0; });
    s.setProperty('--ink', t.ink); s.setProperty('--btn', t.btn); s.setProperty('--panel', t.panel); s.setProperty('--bar', t.bar); s.setProperty('--lock', t.lock);
    el.querySelectorAll('[data-i]').forEach((n) => {
      const j = +n.dataset.i, dir = j < view ? -1 : 1, act = j === view;
      if (n.classList.contains('cs-bg')) { n.style.background = CHARACTERS[j].th.bg; n.style.opacity = act ? 1 : 0; }
      else if (n.classList.contains('cs-name')) { n.style.color = CHARACTERS[j].th.name ?? '#fff'; n.style.opacity = act ? 1 : 0; n.style.transform = act ? 'none' : `translateY(${dir * -60}px)`; }
      else if (n.classList.contains('cs-hero')) { n.style.opacity = act ? 1 : 0; n.style.transform = act ? 'none' : `translateX(${dir * 80}px) scale(.94)`; }
      else if (n.classList.contains('cs-card')) {
        n.classList.toggle('sel', act);
        n.style.background = act ? t.on : t.off;
        n.querySelector('.cs-mark').textContent = act ? '✓' : '';
      }
    });
    el.querySelectorAll('.cs-tag').forEach((n) => { n.textContent = 'Selected ✓'; });
    el.querySelectorAll('.cs-desc').forEach((n) => { n.textContent = c.desc; });
    el.querySelectorAll('.cs-look').forEach((n) => { n.textContent = c.look; });
    el.querySelectorAll('.cs-cta').forEach((n) => { n.innerHTML = 'Deploy ›'; });
    el.querySelectorAll('.cs-online').forEach((n) => { n.hidden = el.classList.contains('cs-inlobby'); });
  }

  function fit() {
    const w = innerWidth, h = innerHeight, mob = h > w;
    const d = el.querySelector('.cs-desk'), m = el.querySelector('.cs-mob');
    d.hidden = mob; m.hidden = !mob;
    el.querySelector('.cs-shards').classList.toggle('few', mob);
    const st = mob ? m : d, W = mob ? 390 : 1280, H = mob ? 844 : 720;
    const k = Math.min(w / W, h / H);
    st.style.transform = `translate(-50%,-50%) scale(${k})`;
  }
  addEventListener('resize', fit);
  render(); fit();
  return el;
}
