import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stateAt, bracket, newRoomCode } from '../src/net/online.js';

const snap = (ts, rows) => ({ ts, byId: new Map(rows.map((r) => [r[0], r])) });
const row = (id, x, z, f = 0, c = 'run_forward', alive = 1) => [id, x, 0, z, f, 0, c, null, 0, 0, 'tommy', 100, alive];

test('online: others are eased between the snapshots either side', () => {
  const snaps = [snap(1000, [row(7, 0, 0)]), snap(1050, [row(7, 0.3, 0, 0.2)]), snap(1100, [row(7, 0.6, 0, 0.4, 'idle')])];
  const s = stateAt(snaps, 7, 1075);
  assert.ok(Math.abs(s.x - 0.45) < 1e-9 && Math.abs(s.f - 0.3) < 1e-9);
  assert.equal(s.c, 'idle'); // (the nearer snapshot's clip)
  assert.equal(stateAt(snaps, 7, 900).x, 0); // before the first: the first
  assert.equal(stateAt(snaps, 7, 2000).x, 0.6); // after the last: the last (no guessing ahead)
  assert.equal(stateAt(snaps, 8, 1075), null);
  assert.equal(bracket([], 5), null);
});

test('online: turning eases the short way round; a respawn jumps, not glides', () => {
  const snaps = [snap(0, [row(1, 0, 0, 3.0)]), snap(50, [row(1, 40, 0, -3.0)])];
  const s = stateAt(snaps, 1, 20);
  assert.ok(Math.abs(s.f) > 3.0, `through ±π, not through 0: ${s.f}`);
  assert.equal(s.x, 0); // (40 m in a snapshot: a respawn; it stays put until halfway, then jumps)
  assert.equal(stateAt(snaps, 1, 30).x, 40);
});

test('online: room codes are 5 clear characters', () => {
  for (let i = 0; i < 50; i++) assert.match(newRoomCode(), /^[A-HJ-NP-Z2-9]{5}$/);
});
