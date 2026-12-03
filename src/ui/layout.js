// Phone button layout: where each action button sits, how big it is and how
// see-through. The default layout is anchored to the screen corners; a custom
// one stores each button's centre as a fraction of the screen, plus its size
// and opacity. Three layouts can be kept (settings.layouts) and switched.
import { settings, saveSettings, activeLayout } from '../settings.js';

// Default centre of each button in px from a screen edge (inside the safe
// area): r/b = from the right/bottom, l = from the left, t = from the top;
// d = its normal diameter.
const DEFAULTS = {
  fire: { r: 57, b: 87, d: 86 },
  aim: { r: 141, b: 161, d: 62 },
  jump: { r: 45, b: 173, d: 62 },
  crouch: { r: 141, b: 87, d: 62 },
  reload: { r: 209, b: 41, d: 54 },
  grenade: { r: 209, b: 123, d: 54 },
  heal: { r: 277, b: 41, d: 54 },
  fireL: { l: 75, b: 200, d: 70 },
  peekL: { l: 35, t: 90, d: 46 },
  peekR: { l: 95, t: 90, d: 46 },
};
export const SIZE = { min: 0.6, max: 1.8 };
export const OPACITY = { min: 0.2, max: 1 };
const LABEL = { fire: 'Fire', fireL: 'Left fire', aim: 'Aim', jump: 'Jump', crouch: 'Crouch', reload: 'Reload', grenade: 'Grenade', heal: 'Bandage', peekL: 'Peek left', peekR: 'Peek right' };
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

// Centre (px), size multiplier and opacity of a button in a layout.
function place(act, layout) {
  const d = DEFAULTS[act];
  const c = layout?.[act];
  const W = innerWidth, H = innerHeight;
  if (c && typeof c.x === 'number') return { x: c.x * W, y: c.y * H, s: c.s ?? 1, o: c.o ?? 1, d: d.d };
  const i = insets();
  const x = d.l !== undefined ? 14 + i.l + d.l : W - 14 - i.r - d.r;
  const y = d.t !== undefined ? 14 + i.t + d.t : H - 14 - i.b - d.b;
  return { x, y, s: c?.s ?? 1, o: c?.o ?? 1, d: d.d };
}

function style(el, p) {
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  el.style.width = el.style.height = `${p.d}px`;
  el.style.setProperty('--s', p.s);
  el.style.opacity = p.o;
}

// Put the real buttons where the layout in use says.
export function applyLayout() {
  document.body.classList.toggle('no-left-fire', !settings.leftFire);
  for (const el of document.querySelectorAll('#actions [data-act]')) style(el, place(el.dataset.act, activeLayout()));
}
addEventListener('resize', () => applyLayout());

// ---- editor -------------------------------------------------------------------------------
// Full-screen overlay with copies of the buttons over the game: drag to move,
// tap to pick one and change its size and opacity, then Save / Default /
// Cancel. Snap lines buttons up with each other (or a grid); 1 2 3 switch layouts.
export function openLayoutEditor({ onClose } = {}) {
  const ed = document.getElementById('layoutEditor');
  const stage = ed.querySelector('.stage');
  const sizeIn = ed.querySelector('#lySize');
  const opIn = ed.querySelector('#lyOpacity');
  const nameEl = ed.querySelector('.ly-name');
  const gv = ed.querySelector('.gv'), gh = ed.querySelector('.gh');
  const snapBtn = ed.querySelector('#lySnap');
  const drafts = JSON.parse(JSON.stringify(settings.layouts));
  let slot = settings.slot;
  let sel = 'fire';
  const draft = () => drafts[slot];

  // A still picture of the HUD behind the buttons, so the layout is seen in context.
  const pv = ed.querySelector('.pv-vitals');
  pv.innerHTML = '';
  const vit = document.getElementById('vitals');
  if (vit) { const v = vit.cloneNode(true); v.removeAttribute('id'); pv.appendChild(v); }

  stage.innerHTML = '';
  const els = {};
  for (const src of document.querySelectorAll('#actions [data-act]')) {
    const act = src.dataset.act;
    if (act === 'fireL' && !settings.leftFire) continue;
    const el = src.cloneNode(true);
    el.classList.remove('on', 'hidden', 'pressed', 'busy', 'cooking');
    el.removeAttribute('id');
    stage.appendChild(el);
    els[act] = el;
  }
  const render = () => {
    for (const act in els) {
      style(els[act], place(act, draft()));
      els[act].classList.toggle('selected', act === sel);
    }
    const p = place(sel, draft());
    nameEl.textContent = LABEL[sel];
    sizeIn.value = Math.round(p.s * 100);
    opIn.value = Math.round(p.o * 100);
    ed.querySelector('#lySizeVal').textContent = `${sizeIn.value}%`;
    ed.querySelector('#lyOpacityVal').textContent = `${opIn.value}%`;
    ed.querySelectorAll('[data-lyslot]').forEach((b) => b.classList.toggle('active', +b.dataset.lyslot === slot));
    snapBtn.classList.toggle('active', settings.snap);
    ed.classList.toggle('snap', settings.snap);
  };
  // Make a button's entry explicit (position as screen fractions) before changing it.
  const entry = (act) => {
    const p = place(act, draft());
    draft()[act] = { x: p.x / innerWidth, y: p.y / innerHeight, s: p.s, o: p.o };
    return draft()[act];
  };
  // Snap a dragged centre: line up with another button's centre if close, else to the grid.
  const snap = (act, x, y) => {
    let sx = null, sy = null;
    for (const other in els) {
      if (other === act) continue;
      const q = place(other, draft());
      if (Math.abs(q.x - x) < ALIGN && (sx === null || Math.abs(q.x - x) < Math.abs(sx - x))) sx = q.x;
      if (Math.abs(q.y - y) < ALIGN && (sy === null || Math.abs(q.y - y) < Math.abs(sy - y))) sy = q.y;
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
      el.setPointerCapture(e.pointerId);
      const p = place(act, draft());
      const ox = p.x - e.clientX, oy = p.y - e.clientY;
      const move = (ev) => {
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
  sizeIn.oninput = () => { entry(sel).s = sizeIn.value / 100; render(); };
  opIn.oninput = () => { entry(sel).o = opIn.value / 100; render(); };
  snapBtn.onclick = () => { settings.snap = !settings.snap; saveSettings(); render(); };
  ed.querySelectorAll('[data-lyslot]').forEach((b) => { b.onclick = () => { slot = +b.dataset.lyslot; render(); }; });

  const close = () => {
    hideGuides();
    ed.classList.add('hidden');
    document.body.classList.remove('editing-layout');
    onClose?.();
  };
  // Save keeps all three layouts and uses the one on screen.
  ed.querySelector('#lySave').onclick = () => {
    settings.layouts = drafts;
    settings.slot = slot;
    saveSettings();
    applyLayout();
    close();
  };
  ed.querySelector('#lyDefault').onclick = () => { drafts[slot] = {}; render(); };
  ed.querySelector('#lyCancel').onclick = close;

  ed.classList.remove('hidden');
  document.body.classList.add('editing-layout');
  render();
}
