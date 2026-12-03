// Player settings, kept in the browser between visits.
const KEY = 'battle.settings';
// graphics: 'high' | 'low'; camera: 'shoulder' | 'centre'; buttonLook: a finger
// holding a phone button also turns the camera; layout: custom button layout ({} = default).
const defaults = { graphics: 'high', camera: 'shoulder', buttonLook: true, layout: {} };

export const settings = { ...defaults, ...safeParse(localStorage.getItem(KEY)) };

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

function safeParse(s) {
  try { return JSON.parse(s) || {}; } catch { return {}; }
}
