import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Solids } from '../src/world/solids.js';

// A wall 4 m wide, 3 m tall, in the plane x = 0 (two triangles), and a floor under it.
function room() {
  const s = new Solids();
  const pos = new Float32Array([
    0, 0, -2, 0, 3, -2, 0, 0, 2, 0, 3, -2, 0, 3, 2, 0, 0, 2, // the wall
    -5, 0, -5, 5, 0, -5, -5, 0, 5, 5, 0, -5, 5, 0, 5, -5, 0, 5, // the floor
  ]);
  s.addTriangles(pos, new Uint8Array(4));
  return s;
}

test('a body is pushed out of a wall, full and far (coarse) alike; a waist-high wall is still met', () => {
  for (const coarse of [false, true]) {
    const s = room(), p = { x: 0.1, y: 0, z: 0 };
    assert.equal(s.pushWalls(p, false, coarse), true);
    assert.ok(p.x >= 0.26 - 1e-6, `pushed clear (coarse ${coarse}): ${p.x}`);
    assert.ok(Math.abs(p.z) < 1e-6);
    const q = { x: -0.1, y: 0, z: 0.5 }; // (from the other side: out that way)
    s.pushWalls(q, true, coarse);
    assert.ok(q.x <= -0.26 + 1e-6);
    const far = { x: 1, y: 0, z: 0 }; // (clear of it: not moved)
    assert.equal(s.pushWalls(far, false, coarse), false);
    assert.equal(far.x, 1);
  }
  const low = new Solids(); // a barrier 1 m high
  low.addTriangles(new Float32Array([0, 0, -2, 0, 1, -2, 0, 0, 2, 0, 1, -2, 0, 1, 2, 0, 0, 2]), new Uint8Array(2));
  const b = { x: 0.1, y: 0, z: 0 };
  assert.equal(low.pushWalls(b, false, true), true);
  assert.ok(b.x >= 0.2);
});
