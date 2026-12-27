// Player settings, kept in the browser between visits.
const KEY = 'battle.settings';
// graphics: 'high' | 'medium' | 'low' | 'verylow'; resolution: 'auto' (adjusts itself to hold the frame rate), 'native'
// (the screen's own pixels) or the picture's height in pixels (720, 1080, ...: its shorter side); camera: 'pubg' (classic battle-royale third person) | 'shoulder' | 'centre' | 'first' (first person, from the eyes); aimCam: 'close' (aiming down at the shoulder) | 'high' (aiming over the head, as before); buttonLook: a finger
// holding a phone button also turns the camera; vibrate: short buzz on
// button presses and hits (Android); shake: the view shakes on hard hits and landings (no auto cover: cover is
// only the Cover button's); autoVault: running at a barrier or a low wall goes over it by itself (no Jump needed); peekMode: 'tap' (tap on, tap off) or
// 'hold' (lean while held); layouts: three saved button layouts ({} =
// default), slot: the one in use; snap / lock: layout editor switches;
// aimMode: 'tap' | 'hold' (null = tap on phones, hold with a mouse); aimSens:
// turning speed while aiming (share of the normal speed); aimView: 'sight'
// (first person through the red dot) | 'shoulder' (zoom behind the player);
// dotColor: 'red' | 'green' | 'yellow'; sight: on the rifle, 'red' (red dot) | '4x';
// character: the player's body, 'cyborg' (the only one); look: how it's dressed (player/look.js, the home screen's Customize); lookSens: turning speed (1 = as before);
// lookAccel: on phones, quick flicks turn further than slow drags (ui/touchmath.js); scopeSens: turning speed
// looking down the 4x scope (share of the normal speed; null = matched to the zoom, see SCOPE_MATCH).
// mode: 'solo' (the CPU soldiers come for you) or a team match, 'team3' / 'team5' (ai/teams.js; offline only).
// friendlyFire: your shots and grenades hurt your teammates. teamStart: 'plane' (everyone jumps) or 'sides'.
// bots: how many CPU soldiers come for you (0, none, to 3). name: your name online.
// The 4x scope's sensitivity until the player sets their own (scopeSens: null): the aim sensitivity times this.
export const SCOPE_MATCH = 0.45;
const defaults = { timeOfDay: 'afternoon', stats: true, damageNumbers: false, motion: 'full', captions: false, colorBlind: 'off', aimAssist: null, graphics: 'high', resolution: 'auto', camera: 'pubg', aimCam: 'close', ao: 'auto', buttonLook: true, vibrate: true, shake: true, autoVault: true, peekMode: 'tap', peekButtons: 'joined', jumpRoll: 'separate', aimMode: null, aimSens: 0.5, scopeSens: null, aimView: 'sight', dotColor: 'red', sight: 'red', character: 'cyborg', lookSens: 1, lookAccel: true, bots: 1, mode: 'solo', friendlyFire: false, teamStart: 'plane', snap: true, lock: false, layouts: [{}, {}, {}], slot: 0 };

const saved = safeParse(localStorage.getItem(KEY));
// Older saves had a single `layout`: it becomes layout 1.
if (saved.layout && !saved.layouts) saved.layouts = [saved.layout, {}, {}];
delete saved.layout;
delete saved.weather; delete saved.map; delete saved.dessertSize; delete saved.autoLadder; // (settings of things that are gone)
if (['swat', 'rock', 'twin'].includes(saved.character)) delete saved.character; // the S.W.A.T., the Rock and the Twin are gone
if (!['cyborg', 'explorer', 'islander', 'papa', 'vera', 'clerk', 'chacha', 'chachi', 'lady', 'hiker'].includes(saved.character)) saved.character = 'cyborg'; // (the Rookie, Sayan, Nini, the soldier, the Tattoo Cyborg, the detailed Cyborg Boy, Crimson Cruzeiro and Sentinel are gone: the classic Cyborg, dressed as you like)
export const settings = { ...defaults, ...saved };
if (!Array.isArray(settings.layouts) || settings.layouts.length !== 3) settings.layouts = [{}, {}, {}];
settings.slot = Math.min(2, Math.max(0, settings.slot | 0));
// The cyborg is the new default body: everyone starts as it once (the character screen changes it).
if (!settings.char2) { settings.character = 'cyborg'; settings.char2 = true; }
// Your name online (Settings > Name): to begin with a random 4-digit number and _User, e.g. 4821_User.
export const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
if (!cleanName(settings.name)) { settings.name = `${1000 + Math.floor(Math.random() * 9000)}_User`; saveSettings(); }
// The classic (PUBG-style) camera is new: everyone starts on it once.
if (!settings.cam2) { settings.camera = 'pubg'; settings.cam2 = true; }
// The old "Left fire button: Off" switch is now "hidden" in each layout.
if (settings.leftFire === false) for (const l of settings.layouts) l.fireL = { ...(l.fireL || {}), h: true };
delete settings.leftFire;

// The button layout in use.
export const activeLayout = () => settings.layouts[settings.slot] || {};

export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

function safeParse(s) {
  try { return JSON.parse(s) || {}; } catch { return {}; }
}

// A phone with little memory for a web page, for which Very Low graphics is made: an iPhone with a 2x LCD screen
// (XR, 11, SE, 8 and older: 3-4 GB, and Safari closes a tab that uses much over a third of it), or a phone whose
// browser says it has 4 GB or less (Android Chrome: navigator.deviceMemory).
export function weakPhone() {
  if (typeof navigator === 'undefined') return false;
  const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (!touch) return false;
  if (/iPhone|iPod/.test(navigator.userAgent)) return devicePixelRatio < 2.5;
  return (navigator.deviceMemory ?? 8) <= 4;
}
