import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MapCollision } from '../src/map.js';
import { scene } from './scene.mjs';

test('map: shots stop at walls and the ground, and pass grilles and glass', () => {
  const M = scene();
  const r = M.shotRange([0, 1.4, 0], [0, 0, -1]);
  assert.ok(Math.abs(r.t - 10) < 1e-3, `t ${r.t}`);
  assert.equal(r.graze, false);
  const down = M.shotRange([30, 1.5, 0], [0, -0.6, -0.8]); // (away from everything: the field)
  assert.ok(Math.abs(down.t - 2.5) < 1e-3);
  assert.equal(M.shotRange([30, 1.5, 0], [0, 0, -1]).t, Infinity);
  // Skimming a wall along its face counts as a graze.
  const s = Math.sin(0.02), c = Math.cos(0.02);
  assert.equal(M.shotRange([-6, 1.4, -9.9], [c, 0, -s]).graze, true);
});

test('map: a body is stopped by walls and grilles, not by glass or floors; a gun only by solid walls', () => {
  const M = scene();
  assert.equal(M.clear([0, 1, -6.8], [0, 1, -7.2], 'body'), true); // glass (may be broken)
  assert.equal(M.clear([0, 1, -4.8], [0, 1, -5.2], 'body'), false); // grille
  assert.equal(M.clear([0, 1, -9.8], [0, 1, -10.2], 'body'), false); // wall
  assert.equal(M.clear([12, 2.8, 0], [12, 3.2, 0], 'body'), true); // up through the platform's floor
  assert.equal(M.clear([0, 1, -4.8], [0, 1, -5.2], 'wall'), true);
  assert.equal(M.clear([0, 1, -9.8], [0, 1, -10.2], 'wall'), false);
});

test('map: the floor under a point, and the climb paths', () => {
  const M = scene();
  assert.equal(M.ground(12, 0, 3), 3);
  assert.equal(M.ground(12, 0, 2.6), 3); // (a step below it: stepped up onto)
  assert.equal(M.ground(12, 0, 1), 0); // under it
  assert.equal(M.ground(30, 0, 5), 0);
  assert.equal(M.nearPath([20, 3, 0.4]), true);
  assert.equal(M.nearPath([25, 3, 0]), false);
});

test('map: the real map file loads and matches its fingerprint; the room\'s furniture and walls stop shots', () => {
  const bytes = readFileSync(new URL('../map/collision.bin', import.meta.url));
  const info = JSON.parse(readFileSync(new URL('../map/collision.json', import.meta.url), 'utf8'));
  const t0 = performance.now();
  const M = new MapCollision(bytes);
  const ms = performance.now() - t0;
  assert.equal(M.hash, info.hash);
  assert.equal(M.triangles, info.triangles);
  assert.equal(M.paths.length, info.paths);
  assert.ok(ms < 2000, `loaded in ${ms} ms`);
  // (The map is the room, about 13x (8x, then 1/0.6 more: the characters 40% smaller in it): from its middle a level shot ahead stops at the sofa along the back wall,
  // one to the right at the TV unit, one behind at the front wall; a shot down stops at the tile floor, about
  // 0.16 m up; the ceiling is only seen, so a shot straight up flies free.)
  const near = (v, want, tol = 0.5) => assert.ok(Math.abs(v - want) < tol, `${v} vs ${want}`);
  near(M.shotRange([0, 1.4, 0], [0, 0, -1]).t, 15.3); // (the seat made deeper: DEEP in tools/pack-room.mjs)
  near(M.shotRange([0, 1.4, 0], [1, 0, 0]).t, 26);
  near(M.shotRange([0, 1.4, 0], [0, 0, 1]).t, 31.8);
  near(M.shotRange([0, 1.5, 0], [0, -0.6, -0.8]).t, 2.23, 0.05);
  near(M.ground(3, 0, 1), 0.16, 0.05);
  assert.equal(M.shotRange([0, 1.4, 0], [0, 1, 0]).t, Infinity);
  assert.equal(M.clear([0, 1, 0], [0, 1, -1], 'body'), true);
  // The ascender cables are climb paths to the server: half way up the one at the back sofa (foot near -12, -14.3),
  // and on the TV unit's top where it lets you off, a climber is near one; in the middle of the room, not.
  assert.equal(M.nearPath([-12, 3.3, -14.3]), true);
  assert.equal(M.nearPath([28.5, 6.7, -15.5]), true);
  assert.equal(M.nearPath([0, 2, 0]), false);
});

test('map + room: a shot through a wall and a walk through it are refused', async () => {
  const { Room } = await import('../src/room.js');
  const { GUN } = await import('../../src/net/protocol.js');
  const M = scene(); // (the wall across z = -10)
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map: M });
  const a = r.join().player, b = r.join().player;
  const set = (p, x, z) => Object.assign(p, { pos: [x, 0, z], placed: true, history: [{ t, pos: [x, 0, z], k: 0 }], groundY: 0, lastGround: [x, 0, z], air: 0, last: t });
  set(a, 0, -8); // 2 m from the wall
  set(b, 0, -13); // 3 m past it
  const muzzle = [0, 1.4, -8.6];
  const toward = (q) => { const v = [q[0] - muzzle[0], 1.2 - muzzle[1], q[2] - muzzle[2]], l = Math.hypot(...v); return v.map((c) => c / l); };
  assert.ok(M.shotRange(muzzle, toward(b.pos)).t < 3);
  r.receive(a.id, { t: 'shot', from: muzzle, dir: toward(b.pos), g: 'tommy', wall: 300, hit: b.id, head: false });
  assert.equal(b.hp, 100);
  t += 300;
  set(b, 0, -9.5); // on this side of the wall
  r.receive(a.id, { t: 'shot', from: muzzle, dir: toward(b.pos), g: 'tommy', hit: b.id, head: false });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  // Walking through the wall.
  set(a, 0, -9.6);
  t += 50;
  const out = r.receive(a.id, { t: 'st', p: [0, 0, -10.4], f: 0, pi: 0, c: 'run_forward', u: null, k: 0, a: 0, g: 'tommy', rtt: 50 });
  assert.equal(out.reply[0]?.t, 'fix');
});

test('map + room: a grenade blows a hole in the furniture you can go into; the next match it is whole again', async () => {
  const { Room } = await import('../src/room.js');
  const M = new MapCollision(readFileSync(new URL('../map/collision.bin', import.meta.url)));
  assert.ok(M.solids.furn.some(Boolean)); // (the file says which faces are furniture)
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map: M });
  const a = r.join().player;
  r.join();
  Object.assign(a, { pos: [-10, 0, -11], placed: true });
  // Level at knee height towards the back sofa, its front about 15.3 m back.
  const depth = () => M.shotRange([-10, 0.9, -12], [0, 0, -1]).t;
  const before = depth();
  assert.ok(Math.abs(before - 3.33) < 0.1, `${before}`);
  const out = r.receive(a.id, { t: 'boom', at: [-10, 0.6, -14.3] });
  assert.ok(out.all.some((m) => m.t === 'boom'));
  assert.ok(depth() > before + 1.5, `${depth()} after the blast`); // (into the hollow, to its back wall)
  // A player who comes now is told where it went off (their game cuts the same hole).
  assert.deepEqual(r.join().welcome.holes, [[-10, 0.6, -14.3]]);
  // A new match: the furniture whole again.
  r._start(a, { all: [], reply: [] });
  assert.ok(Math.abs(depth() - before) < 1e-6);
  assert.deepEqual(r.holes, []);
});

test('map: further off a grenade only dents the furniture; a board it goes right through, big enough to get through', async () => {
  const { findHole, BLAST } = await import('../../src/world/blastHole.js');
  const M = new MapCollision(readFileSync(new URL('../map/collision.bin', import.meta.url)));
  const dent = findHole(M.solids, [-5, 1.2, -12.03]); // (3.3 m from the back sofa)
  assert.equal(dent.kind, 'dent');
  assert.ok(dent.c.distanceTo(dent.p) < dent.r); // (its middle out in front: a shallow scoop)
  const board = findHole(M.solids, [24.96, 1.5, -14]); // (1 m from the TV unit's cabinet door)
  assert.equal(board.kind, 'through');
  assert.ok(board.r >= BLAST.thin[0]);
  const sofa = findHole(M.solids, [-10, 0.6, -14.3]);
  assert.equal(sofa.kind, 'hole');
  // The same lumps for the same blast, never inside the hole's radius; the floor smooth.
  const again = findHole(M.solids, [-10, 0.6, -14.3]);
  for (const [u, v, w] of [[1, 0, 0], [0, 0, 1], [0.3, -0.2, 0.9], [0, 0, -1]]) {
    assert.equal(sofa.bump(u, v, w), again.bump(u, v, w));
    assert.ok(sofa.bump(u, v, w) >= 1 && sofa.bump(u, v, w) <= sofa.bump.max);
  }
  assert.equal(sofa.bump(0.2, 0.1, -0.9), 1);
});
