// The PerformanceManager's decisions, on made-up frame times (node --test; no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { hidden: false };
globalThis.performance ??= { now: () => 0 };
const { PerformanceManager } = await import('../src/perf/PerformanceManager.js');

function make(opts = {}) {
  const calls = { dpr: [], level: [] };
  const pm = new PerformanceManager({
    renderer: null, setDpr: (d) => calls.dpr.push(d), applyQuality: (l) => calls.level.push(l),
    dpr: 1.5, dprMax: 1.75, dprFloor: 1, dprMin: 0.75, level: 2, ...opts,
  });
  let now = 1000;
  // Runs `seconds` of frames, each `ms` long.
  const run = (ms, seconds, active = true) => { for (let t = 0; t < seconds * 1000; t += ms) { now += ms; pm.sample(ms, active, now); } };
  return { pm, calls, run };
}

test('smooth frames never lower anything (and after 8 s the resolution may go up)', () => {
  const { pm, calls, run } = make();
  run(16.7, 7);
  assert.deepEqual(calls, { dpr: [], level: [] });
  run(16.7, 30);
  assert.equal(pm.level, 2);
  assert.equal(pm.dpr, 1.75);
});

test('slow frames: resolution first, down to the floor, then quality, then below the floor', () => {
  const { pm, calls, run } = make();
  run(40, 60); // 25 fps for a minute
  assert.deepEqual(calls.dpr.slice(0, 4), [1.375, 1.25, 1.125, 1]);
  assert.deepEqual(calls.level, [1, 0]);
  assert.equal(pm.dpr, 0.75);
  assert.ok(pm.log.length >= 8);
});

test('one slow second is not enough', () => {
  const { pm, run } = make();
  run(16.7, 3); run(40, 1); run(16.7, 3); run(40, 1); run(16.7, 3);
  assert.equal(pm.dpr, 1.5);
});

test('stutters (one frame in twenty over twice the target) count as slow', () => {
  const { pm, run } = make();
  // Each second: 50 smooth frames and 4 of 60 ms (average 20 ms: not slow by itself).
  for (let s = 0; s < 4; s++) { run(16.7, 0.84); for (let i = 0; i < 4; i++) run(60, 0.06); }
  assert.ok(pm.dpr < 1.5);
});

test('after a drop it comes back up, quality before resolution, no sooner than 30 s', () => {
  const { pm, calls, run } = make({ dpr: 1, level: 2 });
  run(40, 2.5);
  assert.equal(pm.level, 1); // (at the floor already: quality goes first)
  run(16.7, 20);
  assert.equal(pm.level, 1, 'not before 30 s');
  run(16.7, 30);
  assert.equal(pm.level, 2);
  run(16.7, 60);
  assert.ok(pm.dpr > 1, 'then the resolution');
  assert.ok(pm.dpr <= 1.75);
  assert.ok(calls.level.includes(2));
});

test('paused or hidden time is ignored, and so are the first frames back', () => {
  const { pm, run } = make();
  run(500, 30, false); // paused: long frames, not counted
  run(16.7, 5);
  assert.equal(pm.dpr, 1.5);
  globalThis.document.hidden = true; run(200, 10); globalThis.document.hidden = false;
  assert.equal(pm.dpr, 1.5);
});

test('a 120 Hz screen is aimed at 120 fps', () => {
  const { pm, run } = make();
  run(8.3, 5);
  assert.ok(Math.abs(pm.target - 1000 / 120) < 0.01);
  run(14, 5); // 70 fps on a 120 Hz screen: slow
  assert.ok(pm.dpr < 1.5);
});

test('a device under 5 fps is still judged', () => {
  const { pm, run } = make();
  run(700, 30);
  assert.ok(pm.dpr < 1.5);
});

test('High on a phone: starts below its top level and steps up to it (ambient occlusion) only on smooth frames', () => {
  const { pm, calls, run } = make({ level: 2, maxLevel: 3 });
  run(16.7, 20);
  assert.deepEqual(calls.level, [3]); // after 8 smooth seconds
  const slow = make({ level: 2, maxLevel: 3 });
  slow.run(19, 60); // just under 60 fps but not smooth enough: never turned on
  assert.ok(!slow.calls.level.includes(3));
});
