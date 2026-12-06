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

test('map: the floor under a point, and the ladders', () => {
  const M = scene();
  assert.equal(M.ground(12, 0, 3), 3);
  assert.equal(M.ground(12, 0, 2.6), 3); // (a step below it: stepped up onto)
  assert.equal(M.ground(12, 0, 1), 0); // under it
  assert.equal(M.ground(30, 0, 5), 0);
  assert.equal(M.nearLadder([20, 3, 0.4]), true);
  assert.equal(M.nearLadder([25, 3, 0]), false);
});

test('map: the real map file loads, matches its fingerprint, and stops a shot where the game does', () => {
  const bytes = readFileSync(new URL('../map/collision.bin', import.meta.url));
  const info = JSON.parse(readFileSync(new URL('../map/collision.json', import.meta.url), 'utf8'));
  const t0 = performance.now();
  const M = new MapCollision(bytes);
  const ms = performance.now() - t0;
  assert.equal(M.hash, info.hash);
  assert.equal(M.triangles, info.triangles);
  assert.equal(M.ladders.length, info.ladders);
  assert.ok(ms < 2000, `loaded in ${ms} ms`);
  // (Shots measured in the game itself: world/solids.js on the loaded map, to within the file's centimetre.)
  const near = (from, dir, t) => assert.ok(Math.abs(M.shotRange(from, dir).t - t) < 0.1, `${M.shotRange(from, dir).t} vs ${t}`);
  near([-61.66, 1.79, -53.92], [0.4828, 0.0336, 0.8751], 24.862);
  near([-73.6, 1.6, -46.6], [0.7029, 0.0054, -0.7113], 21.06);
  near([-36.63, 1.41, -90.02], [-0.5697, 0.0071, -0.8218], 12.732);
});

test('map + room: on the real map, a shot through a house wall and a walk through it are refused', async () => {
  const { Room } = await import('../src/room.js');
  const { GUN } = await import('../../src/net/protocol.js');
  const M = new MapCollision(readFileSync(new URL('../map/collision.bin', import.meta.url)));
  let t = 1000;
  const r = new Room({ now: () => t, random: () => 0, map: M });
  const a = r.join().player, b = r.join().player;
  const set = (p, x, z) => Object.assign(p, { pos: [x, 0, z], placed: true, history: [{ t, pos: [x, 0, z], k: 0 }], groundY: 0, lastGround: [x, 0, z], air: 0, last: t });
  // A solid wall (no window) about 0.64 m west of (9.83, -1.59), found on the map.
  const d = [Math.sin(4.813), 0, Math.cos(4.813)];
  set(a, 11.82, -1.79); // 2.6 m from the wall, outside
  set(b, 6.05, -1.21); // 3.4 m past it, inside
  const muzzle = [11.82 + d[0] * 0.6, 1.4, -1.79 + d[2] * 0.6];
  const toward = (q) => { const v = [q[0] - muzzle[0], 1.2 - muzzle[1], q[2] - muzzle[2]], l = Math.hypot(...v); return v.map((c) => c / l); };
  assert.ok(M.shotRange(muzzle, toward(b.pos)).t < 3);
  r.receive(a.id, { t: 'shot', from: muzzle, dir: toward(b.pos), g: 'tommy', wall: 300, hit: b.id, head: false });
  assert.equal(b.hp, 100);
  t += 300;
  set(b, 10.6, -1.7); // on this side of the wall
  r.receive(a.id, { t: 'shot', from: muzzle, dir: toward(b.pos), g: 'tommy', hit: b.id, head: false });
  assert.equal(b.hp, 100 - GUN.tommy.damage);
  // Walking through the wall.
  set(a, 9.83, -1.59);
  t += 50;
  const out = r.receive(a.id, { t: 'st', p: [9.03, 0, -1.51], f: 0, pi: 0, c: 'run_forward', u: null, k: 0, a: 0, g: 'tommy', rtt: 50 });
  assert.equal(out.reply[0]?.t, 'fix');
});
