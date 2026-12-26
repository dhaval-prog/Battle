// Colours that carry meaning (Settings › Colour-blind mode): enemies against teammates, the damage you take, a kill
// against a head shot. Each mode keeps every pair apart for that kind of colour vision (after the Okabe–Ito set):
//  protan / deutan (red–green): enemies amber, teammates blue, head shots magenta;
//  tritan (blue–yellow): enemies red, teammates teal, head shots white.
// Applied as CSS custom properties on <html> (--c-enemy, --c-ally, --c-dmg, --c-kill, --c-head) and to the team
// colours (ai/teams.js TEAMS: their armbands and name tags), so the HUD and the world agree.
import { TEAMS } from '../ai/teams.js';

export const PALETTES = {
  off: { enemy: '#ff5a4a', ally: '#4a95ff', dmg: '#ff3a22', kill: '#ff3b30', head: '#ffd23a', team: { red: 0xe0352b, blue: 0x2f7dff } },
  protan: { enemy: '#ffb000', ally: '#3d8bff', dmg: '#ffb000', kill: '#ffb000', head: '#ff4fd8', team: { red: 0xe69f00, blue: 0x0072b2 } },
  deutan: { enemy: '#ff9a00', ally: '#3d8bff', dmg: '#ff9a00', kill: '#ff9a00', head: '#ff4fd8', team: { red: 0xd55e00, blue: 0x0072b2 } },
  tritan: { enemy: '#ff3b5c', ally: '#19c7b4', dmg: '#ff3b5c', kill: '#ff3b5c', head: '#ffffff', team: { red: 0xe0304e, blue: 0x009e8f } },
};
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');

export function applyPalette(mode = 'off', root = document.documentElement) {
  const P = PALETTES[mode] ?? PALETTES.off;
  for (const k of ['enemy', 'ally', 'dmg', 'kill', 'head']) root.style.setProperty('--c-' + k, P[k]);
  root.dataset.cvd = mode;
  TEAMS.red.color = P.team.red; TEAMS.red.css = P.enemy;
  TEAMS.blue.color = P.team.blue; TEAMS.blue.css = mode === 'off' ? '#4a95ff' : css(P.team.blue);
  return P;
}
export const paletteNow = () => PALETTES[document.documentElement.dataset.cvd] ?? PALETTES.off;
