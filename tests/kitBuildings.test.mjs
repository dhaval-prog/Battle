// Kit buildings (src/world/kit/): every layout keeps the play measurements, stays within its budget, and its
// collision makes sense.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KIT_LAYOUTS } from '../src/world/kit/layouts.js';
import { checkLayout, BUDGET, propBox } from '../src/world/kit/metrics.js';
import { faceHoles } from '../src/world/kit/faces.js';
import { assembleKit } from '../src/world/kit/assemble.js';
import { chamferBox, holedRects, triCount } from '../src/world/kit/geo.js';

// The town buildings' entries these layouts are for (world/town.js BUILDINGS: sizes in plan mm, a plan mm 0.1 m).
const TOWN = {
  'BLDG 2': { name: 'BLDG 2', w: 160, d: 140, h: 5.5, levels: [0], doors: [['n', 2], ['s', -2]], stairs: 'w' },
  'BLDG 4': { name: 'BLDG 4', w: 180, d: 120, h: 5.5, levels: [0], doors: [['s', 3], ['e', 0]], stairs: 'w', bridgeDoor: ['s', -6.5] },
  'Middle-left wing': { name: 'Middle-left wing', w: 90, d: 130, h: 5.5, levels: [0], doors: [['e', -3], ['s', 1]], stairs: 'w', bridgeDoor: ['n', 2.5], deckDoor: ['e', 3.2] },
  'BLDG 1': { name: 'BLDG 1', w: 150, d: 120, h: 5.5, levels: [0], doors: [['n', -2], ['w', 1]], stairs: 'e' },
  'BLDG 3': { name: 'BLDG 3', w: 150, d: 100, h: 5.5, levels: [0], doors: [['w', 1.5], ['s', 2]], stairs: 'e' },
  Garage: { name: 'Garage', w: 150, d: 110, h: 5.5, levels: [0], doors: [['w', 2]], bay: ['s', 0, 6.5, 3.6], stairs: 'e' },
  'Corner block': { name: 'Corner block', w: 120, d: 120, h: 8.5, levels: [0, 4.25], doors: [['n', -2.1], ['w', 2]], stairs: 'e' },
};
// The stairs as world/town.js lays them: a 2.2 m flight per storey between 1.8 m landings, alternating between the
// column against the stair wall and the one beside it; flight i comes up through the slab at level i (the last
// through the roof). (Each hole as long as the flight can be at most.)
const stairsOf = (b, L) => {
  const inX = L.hx - L.wall, inZ = L.hz - L.wall, sx = b.stairs === 'w' ? -1 : 1, levels = b.levels ?? [0];
  return levels.map((_, k) => { const a = sx * inX - sx * (k % 2) * 2.2, o = a - sx * 2.2; return { i: k + 1, hole: [Math.min(a, o), -inZ + 1.8, Math.max(a, o), inZ - 1.8] }; });
};
const build = (L) => {
  const b = TOWN[L.name], W = b.w / 10, D = b.d / 10, top = b.h - 1.0;
  return assembleKit(L, { faces: faceHoles(b, W, D, L.wall, top), flights: stairsOf(b, L), top, h: b.h });
};
// Each storey: its layout and its floor's height.
const storeysOf = (L) => (L.storeys ?? [L]).map((S, i) => ({ S, i, F: (L.levels ?? [0])[i] + (i === 0 ? L.floor : 0) }));

test('chamfered box: closed, 44 triangles, every face facing out', () => {
  const g = chamferBox(0, 0, 0, 1, 0.5, 0.3, 0.04), p = g.attributes.position, n = g.attributes.normal;
  assert.equal(triCount(g), 44);
  for (let i = 0; i < p.count; i++) {
    const out = (p.getX(i) - 0.5) * n.getX(i) + (p.getY(i) - 0.25) * n.getY(i) + (p.getZ(i) - 0.15) * n.getZ(i);
    assert.ok(out > 0, `vertex ${i} faces in`);
  }
});

test('holed face: the solid rectangles cover it all but the holes', () => {
  const rects = holedRects(-4, 4, 0, 3, [[-1, 1, 0.5, 2], [2, 3, 0, 2.5]]);
  const area = rects.reduce((a, [u0, u1, y0, y1]) => a + (u1 - u0) * (y1 - y0), 0);
  assert.ok(Math.abs(area - (24 - 3 - 2.5)) < 1e-9);
});

for (const [name, L] of Object.entries(KIT_LAYOUTS)) {
  test(`${name}: keeps the play measurements`, () => assert.deepEqual(checkLayout(L), []));

  test(`${name}: within its budget, built in good time`, () => {
    const k = build(L), B = BUDGET.building, P = k.stats.per, fr = P.far ?? { tris: 0, calls: 0 };
    // near: the shell, details and inside (the fake rooms hidden); far: the shell and the fake rooms
    const near = { tris: k.stats.tris - fr.tris, calls: k.stats.calls - fr.calls }, far = { tris: P.shell.tris + fr.tris, calls: P.shell.calls + fr.calls };
    assert.ok(near.tris <= B.nearTris, `near: ${near.tris} triangles`);
    assert.ok(far.tris <= B.farTris, `far: ${far.tris} triangles`);
    assert.ok(near.calls <= B.nearCalls, `near: ${near.calls} draw calls`);
    assert.ok(far.calls <= B.farCalls, `far: ${far.calls} draw calls`);
    assert.ok(k.stats.ms < 4000, `built in ${k.stats.ms} ms`);
    console.log(`  ${name}: ${near.tris} triangles near (far ${far.tris}), ${near.calls} draw calls near (far ${far.calls}), ${k.panes.length} panes, ${k.stats.bakeVerts} vertices baked, ${Math.round(k.stats.ms)} ms`);
  });

  test(`${name}: each storey's loot spot clear of solid props`, () => {
    // (world/town.js puts one 1.2 m in from a corner on the side away from the stairs: the south one on the ground
    // floor, then north, south, ...)
    const sx = TOWN[L.name].stairs === 'w' ? -1 : 1;
    for (const { S, i } of storeysOf(L)) {
    const lx = -sx * (L.hx - L.wall - 1.2), lz = (i % 2 ? -1 : 1) * (L.hz - L.wall - 1.2);
    for (const p of (S.props ?? []).filter((q) => q.solid !== false)) {
      const [x0, z0, x1, z1] = propBox(p);
      assert.ok(!(x0 - 0.5 < lx && x1 + 0.5 > lx && z0 - 0.5 < lz && z1 + 0.5 > lz), `storey ${i}: ${p.kind} at ${p.at} on the loot spot`);
    }
    }
  });

  test(`${name}: collision inside the walls, doorways open, light baked`, () => {
    const k = build(L), inX = L.hx - L.wall + 1e-6, inZ = L.hz - L.wall + 1e-6;
    for (const [x0, , z0, x1, , z1] of k.collide) assert.ok(x0 >= -inX - 0.08 && x1 <= inX + 0.08 && z0 >= -inZ - 0.08 && z1 <= inZ + 0.08, `box ${[x0, z0, x1, z1]} outside`);
    // each partition doorway: no collision box across its middle
    for (const { S, F } of storeysOf(L)) for (const w of S.walls ?? []) for (const [u0, u1] of w.doors ?? []) {
      const um = (u0 + u1) / 2, alongZ = w.a[0] === w.b[0], c = alongZ ? w.a[0] : w.a[1];
      const x = alongZ ? c : um, z = alongZ ? um : c;
      assert.ok(!k.collide.some(([x0, y0, z0, x1, y1, z1]) => x > x0 && x < x1 && z > z0 && z < z1 && y0 < F + 1.4 && y1 > F + 0.4), `doorway at ${x},${z} blocked`);
    }
    // the inside has light and shade: corners darker than the middle of the room, nothing black
    const g = k.parts.inside.wood ?? Object.values(k.parts.inside)[0], kb = g.attributes.kbake;
    let lo = Infinity, hi = 0; for (let i = 0; i < kb.count; i++) { lo = Math.min(lo, kb.getY(i)); hi = Math.max(hi, kb.getY(i)); }
    assert.ok(lo > 0.05 && hi > lo + 0.2, `light ${lo.toFixed(2)}..${hi.toFixed(2)}`);
    // props that are cover collide at their height
    for (const { S, F } of storeysOf(L)) for (const p of (S.props ?? []).filter((q) => q.cover)) {
      const [x0, z0, x1, z1] = propBox(p);
      assert.ok([...k.collide, ...k.furn.map((f) => f.box)].some((b) => Math.abs(b[0] - x0) < 1e-6 && Math.abs(b[5] - z1) < 1e-6 && Math.abs(b[4] - (F + p.h)) < 1e-6), `${p.kind} at ${p.at} doesn't collide`); // (cover that breaks: its own box, world/town.js)
    }
  });
}

test('checkLayout catches a narrow doorway, a blocked door and low cover', () => {
  const L = structuredClone(KIT_LAYOUTS['BLDG 2']);
  L.walls[0].doors = [[-3.0, -2.0]];
  L.props.push({ kind: 'crates', at: [2, -6.2], size: [1, 0.8], h: 0.6, cover: 'low' });
  const e = checkLayout(L);
  assert.ok(e.some((m) => /doorway 1.00 m wide/.test(m)), e.join('\n'));
  assert.ok(e.some((m) => /door n: blocked/.test(m)), e.join('\n'));
  assert.ok(e.some((m) => /low cover 0.6/.test(m)), e.join('\n'));
});

test('a storey with no stairs hole cut where the stairs come up is caught: the corner block upstairs is open over its first flight', () => {
  const L = KIT_LAYOUTS['Corner block'], k = build(L), F = L.levels[1];
  // (no floor drawn over the hole the first flight comes up through)
  const g = k.parts.inside.wood, p = g.attributes.position, [x0, z0, x1, z1] = stairsOf(TOWN['Corner block'], L)[0].hole;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - F) < 1e-6) {
    const x = p.getX(i), z = p.getZ(i);
    assert.ok(!(x > x0 + 1e-3 && x < x1 - 1e-3 && z > z0 + 1e-3 && z < z1 - 1e-3), `floor at ${x},${z} over the stairs`);
  }
});

test('every window has a fake room behind it, facing out, and four panes of glass in its frame', () => {
  for (const [name, L] of Object.entries(KIT_LAYOUTS)) {
    const k = build(L), g = k.parts.far.room, p = g.attributes.position, n = g.attributes.normal, B = g.attributes.kroomB, C = g.attributes.kroomC, A = g.attributes.kroomA;
    const windows = p.count / 6;
    assert.ok(windows >= 4, `${name}: ${windows} windows`);
    assert.equal(k.panes.length, windows * 4, name);
    for (let t = 0; t < p.count; t += 3) {
      // the triangle faces the way its normal says (out of the building)
      const e1 = [p.getX(t + 1) - p.getX(t), p.getY(t + 1) - p.getY(t), p.getZ(t + 1) - p.getZ(t)], e2 = [p.getX(t + 2) - p.getX(t), p.getY(t + 2) - p.getY(t), p.getZ(t + 2) - p.getZ(t)];
      const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      assert.ok(c[0] * n.getX(t) + c[1] * n.getY(t) + c[2] * n.getZ(t) > 0, `${name}: a fake room faces in`);
    }
    for (let i = 0; i < p.count; i++) {
      // the room round the window: its walls either side of it, its floor below, ceiling above, some depth
      assert.ok(A.getZ(i) < 0 && A.getW(i) > C.getZ(i), `${name}: the room is narrower than its window`);
      assert.ok(B.getX(i) < 0 && B.getY(i) > C.getW(i), `${name}: the floor or ceiling cuts the window`);
      assert.ok(B.getZ(i) >= 2.2 && B.getZ(i) <= 7, `${name}: room ${B.getZ(i)} m deep`);
    }
    for (const q of k.panes) assert.ok(q.w > 0.2 && q.w < 1 && q.h > 0.2 && q.h < 1.2, `${name}: a pane ${q.w} x ${q.h}`);
  }
});

test('light probes: a grid each storey, dimmer than outside on the whole, varying with the windows and lamps', () => {
  for (const [name, L] of Object.entries(KIT_LAYOUTS)) {
    const { probes: P } = build(L);
    assert.equal(P.floors.length, (L.levels ?? [0]).length, name);
    assert.equal(P.data.length, P.floors.length * P.nx * P.nz * 18);
    let lo = Infinity, hi = 0;
    for (const v of P.data) { assert.ok(v > 0 && v <= 1.2, `${name}: probe ${v}`); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    assert.ok(hi - lo > 0.2, `${name}: probes all alike (${lo}..${hi})`);
    // on the whole dimmer than standing outside (1), and nowhere pitch black
    const mean = P.data.reduce((a, v) => a + v, 0) / P.data.length;
    assert.ok(mean < 0.9 && mean > 0.3, `${name}: probes average ${mean}`);
  }
});
