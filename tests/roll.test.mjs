import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollAlong, rollShape, rollContacts } from '../src/player/roll.js';

const KINDS = ['stand', 'crouch', 'prone'], DIRS = ['f', 'b', 'l', 'r'];

test('roll: every roll goes from start to end, never backwards', () => {
  for (const kind of KINDS) for (const dir of DIRS) for (const clip of [false, true]) {
    assert.ok(Math.abs(rollAlong(kind, dir, 0, clip)) < 1e-6, `${kind} ${dir} starts at 0`);
    assert.ok(Math.abs(rollAlong(kind, dir, 1, clip) - 1) < 1e-6, `${kind} ${dir} ends at 1`);
    let last = -1e-9;
    for (let u = 0; u <= 1; u += 0.01) { const a = rollAlong(kind, dir, u, clip); assert.ok(a >= last - 1e-9, `${kind} ${dir} at ${u}`); last = a; }
  }
});

test('roll: the body ends upright and untwisted, each way its own', () => {
  for (const kind of KINDS) for (const dir of DIRS) {
    const s = rollShape(kind, dir, 1);
    assert.ok(Math.abs(Math.sin(s.angle / 2)) < 1e-3, `${kind} ${dir} a whole turn (or none)`);
    assert.ok(Math.abs(s.yaw) < 1e-3 && s.tuck < 1e-3 && s.plant < 1e-3 && s.kneel < 1e-3 && s.log < 1e-3, `${kind} ${dir} let go`);
  }
  // Sideways the body turns that way first (a shoulder roll that way), not the same roll turned round.
  assert.ok(rollShape('stand', 'l', 0.4).yaw > 0.5 && rollShape('stand', 'r', 0.4).yaw < -0.5);
  // The forward ones with the clip are left to it.
  assert.equal(rollShape('stand', 'f', 0.5, true).clip, true);
});

test('roll: contacts come in order, within the roll', () => {
  for (const kind of KINDS) for (const dir of DIRS) for (const clip of [false, true]) {
    const h = rollContacts(kind, dir, clip);
    assert.ok(h.length >= 2);
    for (let i = 0; i < h.length; i++) { assert.ok(h[i][0] > 0 && h[i][0] < 1 && h[i][1] > 0 && h[i][1] <= 1); if (i) assert.ok(h[i][0] > h[i - 1][0]); }
  }
});
