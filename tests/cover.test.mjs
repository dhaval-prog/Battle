import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Solids } from '../src/world/solids.js';
import { findCover, snapTo, coverSides, tangentOf, shields, seekCover, COVER } from '../src/player/cover.js';

// A floor, a low wall (1 m) 2 m ahead along +Z, a high wall (2.4 m) 10 m off along +X, and a kerb (0.4 m).
function map() {
  const g = new THREE.Group();
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); g.add(m); };
  box(60, 0.2, 60, 0, -0.1, 0); // floor, its top at 0
  box(4, 1, 0.4, 0, 0.5, 2); // low wall, its face at z 1.8, from x -2 to 2
  box(0.4, 2.4, 4, 10, 1.2, 0); // high wall, its face at x 9.8
  box(3, 0.4, 0.4, -10, 0.2, 2); // kerb
  const s = new Solids(); s.add(g);
  return s;
}
const S = map();
const at = (x, z) => new THREE.Vector3(x, 0, z);

test('cover: a low wall ahead: crouch behind it, against its face', () => {
  const c = findCover(S, at(0, 0.4), 0, 1);
  assert.ok(c);
  assert.equal(c.high, false);
  assert.ok(c.top >= 0.9 && c.top <= 1.05, `top ${c.top}`);
  assert.ok(Math.abs(c.spot.z - (1.8 - COVER.gap)) < 0.02, `spot ${c.spot.z}`);
  assert.ok(Math.abs(c.n.z + 1) < 0.01 && Math.abs(c.n.x) < 0.01, `n ${c.n.x} ${c.n.z}`);
});

test('cover: a high wall hides a standing body', () => {
  const c = findCover(S, at(8.8, 0), 1, 0);
  assert.ok(c);
  assert.equal(c.high, true);
  assert.ok(Math.abs(c.spot.x - (9.8 - COVER.gap)) < 0.02);
});

test('cover: not out of reach, not a kerb, found a little to the side', () => {
  assert.ok(findCover(S, at(0, -3), 0, 1)); // 4.8 m off: in reach standing still
  assert.equal(findCover(S, at(0, -5), 0, 1), null); // 6.8 m off: out of reach standing still
  assert.ok(findCover(S, at(0, -6), 0, 1, COVER.reachMove)); // running at it: in reach
  assert.equal(findCover(S, at(0, -9), 0, 1, COVER.reachMove), null); // 10.8 m off: too far even running
  assert.equal(findCover(S, at(-10, 0.8), 0, 1), null); // the kerb is too low
  assert.ok(findCover(S, at(0, 0.6), 0.45, 1)); // looking a little to the side of it: still found
});

test('cover: along the wall, and its ends', () => {
  const c = findCover(S, at(1.5, 0.4), 0, 1);
  const s = snapTo(S, c.spot, c.n);
  assert.ok(s && Math.abs(s.spot.z - c.spot.z) < 0.02);
  assert.equal(snapTo(S, at(2.4, c.spot.z), c.n), null); // past its end: no wall
  // Facing the wall (+Z), its right is -X: the wall goes on a long way to the right, half a metre to the left.
  const t = tangentOf(c.n);
  assert.ok(t.x < -0.99, `right ${t.x}`);
  const sides = coverSides(S, c.spot, c.n);
  assert.equal(sides.right, COVER.sideMax);
  assert.ok(Math.abs(sides.left - 0.5) <= 0.11, `left ${sides.left}`);
});

test('cover: a shelf in a wall is high cover, not a low wall', () => {
  const g = new THREE.Group();
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); g.add(m); };
  box(60, 0.2, 60, 0, -0.1, 0);
  box(4, 1, 0.4, 0, 0.5, 2); // the wall below the shelf
  box(4, 3, 0.4, 0, 1.5, 2.5); // the wall behind, going on up past it, half a metre further in
  const s = new Solids(); s.add(g);
  const c = findCover(s, new THREE.Vector3(0, 0, 0.4), 0, 1);
  assert.ok(c && c.high, `high ${c?.high} top ${c?.top}`);
});

test('cover: a low wall with something a metre behind it is still a low wall', () => {
  const g = new THREE.Group();
  const box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); g.add(m); };
  box(60, 0.2, 60, 0, -0.1, 0);
  box(4, 1, 0.4, 0, 0.5, 2);
  box(1, 3, 1, 0, 1.5, 3.7); // a pillar 1.3 m behind it
  const s = new Solids(); s.add(g);
  const c = findCover(s, new THREE.Vector3(0, 0, 0.4), 0, 1);
  assert.ok(c && !c.high, `high ${c?.high} top ${c?.top}`);
});

test('cover: shot at, the wall between the body and the shooter', () => {
  const lowN = { x: 0, z: -1 };
  assert.equal(shields(at(0, 1.5), lowN, at(0, 20)), true); // the shooter across the low wall
  assert.equal(shields(at(0, 1.5), lowN, at(0, -20)), false); // the shooter on the same side
  assert.equal(shields(at(0, 1.5), lowN, at(20, 1.5)), false); // off along the wall: no shelter
  // Seeking: across the low wall from a shooter to the north, it's found; from one to the south, nothing near shields.
  const c = seekCover(S, at(0.5, -1), at(0, 20));
  assert.ok(c && !c.high && c.safe, 'the low wall');
  assert.ok(Math.abs(c.spot.z - (1.8 - COVER.gap)) < 0.05);
  assert.equal(seekCover(S, at(0.5, -1), at(0, -20)), null);
  // A shooter far to the east: the high wall between, a few metres toward them, is taken; one only 6 m off isn't run at.
  const h = seekCover(S, at(6, 0), at(40, 0));
  assert.ok(h && h.high, 'the high wall');
  assert.equal(seekCover(S, at(6, 0), at(14, 0)), null);
  // findCover with the threat: the safe one wins over a nearer one that isn't.
  assert.equal(findCover(S, at(0, 0.4), 0, 1, COVER.reach, at(0, 20)).safe, true);
  assert.equal(findCover(S, at(0, 0.4), 0, 1, COVER.reach, at(0, -20)).safe, false);
});
