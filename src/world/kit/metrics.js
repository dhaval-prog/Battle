// Play measurements every kit building keeps (m; for the ~1.8 m soldier: world/solids.js BODY), and the budget each
// building is held to. checkLayout(layout) lists what breaks them (tests/kitBuildings.test.mjs fails on any).
export const METRICS = {
  grid: 0.05, // (every size in a layout on a 5 cm grid: pieces meet without slivers)
  door: { w: [1.2, 1.8], h: 2.2 }, // a doorway's clear width (min, max) and height (min)
  corridor: 2.5, // a passage between two walls at least this wide
  cover: { low: [0.9, 1.15], high: [1.5, 2.1] }, // low cover hides a crouched soldier; high cover one standing
  step: { rise: 0.68 }, // the most a step may rise (the controller's STEP_UP)
  storey: [2.8, 4.6], // floor to ceiling
  doorClear: 1.0, // nothing solid within this far in front of or behind a doorway
};

// Per building, near (everything drawn when you're close) and far (the shell alone): triangles, draw calls
// (one per material in a part), and the kit's texture memory shared by all of them (MB, with mipmaps).
export const BUDGET = {
  building: { nearTris: 60000, farTris: 14000, nearCalls: 24, farCalls: 6 },
  textures: { mb: 24 },
};

const onGrid = (v) => Math.abs(v / METRICS.grid - Math.round(v / METRICS.grid)) < 1e-6;

// layout: see layouts.js. Returns a list of problems (empty: it keeps every rule).
// A building of more than one storey (`levels`, `storeys`: each its own walls, rooms, props, passages, stairStrip) is
// checked storey by storey; the outside doors with the ground floor.
export function checkLayout(L) {
  const levels = L.levels ?? [0], SLAB = L.midSlab ?? 0.3, storeys = L.storeys ?? [L], errs = [];
  if (storeys.length !== levels.length) errs.push(`${storeys.length} storeys laid out for ${levels.length} levels`);
  storeys.forEach((S, i) => {
    const F = levels[i] + (i === 0 ? L.floor : 0), ceil = i + 1 < levels.length ? levels[i + 1] - SLAB : L.roof - L.slab;
    const e = checkStorey(L, S, ceil - F, i === 0);
    errs.push(...(storeys.length > 1 ? e.map((m) => `storey ${i}: ${m}`) : e));
  });
  return errs;
}
function checkStorey(L, S, storey, ground) {
  const errs = [], M = METRICS, inX = L.hx - L.wall, inZ = L.hz - L.wall;
  if (storey < M.storey[0] || storey > M.storey[1]) errs.push(`storey ${storey.toFixed(2)} m outside ${M.storey}`);
  // partitions: inside the footprint, on the grid, their doorways sized
  for (const [i, w] of (S.walls ?? []).entries()) {
    const pts = [...w.a, ...w.b];
    if (!pts.every(onGrid)) errs.push(`wall ${i}: off the ${M.grid} m grid`);
    if (w.a[0] !== w.b[0] && w.a[1] !== w.b[1]) errs.push(`wall ${i}: not straight along x or z`);
    if (pts.some((v, k) => Math.abs(v) > (k % 2 ? inZ : inX) + 1e-6)) errs.push(`wall ${i}: outside the building`);
    for (const [u0, u1, h = 2.3] of w.doors ?? []) {
      if (u1 - u0 < M.door.w[0] - 1e-6 || u1 - u0 > M.door.w[1] + 1e-6) errs.push(`wall ${i}: doorway ${(u1 - u0).toFixed(2)} m wide`);
      if (h < M.door.h) errs.push(`wall ${i}: doorway ${h} m high`);
    }
  }
  // outside doors
  for (const [f, u, w = 1.6, h = 2.45] of ground ? L.doors ?? [] : []) {
    if (w < M.door.w[0] || w > M.door.w[1]) errs.push(`door ${f}${u}: ${w} m wide`);
    if (h < M.door.h) errs.push(`door ${f}${u}: ${h} m high`);
  }
  // passages: the clear width across
  for (const [i, [x0, z0, x1, z1]] of (S.passages ?? []).entries()) if (Math.min(x1 - x0, z1 - z0) < M.corridor - 1e-6) errs.push(`passage ${i}: ${Math.min(x1 - x0, z1 - z0).toFixed(2)} m wide`);
  // cover: props that say they are cover are that high
  for (const p of S.props ?? []) {
    if (!p.cover) continue;
    const r = M.cover[p.cover], h = p.h ?? 0;
    if (h < r[0] - 1e-6 || h > r[1] + 1e-6) errs.push(`${p.kind} at ${p.at}: ${p.cover} cover ${h} m high (want ${r[0]}-${r[1]})`);
  }
  // doorways kept clear: nothing solid in the strip in front of and behind each one
  const solid = (S.props ?? []).filter((p) => p.solid !== false).map(propBox);
  const clearAt = (x0, z0, x1, z1, name) => { for (const [i, b] of solid.entries()) if (b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0) errs.push(`${name}: blocked by ${S.props.filter((p) => p.solid !== false)[i].kind}`); };
  for (const [i, w] of (S.walls ?? []).entries()) for (const [u0, u1] of w.doors ?? []) {
    const c = M.doorClear;
    if (w.a[0] === w.b[0]) clearAt(w.a[0] - c, u0, w.a[0] + c, u1, `wall ${i} doorway`); else clearAt(u0, w.a[1] - c, u1, w.a[1] + c, `wall ${i} doorway`);
  }
  for (const [f, u, w = 1.6] of ground ? L.doors ?? [] : []) {
    const c = M.doorClear;
    if (f === 'n') clearAt(u - w / 2, -inZ, u + w / 2, -inZ + c, `door ${f}`); else if (f === 's') clearAt(u - w / 2, inZ - c, u + w / 2, inZ, `door ${f}`);
    else if (f === 'w') clearAt(-inX, u - w / 2, -inX + c, u + w / 2, `door ${f}`); else clearAt(inX - c, u - w / 2, inX, u + w / 2, `door ${f}`);
  }
  // the stairs' strip kept clear of props
  if (S.stairStrip) clearAt(...S.stairStrip, 'stairs');
  return errs;
}

// A prop's footprint [x0, z0, x1, z1] (building m), from its middle, size and turn (0 or 90°).
export function propBox(p) {
  const [w, d] = p.size, turned = Math.abs(Math.round((p.rot ?? 0) / 90)) % 2 === 1, hw = (turned ? d : w) / 2, hd = (turned ? w : d) / 2;
  return [p.at[0] - hw, p.at[1] - hd, p.at[0] + hw, p.at[1] + hd];
}
