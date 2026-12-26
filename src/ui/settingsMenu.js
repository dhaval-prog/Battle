import { applyPalette } from './palette.js';
import { HIT_STYLE } from '../fx/style.js';
// Gear button (top right) + settings sheet. Changing graphics reloads the
// page so the right model and renderer setup are used from the start.
import { settings, saveSettings, SCOPE_MATCH, cleanName, weakPhone } from '../settings.js';
import { applyLayout, openLayoutEditor } from './layout.js';

export function createSettingsMenu({ onOpen, onClose, onPeekMode, onBots, onTeam, resolution } = {}) {
  const btn = document.getElementById('settingsBtn');
  const sheet = document.getElementById('settings');
  const opts = sheet.querySelectorAll('[data-graphics]');
  const mark = () => opts.forEach((o) => o.classList.toggle('active', o.dataset.graphics === settings.graphics));
  // The profile made for this kind of device: Very Low on a phone with little memory (settings.js weakPhone), Balanced
  // on other phones and tablets, High with a mouse.
  const recommended = weakPhone() ? 'verylow' : matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window ? 'medium' : 'high';
  for (const o of opts) if (o.dataset.graphics === recommended) o.querySelector('small')?.insertAdjacentHTML('afterbegin', '<b class="rec">Recommended for this device</b>');
  mark();

  // Your name online: saved as you type (cleaned the way the server cleans it); empty puts the old one back.
  const nameIn = sheet.querySelector('#nameInput');
  nameIn.value = settings.name;
  nameIn.addEventListener('input', () => { const n = cleanName(nameIn.value); if (n) { settings.name = n; saveSettings(); } });
  nameIn.addEventListener('change', () => { nameIn.value = settings.name; });
  nameIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') nameIn.blur(); }); // (typing isn't playing)
  nameIn.addEventListener('keyup', (e) => e.stopPropagation());

  const open = (show) => {
    sheet.classList.toggle('hidden', !show);
    if (show) onOpen?.();
    else onClose?.();
  };
  btn.addEventListener('click', () => open(sheet.classList.contains('hidden')));
  // So the pause menu can open it too.
  document.getElementById('pauseSettings')?.addEventListener('click', () => open(true));
  sheet.querySelector('#settingsClose').addEventListener('click', () => open(false));
  sheet.addEventListener('click', (e) => { if (e.target === sheet) open(false); });

  // Resolution: Auto, or one of the sizes this screen can show (resolution.options(): [{ value, name, size }]);
  // applies straight away (resolution.apply()). The list is made again when the screen turns or resizes.
  const resSeg = sheet.querySelector('#resSeg');
  const drawRes = () => {
    if (!resolution || !resSeg) return;
    const opts = resolution.options();
    if (settings.resolution !== 'auto' && !opts.some((o) => o.value === settings.resolution)) settings.resolution = 'auto';
    resSeg.replaceChildren(...opts.map((o) => {
      const b = document.createElement('button');
      b.dataset.res = String(o.value);
      b.classList.toggle('active', o.value === settings.resolution);
      b.innerHTML = `${o.name}<small>${o.size}</small>`;
      b.addEventListener('click', () => {
        settings.resolution = o.value;
        saveSettings();
        resolution.apply();
        drawRes();
      });
      return b;
    }));
  };
  drawRes();
  addEventListener('resize', () => { if (!sheet.classList.contains('hidden')) drawRes(); });
  btn.addEventListener('click', drawRes);
  document.getElementById('pauseSettings')?.addEventListener('click', drawRes);

  // Camera: applies straight away, no reload.
  const cams = sheet.querySelectorAll('[data-camera]');
  const markCam = () => cams.forEach((o) => o.classList.toggle('active', o.dataset.camera === settings.camera));
  markCam();
  for (const o of cams) {
    o.addEventListener('click', () => {
      settings.camera = o.dataset.camera;
      saveSettings();
      markCam();
    });
  }

  // Aim camera (main.js AIM_CAM): close at the shoulder or high over the head; applies straight away.
  const aimCams = sheet.querySelectorAll('[data-aimcam]');
  const markAim = () => aimCams.forEach((o) => o.classList.toggle('active', o.dataset.aimcam === (settings.aimCam ?? 'close')));
  markAim();
  for (const o of aimCams) o.addEventListener('click', () => { settings.aimCam = o.dataset.aimcam; saveSettings(); markAim(); });

  // Ambient occlusion (fx/ao.js; High graphics only): applies straight away (onAo, main.js).
  const aos = sheet.querySelectorAll('[data-ao]');
  const markAo = () => aos.forEach((o) => o.classList.toggle('active', o.dataset.ao === (settings.ao ?? 'auto')));
  markAo();
  for (const o of aos) o.addEventListener('click', () => { settings.ao = o.dataset.ao; saveSettings(); markAo(); window.dispatchEvent(new Event('battle:ao')); });

  // On / off switches that apply straight away.
  const toggle = (attr, key, after) => {
    const btns = sheet.querySelectorAll(`[data-${attr}]`);
    const mark = () => btns.forEach((o) => o.classList.toggle('active', (o.dataset[attr] === 'on') === settings[key]));
    mark();
    for (const o of btns) {
      o.addEventListener('click', () => {
        settings[key] = o.dataset[attr] === 'on';
        saveSettings();
        mark();
        after?.();
      });
    }
  };
  toggle('btnlook', 'buttonLook'); // turning the camera with a finger that holds a button
  toggle('lookaccel', 'lookAccel'); // quick flicks turn further (ui/touchmath.js)
  const lsens = sheet.querySelector('#lookSens'), lsensVal = sheet.querySelector('#lookSensVal');
  const showLook = () => { lsens.value = Math.round(settings.lookSens * 100); lsensVal.textContent = `${lsens.value}%`; };
  showLook();
  lsens.addEventListener('input', () => { settings.lookSens = lsens.value / 100; saveSettings(); showLook(); });
  // Enemy soldiers: how many come for you (applied straight away).
  const bots = sheet.querySelectorAll('[data-bots]');
  const markBots = () => bots.forEach((o) => o.classList.toggle('active', Number(o.dataset.bots) === settings.bots));
  markBots();
  for (const o of bots) o.addEventListener('click', () => { settings.bots = Number(o.dataset.bots); saveSettings(); markBots(); onBots?.(settings.bots); });
  // Mode (Solo, Team 3v3, Team 5v5), how a team match starts, friendly fire (ai/teams.js).
  const pick = (attr, key, after) => {
    const btns = sheet.querySelectorAll(`[data-${attr}]`);
    const mark = () => btns.forEach((o) => o.classList.toggle('active', o.dataset[attr] === settings[key]));
    mark();
    for (const o of btns) o.addEventListener('click', () => { if (settings[key] === o.dataset[attr]) return; settings[key] = o.dataset[attr]; saveSettings(); mark(); after?.(); });
  };
  pick('gamemode', 'mode', () => onTeam?.());
  pick('teamstart', 'teamStart');
  toggle('ff', 'friendlyFire');
  // Peek: tap on / tap off, or lean only while held.
  const peeks = sheet.querySelectorAll('[data-peek]');
  const markPeek = () => peeks.forEach((o) => o.classList.toggle('active', o.dataset.peek === settings.peekMode));
  markPeek();
  for (const o of peeks) o.addEventListener('click', () => { settings.peekMode = o.dataset.peek; saveSettings(); markPeek(); onPeekMode?.(); });
  // Peek buttons: one (flick left / right) or two, placed by the layout (the other kind hidden).
  const pbtns = sheet.querySelectorAll('[data-peekbtn]');
  const markPb = () => pbtns.forEach((o) => o.classList.toggle('active', o.dataset.peekbtn === settings.peekButtons));
  markPb();
  for (const o of pbtns) o.addEventListener('click', () => { settings.peekButtons = o.dataset.peekbtn; saveSettings(); markPb(); applyLayout(); onPeekMode?.(); });
  // Jump & Roll: two buttons, or one (tap: jump; flick: roll that way), the Roll button hidden.
  const jrs = sheet.querySelectorAll('[data-jumproll]');
  const markJr = () => jrs.forEach((o) => o.classList.toggle('active', o.dataset.jumproll === settings.jumpRoll));
  markJr();
  for (const o of jrs) o.addEventListener('click', () => { settings.jumpRoll = o.dataset.jumproll; saveSettings(); markJr(); applyLayout(); });
  toggle('vibrate', 'vibrate', () => { if (settings.vibrate) navigator.vibrate?.(30); });
  toggle('shake', 'shake');
  toggle('dmgnum', 'damageNumbers', () => { HIT_STYLE.numbers = !!settings.damageNumbers; });
  toggle('autovault', 'autoVault');

  // Aiming: tap / hold, view, sensitivity and dot colour, all applied straight away.
  const choice = (attr, key, current = () => settings[key]) => {
    const btns = sheet.querySelectorAll(`[data-${attr}]`);
    const mark = () => btns.forEach((o) => o.classList.toggle('active', o.dataset[attr] === current()));
    mark();
    for (const o of btns) o.addEventListener('click', () => { settings[key] = o.dataset[attr]; saveSettings(); mark(); });
  };
  const touchDevice = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; // same test as the game
  choice('aimmode', 'aimMode', () => settings.aimMode ?? (touchDevice ? 'tap' : 'hold'));
  choice('aimview', 'aimView');
  choice('dot', 'dotColor');
  choice('motion', 'motion');
  sheet.querySelectorAll('[data-motion]').forEach((o) => o.addEventListener('click', () => document.body.classList.toggle('calm', settings.motion === 'reduced')));
  choice('tod', 'timeOfDay');
  choice('assist', 'aimAssist', () => settings.aimAssist ?? (touchDevice ? 'low' : 'off'));
  choice('cvd', 'colorBlind');
  sheet.querySelectorAll('[data-cvd]').forEach((o) => o.addEventListener('click', () => applyPalette(settings.colorBlind)));
  toggle('captions', 'captions');
  toggle('stats', 'stats');
  const sens = sheet.querySelector('#aimSens'), sensVal = sheet.querySelector('#aimSensVal');
  const showSens = () => { sens.value = Math.round(settings.aimSens * 100); sensVal.textContent = `${sens.value}%`; };
  showSens();
  sens.addEventListener('input', () => { settings.aimSens = sens.value / 100; saveSettings(); showSens(); });
  // 4x scope: its own sensitivity; until it's set, the aim sensitivity slowed to match the zoom (and it
  // follows the aim slider). "Match the zoom" puts it back to that.
  const scope = sheet.querySelector('#scopeSens'), scopeVal = sheet.querySelector('#scopeSensVal');
  const showScope = () => {
    const v = settings.scopeSens ?? settings.aimSens * SCOPE_MATCH;
    scope.value = Math.round(v * 100);
    scopeVal.textContent = `${scope.value}%${settings.scopeSens == null ? ' (matched)' : ''}`;
  };
  showScope();
  sens.addEventListener('input', showScope);
  scope.addEventListener('input', () => { settings.scopeSens = scope.value / 100; saveSettings(); showScope(); });
  sheet.querySelector('#scopeSensAuto').addEventListener('click', () => { settings.scopeSens = null; saveSettings(); showScope(); });

  // Button layouts: pick one of three, edit it in a full-screen editor, or put it back to default.
  const layoutNote = sheet.querySelector('#layoutNote');
  const slots = sheet.querySelectorAll('[data-slot]');
  const markSlot = () => slots.forEach((o) => o.classList.toggle('active', +o.dataset.slot === settings.slot));
  markSlot();
  for (const o of slots) {
    o.addEventListener('click', () => {
      settings.slot = +o.dataset.slot;
      saveSettings();
      applyLayout();
      markSlot();
      layoutNote.textContent = `Using layout ${settings.slot + 1}.`;
    });
  }
  sheet.querySelector('#layoutEdit').addEventListener('click', () => {
    sheet.classList.add('hidden');
    openLayoutEditor({ onClose: () => { markSlot(); onClose?.(); } });
  });
  sheet.querySelector('#layoutReset').addEventListener('click', () => {
    settings.layouts[settings.slot] = {};
    saveSettings();
    applyLayout();
    layoutNote.textContent = `Layout ${settings.slot + 1} is back to the default.`;
  });

  for (const o of opts) {
    o.addEventListener('click', () => {
      if (o.dataset.graphics === settings.graphics) return;
      settings.graphics = o.dataset.graphics;
      saveSettings();
      mark();
      sheet.querySelector('.note').textContent = 'Applying…';
      setTimeout(() => location.reload(), 150);
    });
  }
}
