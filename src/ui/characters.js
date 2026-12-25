// The playable characters (the cyborg and the Rookie: their names, looks and colours; dressed on the home screen, player/look.js) and the online match types, for the home screen
// (ui/home.js), the deploy card and the game (main.js).
// The home screen's character cards (a card may have styles: { key, name, look, heavy }, each its own body; none
// has now: the Cyborg's Detailed style is gone, only the classic one left).
export const CHARACTERS = [
  { key: 'cyborg', name: 'Cyborg', pop: true, role: 'Assault', look: 'Half machine, robot arm and leg',
    desc: 'Half machine, all nerve: a robot arm and a robot leg. They carry the same rifle and sights as any soldier — with a lot more attitude.',
    th: { bg: 'linear-gradient(115deg,#5a86ea 0%,#5a49d8 42%,#4a2cb4 100%)', ink: '#1a1442', btn: '#2a1f7a', panel: 'rgba(28,18,104,.6)', bar: '#4fd6ff',
      on: 'linear-gradient(165deg,#ff7a9a 0%,#c4398e 100%)', off: '#2c2480', lock: 'rgba(22,14,70,.55)' } },
  { key: 'bald', name: 'Rookie', role: 'Runner', look: 'Dress them your way',
    desc: 'Fresh off the street: pick their hair, a tank top, track pants and shoes in Customize character — or go bald and barefoot.',
    th: { bg: 'linear-gradient(115deg,#f0a05a 0%,#d8603a 42%,#a8342c 100%)', ink: '#3a120c', btn: '#7a2416', panel: 'rgba(96,26,16,.6)', bar: '#ffd36a',
      on: 'linear-gradient(165deg,#3fd6a8 0%,#1f8a76 100%)', off: '#7a2a1c', lock: 'rgba(70,18,10,.55)' } },
  // (the project owner's own models: tools/pack-character.mjs; the Islander came with no skeleton, rigged by
  // tools/rig-twin.mjs with tools/joints/islander.json)
  { key: 'explorer', name: 'Explorer', role: 'Scout', look: 'Cargo pants, boots and a holster',
    desc: 'Been everywhere, packed light: a worn tee, cargo pants, sturdy boots and a holster on the hip.',
    th: { bg: 'linear-gradient(115deg,#9aa85a 0%,#6a7a3a 42%,#3e4a22 100%)', ink: '#1c220c', btn: '#3a4418', panel: 'rgba(36,44,14,.6)', bar: '#f0d070',
      on: 'linear-gradient(165deg,#f0a040 0%,#b8601c 100%)', off: '#3e4a1c', lock: 'rgba(28,34,10,.55)' } },
  { key: 'islander', name: 'Islander', role: 'Support', look: 'Flower shirt, shorts and sandals',
    desc: 'Straight off the beach: a loud flower shirt, linen shorts and sandals — and in no hurry, until the shooting starts.',
    th: { bg: 'linear-gradient(115deg,#4ad0c8 0%,#2a9aa8 42%,#1a5e7a 100%)', ink: '#0a2a32', btn: '#14506a', panel: 'rgba(10,52,70,.6)', bar: '#ff9a7a',
      on: 'linear-gradient(165deg,#ff7a8a 0%,#d8406a 100%)', off: '#16506a', lock: 'rgba(8,40,54,.55)' } },
  // (the project owner's own model, rigged by tools/rig-twin.mjs with tools/joints/papa.json; its legs lengthened
  // to fit the shared skeleton: README)
  { key: 'papa', name: 'Papa', role: 'Veteran', look: 'Yellow jersey, rolled jeans and sandals',
    desc: 'Lanky, tired and unbothered: a yellow football jersey, rolled-up jeans and sandals. He has seen it all, twice.',
    th: { bg: 'linear-gradient(115deg,#ffd84a 0%,#2fa85a 46%,#1a5a9a 100%)', ink: '#1a2a10', btn: '#1a6a3a', panel: 'rgba(16,60,40,.6)', bar: '#ffe066',
      on: 'linear-gradient(165deg,#3a8ae0 0%,#1a4e9a 100%)', off: '#1a6a3a', lock: 'rgba(12,44,28,.55)' } },
];
// The card a body belongs to (a style's key gives its card), and the style itself (null: a card without styles).
export const familyOf = (k) => CHARACTERS.find((c) => c.key === k || c.styles?.some((s) => s.key === k)) ?? CHARACTERS[0];
export const styleOf = (k) => familyOf(k).styles?.find((s) => s.key === k) ?? null;
// Shown everywhere by its card's name ("Cyborg" in any style).
export const charName = (k) => familyOf(k).name;

// Match types (the lobby's Match Type menu): only Time based can be played yet; the rest show locked.
export const MATCH_TYPES = [
  { key: 'time', name: 'Time based', sub: '6 min · most kills wins' },
  { key: '2v2', name: '2v2', lock: true }, { key: '4v4', name: '4v4', lock: true },
  { key: 'br10', name: '10 Battle Royale', lock: true }, { key: 'br15', name: '15 Battle Royale', lock: true },
];
export const typeName = (k) => { const m = MATCH_TYPES.find((x) => x.key === k) ?? MATCH_TYPES[0]; return m.sub ? `${m.name} · ${m.sub.split(' · ')[0]}` : m.name; };
