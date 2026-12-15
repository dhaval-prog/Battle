// The playable characters (their names, looks and colours) and the online match types, for the home screen
// (ui/home.js), the deploy card and the game (main.js).
export const CHARACTERS = [
  { key: 'cyborg', name: 'Cyborg', pop: true, role: 'Assault', look: 'Tattoos, robot arm and leg',
    desc: 'Half machine, all nerve. The robot arm and leg carry the same rifle and sights as any soldier — with a lot more attitude.',
    th: { bg: 'linear-gradient(115deg,#5a86ea 0%,#5a49d8 42%,#4a2cb4 100%)', ink: '#1a1442', btn: '#2a1f7a', panel: 'rgba(28,18,104,.6)', bar: '#4fd6ff',
      on: 'linear-gradient(165deg,#ff7a9a 0%,#c4398e 100%)', off: '#2c2480', lock: 'rgba(22,14,70,.55)' } },
  { key: 'sayan', name: 'Sayan', pop: true, role: 'Brawler', look: 'Torn orange gi, white sash',
    desc: 'An old master with iron fists. The same Thompson and sights as the cyborg, but he would rather you came closer.',
    th: { bg: 'linear-gradient(115deg,#e9b65c 0%,#d4683a 45%,#9c2f36 100%)', ink: '#3a0f12', btn: '#7a1f22', panel: 'rgba(92,22,26,.5)', bar: '#ffe27a',
      on: 'linear-gradient(165deg,#ffd76e 0%,#e08a2e 100%)', off: 'rgba(92,22,26,.6)', lock: 'rgba(70,16,20,.45)' } },
  // A light background: the text that sits on it is dark (txt), the big name pink (name); milk bottles and bubbles float round her (baby).
  { key: 'nini', name: 'Nini', pop: true, baby: true, role: 'Speedster', look: 'Mech suit, pigtails, pacifier',
    desc: 'The smallest pilot on the field, strapped into a full roller-mech. Pacifier in, wheels down — she is gone before you can blink.',
    th: { bg: 'linear-gradient(115deg,#fff0f5 0%,#ffd3e3 45%,#ffb0cc 100%)', ink: '#7a1f4d', btn: '#b0306c', panel: 'rgba(160,40,96,.78)', bar: '#ff5d9e',
      on: 'linear-gradient(165deg,#ff8fb8 0%,#d9467f 100%)', off: 'rgba(160,40,96,.7)', lock: 'rgba(160,40,96,.32)', name: '#ff7fae', txt: '#5a1538' } },
];

// Match types (the lobby's Match Type menu): only Time based can be played yet; the rest show locked.
export const MATCH_TYPES = [
  { key: 'time', name: 'Time based', sub: '6 min · most kills wins' },
  { key: '2v2', name: '2v2', lock: true }, { key: '4v4', name: '4v4', lock: true },
  { key: 'br10', name: '10 Battle Royale', lock: true }, { key: 'br15', name: '15 Battle Royale', lock: true },
];
export const typeName = (k) => { const m = MATCH_TYPES.find((x) => x.key === k) ?? MATCH_TYPES[0]; return m.sub ? `${m.name} · ${m.sub.split(' · ')[0]}` : m.name; };
