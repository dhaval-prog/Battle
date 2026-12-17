// What a look can be: every choice on the home screen's Customize character panel (ui/home.js), each with its
// options, what a new player starts with, the ready-made outfits, and what is earned by winning (stars).
// No three.js here: the server's tests and the UI read it too.
//
// look: { field key: option key, or a colour '#rrggbb' } for every field in FIELDS (fixLook fills in the rest).

// A field: { key, name, tab, kind: 'pick' | 'color', options (pick: [{ key, name, color?, stars? }]; color: the
// swatches), def }. stars: how many stars it takes to unlock (lookStars); without, it's free.
const C = (key, name, color, stars) => ({ key, name, color, stars });
export const CLOTH_COLORS = ['#1f1f24', '#f2f0ea', '#2456b8', '#c3352f', '#3f7a3a', '#6b7b4a', '#c8b48a', '#e2a92b', '#7a3fb8', '#2aa6a0', '#8a5a3c', '#ff7a3d'];
export const FIELDS = [
  // Face
  { key: 'eyes', name: 'Eye colour', tab: 'face', kind: 'pick', def: 'own', options: [
    C('own', 'Brown', '#5a3a22'), C('hazel', 'Hazel', '#8a6a2e'), C('green', 'Green', '#4f8a4a'), C('blue', 'Blue', '#4a7fc0'),
    C('grey', 'Grey', '#8a96a0'), C('amber', 'Amber', '#d99a20', 4)] },
  { key: 'beard', name: 'Facial hair', tab: 'face', kind: 'pick', def: 'own', options: [
    C('own', 'Short beard'), C('none', 'Clean shaven'), C('stubble', 'Stubble'), C('full', 'Full beard'), C('goatee', 'Goatee')] },
  { key: 'tattoos', name: 'Tattoos', tab: 'face', kind: 'pick', def: 'both', options: [
    C('both', 'Both arms'), C('left', 'Left arm'), C('right', 'Right arm'), C('none', 'None')] },
  { key: 'build', name: 'Build', tab: 'face', kind: 'pick', def: 'regular', options: [C('slim', 'Slim'), C('regular', 'Regular'), C('bulky', 'Bulky')] },
  { key: 'height', name: 'Height', tab: 'face', kind: 'pick', def: 'average', options: [C('short', 'Shorter'), C('average', 'Average'), C('tall', 'Taller')] },
  // Gear
  { key: 'headwear', name: 'Headwear', tab: 'gear', kind: 'pick', def: 'none', options: [
    C('none', 'None'), C('cap', 'Cap'), C('beanie', 'Beanie'), C('bandana', 'Bandana'), C('headband', 'Headband')] },
  { key: 'glasses', name: 'Glasses', tab: 'gear', kind: 'pick', def: 'none', options: [C('none', 'None'), C('shades', 'Sunglasses')] },
  { key: 'mask', name: 'Face cover', tab: 'gear', kind: 'pick', def: 'none', options: [C('none', 'None'), C('mask', 'Face mask'), C('balaclava', 'Balaclava', null, 4)] },
  { key: 'gloves', name: 'Gloves', tab: 'gear', kind: 'pick', def: 'none', options: [C('none', 'None'), C('gloves', 'Gloves'), C('fingerless', 'Fingerless')] },
  { key: 'watch', name: 'Watch', tab: 'gear', kind: 'pick', def: 'none', options: [C('none', 'None'), C('watch', 'Watch')] },
  { key: 'tags', name: 'Dog tags', tab: 'gear', kind: 'pick', def: 'none', options: [C('none', 'None'), C('tags', 'Dog tags')] },
  { key: 'gearColor', name: 'Gear colour', tab: 'gear', kind: 'color', def: '#1f1f24', options: CLOTH_COLORS },
  // Robot parts
  { key: 'robot', name: 'Robot parts', tab: 'robot', kind: 'pick', def: 'leg', options: [
    C('none', 'None'), C('armL', 'Left arm'), C('armR', 'Right arm'), C('leg', 'Left leg'), C('classic', 'Arm and leg'), C('full', 'Full cyborg', null, 8)] },
  { key: 'finish', name: 'Metal finish', tab: 'robot', kind: 'pick', def: 'steel', options: [
    C('steel', 'Steel'), C('gunmetal', 'Gunmetal', '#4a4f57'), C('chrome', 'Chrome', '#e6eaef', 3), C('black', 'Black', '#18191c', 5), C('gold', 'Gold', '#e0b040', 12)] },
];
export const TABS = [
  { key: 'face', name: 'Face & body' }, { key: 'gear', name: 'Gear' }, { key: 'robot', name: 'Robot' },
];
const BY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
export const field = (k) => BY[k];
export const option = (k, v) => BY[k]?.options.find?.((o) => o.key === v) ?? null;
// The robot parts each choice fits: [left arm, right arm, left shin, right shin], true = robot.
export const ROBOT_PARTS = { none: [0, 0, 0, 0], armL: [1, 0, 0, 0], armR: [0, 1, 0, 0], leg: [0, 0, 1, 0], classic: [1, 0, 1, 0], full: [1, 1, 1, 1] };

export const DEFAULT_LOOK = Object.fromEntries(FIELDS.map((f) => [f.key, f.def]));
const HEX = /^#[0-9a-f]{6}$/i;
// A look with anything missing or unknown filled in from the default (an old save's look keeps what it had).
export function fixLook(l) {
  l ??= {};
  const out = {};
  for (const f of FIELDS) {
    const v = l[f.key];
    out[f.key] = f.kind === 'color' ? (HEX.test(v ?? '') ? v.toLowerCase() : f.def) : f.options.some((o) => o.key === v) ? v : f.def;
  }
  return out;
}
// Online, a look travels as one short string: each choice as its place in the list (base 36), each colour as 6
// hex digits, joined with dots ('0.1c1410.2...'); the server keeps only letters, digits and dots (protocol.js
// cleanLook) and passes it on as it is. An older client's string (names, not numbers) reads as the default.
export function packLook(l) {
  l = fixLook(l);
  return FIELDS.map((f) => (f.kind === 'color' ? l[f.key].slice(1) : Math.max(0, f.options.findIndex((o) => o.key === l[f.key])).toString(36))).join('.');
}
export function unpackLook(s) {
  if (!s) return null;
  const parts = String(s).split('.');
  if (parts.length === 6 && /[a-z]{3}/.test(parts[0])) return fixLook({}); // (the first version: only hair and clothes, gone now)
  const l = {};
  FIELDS.forEach((f, i) => {
    const p = parts[i];
    if (p == null) return;
    l[f.key] = f.kind === 'color' ? '#' + p : f.options[parseInt(p, 36)]?.key;
  });
  return fixLook(l);
}
// One at random (the CPU soldiers', and Randomize): rnd() 0..1. Mostly ordinary (natural hair, few extras),
// now and then loud. stars: what the player has (Randomize keeps to what's unlocked; the CPU wears anything).
export function randomLook(rnd = Math.random, stars = Infinity) {
  const free = (f) => f.options.filter((o) => (o.stars ?? 0) <= stars);
  const pick = (k, odds) => {
    const f = BY[k], opts = f.kind === 'color' ? f.options : free(f);
    if (odds && rnd() > odds) return f.def;
    const o = opts[Math.floor(rnd() * opts.length)];
    return f.kind === 'color' ? o : o.key;
  };
  const l = {};
  for (const f of FIELDS) l[f.key] = pick(f.key);
  for (const k of ['glasses', 'mask', 'watch', 'tags']) l[k] = pick(k, 0.35);
  for (const k of ['headwear', 'gloves']) l[k] = pick(k, 0.5);
  l.robot = pick('robot', 0.6); l.finish = pick('finish', 0.4);
  return fixLook(l);
}

// Ready-made looks (Customize > Presets): a look over the default.
export const PRESETS = [
  { key: 'urban', name: 'Urban', look: { headwear: 'none', glasses: 'shades', gloves: 'fingerless', gearColor: '#1f1f24', watch: 'watch', robot: 'armL', finish: 'gunmetal' } },
  { key: 'jungle', name: 'Jungle', look: { headwear: 'bandana', gearColor: '#3f7a3a', tags: 'tags', beard: 'stubble', robot: 'leg' } },
  { key: 'arctic', name: 'Arctic', look: { headwear: 'beanie', gearColor: '#9aa4ad', gloves: 'gloves', mask: 'mask', robot: 'none' } },
  { key: 'desert', name: 'Desert', look: { headwear: 'cap', gearColor: '#8a5a3c', glasses: 'shades', tags: 'tags', robot: 'classic' } },
  { key: 'street', name: 'Street', look: { headwear: 'none', watch: 'watch', robot: 'armR', finish: 'steel' } },
];
export const presetLook = (key) => fixLook({ ...DEFAULT_LOOK, ...(PRESETS.find((p) => p.key === key)?.look ?? {}) });

// ---- stars: earned by winning (ui: the locks; main.js: awardStars) ------------------------------------------
// A team round won: 1 star; a match won (team, battle royale, or first online): 3.
export const STARS = { round: 1, match: 3 };
// Everything a number of stars unlocks (for the reward card): [{ field, option }] newly open between a and b.
export function unlockedBetween(a, b) {
  const out = [];
  for (const f of FIELDS) if (f.kind === 'pick') for (const o of f.options) if (o.stars && o.stars > a && o.stars <= b) out.push({ field: f, option: o });
  return out;
}
// Is everything in this look open at this many stars? (A locked choice falls back to the default.)
export function allowLook(l, stars) {
  l = fixLook(l);
  for (const f of FIELDS) if (f.kind === 'pick' && (option(f.key, l[f.key])?.stars ?? 0) > stars) l[f.key] = f.def;
  return l;
}
