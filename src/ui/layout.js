// Phone button layout: where each action button sits, how big it is, how
// see-through, and whether it is shown at all. The default layout is anchored
// to the screen corners; a custom one stores each button's centre as a
// fraction of the screen, plus its size (s), opacity (o) and hidden flag (h).
// Three layouts can be kept (settings.layouts) and switched.
import { settings, saveSettings, activeLayout } from '../settings.js';

// Default centre of each button: r/b = px from the right/bottom edge, l/t =
// px from the left/top edge (all inside the safe area), c = px from the middle of
// the screen (- is left), or fx/fy = a fraction of the screen; d = its normal
// diameter; h = hidden unless the player shows it in a layout.
//
// The player's own layout (measured from their phone): Fire low on the right with Jump and Aim round it,
// Crouch and a small Reload below, the left fire button and Aim stacked at the right edge, peek top left.
// Grenade, Med inject, Sight and Change gun are hidden by default: the inventory slots change gun and start
// injecting, and holding Aim picks the sight; a layout can show any of them again.
const DEFAULTS = {
  fire: { r: 70, b: 74, d: 86 },
  aim: { r: 2, b: 139, d: 76 }, // hold: pick the sight (1x / 4x)
  crouch: { r: 162, b: 27, d: 62 }, // tap: crouch / stand; hold: lie down (prone)
  jump: { r: 146, b: 123, d: 62 },
  dodge: { r: 228, b: 82, d: 56 }, // tap: roll the way the stick points
  cover: { r: 236, b: 160, d: 50 }, // tap: take cover at the crosshair's +; in cover: dash to the cover at the +, or leave
  grapple: { r: 182, b: 206, d: 50 }, // tap: fire the grappling hook where the crosshair is, again to let go (dim: nothing there it can bite)
  reload: { r: 242, b: -5, d: 36 },
  grenade: { r: 222, b: 160, d: 52, h: true }, // hold to aim, let go to throw
  heal: { r: 70, b: 250, d: 48, h: true },
  fireL: { r: 3, t: 98, d: 76 },
  peekL: { l: 2, t: 151, d: 49 },
  peekR: { l: 66, t: 151, d: 49 },
  peek: { l: 30, t: 151, d: 56 }, // one button (Settings: Peek buttons, Joined): flick left / right to lean, tap to straighten
  sight: { l: 190, t: 92, d: 40, h: true }, // red dot / 4x scope
  shoulder: { l: 18, b: 8, d: 38 }, // bottom left corner: which shoulder the camera looks over (the hand points that way)
  eye: { r: 30, t: 30, d: 44 }, // top right corner: look all round
  swap: { r: 300, b: 135, d: 48, h: true }, // change gun (Thompson / pistol)
  // Not a button: the online match's time, players and kills (#matchHud), beside the pause button (raw: from the
  // screen's own safe edge, as the pause button is; wide: its width is its own, d its height).
  match: { l: 122, t: 18, d: 26, raw: true, wide: true },
  // Not buttons either: the HUD's minimap (top right, beside Free look) and your portrait with the health bar (top
  // left, beside the pause button); d: their height, w: their width.
  map: { r: 112, t: 46, d: 104, hud: true },
  hp: { l: 137, t: 22, d: 56, w: 254, hud: true },
};
const LABEL = { fire: 'Fire', fireL: 'Left fire', aim: 'Aim', jump: 'Jump', dodge: 'Roll', cover: 'Cover', grapple: 'Grappling hook', crouch: 'Crouch', reload: 'Reload', grenade: 'Grenade', heal: 'Med inject', peekL: 'Peek left', peekR: 'Peek right', peek: 'Peek', sight: 'Sight', shoulder: 'Switch shoulder', eye: 'Free look', swap: 'Change gun', match: 'Match info', map: 'Minimap', hp: 'Health' };

// Starting points for the editor. Buttons not listed stay where the default puts them.
export const PRESETS = {
  // Two thumbs: everything on the right, fire on both sides.
  two: {},
  // Left index finger on a top-left fire button (with peek next to it).
  claw3: {
    fireL: { x: 0.1, y: 0.27, s: 1.1, o: 1 },
    peekL: { x: 0.21, y: 0.13, s: 1, o: 1 },
    peekR: { x: 0.29, y: 0.13, s: 1, o: 1 },
    peek: { x: 0.25, y: 0.13, s: 1, o: 1 },
  },
  // Also the right index finger on jump and crouch, top right.
  claw4: {
    fireL: { x: 0.1, y: 0.27, s: 1.1, o: 1 },
    peekL: { x: 0.21, y: 0.13, s: 1, o: 1 },
    peekR: { x: 0.29, y: 0.13, s: 1, o: 1 },
    peek: { x: 0.25, y: 0.13, s: 1, o: 1 },
    jump: { x: 0.79, y: 0.2, s: 1, o: 1 },
    crouch: { x: 0.885, y: 0.36, s: 1, o: 1 },
    heal: { x: 0.69, y: 0.17, s: 1, o: 1 },
  },
};
const ITEMS = '#actions [data-act], #matchHud, .hp-map, .hp-me'; // what a layout places
const HUD_BOX = (el) => el.classList.contains('hp-map') || el.classList.contains('hp-me'); // (sized by their own CSS)
const GRID = 16; // px, snapping grid
const ALIGN = 10; // px, how close to another button's line before it lines up

// Safe-area insets (notches), read from CSS.
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(probe);
function insets() {
  const cs = getComputedStyle(probe);
  const n = (v) => parseFloat(v) || 0;
  return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
}

// Peek as one button or two (Settings: Peek buttons): the other kind isn't used at all (not shown, not in the editor).
// Jump and Roll merged (Settings: Jump & Roll): the Roll button isn't used (Jump rolls when flicked).
// The match info is shown in the play HUD's top bar instead, when that HUD is on.
// (The rope and the grenade have no buttons on a phone (the grenade: its loadout slot, then Fire): the rings drawn in the world are tapped instead: main.js worldTap. Cover has its button: it takes the cover at the crosshair's +.)
const unused = (act) => act === 'grapple' || act === 'grenade' || act === 'map' || (act === 'match' && document.body.classList.contains('hudpro')) || (settings.peekButtons === 'separate' ? act === 'peek' : act === 'peekL' || act === 'peekR') || (act === 'dodge' && settings.jumpRoll === 'merged');

// Centre (px), size multiplier, opacity and hidden flag of a button in a layout.
function place(act, layout) {
  const d = DEFAULTS[act];
  const c = layout?.[act];
  const W = innerWidth, H = innerHeight;
  const extra = { s: c?.s ?? 1, o: c?.o ?? 1, h: unused(act) || !!(c?.h ?? d.h), d: d.d };
  if (c && typeof c.x === 'number') {
    if (!d.hud) return { x: c.x * W, y: c.y * H, ...extra };
    const ry = (d.d * extra.s) / 2, rx = ((d.w ?? d.d) * extra.s) / 2;
    return { x: Math.min(W - rx, Math.max(rx, c.x * W)), y: Math.min(H - ry, Math.max(ry, c.y * H)), ...extra };
  }
  // (at least the margins of a phone with a notch, so the buttons keep the same spacing on every phone)
  const n = insets(), i = d.raw ? n : { t: n.t, l: Math.max(n.l, 44), r: Math.max(n.r, 44), b: Math.max(n.b, 18) };
  const x = d.fx !== undefined ? d.fx * W : d.c !== undefined ? W / 2 + d.c : d.l !== undefined ? 14 + i.l + d.l : W - 14 - i.r - d.r;
  const y = d.fy !== undefined ? d.fy * H : d.t !== undefined ? 14 + i.t + d.t : H - 14 - i.b - d.b;
  // (kept wholly on the screen: on a phone without a notch the edge buttons would otherwise hang off it)
  const k = d.hud ? extra.s : 1; // (the HUD boxes are scaled about their centre: their scaled size stays on)
  const r = (d.d * k) / 2 + 4, rx = ((d.w ?? d.d) * k) / 2 + 4;
  return { x: Math.min(W - rx, Math.max(rx, x)), y: Math.min(H - r, Math.max(r, y)), ...extra };
}

function style(el, p) {
  // (the HUD's minimap and health block: placed by a layout only on phones; on a desktop their CSS places them)
  if (HUD_BOX(el) && !document.body.classList.contains('touch')) {
    el.style.left = el.style.top = ''; el.style.removeProperty('--s'); el.style.removeProperty('--o'); el.classList.remove('hidden-btn');
    return;
  }
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  if (!el.classList.contains('matchhud') && !HUD_BOX(el)) el.style.width = el.style.height = `${p.d}px`; // (the match info: its own size)
  el.style.setProperty('--s', p.s);
  el.style.setProperty('--o', p.o);
  el.classList.toggle('hidden-btn', p.h);
}

// Put the real buttons where the layout in use says.
export function applyLayout() {
  for (const el of document.querySelectorAll(ITEMS)) style(el, place(el.dataset.act, activeLayout()));
}
addEventListener('resize', () => applyLayout());

// ---- editor -------------------------------------------------------------------------------
// Full-screen overlay with copies of the buttons over the game: drag to move,
// tap to pick one and change its size and opacity or hide it, then Save /
// Cancel. Presets, undo, per-button reset, snapping, lock and three layout slots.
export function openLayoutEditor({ onClose } = {}) {
  const ed = document.getElementById('layoutEditor');
  const q = (s) => ed.querySelector(s);
  const stage = q('.stage');
  const sizeIn = q('#lySize');
  const opIn = q('#lyOpacity');
  const nameEl = q('.ly-name');
  const gv = q('.gv'), gh = q('.gh');
  const drafts = JSON.parse(JSON.stringify(settings.layouts));
  let slot = settings.slot;
  let sel = 'fire';
  const draft = () => drafts[slot];
  const history = []; // undo: earlier copies of the layout being edited, per slot
  const snapshot = () => {
    history.push({ slot, layout: JSON.stringify(draft()) });
    if (history.length > 50) history.shift();
  };

  // A still picture of the HUD behind the buttons, so the layout is seen in context.
  const pv = q('.pv-vitals');
  pv.textContent = '';
  const vit = document.getElementById('vitals');
  if (vit) { const v = vit.cloneNode(true); v.removeAttribute('id'); pv.appendChild(v); }

  stage.textContent = '';
  const els = {};
  for (const src of document.querySelectorAll(ITEMS)) {
    const act = src.dataset.act;
    if (unused(act)) continue;
    const el = src.cloneNode(true);
    el.classList.remove('on', 'hidden', 'pressed', 'busy', 'cooking', 'used-up');
    el.removeAttribute('id');
    // (the minimap's picture: a canvas isn't copied with the element)
    const c0 = src.querySelector('canvas'), c1 = el.querySelector('canvas');
    if (c0 && c1) c1.getContext('2d').drawImage(c0, 0, 0);
    stage.appendChild(el);
    els[act] = el;
  }
  const render = () => {
    for (const act in els) {
      style(els[act], place(act, draft()));
      els[act].classList.toggle('selected', act === sel);
    }
    const p = place(sel, draft());
    nameEl.textContent = LABEL[sel] + (p.h ? ' (hidden)' : '');
    sizeIn.value = Math.round(p.s * 100);
    opIn.value = Math.round(p.o * 100);
    q('#lySizeVal').textContent = `${sizeIn.value}%`;
    q('#lyOpacityVal').textContent = `${opIn.value}%`;
    q('#lyHide').textContent = p.h ? 'Show' : 'Hide';
    q('#lyHide').classList.toggle('active', p.h);
    q('#lyUndo').disabled = !history.some((h) => h.slot === slot);
    ed.querySelectorAll('[data-lyslot]').forEach((b) => b.classList.toggle('active', +b.dataset.lyslot === slot));
    q('#lySnap').classList.toggle('active', settings.snap);
    q('#lyLock').classList.toggle('active', settings.lock);
    ed.classList.toggle('snap', settings.snap);
    ed.classList.toggle('locked', settings.lock);
  };
  // Make a button's entry explicit (position as screen fractions) before changing it.
  const entry = (act) => {
    const p = place(act, draft());
    draft()[act] = { x: p.x / innerWidth, y: p.y / innerHeight, s: p.s, o: p.o, h: p.h };
    return draft()[act];
  };
  // Snap a dragged centre: line up with another button's centre if close, else to the grid.
  const snap = (act, x, y) => {
    let sx = null, sy = null;
    for (const other in els) {
      const o = place(other, draft());
      if (other === act || o.h) continue;
      if (Math.abs(o.x - x) < ALIGN && (sx === null || Math.abs(o.x - x) < Math.abs(sx - x))) sx = o.x;
      if (Math.abs(o.y - y) < ALIGN && (sy === null || Math.abs(o.y - y) < Math.abs(sy - y))) sy = o.y;
    }
    gv.classList.toggle('hidden', sx === null);
    gh.classList.toggle('hidden', sy === null);
    if (sx !== null) gv.style.left = `${sx}px`;
    if (sy !== null) gh.style.top = `${sy}px`;
    return { x: sx ?? Math.round(x / GRID) * GRID, y: sy ?? Math.round(y / GRID) * GRID };
  };
  const hideGuides = () => { gv.classList.add('hidden'); gh.classList.add('hidden'); };

  for (const act in els) {
    const el = els[act];
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sel = act;
      render();
      if (settings.lock) return; // locked: tap to pick, no moving
      el.setPointerCapture(e.pointerId);
      const p = place(act, draft());
      const ox = p.x - e.clientX, oy = p.y - e.clientY;
      let moved = false;
      const move = (ev) => {
        if (!moved) { snapshot(); moved = true; }
        const half = (p.d * p.s) / 2;
        let x = ev.clientX + ox, y = ev.clientY + oy;
        if (settings.snap) ({ x, y } = snap(act, x, y));
        const c = entry(act);
        c.x = Math.min(innerWidth - half, Math.max(half, x)) / innerWidth;
        c.y = Math.min(innerHeight - half, Math.max(half, y)) / innerHeight;
        render();
      };
      const up = () => {
        hideGuides();
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }
  // Sliders: one undo step per drag of the slider.
  for (const [input, key] of [[sizeIn, 's'], [opIn, 'o']]) {
    input.onpointerdown = snapshot;
    input.onkeydown = snapshot;
    input.oninput = () => { entry(sel)[key] = input.value / 100; render(); };
  }
  q('#lyHide').onclick = () => {
    snapshot();
    const c = entry(sel);
    c.h = !c.h; // kept even when false: some buttons are hidden by default
    render();
  };
  q('#lyResetOne').onclick = () => { snapshot(); delete draft()[sel]; render(); };
  q('#lyUndo').onclick = () => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].slot !== slot) continue;
      drafts[slot] = JSON.parse(history[i].layout);
      history.splice(i, 1);
      break;
    }
    render();
  };
  ed.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => { snapshot(); drafts[slot] = JSON.parse(JSON.stringify(PRESETS[b.dataset.preset])); render(); };
  });
  q('#lySnap').onclick = () => { settings.snap = !settings.snap; saveSettings(); render(); };
  q('#lyMove').onclick = () => ed.classList.toggle('bar-bottom');
  q('#lyLock').onclick = () => { settings.lock = !settings.lock; saveSettings(); render(); };
  ed.querySelectorAll('[data-lyslot]').forEach((b) => { b.onclick = () => { slot = +b.dataset.lyslot; render(); }; });

  const close = () => {
    hideGuides();
    ed.classList.add('hidden');
    document.body.classList.remove('editing-layout');
    onClose?.();
  };
  // Save keeps all three layouts and uses the one on screen.
  q('#lySave').onclick = () => {
    settings.layouts = drafts;
    settings.slot = slot;
    saveSettings();
    applyLayout();
    close();
  };
  q('#lyCancel').onclick = close;

  ed.classList.remove('hidden');
  document.body.classList.add('editing-layout');
  render();
}
