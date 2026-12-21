// The playable character (the cyborg: its name, look and colours; dressed on the home screen, player/look.js) and the online match types, for the home screen
// (ui/home.js), the deploy card and the game (main.js).
export const CHARACTERS = [
  { key: 'cyborg', name: 'Cyborg', pop: true, role: 'Assault', look: 'Low-poly, robot arm and leg',
    desc: 'Half machine, all nerve: a red vest, a robot arm and a robot leg. They carry the same rifle and sights as any soldier — with a lot more attitude.',
    th: { bg: 'linear-gradient(115deg,#5a86ea 0%,#5a49d8 42%,#4a2cb4 100%)', ink: '#1a1442', btn: '#2a1f7a', panel: 'rgba(28,18,104,.6)', bar: '#4fd6ff',
      on: 'linear-gradient(165deg,#ff7a9a 0%,#c4398e 100%)', off: '#2c2480', lock: 'rgba(22,14,70,.55)' } },
  // The detailed one (public/models/cyborgboy.glb: tools/simplify-skinned.mjs, pack-character.mjs, ktx2.mjs, meshopt-glb.mjs).
  { key: 'cyborgboy', name: 'Cyborg Boy', role: 'Assault', look: 'Detailed, robot arm and leg',
    desc: 'The same half-machine kid, up close: a worn red tank top, a black robot arm and leg, cargo shorts and boots.' },
  // Two more, packed the same way from rigged Meshy models (no simplify step: 10k triangles each).
  { key: 'crimson', name: 'Crimson Cruzeiro', role: 'Assault', look: 'Red armoured suit',
    desc: 'All muscle in a red armoured suit with a white star streak across the chest. No robot parts: just a lot of nerve.' },
  { key: 'tattoo', name: 'Tattoo Cyborg', role: 'Assault', look: 'Tattoos, robot arm and leg',
    desc: 'Shirtless and inked, with a black robot arm and leg, cargo shorts and work boots.' },
  { key: 'sentinel', name: 'Sentinel', role: 'Assault', look: 'Blue and gold suit',
    desc: 'A blue flight suit with gold trim, knee guards and a utility belt. Light on armour, quick on the trigger.' },
];
export const charName = (k) => (CHARACTERS.find((c) => c.key === k) ?? CHARACTERS[0]).name;

// Match types (the lobby's Match Type menu): only Time based can be played yet; the rest show locked.
export const MATCH_TYPES = [
  { key: 'time', name: 'Time based', sub: '6 min · most kills wins' },
  { key: '2v2', name: '2v2', lock: true }, { key: '4v4', name: '4v4', lock: true },
  { key: 'br10', name: '10 Battle Royale', lock: true }, { key: 'br15', name: '15 Battle Royale', lock: true },
];
export const typeName = (k) => { const m = MATCH_TYPES.find((x) => x.key === k) ?? MATCH_TYPES[0]; return m.sub ? `${m.name} · ${m.sub.split(' · ')[0]}` : m.name; };
