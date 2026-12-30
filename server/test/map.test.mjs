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
  // (The map is the room, about 24.5x (8x, then 1/(0.54 x 0.6) more: the characters 46%, then 40% smaller in it): from its middle a level shot ahead stops at the sofa along the back wall,
  // one to the right at the TV unit, one behind at the front wall; a shot down stops at the tile floor, about
  // 0.16 m up; the ceiling is only seen, so a shot straight up flies free. The shots start 12 m back from the
  // middle, or off to the side.)
  const near = (v, want, tol = 0.5) => assert.ok(Math.abs(v - want) < tol, `${v} vs ${want}`);
  // (The town stands in the middle now, src/world/town.js: these go down its streets, x 0 between BLDG 4 and the
  // gas station, and from x 40, east of it.)
  near(M.shotRange([0, 1.4, -20], [0, 0, -1]).t, 28.4 - 20); // (the seat made deeper: DEEP in tools/pack-room.mjs)
  near(M.shotRange([40, 1.4, 0], [1, 0, 0]).t, 48.1 - 40);
  near(M.shotRange([0, 1.4, 105], [0, 0, 1]).t, 117.45 - 105); // (the room made longer at the front: ROOM.ext in src/main.js, 39 m more since the town was spread out: src/world/spread.js)
  assert.ok(M.shotRange([33.2, 1.4, 70], [0, 0, 1]).t < 25, 'a tree in the forest stops a shot');
  near(M.shotRange([5, 1.5, -8], [0, -0.6, -0.8]).t, 2.40, 0.05); // (the town's pad, 0.06 m up)
  near(M.ground(3, -12, 1), 0.06, 0.05);
  assert.equal(M.shotRange([0, 1.4, -12], [0, 1, 0]).t, Infinity);
  assert.equal(M.clear([0, 1, -12], [0, 1, -13], 'body'), true);
  // The town's buildings stop shots: from inside BLDG 2 (x 0, z 13 since the town was spread out), its east wall 8.5 m off.
  assert.ok(M.shotRange([0, 1.4, 13], [1, 0, 0]).t < 10, 'a building stops a shot');
  assert.equal(M.nearPath([-3.59, 8.89, 6.9]), false);
  // The low cover on the open floor (src/world/coverProps.js): a road barrier stops a shot at waist height, and
  // one over its top (0.9 to 1.15 m) goes on.
  near(M.shotRange([39.9, 0.8, -27], [0, 0, -1]).t, 1.76, 0.35); // (the barrier by the TV unit's end; from the pad's edge past the garage's corner, clear of the crates on the pavement there, src/world/street/props.js)
  assert.ok(M.shotRange([39.9, 1.5, -27], [0, 0, -1]).t > 5, 'over the barrier');
  // No cables on the map now (the TV unit's ascender taken off too): no climb paths anywhere.
  assert.equal(M.nearPath([46.0, 5.3, -23.3]), false);
  assert.equal(M.nearPath([50.9, 13.6, -23.3]), false);
  assert.equal(M.nearPath([-22.1, 5.3, -26.5]), false);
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
  Object.assign(a, { pos: [-1, 0.06, -23.6], placed: true });
  // Level at knee height towards the back sofa, its front about 28.4 m back.
  const depth = () => M.shotRange([-1.5, 1.0, -24.68], [0, 0, -1]).t; // (beside the utility pole at x -1 on the pavement: src/world/street/props.js)
  const before = depth();
  assert.ok(Math.abs(before - 3.7) < 0.1, `${before}`);
  const out = r.receive(a.id, { t: 'boom', at: [-1, 0.67, -27.25] });
  assert.ok(out.all.some((m) => m.t === 'boom'));
  assert.ok(depth() > before + 1.5, `${depth()} after the blast`); // (into the hollow, to its back wall)
  // A player who comes now is told where it went off (their game cuts the same hole).
  assert.deepEqual(r.join().welcome.holes, [[-1, 0.67, -27.25]]);
  // A new match: the furniture whole again.
  r._start(a, { all: [], reply: [] });
  assert.ok(Math.abs(depth() - before) < 1e-6);
  assert.deepEqual(r.holes, []);
});

test("map: how big a grenade's hole is goes by the blast: distance, the floor, what it hits; and its shape by how it hit", async () => {
  const { findHole, BLAST } = await import('../../src/world/blastHole.js');
  const M = new MapCollision(readFileSync(new URL('../map/collision.bin', import.meta.url)));
  const S = M.solids, face = -28.38; // (the back sofa's front, at x -1: between BLDG 4 and the gas station)
  const at = (d, y = 1) => findHole(S, [-1, y, face + d]);
  // Smaller the further off: a hole close up, the smallest you can walk into further, then dents, then nothing.
  const sizes = [0.3, 1, 1.5, 2, 3.5, 4.3].map((d) => at(d));
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i].rp < sizes[i - 1].rp, `${i}`);
  assert.equal(sizes[0].kind, 'hole');
  assert.ok(sizes[0].r > 2.2 && sizes[0].r <= BLAST.most);
  assert.equal(sizes[3].kind, 'hole');
  assert.equal(sizes[3].r, BLAST.walk);
  assert.equal(sizes[4].kind, 'dent');
  assert.ok(sizes[4].c.distanceTo(sizes[4].p) < sizes[4].r); // (its middle out in front: a shallow scoop)
  assert.equal(findHole(S, [-1, 1, face + 7]), null);
  // Close up, narrow and deep; further off, its middle nearer the face (wide and shallower).
  const depth = (h) => -h.c.clone().sub(h.p).dot(h.n) / h.r;
  assert.ok(depth(sizes[0]) > depth(sizes[2]) && depth(sizes[2]) > depth(sizes[3]));
  // On the floor the blast's thrown back up: bigger.
  assert.ok(at(1, 0.25).rp > at(1).rp * 1.15);
  // Wood holds better than a sofa's foam: the TV unit's door is only dented from 1 m, and holed from close (big
  // enough to get through; with the room grown round smaller characters the door is too thick to go right through).
  const door = (d) => findHole(S, [48.12 - d, 1.67, -26]);
  assert.equal(door(1).mat, 2);
  assert.equal(door(1).kind, 'dent');
  assert.ok(door(1).rp < at(1).rp * 0.6);
  const close = door(0.3);
  assert.equal(close.kind, 'hole');
  assert.ok(close.r >= BLAST.walk);
  // Deeper straight on from the blast than off to the side; the same shape for the same blast; the floor flat.
  const h = sizes[1], again = at(1), d = h.dir;
  assert.ok(h.bump(d.x, d.z, d.y) > h.bump(d.z, -d.x, 0) * 0.98); // (straight on vs level off to the side)
  for (const [u, v, w] of [[1, 0, 0], [0, 0, 1], [0.3, -0.2, 0.9], [0, 1, -0.2]]) assert.equal(h.bump(u, v, w), again.bump(u, v, w));
  const down = h.bump(0, 0, -1) * h.r;
  assert.ok(Math.abs(h.c.y - down - h.floorY) < 0.02, `${h.c.y - down} vs ${h.floorY}`);
  // Near a hole already blown the furniture gives way more.
  S.carve(h.c, h.r, BLAST.grain, h.bump, h.mat);
  const near = findHole(S, [2.5, 1, face + 2]), far = findHole(new MapCollision(readFileSync(new URL('../map/collision.bin', import.meta.url))).solids, [2.5, 1, face + 2]);
  assert.ok(near.rp > far.rp * 1.2, `${near.rp} vs ${far.rp}`);
});
