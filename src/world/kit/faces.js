// Where a plain town building's windows and doors are (world/town.js cuts its walls with these; the kit dresses
// the same openings). b: the building (world/town.js BUILDINGS entry, its sizes in m here), W D its width and
// depth (m), T the wall's thickness, top the roof's top, gaps the parapet gaps' widths ({ bridge, deck }).
// Returns { n, s, w, e } -> { len, holes: [u0, u1, y0, y1] } (u along the face from its middle; the north and south
// faces run the whole width, the east and west between them).
export function faceHoles(b, W, D, T, top, gaps = { bridge: 4, deck: 2 }) {
  const levels = b.levels ?? [0], out = {};
  const lens = { n: W, s: W, w: D - 2 * T, e: D - 2 * T };
  for (const [f, len] of Object.entries(lens)) {
    const hl = len / 2, holes = [];
    const doorAt = (u, y, w = 1.6, h = 2.6) => holes.push([u - w / 2, u + w / 2, y + 0.15, y + h]);
    for (const [s, u] of b.doors ?? []) if (s === f) doorAt(u, 0);
    const gap = (u, w) => holes.push([u - w / 2, u + w / 2, top - 0.01, b.h + 1]);
    if (b.bridgeDoor?.[0] === f) gap(b.bridgeDoor[1], gaps.bridge);
    if (b.deckDoor?.[0] === f) gap(b.deckDoor[1], gaps.deck);
    if (b.bay?.[0] === f) holes.push([b.bay[1] - b.bay[2] / 2, b.bay[1] + b.bay[2] / 2, 0.15, b.bay[3]]);
    const nwin = Math.max(1, Math.floor((len - 2) / 3.5));
    for (let i = 0; i < levels.length; i++) {
      const y = levels[i] + (i === 0 ? 0.15 : 0), y1 = i + 1 < levels.length ? levels[i + 1] : top;
      if (y1 - y < 3) continue;
      for (let k = 0; k < nwin; k++) {
        const u = -hl + (k + 0.5) * (len / nwin), w0 = u - 0.7, w1 = u + 0.7;
        if (holes.some((h) => h[0] < w1 + 0.4 && h[1] > w0 - 0.4 && h[2] < y + 2.4 && h[3] > y + 1)) continue; // (not into a door)
        if (b.name === 'Garage' && i === 0) { holes.push([w0, w1, y1 - 2, y1 - 0.8]); continue; } // (high windows in the garage)
        holes.push([w0, w1, y + 1, y + 2.4]);
      }
    }
    out[f] = { len, holes };
  }
  return out;
}
