// Gear button (top right) + settings sheet. Changing graphics reloads the
// page so the right model and renderer setup are used from the start.
import { settings, saveSettings } from '../settings.js';
import { applyLayout, openLayoutEditor } from './layout.js';

export function createSettingsMenu({ onOpen } = {}) {
  const btn = document.getElementById('settingsBtn');
  const sheet = document.getElementById('settings');
  const opts = sheet.querySelectorAll('[data-graphics]');
  const mark = () => opts.forEach((o) => o.classList.toggle('active', o.dataset.graphics === settings.graphics));
  mark();

  const open = (show) => {
    sheet.classList.toggle('hidden', !show);
    if (show) onOpen?.();
  };
  btn.addEventListener('click', () => open(sheet.classList.contains('hidden')));
  sheet.querySelector('#settingsClose').addEventListener('click', () => open(false));
  sheet.addEventListener('click', (e) => { if (e.target === sheet) open(false); });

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
  toggle('leftfire', 'leftFire', applyLayout);
  toggle('vibrate', 'vibrate', () => { if (settings.vibrate) navigator.vibrate?.(30); });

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
    open(false);
    openLayoutEditor({ onClose: markSlot });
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
