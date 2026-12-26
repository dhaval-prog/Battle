import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// (no canvas in node: the textures drawn on one become blank)
const noop = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), apply: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => noop }) };

const { streetLayout, STREET } = await import('../src/world/street/layout.js');
const { buildContainerYard, CONTAINER_KIT } = await import('../src/world/street/containers.js');
const { Builder, hideRange, showRange } = await import('../src/world/street/build.js');
const { StreetBreak } = await import('../src/world/street/break.js');
const { STACKED } = await import('../src/world/town.js');

const solids = { add() {} };

test('street layout: kerbs on the pad, outside the buildings, wide enough roads', () => {
  const L = streetLayout({});
  assert.ok(L.runs.length >= 12, `kerb runs: ${L.runs.length}`);
  for (const r of L.runs) {
    assert.ok(r.P >= STREET.minP - 1e-6 && r.P <= STREET.P + 1e-6, `pavement width ${r.P}`);
    for (const [x, z] of [[r.ax, r.az], [r.bx, r.bz]]) assert.ok(!L.inBuilding(x, z, 0), `kerb end ${x},${z} inside a building`);
    assert.ok([STREET.pad, STREET.pad + STREET.raise].some((y) => Math.abs(r.top - y) < 1e-6));
  }
  // both kerb heights are used (raised pavements, and flush ones where the watercolour dressing stands)
  assert.ok(L.runs.some((r) => r.top > STREET.pad) && L.runs.some((r) => r.top <= STREET.pad));
  for (const R of L.roads) assert.ok(R.w >= STREET.carriage - 0.1 && R.u1 - R.u0 >= 4);
  assert.ok(L.roads.length >= 3, `roads: ${L.roads.length}`);
});

test('street layout: the ground is the pad or a raised pavement, never in between', () => {
  const L = streetLayout({});
  for (let x = -33; x < 45; x += 1.3) for (let z = -26; z < 27; z += 1.3) {
    const y = L.groundY(x, z);
    assert.ok(Math.abs(y - STREET.pad) < 1e-6 || Math.abs(y - STREET.pad - STREET.raise) < 1e-6, `${x},${z}: ${y}`);
  }
});

test('containers: one yard, doors and collision per unit, probes inside the open ones', () => {
  const specs = [
    { x: 0, z: 0, yaw: 0, w: 2.5, l: 6.1, color: 0x345c96 }, // a closed 20-foot one
    { x: 6, z: 0, yaw: 0.4, w: 2.5, l: 12.2, color: 0xb04030 }, // a 40-foot spot: two end to end
    { x: -6, z: 0, yaw: 0, w: 2.5, l: 6.1, color: 0x427c48, open: true },
    { x: 0, z: 0, y: CONTAINER_KIT.h, yaw: 0.07, w: 2.5, l: 6.1, color: 0x8a8f92 }, // stacked
  ];
  const y = buildContainerYard(new THREE.Scene(), solids, specs);
  assert.equal(y.units.length, 5);
  assert.equal(y.doors.length, 4 * 2, 'two leaves on each closed unit');
  assert.equal(y.probes.length, 1);
  assert.equal(y.boxes.length, specs.length);
  // closed: one box each; open: walls, roof, floor and its cargo
  assert.ok(y.coll.children.length >= 4 + 5);
  assert.ok(y.coll.children.every((c) => c.userData.metal));
  // a few draw calls for the lot
  assert.ok(y.group.children.filter((c) => c.isMesh).length <= 5);
  // its paint wears at the bottom, not all over (the sides split up their height)
  const K = y.body.geometry.attributes.kwear;
  let worn = 0; for (let i = 0; i < K.count; i++) if (K.getX(i) > 0.6) worn++;
  assert.ok(worn / K.count < 0.35, `worn ${(worn / K.count).toFixed(2)}`);
  // the stacked one stands on the one below
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(y.units[4].m).y - CONTAINER_KIT.h) < 1e-6);
  // the probes inside are darker than outside and never black
  const d = y.probes[0].P.data; for (const v of d) assert.ok(v > 0.15 && v <= 1.2);
  assert.ok(STACKED.n >= 1);
});

test('street break: a door comes off and comes back; hidden ranges put back exactly', () => {
  const y = buildContainerYard(new THREE.Scene(), solids, [{ x: 0, z: 0, yaw: 0, w: 2.5, l: 6.1, color: 0x345c96 }]);
  const scene = new THREE.Scene(), br = new StreetBreak({ scene, props: null, yard: y, layout: null });
  const before = y.body.geometry.attributes.position.array.slice();
  // shoot the door end square on, from in front
  const d = y.doors[1], c = new THREE.Vector3(d.mirror ? -d.wl / 2 : d.wl / 2, d.hl / 2, 0).applyMatrix4(d.m);
  for (let i = 0; i < 5; i++) assert.ok(br.shot(c.clone().add(new THREE.Vector3(0, 0, 4)), new THREE.Vector3(0, 0, -1), 10));
  assert.ok(br.items.some((it) => it.kind === 'door' && it.gone));
  assert.equal(br.falling.length, 1);
  for (let i = 0; i < 300; i++) br.update(1 / 60);
  assert.ok(br.falling[0].rest);
  br.reset();
  assert.deepEqual(Array.from(y.body.geometry.attributes.position.array), Array.from(before));
  assert.equal(scene.children.length, 0);
  // a blast near takes both leaves at once
  br.blast(new THREE.Vector3(0, 1.2, 4), 5);
  assert.equal(br.items.filter((it) => it.gone).length, 2);
});

test('builder: hide and show a range', () => {
  const B = new Builder(); B.box(0, 0, 0, 1, 1, 1); const m = B.mark(); B.box(2, 0, 0, 3, 1, 1);
  const g = B.geometry(), r = B.range(m), keep = hideRange(g, r);
  const P = g.attributes.position;
  for (let i = r[0]; i < r[1]; i++) assert.equal(P.getX(i), P.getX(r[0]));
  showRange(g, r, keep);
  assert.equal(P.getX(r[1] - 1) >= 2, true);
});
