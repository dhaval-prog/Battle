// Phone button layout: where each action button sits, how big it is and how
// see-through. The default layout is anchored to the bottom-right corner; a
// custom one (saved in settings.layout) stores each button's centre as a
// fraction of the screen, plus its size and opacity.
import { settings, saveSettings } from '../settings.js';

// Default centre of each button, in px from the screen's right and bottom
// edges (inside the safe area), and its normal diameter.
const DEFAULTS = {
  fire: { r: 57, b: 87, d: 86 },
  aim: { r: 141, b: 161, d: 62 },
  jump: { r: 45, b: 173, d: 62 },
  crouch: { r: 141, b: 87, d: 62 },
  reload: { r: 209, b: 41, d: 54 },
  grenade: { r: 209, b: 123, d: 54 },
};
export const SIZE = { min: 0.6, max: 1.8 };
export const OPACITY = { min: 0.2, max: 1 };
const LABEL = { fire: 'Fire', aim: 'Aim', jump: 'Jump', crouch: 'Crouch', reload: 'Reload', grenade: 'Grenade' };

// Safe-area insets (notches), read from CSS.
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(probe);
function insets() {
  const cs = getComputedStyle(probe);
  return { r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0 };
}

// Centre (px), size multiplier and opacity of a button in a layout.
function place(act, layout) {
  const d = DEFAULTS[act];
  const c = layout?.[act];
  const W = innerWidth, H = innerHeight;
  if (c && typeof c.x === 'number') return { x: c.x * W, y: c.y * H, s: c.s ?? 1, o: c.o ?? 1, d: d.d };
  const i = insets();
  return { x: W - 14 - i.r - d.r, y: H - 14 - i.b - d.b, s: c?.s ?? 1, o: c?.o ?? 1, d: d.d };
}

function style(el, p) {
  el.style.left = `${p.x}px`;
  el.style.top = `${p.y}px`;
  el.style.width = el.style.height = `${p.d}px`;
  el.style.setProperty('--s', p.s);
  el.style.opacity = p.o;
}

// Put the real buttons where the saved layout says.
export function applyLayout() {
  for (const el of document.querySelectorAll('#actions [data-act]')) style(el, place(el.dataset.act, settings.layout));
}
addEventListener('resize', () => applyLayout());

// ---- editor -------------------------------------------------------------------------------
// Full-screen overlay with copies of the buttons: drag to move, tap to pick
// one and change its size and opacity, then Save / Default / Cancel.
export function openLayoutEditor() {
  const ed = document.getElementById('layoutEditor');
  const stage = ed.querySelector('.stage');
  const sizeIn = ed.querySelector('#lySize');
  const opIn = ed.querySelector('#lyOpacity');
  const nameEl = ed.querySelector('.ly-name');
  let draft = JSON.parse(JSON.stringify(settings.layout || {}));
  let sel = 'fire';

  stage.innerHTML = '';
  const els = {};
  for (const src of document.querySelectorAll('#actions [data-act]')) {
    const act = src.dataset.act;
    const el = src.cloneNode(true);
    el.classList.remove('on', 'hidden');
    el.removeAttribute('id');
    stage.appendChild(el);
    els[act] = el;
  }
  const render = () => {
    for (const act in els) {
      style(els[act], place(act, draft));
      els[act].classList.toggle('selected', act === sel);
    }
    const p = place(sel, draft);
    nameEl.textContent = LABEL[sel];
    sizeIn.value = Math.round(p.s * 100);
    opIn.value = Math.round(p.o * 100);
    ed.querySelector('#lySizeVal').textContent = `${sizeIn.value}%`;
    ed.querySelector('#lyOpacityVal').textContent = `${opIn.value}%`;
  };
  // Make a button's entry explicit (position as screen fractions) before changing it.
  const entry = (act) => {
    const p = place(act, draft);
    draft[act] = { x: p.x / innerWidth, y: p.y / innerHeight, s: p.s, o: p.o };
    return draft[act];
  };

  for (const act in els) {
    const el = els[act];
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sel = act;
      render();
      el.setPointerCapture(e.pointerId);
      const p = place(act, draft);
      const ox = p.x - e.clientX, oy = p.y - e.clientY;
      const move = (ev) => {
        const half = (p.d * p.s) / 2;
        const c = entry(act);
        c.x = Math.min(innerWidth - half, Math.max(half, ev.clientX + ox)) / innerWidth;
        c.y = Math.min(innerHeight - half, Math.max(half, ev.clientY + oy)) / innerHeight;
        render();
      };
      const up = () => {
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

  const close = () => { ed.classList.add('hidden'); document.body.classList.remove('editing-layout'); };
  ed.querySelector('#lySave').onclick = () => {
    settings.layout = draft;
    saveSettings();
    applyLayout();
    close();
  };
  ed.querySelector('#lyDefault').onclick = () => { draft = {}; render(); };
  ed.querySelector('#lyCancel').onclick = close;

  ed.classList.remove('hidden');
  document.body.classList.add('editing-layout');
  render();
}
