import './home.css';
import { qrSvg } from './qr.js';
import { MATCH_TYPES, typeName, CHARACTERS, charName, familyOf } from './characters.js';
import { customize } from './customize.js';
import { IN_APP } from '../net/config.js';
// The home screen: the game's own 3D view with a panel at the top left (the character and the way into a match).
//   showHome({ look, mode, onLook(look), onDeploy(key), onOnline(key), onJoin(code, key), onScan(key), onReady(),
//              onMode(key), onInvite(), onLeave() }) → the panel (in document.body)
// Customize character opens the character maker (the cyborg's hairstyle and its colour, the top and the bottoms,
// each in a colour): every change calls onLook(look), and the game dresses the player in it at once (the game
// saves it). Deploy (against the CPU) calls onDeploy(key): false keeps the panel,
// showing Loading…; 'keep' leaves closing it to the caller; anything else closes it. Play online turns the panel
// into the lobby of a new room; Join room asks for one: Scan QR (onScan) or its code typed in (onJoin). The game
// drives the lobby with el.lobby({ link, text, ready }) (ready: { on } shows Ready, on: it can be pressed;
// el.lobby(null): back to the buttons), sets the match type with el.setMode(key), and closes it with el.close().
// The panel doesn't cover the game (el.covers false): the game is drawn under it.
const SCAN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>';

// The app downloads: the files of one GitHub release each, by its tag (a link to the "latest" release skips
// releases marked pre-release). A new build: a new release, and its tag here.
// The Mac app (desktop/, tools/build-mac.mjs): the whole web game in a native window, one zip per kind of Mac.
const MAC_DL = 'https://github.com/dhaval-prog/Battle/releases/download/mac-v0.2.0/';
// The Android app (android/, tools/build-android.mjs): the whole web game in a full-screen WebView.
const ANDROID_DL = 'https://github.com/dhaval-prog/Battle/releases/download/android-v0.2.0/';
// Apple silicon or Intel? (Safari and Chrome both say "Intel Mac" in the user agent on every Mac; the graphics
// chip's name tells them apart. Apple silicon when it can't tell: every Mac sold since 2021.)
function macArch() {
  try {
    const gl = document.createElement('canvas').getContext('webgl'), ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/Intel|AMD|Radeon|NVIDIA|GeForce/i.test(r) && !/Apple M\d|Apple GPU/i.test(r)) return 'x64';
  } catch {}
  return 'arm64';
}
const ANDROID = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 9h12v8a1.5 1.5 0 0 1-1.5 1.5H16V21a1 1 0 0 1-2 0v-2.5h-4V21a1 1 0 0 1-2 0v-2.5h-.5A1.5 1.5 0 0 1 6 17zM3.5 9.5a1 1 0 0 1 2 0v5a1 1 0 0 1-2 0zm15 0a1 1 0 0 1 2 0v5a1 1 0 0 1-2 0zM6.2 8a5.9 5.9 0 0 1 3-4.4l-.9-1.4a.4.4 0 0 1 .7-.4l.9 1.5a6.2 6.2 0 0 1 4.2 0l.9-1.5a.4.4 0 0 1 .7.4l-.9 1.4a5.9 5.9 0 0 1 3 4.4zM9.5 6.3a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4zm5 0a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4z"/></svg>';
const APPLE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.9-3-.8a4.5 4.5 0 0 0-3.8 2.3c-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3a10 10 0 0 0 1.3-2.6s-2.5-1-2.5-3.7zM14.1 5.6c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.7-1.2z"/></svg>';
// The Mac install: one Terminal command. A browser marks a download as "from the internet", and macOS then calls an
// app without a paid Apple signature and notarisation "damaged", with no Open Anyway; clearing the mark (xattr) in
// Downloads is blocked by macOS's privacy rules. A file curl downloads carries no such mark, so this command fetches
// the zip for this Mac's chip (uname -m: arm64, or x86_64 for Intel), unpacks it into Applications and opens it.
const MAC_INSTALL = 'curl -fL "' + MAC_DL + 'D-Battle-Ground-mac-$(uname -m | sed s/x86_64/x64/).zip" -o /tmp/dbg.zip'
  + ' && ditto -xk /tmp/dbg.zip /Applications && open "/Applications/D Battle Ground.app"';
const APP_HINT = {
  android: 'Downloading… Open the file on your phone to install it (allow installs from your browser if asked).',
  mac: 'To install, paste this into Terminal (Applications › Utilities) and press Return. It downloads the game (about 210 MB), puts it in Applications and opens it. (A copy downloaded in the browser is called “damaged” by macOS, because the app isn’t notarised by Apple; this way avoids that.)',
  macZip: 'Or download the zip',
};

export function showHome({ character = 'cyborg', onCharacter, styles = {}, lite = false, look = null, stars = 0, slots = null, mode = 'time', onLook, onSlots, onCustomize, onDeploy, onOnline, onJoin, onReady, onMode, onScan, onInvite, onLeave } = {}) {
  let pick = character;
  const key = () => pick;
  const mem = { ...styles }; // (each card's last style: tapping the card wears it again)
  // The character cards: one with styles (the Cyborg: Classic, Detailed, each with a picture) or a plain one.
  const shown = (c) => (familyOf(pick) === c ? pick : mem[c.key]) ?? c.styles[0].key;
  const card = (c) => !c.styles
    ? `<button type="button" role="radio" data-char="${c.key}"><b>${c.name}</b><small>${c.look}</small></button>`
    : `<div class="hm-fam"><button type="button" role="radio" data-fam="${c.key}"><b>${c.name}</b><small></small></button>`
      + `<div class="hm-styles" role="radiogroup" aria-label="${c.name} style">${c.styles.map((st) => `<button type="button" role="radio" data-char="${st.key}" title="${st.look}${lite && st.heavy ? ' (heavier on this device: more detail to draw)' : ''}">`
      + `<img src="/charsel/style-${st.key}.webp" alt="" width="64" height="64" decoding="async" /><span>${st.name}</span>${lite && st.heavy ? '<small>Heavier</small>' : ''}</button>`).join('')}</div></div>`;
  const el = document.createElement('div');
  el.id = 'home';
  el.covers = false;
  el.innerHTML = `
    <div class="hm-chars" role="radiogroup" aria-label="Character">${CHARACTERS.map(card).join('')}</div>
    <div class="hm-pick">
      <button type="button" class="hm-sel" aria-expanded="false"><span class="hm-sl">Customize character</span><b>${charName(character)}</b><i>▾</i></button>
      <div class="hm-list hm-cust" hidden></div>
    </div>
    <div class="hm-btns">
      <button type="button" class="hm-b hm-deploy" data-a="deploy">Deploy ›</button>
      ${onOnline ? '<div class="hm-row"><button type="button" class="hm-b" data-a="join">Join room</button><button type="button" class="hm-b" data-a="online">Play online</button></div>' : ''}
      <div class="hm-apps"${IN_APP ? ' hidden' : ''}>
        <span class="hm-al">Get the app</span>
        <div class="hm-row">
          <a class="hm-b hm-app" href="${ANDROID_DL}D-Battle-Ground-Android.apk" download data-app="android">${ANDROID} Android</a>
          <button type="button" class="hm-b hm-app" disabled title="Coming soon">${APPLE} iOS <small>Coming soon</small></button>
          <a class="hm-b hm-app" href="${MAC_DL}D-Battle-Ground-mac-arm64.zip" download data-app="mac">${APPLE} Mac</a>
        </div>
        <p class="hm-ahint" hidden></p>
      </div>
    </div>
    <div class="hm-lobby" hidden>
      <div class="hm-lstat"></div>
      <div class="hm-mode"><button type="button" class="hm-b hm-modeb" data-l="mode"><span>Match type</span><b></b><i>▾</i></button>
        <div class="hm-menu" hidden>${MATCH_TYPES.map((m) => `<button type="button" data-mode="${m.key}"${m.lock ? ' disabled' : ''}><b>${m.name}</b><small>${m.lock ? '🔒 Locked · coming soon' : m.sub}</small></button>`).join('')}</div></div>
      <div class="hm-lrow">
        <button type="button" class="hm-qr" data-l="qr" aria-label="Room QR code (tap to enlarge)"></button>
        <div class="hm-lbtns">
          <button type="button" class="hm-b hm-deploy hm-ready" data-l="ready" hidden>Ready</button>
          <button type="button" class="hm-b" data-l="invite">Invite</button>
          <button type="button" class="hm-b" data-l="leave">Leave</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);

  // Customize character: each choice dresses the player in the game at once.
  const list = $('.hm-list'), sel = $('.hm-sel');
  const openList = (show) => {
    if (list.hidden === !show) return;
    list.hidden = !show; sel.setAttribute('aria-expanded', String(show));
    el.classList.toggle('hm-customizing', show);
    onCustomize?.(show); // (the game's camera comes round to the front of the character)
  };
  sel.addEventListener('click', () => openList(list.hidden));
  // The character: a card, or one of the Cyborg's styles (onCharacter: the game changes the player's body).
  const showPick = () => {
    const fam = familyOf(pick);
    if (fam.styles) mem[fam.key] = pick;
    el.querySelectorAll('[data-char], [data-fam]').forEach((x) => {
      const on = x.dataset.fam ? x.dataset.fam === fam.key : x.dataset.char === pick;
      x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on));
    });
    el.querySelectorAll('.hm-fam').forEach((f) => {
      const c = CHARACTERS.find((x) => x.key === f.querySelector('[data-fam]').dataset.fam), k = shown(c);
      f.querySelector('[data-fam] small').textContent = c.styles.find((st) => st.key === k).look;
      f.querySelectorAll('[data-char]').forEach((x) => x.classList.toggle('cur', x.dataset.char === k));
    });
    sel.querySelector('b').textContent = charName(pick);
    el.customizer?.limbs(pick === 'cyborg');
    el.customizer?.body(familyOf(pick).key);
  };
  const choose = (k) => {
    if (k === pick) return;
    pick = k;
    showPick();
    onCharacter?.(pick);
  };
  el.querySelectorAll('[data-char]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.char)));
  el.querySelectorAll('[data-fam]').forEach((b) => b.addEventListener('click', () => choose(shown(CHARACTERS.find((c) => c.key === b.dataset.fam)))));
  el.customizer = customize(list, { look, stars, slots, onLook, onSlots });
  showPick();
  list.querySelector('[data-c="done"]').addEventListener('click', () => openList(false));

  const deploy = $('[data-a="deploy"]');
  deploy.addEventListener('click', () => {
    if (deploy.disabled) return;
    const r = onDeploy?.(key());
    if (r === false) { deploy.textContent = 'Loading…'; deploy.disabled = true; return; }
    if (r !== 'keep') el.close();
  });
  el.querySelectorAll('[data-app]').forEach((a) => a.addEventListener('click', (e) => {
    if (a.dataset.app === 'mac') e.preventDefault();
    const h = $('.hm-ahint');
    h.textContent = APP_HINT[a.dataset.app];
    if (a.dataset.app === 'mac') {
      // The Mac button shows the install command rather than downloading (a browser download would be "damaged").
      const cmd = document.createElement('span');
      cmd.className = 'hm-cmd';
      cmd.innerHTML = '<code></code><button type="button">Copy</button>';
      const code = cmd.querySelector('code'), copy = cmd.querySelector('button');
      code.textContent = MAC_INSTALL;
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(MAC_INSTALL); copy.textContent = 'Copied'; }
        catch { getSelection()?.selectAllChildren(code); copy.textContent = 'Press ⌘C'; }
      });
      const zip = document.createElement('a');
      zip.href = `${MAC_DL}D-Battle-Ground-mac-${macArch()}.zip`; zip.download = ''; zip.textContent = APP_HINT.macZip;
      h.append(cmd, zip);
    }
    h.hidden = false;
  }));
  $('[data-a="online"]')?.addEventListener('click', () => { el.lobby({ link: '', text: 'Connecting…' }); onOnline?.(key()); });
  // Join room: a box with Scan QR, or the room's code typed in and Join.
  $('[data-a="join"]')?.addEventListener('click', () => {
    el.querySelector('.hm-joinbox')?.remove();
    const box = document.createElement('div');
    box.className = 'hm-joinbox';
    box.innerHTML = `<form class="hm-jcard"><h3>Join a room</h3>
      <button type="button" class="hm-b" data-j="scan">${SCAN}<span>Scan QR</span></button>
      <div class="hm-jor">or enter the room code</div>
      <div class="hm-jrow"><input name="code" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="e.g. 9XW5D" /><button type="submit" class="hm-b hm-deploy">Join</button></div>
      <p class="hm-jerr"></p><button type="button" class="hm-jx" data-j="close">Cancel</button></form>`;
    const close = () => box.remove(), input = box.querySelector('input');
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    box.addEventListener('keydown', (e) => e.stopPropagation()); // (typing doesn't drive the game)
    box.querySelector('[data-j="close"]').addEventListener('click', close);
    box.querySelector('[data-j="scan"]').addEventListener('click', () => { close(); onScan?.(key()); });
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (code.length < 3) { box.querySelector('.hm-jerr').textContent = 'Enter the room code (letters and numbers).'; return; }
      close();
      el.lobby({ link: '', text: 'Connecting…' });
      onJoin?.(code, key());
    });
    document.body.appendChild(box);
    input.focus();
  });

  // The lobby: the room's QR code (tap: big, for a friend's phone), Ready (the owner), Invite, Leave, Match type.
  let link = '';
  const zoom = () => {
    if (!link) return;
    const z = document.createElement('div');
    z.className = 'hm-qrbig';
    z.innerHTML = `<div>${qrSvg(link)}<p>Scan to join this room</p></div>`;
    z.addEventListener('click', () => z.remove());
    document.body.appendChild(z);
  };
  const menu = $('.hm-menu');
  el.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.l;
    if (k === 'mode') { menu.hidden = !menu.hidden; return; }
    if (k === 'ready') onReady?.(); else if (k === 'invite') onInvite?.(); else if (k === 'leave') onLeave?.(); else zoom();
  }));
  const setMode = (k) => {
    mode = k;
    $('.hm-modeb b').textContent = typeName(k);
    el.querySelectorAll('[data-mode]').forEach((n) => n.classList.toggle('on', n.dataset.mode === k));
  };
  setMode(mode);
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    if (b.disabled) return;
    setMode(b.dataset.mode);
    menu.hidden = true;
    onMode?.(mode);
  }));
  // (a tap anywhere else closes an open list)
  const outside = (e) => {
    if (!el.isConnected) return removeEventListener('pointerdown', outside, true);
    if (!e.target.closest('.hm-mode')) menu.hidden = true;
  };
  addEventListener('pointerdown', outside, true);
  el.setMode = setMode;
  el.lobby = (st) => {
    el.classList.toggle('hm-inlobby', !!st);
    $('.hm-lobby').hidden = !st;
    $('.hm-btns').hidden = !!st;
    if (!st) { link = ''; menu.hidden = true; document.querySelector('.hm-qrbig')?.remove(); return; }
    const s = $('.hm-lstat'); if (s.textContent !== st.text) s.textContent = st.text;
    const r = $('.hm-ready'); r.hidden = !st.ready; r.disabled = !st.ready?.on;
    if (st.link !== link) { link = st.link; const q = $('.hm-qr'); q.innerHTML = link ? qrSvg(link) : '<i></i>'; q.disabled = !link; }
  };
  el.close = () => {
    if (el.classList.contains('hm-out')) return;
    el.classList.add('hm-out');
    document.querySelector('.hm-joinbox')?.remove();
    setTimeout(() => el.remove(), 300);
  };
  // Enter deploys.
  const keys = (e) => {
    if (!el.isConnected) return removeEventListener('keydown', keys);
    if (e.key === 'Enter' && !el.classList.contains('hm-inlobby') && !document.querySelector('.hm-joinbox') && !document.getElementById('settings')?.matches(':not(.hidden)')) deploy.click();
  };
  addEventListener('keydown', keys);

  return el;
}
