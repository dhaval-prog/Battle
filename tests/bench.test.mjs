import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameStats, benchStep, benchReport, BENCH } from '../src/perf/bench.js';

test('bench: frame statistics', () => {
  const ms = [...Array(99).fill(10), 100]; // 99 quick frames and one stall
  const s = frameStats(ms);
  assert.equal(s.frames, 100);
  assert.ok(Math.abs(s.avgMs - 10.9) < 1e-9);
  assert.equal(s.median, 10);
  assert.equal(s.low1, 10); // the slowest 1%: the one 100 ms frame, 10 fps
  assert.ok(Math.abs(s.low5 - 1000 / ((100 + 40) / 5)) < 1e-9);
  assert.equal(s.over33, 0.01);
  assert.equal(s.hitches, 0); // (100 ms is not over 100)
  assert.equal(s.worst, 100);
  assert.equal(frameStats([]), null);
});

test('bench: runs up the route, looks round, comes back, and ends', () => {
  const route = [[0, 0], [0, -20], [10, -40]];
  const s = { phase: 'north', i: 0, t: 0 }, pos = { x: 0, z: 5 }, dt = 1 / 30;
  const seen = new Set();
  let o, frames = 0, lookTurn = 0, lastLook = null;
  for (; frames < 30 * BENCH.maxTime; frames++) {
    o = benchStep(route, s, pos, dt);
    seen.add(o.phase);
    if (o.done) break;
    if (o.phase === 'look') { if (lastLook !== null) lookTurn += o.yaw - lastLook; lastLook = o.yaw; assert.equal(o.move, 0); continue; }
    // Move as the game would: 4 m/s along the camera's view (-sin yaw, -cos yaw).
    pos.x += -Math.sin(o.yaw) * 4 * dt; pos.z += -Math.cos(o.yaw) * 4 * dt;
  }
  assert.ok(o.done, 'ended');
  assert.deepEqual([...seen], ['north', 'look', 'back']);
  assert.ok(Math.abs(lookTurn - Math.PI * 2) < 0.3, `looked all round: ${lookTurn}`);
  assert.ok(Math.hypot(pos.x, pos.z) < BENCH.reach + 0.5, 'back at the start');
});

test('bench: fires in bursts while running', () => {
  const s = { phase: 'north', i: 0, t: 0 };
  let fire = 0, n = 0;
  for (let k = 0; k < 30 * 12; k++) { const o = benchStep([[0, -1000]], s, { x: 0, z: 0 }, 1 / 30); n++; if (o.fire) fire++; }
  assert.ok(Math.abs(fire / n - BENCH.burstLength / BENCH.burstEvery) < 0.03);
});

test('bench: the report has every line, and copes with unknowns', () => {
  const r = benchReport({
    device: { browser: 'UA', gpu: 'Adreno 650', cores: 8, memory: '8 GB', screen: '800x360', touch: true },
    profile: 'Balanced', bots: 3, load: { playable: 9.2, world: 14, nav: null },
    stats: frameStats([16, 17, 18, 40]), phases: null,
    perf: { dpr: 1.25, level: 2, maxLevel: 2, target: 1000 / 60, log: ['12s res 1.250 (48 fps)'] },
    peak: { calls: 140, tris: 900000 }, heap: null, build: 'index-abc.js',
  });
  for (const k of ['Adreno 650', 'Balanced', 'playable after 9.2 s', "bots' map ready after ? s", '1% low', 'resolution 1.250x', '12s res 1.250', '140 draw calls', 'index-abc.js']) assert.ok(r.includes(k), k);
});
