// Where the town's street goes, worked out from what's built (world/town.js): the buildings' footprints, what stands
// on the pad (containers, the courtyard, the tank, the deck and its flights), and from those the pavements and their
// kerbs round each building, the roads between facing kerbs, and the ground's height anywhere (a raised pavement or
// the pad). Every street module (surface, contact, props, light) reads it, so they agree.
//   streetLayout(town) -> { bld, obstacles, runs, roads, free(x, z, pad), groundY(x, z), inBuilding(x, z, pad) }
//   run: { b (building), face, ax, az, bx, bz (the kerb's line, its road side), nx, nz (towards the road), P (the
//          pavement's width), top (its height: raised, or the pad's where the watercolour dressing stands on it), wc }
import { BUILDINGS, COURTYARD, TANK, DECK, at, onPad } from '../town.js';
import { WC_BUILDINGS } from '../wcBuilding.js';

export const STREET = {
  pad: 0.06, // the pad's top
  raise: 0.12, // a raised pavement's height over the pad (its kerb's)
  lowKerb: 0.08, // the kerb stone where the pavement stays flush (the watercolour dressing stands on the pad there)
  P: 1.7, minP: 0.5, // the pavement's width at most and at least (m)
  carriage: 2.6, // the least road between two facing pavements (m)
  alley: 5, // a lane narrower than this (wall to wall, m) is an alley: flat, a gutter and no raised pavement, its whole width to walk in
  busy: 7, // the least lane (wall to wall, m) that gets utility poles and blade signs: narrower ones are kept clear
  step: 0.25, // sampling along a kerb (m)
  minRun: 1.2, // the shortest kerb kept (m)
};
const mm = (v) => v / 10;
const FACES = ['n', 's', 'w', 'e'];

export function streetLayout(town, { extra = [] } = {}) {
  const S = STREET;
  const bld = BUILDINGS.map((b) => {
    const [x, z] = at(b.x, b.z), hx = mm(b.w) / 2, hz = mm(b.d) / 2;
    return { name: b.name, x, z, x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, h: b.h, levels: b.levels };
  });
  // Faces the watercolour dressing stands its street props on (south and east: world/wcBuilding.js)
  const wcNames = { town_bldg_2: 'BLDG 2', town_bldg_4: 'BLDG 4', town_bldg_1: 'BLDG 1', town_garage: 'Garage', town_corner_block: 'Corner block' };
  const wcSet = new Set((WC_BUILDINGS ?? []).map((w) => wcNames[w.name]).filter(Boolean));
  const rect = ([x0, z0, x1, z1]) => { const [a, b] = at(x0, z0), [c, d] = at(x1, z1); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };
  const [cx, cz] = at(COURTYARD.x, COURTYARD.z), [tx, tz] = at(TANK.x, TANK.z);
  const obstacles = [
    ...(town.yard?.boxes ?? []).map((b) => [b.min.x, b.min.z, b.max.x, b.max.z]),
    [cx - mm(COURTYARD.w) / 2, cz - mm(COURTYARD.d) / 2, cx + mm(COURTYARD.w) / 2, cz + mm(COURTYARD.d) / 2],
    [tx - TANK.r - 0.5, tz - TANK.r - 0.5, tx + TANK.r + 0.5, tz + TANK.r + 0.5],
    rect(DECK.rect), ...DECK.flights.map((f) => rect(f.rect)),
    ...extra.map((b) => [b.min.x, b.min.z, b.max.x, b.max.z]), // (Box3s: e.g. the road barriers)
    ...(town.structures?.obstacles ?? []), // (the bridge's pier, the water tower and its yard: world/structures/)
  ];
  const inBox = (x, z, b, pad) => x > b[0] - pad && x < b[2] + pad && z > b[1] - pad && z < b[3] + pad;
  const inBuilding = (x, z, pad = 0) => bld.some((b) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
  const free = (x, z, pad = 0.3) => onPad(x, z) && !obstacles.some((b) => inBox(x, z, b, pad)) && !inBuilding(x, z, pad);

  // Each face: its line out from the wall, sampled; how far across to the next building (the road's width there).
  // First each face's pavement width (what the narrowest road across it leaves), then the kerbs, each running on round
  // the corners as far as the next face's pavement.
  const faceOf = (b, face) => {
    const nx = face === 'e' ? 1 : face === 'w' ? -1 : 0, nz = face === 's' ? 1 : face === 'n' ? -1 : 0;
    const wall = face === 'e' ? b.x1 : face === 'w' ? b.x0 : face === 's' ? b.z1 : b.z0;
    const [u0, u1] = nx ? [b.z0, b.z1] : [b.x0, b.x1];
    const across = (u) => { for (let d = 0.5; d <= 16; d += 0.25) { const x = nx ? wall + nx * d : u, z = nx ? u : wall + nz * d; if (inBuilding(x, z, 0) || !onPad(x, z)) return d; } return 16; };
    let P = S.P;
    for (let u = u0; u <= u1; u += 1) { const g = across(u); if (g >= Math.max(S.alley, 2 * S.minP + S.carriage)) P = Math.min(P, (g - S.carriage) / 2); }
    return { nx, nz, wall, u0, u1, across, P: Math.max(S.minP, P) };
  };
  const runs = [];
  for (const [bi, b] of bld.entries()) {
    const F = Object.fromEntries(FACES.map((f) => [f, faceOf(b, f)]));
    for (const face of FACES) {
      const { nx, nz, wall, u0, u1, across, P } = F[face];
      const [lo, hi] = nx ? [F.n.P, F.s.P] : [F.w.P, F.e.P]; // (the pavements round the corners at either end)
      const wc = wcSet.has(b.name) && (face === 's' || face === 'e');
      const top = wc ? S.pad : S.pad + S.raise;
      let cur = null;
      const flush = () => { if (cur && Math.hypot(cur.bx - cur.ax, cur.bz - cur.az) >= S.minRun) runs.push(cur); cur = null; };
      for (let u = u0 - lo; u <= u1 + hi + 1e-6; u += S.step) {
        const x = nx ? wall + nx * P : u, z = nx ? u : wall + nz * P;
        const mid = nx ? [wall + nx * P * 0.5, u] : [u, wall + nz * P * 0.5];
        const inner = nx ? [wall + nx * 0.15, u] : [u, wall + nz * 0.15];
        const atWall = u >= u0 && u <= u1; // (past the corners: the pavement round them)
        const g = atWall ? across(u) : 16;
        const ok = free(x, z, 0.25) && free(mid[0], mid[1], 0.1) && (!atWall || free(inner[0], inner[1], 0)) && g >= Math.max(S.alley, 2 * P + S.carriage - 0.05);
        if (ok) { if (!cur) cur = { b: bi, face, ax: x, az: z, bx: x, bz: z, nx, nz, P, wall, top, wc, u0: u, u1: u }; else { cur.bx = x; cur.bz = z; cur.u1 = u; } }
        else flush();
      }
      flush();
    }
  }
  // The ground's height: a raised pavement (between its wall and kerb, along its run) or the pad
  const groundY = (x, z) => {
    for (const r of runs) {
      if (r.top <= S.pad) continue;
      const u = r.nx ? z : x, d = r.nx ? (x - r.wall) * r.nx : (z - r.wall) * r.nz;
      if (u >= r.u0 - S.step / 2 && u <= r.u1 + S.step / 2 && d >= -0.05 && d <= r.P + 0.01) return r.top;
    }
    return S.pad;
  };
  // Roads: two kerb runs facing each other across a road (parallel, opposite, overlapping), the middle between them
  const roads = [];
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
    const a = runs[i], c = runs[j];
    if (a.nx !== -c.nx || a.nz !== -c.nz) continue;
    const ka = a.nx ? a.ax : a.az, kc = c.nx ? c.ax : c.az, w = (kc - ka) * (a.nx || a.nz);
    if (w < S.carriage - 0.1 || w > 14) continue;
    const o0 = Math.max(Math.min(a.u0, a.u1), Math.min(c.u0, c.u1)), o1 = Math.min(Math.max(a.u0, a.u1), Math.max(c.u0, c.u1));
    if (o1 - o0 < 4) continue;
    roads.push({ axis: a.nx ? 'z' : 'x', mid: (ka + kc) / 2, w, u0: o0, u1: o1 });
  }
  // How wide the lane is out from (x, z) along (nx, nz): to the next building or the courtyard's wall (m); open ground
  // past the pad's edge counts as wide
  const court = obstacles[(town.yard?.boxes ?? []).length];
  const lane = (x, z, nx, nz) => { for (let d = 0.3; d <= 16; d += 0.25) { const px = x + nx * d, pz = z + nz * d; if (!onPad(px, pz)) return 16; if (inBuilding(px, pz, 0) || inBox(px, pz, court, 0)) return d; } return 16; };
  return { bld, obstacles, runs, roads, free, groundY, inBuilding, lane };
}
