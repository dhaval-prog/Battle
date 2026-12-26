// The playable characters (their names, looks and colours; the cyborg's robot parts chosen on the home screen, player/look.js) and the online match types, for the home screen
// (ui/home.js), the deploy card and the game (main.js).
// The home screen's character cards (a card may have styles: { key, name, look, heavy }, each its own body; none
// has now: the Cyborg's Detailed style is gone, only the classic one left).
export const CHARACTERS = [
  { key: 'cyborg', name: 'Cyborg', pop: true, role: 'Assault', look: 'Half machine, robot arm and leg',
    desc: 'Half machine, all nerve: a robot arm and a robot leg. They carry the same rifle and sights as any soldier — with a lot more attitude.',
    th: { bg: 'linear-gradient(115deg,#5a86ea 0%,#5a49d8 42%,#4a2cb4 100%)', ink: '#1a1442', btn: '#2a1f7a', panel: 'rgba(28,18,104,.6)', bar: '#4fd6ff',
      on: 'linear-gradient(165deg,#ff7a9a 0%,#c4398e 100%)', off: '#2c2480', lock: 'rgba(22,14,70,.55)' } },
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
  // (the project owner's own model, rigged; thinned in Blender from 500k triangles: README)
  { key: 'vera', name: 'Vera', role: 'Infiltrator', look: 'Leather top, dark leggings and boots',
    desc: 'Quiet, quick and gone before you turn round: a leather top, dark leggings, gloves and heeled boots.',
    th: { bg: 'linear-gradient(115deg,#b07a4a 0%,#6a3e26 42%,#2a1a14 100%)', ink: '#1e120a', btn: '#4a2a18', panel: 'rgba(40,22,12,.6)', bar: '#ffb070',
      on: 'linear-gradient(165deg,#e06a4a 0%,#9a3a22 100%)', off: '#4a2a18', lock: 'rgba(30,16,8,.55)' } },
  // (the project owner's own model, rigged; shown real like Vera: README)
  { key: 'clerk', name: 'Clerk', role: 'Office escapee', look: 'White shirt, loose tie, dark trousers',
    desc: 'Walked out of a long meeting and kept going: sleeves rolled up, tie pulled loose, office shoes on.',
    th: { bg: 'linear-gradient(115deg,#9aa4ae 0%,#4e5862 42%,#1c2128 100%)', ink: '#12161b', btn: '#2c343c', panel: 'rgba(20,26,32,.6)', bar: '#c8dcf0',
      on: 'linear-gradient(165deg,#5a8ab8 0%,#2a4a6a 100%)', off: '#2c343c', lock: 'rgba(14,18,22,.55)' } },
  // (Chacha, Chachi and Bela: the project owner's own models, rigged; shown real like Vera: README)
  { key: 'chacha', name: 'Chacha', role: 'Old hand', look: 'Short-sleeved shirt, pen in the pocket, brown trousers',
    desc: 'Thin as a rake and sharper than he looks: a pressed short-sleeved shirt, a pen in the pocket and polished shoes.',
    th: { bg: 'linear-gradient(115deg,#c89a5a 0%,#7a5226 42%,#2a1c10 100%)', ink: '#1c1208', btn: '#4a3018', panel: 'rgba(40,26,12,.6)', bar: '#ffc878',
      on: 'linear-gradient(165deg,#e0904a 0%,#9a5a22 100%)', off: '#4a3018', lock: 'rgba(30,20,8,.55)' } },
  { key: 'chachi', name: 'Chachi', role: 'Elder', look: 'Wrapped robe and apron, white hair in a bun',
    desc: 'Small, stern and never in a hurry: a wrapped robe over loose trousers, an apron, bound shins and her white hair pinned up.',
    th: { bg: 'linear-gradient(115deg,#d07a9a 0%,#8a3a5a 42%,#2a1020 100%)', ink: '#1e0a14', btn: '#4a1a30', panel: 'rgba(40,12,26,.6)', bar: '#ffa0c8',
      on: 'linear-gradient(165deg,#e05a8a 0%,#9a2a52 100%)', off: '#4a1a30', lock: 'rgba(30,8,18,.55)' } },
  { key: 'lady', name: 'Bela', role: 'Street runner', look: 'Flower jacket, denim shorts, high-tops',
    desc: 'Loud colours and quick feet: a bright flower jacket over a flag top, denim shorts, locs in a headband and chunky high-tops.',
    th: { bg: 'linear-gradient(115deg,#4ab08a 0%,#1e6a4a 42%,#0c2a1e 100%)', ink: '#08180f', btn: '#18402c', panel: 'rgba(10,36,24,.6)', bar: '#ffd84a',
      on: 'linear-gradient(165deg,#f0c030 0%,#a07a10 100%)', off: '#18402c', lock: 'rgba(8,24,16,.55)' } },
  // (Theo: the project owner's own model, rigged; shown real like the others since Vera)
  { key: 'hiker', name: 'Theo', role: 'Backpacker', look: 'Blue tee, baggy jeans, backpack, high-tops',
    desc: 'All elbows and enthusiasm: a blue tee over a white one, baggy ripped jeans, a stuffed backpack and blue high-tops.',
    th: { bg: 'linear-gradient(115deg,#5a9ae0 0%,#24508a 42%,#0c1a30 100%)', ink: '#08101e', btn: '#1a3458', panel: 'rgba(12,24,44,.6)', bar: '#9ad0ff',
      on: 'linear-gradient(165deg,#4a90e8 0%,#1e5aa8 100%)', off: '#1a3458', lock: 'rgba(8,16,30,.55)' } },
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
