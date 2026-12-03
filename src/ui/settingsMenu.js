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

  // Turning the camera with a finger that holds a button: on / off.
  const looks = sheet.querySelectorAll('[data-btnlook]');
  const markLook = () => looks.forEach((o) => o.classList.toggle('active', (o.dataset.btnlook === 'on') === settings.buttonLook));
  markLook();
  for (const o of looks) {
    o.addEventListener('click', () => {
      settings.buttonLook = o.dataset.btnlook === 'on';
      saveSettings();
      markLook();
    });
  }

  // Button layout: edit in a full-screen editor, or go back to the default.
  const layoutNote = sheet.querySelector('#layoutNote');
  sheet.querySelector('#layoutEdit').addEventListener('click', () => {
    open(false);
    openLayoutEditor();
  });
  sheet.querySelector('#layoutReset').addEventListener('click', () => {
    settings.layout = {};
    saveSettings();
    applyLayout();
    layoutNote.textContent = 'Buttons are back in their default places.';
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
