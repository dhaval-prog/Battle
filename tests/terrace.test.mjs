// The roof terraces (world/structures/terrace.js) and their parapets' sections that break (world/town.js,
// world/townBreak.js): every kit building's terrace has a stair hut that leaves the top of its stairs open, solid
// cover, nothing solid on the way out of the hut, and its parapet cut into sections that break; the rules for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FOREST_RULES, forestBlast } from '../src/world/forestRules.js';
import { terraceHut, TERRACE_KIT } from '../src/world/structures/terrace.js';

// (canvas textures: a stand-in, enough for the town to build in node)
globalThis.document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: (t, k) => (k === 'canvas' ? {} : typeof k === 'string' ? () => ({ addColorStop() {} }) : undefined), set: () => true }), width: 0, height: 0 }) };
const { buildTown } = await import('../src/world/town.js');
const town = buildTown({ scene: new THREE.Scene(), solids: { add() {} } });

test('terrace: every kit building has parapet sections, a hut, units and a screen (the wing keeps its own layout)', () => {
  const names = [...new Set(town.roofs.parapets.map((p) => p.name))];
  assert.ok(names.length >= 7, names.join());
  for (const n of names) {
    const secs = town.roofs.parapets.filter((p) => p.name === n);
    assert.ok(secs.length >= 6, `${n}: ${secs.length} sections`);
    for (const p of secs) { const [x0, , z0, x1, , z1] = p.sec.box; assert.ok(Math.max(x1 - x0, z1 - z0) < 4.5, `${n}: a section ${Math.max(x1 - x0, z1 - z0)} m long`); assert.ok(p.sec.solid?.isMesh); }
  }
  assert.ok(town.roofs.units.filter((u) => u.sub === 'ac').length >= 10);
  assert.ok(town.roofs.units.some((u) => u.sub === 'tank'));
  assert.ok(town.roofs.screens.length >= 5);
  for (const g of town.root.children.filter((c) => c.name.startsWith('town_terrace_'))) {
    g.traverse((m) => { if (m.isMesh) { const a = m.geometry.attributes.position.array; assert.ok(a.every(Number.isFinite), m.name + ' has NaN'); } });
  }
});

test('terrace: the stair hut leaves the top of the stairs open, and nothing solid stands on the way out of it', () => {
  const f = { hole: [-6, -4, -3.8, 3], arrive: 1 }, hut = terraceHut(f, { hx: 8, hz: 7, T: 0.3, sx: -1, top: 4.5, h: 5.5 });
  const E = hut.exit;
  assert.equal(E.dir, 1);
  // no wall across the way out below the lintel
  for (const w of hut.walls) {
    const across = w[0] < E.x1 - 0.1 && w[3] > E.x0 + 0.1 && w[2] <= E.z && w[5] >= 3;
    if (across) assert.ok(w[1] >= 4.5 + TERRACE_KIT.hut.h - TERRACE_KIT.hut.lintel - 1e-6, 'a wall across the way out');
  }
  assert.ok(hut.roof[1] - 4.5 >= 2.4, 'headroom under the hut roof');
  // in the town: each terrace has its hut and cover solid (one merged hidden mesh besides the units' own)
  for (const g of town.root.children.filter((c) => c.name.startsWith('town_terrace_'))) assert.ok(g.children.some((m) => m.name === g.name + '_solid'), g.name + ': nothing solid');
});

test('terrace: a grenade close to a parapet section knocks it off; bullets only chip it', () => {
  const R = FOREST_RULES, it = { kind: 'parapet', pos: { x: 0, y: 4.5, z: 0 }, foot: [1.6, 0.15, 0], h: 1.1, r: 1.6 };
  assert.ok(forestBlast(it, { x: 0, y: 5, z: -0.8 }) >= R.town.parapet, 'a grenade at its foot breaks it');
  assert.ok(forestBlast(it, { x: 0, y: 5, z: -3 }) < R.town.parapet, 'one 3 m off does not');
  assert.ok(R.town.parapet / (R.shot.parapet * 30) > 40, 'many bullets to shoot one down');
  assert.ok(R.town.unit > 0 && R.shot.unit > R.shot.parapet);
});
