// Customize character (on the home screen, ui/home.js): the cyborg's robot parts, or the Rookie's outfit (hair,
// upper and lower wear, shoes). Tabs: My looks (three saved looks of your own, Randomize) and the character's own
// (Robot or Outfit: body(key) shows that one's), with its rows of choices (player/lookData.js FIELDS):
// named options as chips (a colour field would show swatches with a full colour picker after them). Choices earned with stars show a lock and how many it takes. Every change calls
// onLook(look) (the game dresses the player at once and saves it).
//
//   customize(el, { look, stars, slots, onLook(look), onSlots(slots) }) -> { set(look), limbs(on), body(key), get look }
//   (limbs(false): the body's robot arm and leg are its own, as on the Cyborg's Detailed style: Robot parts
//   is greyed out with a note; the metal finish still paints them.)
//   (slots: 3 saved looks or nulls.) The panel is el's.
import { FIELDS, TABS, fixLook, randomLook, option } from '../player/lookData.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function customize(el, { look, stars = 0, slots = [null, null, null], onLook, onSlots }) {
  look = fixLook(look);
  slots = [0, 1, 2].map((i) => (slots?.[i] ? fixLook(slots[i]) : null));
  let tab = 'presets', body = 'cyborg';
  const row = (f) => {
    if (f.kind === 'color') {
      return `<div class="hm-cpart"><span>${f.name}</span><div class="hm-sw">${f.options.map((c) => `<button type="button" data-k="${f.key}" data-v="${c}" style="background:${c}" aria-label="${f.name} ${c}"></button>`).join('')}`
        + `<label class="hm-pickc" title="Any colour"><input type="color" data-k="${f.key}" aria-label="${f.name}: any colour" /><i>+</i></label></div></div>`;
    }
    return `<div class="hm-cpart"><span>${f.name}</span><div class="hm-chips">${f.options.map((o) => {
      const locked = (o.stars ?? 0) > stars;
      const dot = o.color ? `<b class="hm-dot" style="background:${o.color}"></b>` : '';
      return `<button type="button" data-k="${f.key}" data-v="${o.key}"${locked ? ` disabled class="hm-lock" title="Win ${o.stars} stars to unlock"` : ''}>${dot}${esc(o.name)}${locked ? ` <small>🔒 ${o.stars}★</small>` : ''}</button>`;
    }).join('')}</div></div>`;
  };
  el.innerHTML = `
    <div class="hm-ctabs" role="tablist">${[{ key: 'presets', name: 'My looks' }, ...TABS].map((t) => `<button type="button" role="tab" data-tab="${t.key}"${t.body ? ` data-body="${t.body}"` : ''}>${t.name}</button>`).join('')}</div>
    <div class="hm-cbody">
      <div class="hm-cpane" data-pane="presets">
        <div class="hm-cpart"><span>My looks</span><div class="hm-slots">${[0, 1, 2].map((i) => `<div class="hm-slot" data-slot="${i}"><b>Look ${i + 1}</b><small></small><button type="button" data-load="${i}">Wear</button><button type="button" data-save="${i}">Save</button></div>`).join('')}</div></div>
      </div>
      ${TABS.map((t) => `<div class="hm-cpane" data-pane="${t.key}" hidden>${FIELDS.filter((f) => f.tab === t.key).map(row).join('')}</div>`).join('')}
    </div>
    <div class="hm-crow"><button type="button" class="hm-b" data-c="random">Randomize</button><button type="button" class="hm-b hm-deploy" data-c="done">Done</button></div>`;
  const $$ = (s) => el.querySelectorAll(s);
  const change = (l) => { look = fixLook(l); render(); onLook?.(look); };
  $$('button[data-k]').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) change({ ...look, [b.dataset.k]: b.dataset.v }); }));
  $$('input[data-k]').forEach((inp) => inp.addEventListener('input', () => change({ ...look, [inp.dataset.k]: inp.value })));
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  $$('[data-save]').forEach((b) => b.addEventListener('click', () => { slots[+b.dataset.save] = { ...look }; onSlots?.(slots); render(); }));
  $$('[data-load]').forEach((b) => b.addEventListener('click', () => { const s = slots[+b.dataset.load]; if (s) change(s); }));
  el.querySelector('[data-c="random"]').addEventListener('click', () => change(randomLook(Math.random, stars)));
  el.addEventListener('keydown', (e) => e.stopPropagation()); // (typing doesn't drive the game)
  function render() {
    if (TABS.some((t) => t.key === tab && t.body !== body)) tab = 'presets'; // (another character's tab)
    $$('[data-tab]').forEach((b) => { b.hidden = !!b.dataset.body && b.dataset.body !== body; b.style.display = b.hidden ? 'none' : ''; b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
    $$('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    $$('button[data-k]').forEach((b) => b.classList.toggle('on', look[b.dataset.k] === b.dataset.v));
    $$('input[data-k]').forEach((inp) => { inp.value = look[inp.dataset.k]; inp.parentElement.classList.toggle('on', !FIELDS.find((f) => f.key === inp.dataset.k).options.includes(look[inp.dataset.k])); inp.parentElement.style.background = look[inp.dataset.k]; });
    $$('[data-slot]').forEach((s) => {
      const l = slots[+s.dataset.slot];
      const keys = body === 'bald' ? ['hair', 'top'] : body === 'cyborg' ? ['robot', 'finish'] : []; // (the Explorer and the Islander: as they come)
      s.querySelector('small').textContent = l ? (keys.map((k) => option(k, l[k]).name).join(' · ') || 'Saved') : 'Empty';
      s.querySelector('[data-load]').disabled = !l;
    });
  }
  render();
  const robotRow = el.querySelector('button[data-k="robot"]')?.closest('.hm-cpart');
  return {
    set(l) { look = fixLook(l); render(); }, get look() { return look; },
    body(k) { body = k; render(); },
    limbs(on) {
      if (!robotRow) return;
      robotRow.classList.toggle('hm-off', !on);
      robotRow.querySelectorAll('button').forEach((b) => { b.disabled = !on || b.classList.contains('hm-lock'); });
      let note = robotRow.querySelector('.hm-cnote');
      if (!on && !note) { note = document.createElement('small'); note.className = 'hm-cnote'; note.textContent = 'This style’s robot arm and leg are built in.'; robotRow.append(note); }
      if (note) note.hidden = on;
    },
  };
}
