// Player settings, kept in the browser between visits.
const KEY = 'battle.settings';
// graphics: 'high' | 'low'; camera: 'shoulder' | 'centre'; buttonLook: a finger
// holding a phone button also turns the camera; leftFire: second fire button
// on the left; vibrate: short buzz on button presses and hits (Android);
// layouts: three saved button layouts ({} = default), slot: the one in use.
const defaults = { graphics: 'high', camera: 'shoulder', buttonLook: true, leftFire: true, vibrate: true, snap: true, layouts: [{}, {}, {}], slot: 0 };

const saved = safeParse(localStorage.getItem(KEY));
// Older saves had a single `layout`: it becomes layout 1.
if (saved.layout && !saved.layouts) saved.layouts = [saved.layout, {}, {}];
delete saved.layout;
export const settings = { ...defaults, ...saved };
if (!Array.isArray(settings.layouts) || settings.layouts.length !== 3) settings.layouts = [{}, {}, {}];
settings.slot = Math.min(2, Math.max(0, settings.slot | 0));

// The button layout in use.
export const activeLayout = () => settings.layouts[settings.slot] || {};

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

function safeParse(s) {
  try { return JSON.parse(s) || {}; } catch { return {}; }
}
