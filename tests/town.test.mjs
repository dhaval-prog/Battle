import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, COURTYARD, TANK, CONTAINERS, DECK, LAMPS, at, keepOut, inKeepOut, onPad } from '../src/world/town.js';
import { CONTAINER } from '../src/world/container.js';
import { COVER_PROPS } from '../src/world/coverProps.js';
import { SPAWNS, ROOM_GROW } from '../src/net/protocol.js';

const K = (1.75 / 0.22) * ROOM_GROW; // main.js ROOM.scale
const rect = (cx, cz, w, d, yaw = 0) => { // corners of a w (x) by d (z) box turned yaw about its middle
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + (a * w) / 2 * c + (b * d) / 2 * s, cz - (a * w) / 2 * s + (b * d) / 2 * c]);
};
const segDist = ([px, pz], [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
const inside = ([x, z], P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
// The gap between two convex polygons (0 if they overlap).
const gap = (A, B) => {
  if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) return 0;
  let d = Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, segDist(p, Q[i], Q[(i + 1) % Q.length]));
  return d;
};
const mmRect = (x, z, w, d) => { const [cx, cz] = at(x, z); return rect(cx, cz, w / 10, d / 10); };
const solidsOfTown = () => [
  ...BUILDINGS.map((b) => ({ name: b.name, poly: mmRect(b.x, b.z, b.w, b.d) })),
  { name: 'courtyard', poly: mmRect(COURTYARD.x, COURTYARD.z, COURTYARD.w, COURTYARD.d) },
  { name: 'tank', poly: mmRect(TANK.x, TANK.z, TANK.r * 20, TANK.r * 20) },
  ...[DECK.rect, ...DECK.flights.map((f) => f.rect)].map((r, i) => { const [a, b] = at(r[0], r[1]), [c, d] = at(r[2], r[3]); return { name: 'deck ' + i, poly: [[a, b], [c, b], [c, d], [a, d]] }; }),
];
const containers = () => CONTAINERS.map(([x, z, len, rot]) => { const [cx, cz] = at(x, z); return { name: `container ${x},${z}`, poly: rect(cx, cz, CONTAINER.w, len > 100 ? CONTAINER.l * 2 : CONTAINER.l, Math.PI / 2 - (rot * Math.PI) / 180) }; });

test('town: the buildings, courtyard and tank stand at least 2 m apart', () => {
  const s = solidsOfTown().filter((o) => !/^deck/.test(o.name));
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) assert.ok(gap(s[i].poly, s[j].poly) >= 1.99, `${s[i].name} - ${s[j].name}: ${gap(s[i].poly, s[j].poly).toFixed(2)} m`);
});

test('town: the containers are clear of the buildings, the deck and its stairs, and of each other', () => {
  const s = solidsOfTown(), c = containers();
  for (const a of c) for (const b of s) assert.ok(gap(a.poly, b.poly) >= 0.5, `${a.name} - ${b.name}: ${gap(a.poly, b.poly).toFixed(2)} m`);
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) assert.ok(gap(c[i].poly, c[j].poly) >= 0.5, `${c[i].name} - ${c[j].name}`);
});

test('town: it fits between the sofas and the TV unit, and on the pad', () => {
  for (const { name, poly } of solidsOfTown()) for (const [x, z] of poly) {
    assert.ok(x > -34.1 && x < 46.8, `${name} x ${x.toFixed(1)}`); // (the left sofa's front, the TV unit's)
    assert.ok(z > -28.4 && z < 78, `${name} z ${z.toFixed(1)}`); // (the back sofa's front; the room's front wall)
  }
  for (const b of BUILDINGS) assert.ok(onPad(...at(b.x, b.z)), b.name);
  for (const [x, z] of LAMPS) assert.ok(onPad(...at(x, z)) || at(x, z)[1] > 27, 'lamp');
});

test('town: the forest keeps 2 m off every wall', () => {
  const k = keepOut(2);
  for (const b of BUILDINGS) {
    const [cx, cz] = at(b.x, b.z), hx = b.w / 20, hz = b.d / 20;
    for (const [x, z] of [[cx - hx - 1.9, cz], [cx + hx + 1.9, cz], [cx, cz - hz - 1.9], [cx, cz + hz + 1.9]]) assert.ok(inKeepOut(x, z, k), `${b.name} ${x.toFixed(1)},${z.toFixed(1)}`);
  }
  assert.ok(!inKeepOut(-40, 60, k)); // (out in the forest)
});

test('town: the online spawns and the low cover are clear of it', () => {
  const s = [...solidsOfTown(), ...containers()];
  for (const [x, z] of SPAWNS) for (const o of s) assert.ok(!inside([x, z], o.poly) && gap([[x - 0.5, z - 0.5], [x + 0.5, z - 0.5], [x + 0.5, z + 0.5], [x - 0.5, z + 0.5]], o.poly) > 0.3, `spawn ${x},${z} in ${o.name}`);
  for (const [kind, rx, rz] of COVER_PROPS) {
    const x = rx * K, z = rz * K, r = kind === 'bags' ? 1.9 : 1.6;
    for (const o of s) assert.ok(gap(rect(x, z, r * 2, r * 2), o.poly) > 0.2, `${kind} at ${x.toFixed(1)},${z.toFixed(1)} by ${o.name}`);
  }
});
