// The map's layout: the forest in the middle, an old house at each end of its dirt road (a blue flag on the
// south one, a red flag on the north one), pine trees all round, and the edge of the play area.
//  - The border wanders round the forest 8-28 m out, comes in close (6 m) beside the houses and wraps each
//    house's back and sides 3.5 m from its walls, so each house stands out of the tree line.
//  - It is traced once as one outline (marching squares over the shape, then simplified), so where it turns
//    along a house's side it follows the wall rather than stepping in towards the middle.
export const FOREST = { x: -14.5, z: -56, hx: 47.85, hz: 47.3 }; // its middle and half size (forest.glb)
// Houses (oldhouse1.glb): where, facing (its door is on its own -z side, so 0 faces north, 180 south) and flag colour.
export const HOUSES = [
  { x: 4.25, z: 0, deg: 0, flag: 0x1f63ff },      // south end of the road, door to the road; blue
  { x: 10.55, z: -109.7, deg: 180, flag: 0xe02424 }, // north end, door to the road; red
];
// The house's footprint in its own space (balcony and awnings included).
const HOUSE_BOX = { x0: -6.45, x1: 8.55, z0: -6.3, z1: 6.6 };
// The middle of the forest's dirt road, from its south end (by the blue house) to its north end (by the red one):
// traced on the forest's aerial photo (tools/pack-forest.html) and turned into world metres with the photo's fit
// (public/textures/ground/forest-splat.json).
const ROAD_UV = [[0.6757, -0.0071], [0.6229, 0.0629], [0.5529, 0.1286], [0.47, 0.1943], [0.3929, 0.2507], [0.3364, 0.3136], [0.2993, 0.3757], [0.285, 0.4429], [0.2921, 0.5121], [0.3214, 0.5686], [0.3714, 0.6114], [0.44, 0.6464], [0.5229, 0.6829], [0.6071, 0.72], [0.6764, 0.7571], [0.7379, 0.8079], [0.7721, 0.86], [0.7836, 0.9179], [0.78, 1.0071]];
const FIT = { u: [0.0106114, 0.00000359911, 0.495352], v: [0.0000164333, -0.0106214, 0.511882] };
export const ROAD = ROAD_UV.map(([u, w]) => {
  const { u: a, v: b } = FIT, det = a[0] * b[1] - a[1] * b[0], du = u - a[2], dv = w - b[2];
  return [FOREST.x + (du * b[1] - a[1] * dv) / det, FOREST.z + (a[0] * dv - du * b[0]) / det];
});
// Towers in the forest, where they are marked on the map (not built at present): the radio mast in the middle, two wooden
// watch towers and four water towers.
export const TOWERS = [
  { kind: 'radio', x: -9.75, z: -53.97 },
  { kind: 'watch', x: -12.98, z: -80.12 },
  { kind: 'watch', x: 3.75, z: -33.43 },
  { kind: 'water', x: -24.85, z: -96.85 },
  { kind: 'water', x: -53.45, z: -63.39 },
  { kind: 'water', x: 14.64, z: -61.83 },
  { kind: 'water', x: -52.48, z: -26.62 },
];
// Where you start: in front of the blue house, where the road begins, facing up the road (north).
export const SPAWN = { x: 2.5, z: -9.5, facing: Math.PI };

const MARGIN = 3.5; // border from a house's walls

// A house's footprint in the world, grown by m: { x0, x1, z0, z1 }.
export function houseRect(h, m = 0) {
  const a = (h.deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [lx, lz] of [[HOUSE_BOX.x0, HOUSE_BOX.z0], [HOUSE_BOX.x1, HOUSE_BOX.z0], [HOUSE_BOX.x0, HOUSE_BOX.z1], [HOUSE_BOX.x1, HOUSE_BOX.z1]]) {
    const x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { x0: x0 - m, x1: x1 + m, z0: z0 - m, z1: z1 + m };
}

const angOf = (x, z) => Math.atan2(z - FOREST.z, x - FOREST.x);
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const toSquare = (a) => Math.min(FOREST.hx / Math.max(1e-6, Math.abs(Math.cos(a))), FOREST.hz / Math.max(1e-6, Math.abs(Math.sin(a))));
const HOUSE_ANG = HOUSES.map((h) => angOf(h.x, h.z));
// How far the trees reach past the forest's edge at angle a (from its middle).
function depth(a) {
  let d = 17 + 6.5 * Math.sin(3 * a + 1.1) + 3.5 * Math.sin(5 * a + 2.3) + 2 * Math.sin(11 * a + 0.4);
  d = Math.max(8, Math.min(28, d));
  for (const h of HOUSE_ANG) { const k = Math.max(0, 1 - angDiff(a, h) / 0.5); d = d * (1 - k) + 6 * k; }
  return d;
}
const RECTS = HOUSES.map((h) => houseRect(h, MARGIN));
// Inside the play area (the shape the border goes round)?
function inShape(x, z) {
  const a = angOf(x, z);
  if (Math.hypot(x - FOREST.x, z - FOREST.z) < toSquare(a) + depth(a)) return true;
  return RECTS.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}

// The border's outline: [[x, z], ...] round the play area.
function trace() {
  const S = 0.25, X0 = -105, Z0 = -145, NX = Math.ceil(180 / S), NZ = Math.ceil(180 / S);
  const v = new Uint8Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) v[j * (NX + 1) + i] = inShape(X0 + i * S, Z0 + j * S) ? 1 : 0;
  const at = (i, j) => v[j * (NX + 1) + i];
  // Marching squares: the crossing on each cell edge is a node; link the two crossings in each cell.
  const links = new Map();
  const link = (a, b) => { (links.get(a) || links.set(a, []).get(a)).push(b); (links.get(b) || links.set(b, []).get(b)).push(a); };
  const H = (i, j) => `h${i},${j}`, V = (i, j) => `v${i},${j}`;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const c = at(i, j) | (at(i + 1, j) << 1) | (at(i + 1, j + 1) << 2) | (at(i, j + 1) << 3);
    if (c === 0 || c === 15) continue;
    const e = []; // crossed edges, in order round the cell: bottom, right, top, left
    if ((c & 1) !== ((c >> 1) & 1)) e.push(H(i, j));
    if (((c >> 1) & 1) !== ((c >> 2) & 1)) e.push(V(i + 1, j));
    if (((c >> 2) & 1) !== ((c >> 3) & 1)) e.push(H(i, j + 1));
    if (((c >> 3) & 1) !== (c & 1)) e.push(V(i, j));
    if (e.length === 2) link(e[0], e[1]);
    else if (e.length === 4) { link(e[0], e[1]); link(e[2], e[3]); }
  }
  const pos = (k) => { const [i, j] = k.slice(1).split(',').map(Number); return k[0] === 'h' ? [X0 + (i + 0.5) * S, Z0 + j * S] : [X0 + i * S, Z0 + (j + 0.5) * S]; };
  // Walk the longest loop.
  const seen = new Set();
  let best = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = null, cur = start;
    while (cur && !seen.has(cur)) {
      seen.add(cur); loop.push(pos(cur));
      const next = links.get(cur).find((n) => n !== prev && !seen.has(n));
      prev = cur; cur = next;
    }
    if (loop.length > best.length) best = loop;
  }
  return simplify(best, 0.12);
}
// Douglas-Peucker on a closed loop.
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  const dp = (a, b) => {
    let md = 0, mi = -1;
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; dp(a, mi); dp(mi, b); }
  };
  const half = Math.floor(pts.length / 2);
  keep[0] = keep[half] = 1;
  dp(0, half); dp(half, pts.length - 1); keep[pts.length - 1] = 1;
  return pts.filter((_, i) => keep[i]);
}

export const BORDER = trace();

// Inside the border (a point in the outline)?
export function insideBorder(x, z) {
  let c = false;
  for (let i = 0, j = BORDER.length - 1; i < BORDER.length; j = i++) {
    const [xi, zi] = BORDER[i], [xj, zj] = BORDER[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
// Metres from the border (inside or out).
export function borderDistance(x, z) {
  let d = Infinity;
  for (let i = 0, j = BORDER.length - 1; i < BORDER.length; j = i++) {
    const [ax, az] = BORDER[j], [bx, bz] = BORDER[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
}
