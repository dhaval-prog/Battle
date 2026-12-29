import './keybinds.css';
// Keyboard bindings: every action the keyboard does, its default keys, and the player's own (Settings > Key
// bindings, kept in settings.keys: { action: [code, code] }, only the ones changed). The game asks by action
// (actionsOf(code) on a key going down or up, held(keys, action) for what's held each frame), so any key can
// be moved. Two keys per action at most; a key belongs to one action (setting it on another takes it off).
//   Esc stays pause (the browser lets the mouse go on it), and the mouse buttons and wheel are fixed.
import { settings, saveSettings } from '../settings.js';

export const ACTIONS = [
  { id: 'forward', name: 'Move forward', group: 'Move', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', name: 'Move back', group: 'Move', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', name: 'Move left', group: 'Move', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', name: 'Move right', group: 'Move', keys: ['KeyD', 'ArrowRight'] },
  { id: 'sprint', name: 'Sprint (hold)', group: 'Move', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'walk', name: 'Walk (hold)', group: 'Move', keys: ['AltLeft', 'AltRight'] },
  { id: 'jump', name: 'Jump', group: 'Move', keys: ['Space'] },
  { id: 'crouch', name: 'Crouch', group: 'Move', keys: ['KeyC'] },
  { id: 'prone', name: 'Lie down', group: 'Move', keys: ['KeyZ'] },
  { id: 'roll', name: 'Roll', group: 'Move', keys: ['ControlLeft', 'KeyN'] },
  { id: 'dash', name: 'Dash (or double-tap Sprint standing or sideways; going forward it is the tactical sprint)', group: 'Move', keys: ['KeyU'] },
  { id: 'cover', name: 'Cover (take it, run to the next, leave)', group: 'Move', keys: ['KeyY'] },
  { id: 'peekL', name: 'Peek left', group: 'Move', keys: ['KeyQ'] },
  { id: 'peekR', name: 'Peek right', group: 'Move', keys: ['KeyE'] },
  { id: 'reload', name: 'Reload', group: 'Fight', keys: ['KeyR'] },
  { id: 'slot1', name: 'Gun 1', group: 'Fight', keys: ['Digit1'] },
  { id: 'slot2', name: 'Gun 2', group: 'Fight', keys: ['Digit2'] },
  { id: 'swap', name: 'Other gun', group: 'Fight', keys: ['Digit3'] },
  { id: 'inspect', name: 'Inspect gun (or double-tap its 1 / 2)', group: 'Fight', keys: ['KeyI'] },
  { id: 'grenade', name: 'Grenade (hold to aim, let go to throw)', group: 'Fight', keys: ['KeyG'] },
  { id: 'quickNade', name: 'Quick throw grenade', group: 'Fight', keys: ['Digit4'] },
  { id: 'nadeSwitch', name: 'Sticky / Smoke grenade', group: 'Fight', keys: ['KeyB'] },
  { id: 'sight', name: 'Red dot / 4x scope', group: 'Fight', keys: ['KeyV'] },
  { id: 'melee', name: 'Melee strike (again quickly: finisher)', group: 'Fight', keys: ['KeyM'] },
  { id: 'pickup', name: 'Pick up / use', group: 'Fight', keys: ['KeyF'] },
  { id: 'heal', name: 'Med inject', group: 'Fight', keys: ['KeyH'] },
  { id: 'spray', name: 'Spray a tag (in the sofa tunnel)', group: 'Fight', keys: ['KeyJ'] },
  { id: 'trap', name: 'Set a trap (in the forest)', group: 'Fight', keys: ['KeyK'] },
  { id: 'shoulder', name: 'Switch shoulder', group: 'View', keys: ['KeyT'] },
  { id: 'freeLook', name: 'Look around (hold)', group: 'View', keys: ['KeyX'] },
  { id: 'score', name: 'Scores (hold)', group: 'View', keys: ['Tab'] },
  { id: 'help', name: 'Controls card', group: 'View', keys: ['Slash', 'F1'] },
];
const BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

// The keys of each action as it stands (the player's own over the defaults).
let table = null, byCode = null;
function build() {
  const own = settings.keys && typeof settings.keys === 'object' ? settings.keys : {};
  table = {};
  for (const a of ACTIONS) table[a.id] = Array.isArray(own[a.id]) ? own[a.id].filter((c) => typeof c === 'string').slice(0, 2) : [...a.keys];
  byCode = new Map();
  for (const a of ACTIONS) for (const c of table[a.id]) if (!byCode.has(c)) byCode.set(c, a.id);
}
build();
export const keysOf = (id) => table[id] ?? [];
export const actionsOf = (code) => { const a = byCode.get(code); return a ? [a] : []; };
export const held = (keys, id) => keysOf(id).some((c) => keys.has(c));
export const isBound = (code) => byCode.has(code);

// What a key is called on screen.
export function keyName(code) {
  if (!code) return '—';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  if (/^F\d+$/.test(code)) return code;
  const names = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab', Slash: '/', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[',
    BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', CapsLock: 'Caps', Enter: 'Enter', Backspace: 'Bksp',
    MetaLeft: 'Cmd', MetaRight: 'R Cmd', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
  return names[code] ?? code;
}
// The first key of an action, for labels ("[F] Pick up").
export const keyLabel = (id) => keyName(keysOf(id)[0]);

// Set slot i (0 or 1) of an action to a key (null: clear it); the key comes off any other action.
export function setKey(id, i, code) {
  const own = { ...(settings.keys || {}) };
  if (code) for (const a of ACTIONS) {
    if (a.id === id) continue;
    const ks = keysOf(a.id);
    if (ks.includes(code)) own[a.id] = ks.filter((c) => c !== code);
  }
  const mine = [...keysOf(id)];
  if (code) { const was = mine.indexOf(code); if (was >= 0) mine.splice(was, 1); }
  if (i < mine.length) { if (code) mine[i] = code; else mine.splice(i, 1); } else if (code) mine.push(code);
  own[id] = mine.slice(0, 2);
  settings.keys = own;
  saveSettings();
  build();
}
export function resetKeys() {
  settings.keys = {};
  saveSettings();
  build();
}
// Keys a binding can't take: Esc (pause) and the ones the browser keeps for itself.
const RESERVED = new Set(['Escape', 'MetaLeft', 'MetaRight', 'ContextMenu', 'F5', 'F11', 'F12']);

// The Key bindings page: every action by group, its two keys (click one, press the new key; Backspace or Delete
// clears it, Esc keeps it), double-tap to roll on or off, and Reset all.
export function openKeysEditor({ onClose } = {}) {
  document.getElementById('keysEditor')?.remove();
  const el = document.createElement('div');
  el.id = 'keysEditor';
  let waiting = null; // [id, slot, button]
  const draw = () => {
    const groups = [...new Set(ACTIONS.map((a) => a.group))];
    el.innerHTML = `<div class="ke-sheet"><div class="ke-head"><span>Key bindings</span><button class="ke-close" aria-label="Close">✕</button></div>
      <div class="ke-note">Click a key, then press the new one. Backspace clears it, Esc keeps it. Esc always pauses; the mouse wheel changes gun, the middle button marks a spot.</div>
      ${groups.map((g) => `<div class="ke-group">${g}</div>` + ACTIONS.filter((a) => a.group === g).map((a) => `<div class="ke-row"><span>${a.name}</span>
        ${[0, 1].map((i) => `<button class="ke-key${keysOf(a.id)[i] ? '' : ' empty'}" data-id="${a.id}" data-i="${i}">${keysOf(a.id)[i] ? keyName(keysOf(a.id)[i]) : '+'}</button>`).join('')}</div>`).join('')).join('')}
      <div class="ke-row ke-opt"><span>Double-tap a move key to roll that way</span><button class="ke-tap${settings.tapRoll !== false ? ' on' : ''}">${settings.tapRoll !== false ? 'On' : 'Off'}</button></div>
      <div class="ke-foot"><button class="ke-reset">Reset all to default</button></div></div>`;
    el.querySelector('.ke-close').addEventListener('click', close);
    el.querySelector('.ke-reset').addEventListener('click', () => { resetKeys(); draw(); });
    el.querySelector('.ke-tap').addEventListener('click', () => { settings.tapRoll = settings.tapRoll === false; saveSettings(); draw(); });
    el.querySelectorAll('.ke-key').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('.ke-key.wait').forEach((n) => n.classList.remove('wait'));
      waiting = [b.dataset.id, +b.dataset.i];
      b.classList.add('wait');
      b.textContent = 'Press a key…';
    }));
  };
  const onKey = (e) => {
    e.stopImmediatePropagation(); // (the game doesn't see keys pressed here)
    e.preventDefault();
    if (!waiting) { if (e.code === 'Escape') close(); return; }
    const [id, i] = waiting;
    waiting = null;
    if (e.code === 'Backspace' || e.code === 'Delete') setKey(id, i, null);
    else if (e.code !== 'Escape' && !RESERVED.has(e.code)) setKey(id, i, e.code);
    draw();
  };
  const stop = (e) => e.stopImmediatePropagation();
  function close() {
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', stop, true);
    el.remove();
    onClose?.();
  }
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', stop, true);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  draw();
  document.body.appendChild(el);
  return el;
}
export const actionName = (id) => BY_ID[id]?.name ?? id;
