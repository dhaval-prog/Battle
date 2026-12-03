// Player settings, kept in the browser between visits.
const KEY = 'battle.settings';
const defaults = { graphics: 'high', camera: 'shoulder' }; // graphics: 'high' | 'low'; camera: 'shoulder' | 'centre'

export const settings = { ...defaults, ...safeParse(localStorage.getItem(KEY)) };

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

function safeParse(s) {
  try { return JSON.parse(s) || {}; } catch { return {}; }
}
