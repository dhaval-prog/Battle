// What a look can be: every choice on the home screen's Customize character panel (ui/home.js), each with its
// options, what a new player starts with, and what is earned by winning (stars). The cyborg is otherwise always
// its original self: only which limbs are metal and the metal's finish change. The Rookie (a bald body in briefs)
// is dressed: hair, a top, trousers and shoes, each one of two or none (player/wear.js puts them on).
// One look holds every character's choices; each field says whose it is (body).
// No three.js here: the server's tests and the UI read it too.
//
// look: { field key: option key, or a colour '#rrggbb' } for every field in FIELDS (fixLook fills in the rest).

// A field: { key, name, tab, body, kind: 'pick' | 'color', options (pick: [{ key, name, color?, stars?, wear? }];
// color: the swatches), def }. wear: the wearable it puts on (public/models/wear/<wear>.glb). stars: how many stars it takes to unlock (lookStars); without, it's free. (Nothing of the cyborg's is locked now: every option is free.)
const C = (key, name, color, stars) => ({ key, name, color, stars });
const W = (key, name, wear, color) => ({ key, name, wear, color });
export const FIELDS = [
  { key: 'robot', name: 'Robot parts', tab: 'robot', body: 'cyborg', kind: 'pick', def: 'leg', options: [
    C('none', 'None'), C('armL', 'Left arm'), C('armR', 'Right arm'), C('leg', 'Left leg'), C('classic', 'Arm and leg'), C('full', 'Full cyborg')] },
  { key: 'finish', name: 'Metal finish', tab: 'robot', body: 'cyborg', kind: 'pick', def: 'steel', options: [
    C('steel', 'Steel'), C('gunmetal', 'Gunmetal', '#4a4f57'), C('chrome', 'Chrome', '#e6eaef'), C('black', 'Black', '#18191c'), C('gold', 'Gold', '#e0b040')] },
  // (added after the cyborg's: an older look string, without them, reads as the default outfit)
  { key: 'hair', name: 'Hair', tab: 'outfit', body: 'bald', kind: 'pick', def: 'brown', options: [
    W('none', 'Bald'), W('brown', 'Brown', 'hair_brown', '#4a3020'), W('silver', 'Silver', 'hair_silver', '#d8dade')] },
  { key: 'top', name: 'Upper wear', tab: 'outfit', body: 'bald', kind: 'pick', def: 'white', options: [
    W('none', 'None'), W('white', 'White tank top', 'top_white', '#f2f2f0'), W('green', 'Green tank top', 'top_green', '#1f7a4a')] },
  { key: 'bottom', name: 'Lower wear', tab: 'outfit', body: 'bald', kind: 'pick', def: 'black', options: [
    W('none', 'Shorts'), W('black', 'Black track pants', 'bottom_black', '#1c1c1e'), W('white', 'White track pants', 'bottom_white', '#eeeeec')] },
  { key: 'shoes', name: 'Shoes', tab: 'outfit', body: 'bald', kind: 'pick', def: 'low', options: [
    W('none', 'Barefoot'), W('low', 'Sneakers', 'shoes_1', '#8a8d92'), W('high', 'High-tops', 'shoes_2', '#2f7f86')] },
];
export const TABS = [{ key: 'robot', name: 'Robot', body: 'cyborg' }, { key: 'outfit', name: 'Outfit', body: 'bald' }];
// The wearables a look puts on (the Rookie's): their file names, one per field that has one.
export const WEAR = FIELDS.flatMap((f) => f.options.filter((o) => o.wear).map((o) => o.wear));
export const wearOf = (l) => FIELDS.map((f) => f.options.find((o) => o.key === l?.[f.key])?.wear).filter(Boolean);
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
// One at random (the CPU soldiers', and Randomize): rnd() 0..1. Mostly the default, now and then another.
// stars: what the player has (Randomize keeps to what's unlocked; the CPU wears anything).
export function randomLook(rnd = Math.random, stars = Infinity) {
  const free = (f) => f.options.filter((o) => (o.stars ?? 0) <= stars);
  const pick = (k, odds) => {
    const f = BY[k], opts = f.kind === 'color' ? f.options : free(f);
    if (odds && rnd() > odds) return f.def;
    const o = opts[Math.floor(rnd() * opts.length)];
    return f.kind === 'color' ? o : o.key;
  };
  const l = { robot: pick('robot', 0.6), finish: pick('finish', 0.4) };
  // (the Rookie: anything, though mostly dressed: a bare top or bare feet now and then)
  const dressed = (k) => { const f = BY[k], o = f.options.filter((x) => x.wear); return rnd() < 0.15 ? 'none' : o[Math.floor(rnd() * o.length)].key; };
  for (const k of ['hair', 'top', 'bottom', 'shoes']) l[k] = dressed(k);
  return fixLook(l);
}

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
