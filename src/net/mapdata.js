// The map's collision for the multiplayer server: the triangles that stop you, your shots and the camera
// (world/solids.js), and the climb paths (the ascenders' rides), packed small, so the server (server/src/map.js) checks walls
// and floors with the same shapes the game uses.
//
// tools/export-map.cjs writes the file (server/map/collision.bin) from the game itself, once the whole map
// has loaded. Each player's game works out the same packing when it goes online and sends its fingerprint
// (mapHash), so a server with an older map is noticed (see main.js startOnline).
//
// The file (little-endian):
//   u32 'BGM1'; u32 triangles; u32 paths
//   i16 x 9 per triangle: its corners in centimetres (the map is well within ±327 m)
//   u8 per triangle: 0 solid, 1 see-through grille (shots and the view pass), 2 glass (shots pass; breaks);
//     + 4 x what the furniture's made of, if it's the furniture's (1 a sofa's fabric and foam, 2 wood, 3 the
//     TV's plastic: a grenade breaks into it, each its own way: world/blastHole.js, Solids.carve)
//   per path: u16 points, then i16 x 3 per point (cm): the path a climber takes, foot to top to the way off
// Triangles are in a fixed order (sorted by their numbers), so the same map always packs the same, whatever
// order its pieces loaded in.
export const MAP_MAGIC = 0x314d4742; // 'BGM1'
const CM = 100;

const q = (v) => {
  const n = Math.round(v * CM);
  if (n < -32768 || n > 32767) throw new Error(`map coordinate out of range: ${v}`);
  return n;
};

// Climb paths from world/solids.js ascents: points a climber passes through, as [x, y, z] in metres.
export function climbPaths(paths) {
  return paths.map((l) => {
    const pts = [];
    const top = l.top + (l.over ?? 0);
    if (l.standAt) for (let y = l.y0; y < top + 0.5; y += 1) { const s = l.standAt(Math.min(y, top)); pts.push([s.x, Math.min(y, top), s.z]); }
    else pts.push([l.stand.x, l.y0, l.stand.z], [l.stand.x, top, l.stand.z]);
    for (const v of l.via ?? []) pts.push([v.x, v.y, v.z]);
    pts.push([l.exit.x, l.exit.y, l.exit.z]);
    return pts;
  });
}

// solids: a world/solids.js Solids (or { pos, see, live }: live = the triangle ids still in use).
// Returns the file's bytes (Uint8Array).
export function packMap({ pos, see, furn = null, live, paths = [] }) {
  const { Q, S, n, order } = packed({ pos, see, furn, live });
  const lad = climbPaths(paths);
  const size = 12 + n * 18 + n + lad.reduce((s, p) => s + 2 + p.length * 6, 0);
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  dv.setUint32(0, MAP_MAGIC, true); dv.setUint32(4, n, true); dv.setUint32(8, lad.length, true);
  let o = 12;
  for (const i of order) for (let j = 0; j < 9; j++, o += 2) dv.setInt16(o, Q[i * 9 + j], true);
  for (const i of order) dv.setUint8(o++, S[i]);
  for (const p of lad) {
    dv.setUint16(o, p.length, true); o += 2;
    for (const v of p) for (const c of v) { dv.setInt16(o, q(c), true); o += 2; }
  }
  return new Uint8Array(buf);
}

// The triangles quantized, and their fixed order (order[k]: the k-th packed triangle's place in ids).
// (A triangle the centimetres flatten to nothing is left out: the server's Solids would skip it as it loads, and
// every triangle after it would then have another number there than the forest's table gives it.)
function packed({ pos, see, furn = null, live }) {
  const all = live ?? Array.from({ length: see.length }, (_, i) => i);
  const Q0 = new Int16Array(all.length * 9), ids = [];
  for (let k = 0, m = 0; k < all.length; k++) {
    const id = all[k], o = m * 9;
    for (let j = 0; j < 9; j++) Q0[o + j] = q(pos[id * 9 + j]);
    const ux = (Q0[o + 3] - Q0[o]) / CM, uy = (Q0[o + 4] - Q0[o + 1]) / CM, uz = (Q0[o + 5] - Q0[o + 2]) / CM;
    const vx = (Q0[o + 6] - Q0[o]) / CM, vy = (Q0[o + 7] - Q0[o + 1]) / CM, vz = (Q0[o + 8] - Q0[o + 2]) / CM;
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 2e-6) continue; // (as Solids._addTri, with room for float32)
    ids.push(id); m++;
  }
  const n = ids.length;
  const Q = Q0.subarray(0, n * 9), S = new Uint8Array(n);
  for (let k = 0; k < n; k++) { const id = ids[k]; S[k] = (see[id] >= 2 ? 2 : see[id]) | ((furn?.[id] ?? 0) & 3) << 2; }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    for (let j = 0; j < 9; j++) { const d = Q[a * 9 + j] - Q[b * 9 + j]; if (d) return d; }
    return S[a] - S[b];
  });
  return { Q, S, n, ids, order };
}

// Where each triangle id (of the Solids) lands in the file: Map id -> its number there (the server's triangle id).
export function packedIndex(args) {
  const { ids, order } = packed(args);
  return new Map(order.map((k, i) => [ids[k], i]));
}

// The triangles a Solids still uses (remove() takes a mesh's out of the grid but leaves them in its lists).
export function liveIds(solids) {
  const s = new Set();
  for (const list of solids.cells.values()) for (const id of list) s.add(id);
  return [...s].sort((a, b) => a - b);
}

// The bytes back: { pos: Float32Array (9 per triangle, metres), see: Uint8Array, furn: Uint8Array, paths: [[[x, y, z], ...]] }.
export function unpackMap(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== MAP_MAGIC) throw new Error('not a map file');
  const n = dv.getUint32(4, true), nl = dv.getUint32(8, true);
  const pos = new Float32Array(n * 9), see = new Uint8Array(n), furn = new Uint8Array(n);
  let o = 12;
  for (let i = 0; i < n * 9; i++, o += 2) pos[i] = dv.getInt16(o, true) / CM;
  for (let i = 0; i < n; i++) { const b = dv.getUint8(o++); see[i] = b & 3; furn[i] = (b >> 2) & 3; }
  const paths = [];
  for (let k = 0; k < nl; k++) {
    const m = dv.getUint16(o, true); o += 2;
    const pts = [];
    for (let i = 0; i < m; i++, o += 6) pts.push([dv.getInt16(o, true) / CM, dv.getInt16(o + 2, true) / CM, dv.getInt16(o + 4, true) / CM]);
    paths.push(pts);
  }
  return { pos, see, furn, paths };
}

// A fingerprint of the packed bytes (FNV-1a, 32 bits, as 8 hex digits).
export function mapHash(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
