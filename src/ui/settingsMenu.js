// Gear button (top right) + settings sheet. Changing graphics reloads the
// page so the right model and renderer setup are used from the start.
import { settings, saveSettings } from '../settings.js';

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
