// Graphics profiles (src/gfx/profiles.js) and the PerformanceManager's profile hooks (node --test; no browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { hidden: false };
globalThis.performance ??= { now: () => 0 };
const P = await import('../src/gfx/profiles.js');
const { PerformanceManager } = await import('../src/perf/PerformanceManager.js');

test('every profile sets every value, in range, and lighter profiles never ask for more', () => {
  const keys = Object.keys(P.PROFILE.ultra);
  for (const name of P.PROFILES) {
    assert.deepEqual(Object.keys(P.PROFILE[name]).sort(), [...keys].sort(), name);
    for (const touch of [true, false]) {
      const s = P.profileSettings(name, { touch });
      assert.ok(s.dprMax >= s.dpr && s.dpr >= 0.5 && s.dprMax <= 2, `${name} dpr`);
      assert.ok([512, 1024, 2048, 4096].includes(s.shadow), `${name} shadow`);
      assert.ok(s.levels >= 0 && s.levels <= 3);
      assert.ok(s.particles > 0 && s.particles <= 1 && s.lod > 0 && s.lod <= 1);
      assert.ok(s.bots.far > s.bots.mid);
    }
  }
  for (const touch of [true, false]) {
    const [u, b, p] = P.PROFILES.map((n) => P.profileSettings(n, { touch }));
    for (const k of ['dprMax', 'shadow', 'levels', 'particles', 'lod']) assert.ok(u[k] >= b[k] && b[k] >= p[k], `${k} (touch ${touch})`);
    assert.ok(u.bots.mid >= b.bots.mid && b.bots.mid >= p.bots.mid);
  }
  // Readability: characters keep their shadows on every profile.
  for (const n of P.PROFILES) assert.ok(['all', 'actors'].includes(P.PROFILE[n].casters));
});

test('the old saved levels become profiles once, and a choice made before stays the choice', () => {
  const rec = () => ({ profile: 'balanced', lite: false });
  const cases = [
    [{ graphics: 'high', gfx3: true }, 'ultra', false],
    [{ graphics: 'medium', gfx3: true }, 'balanced', false],
    [{ graphics: 'low', gfx3: true }, 'performance', false],
    [{ graphics: 'verylow', gfx3: true }, 'performance', true],
    [{ graphics: 'high' }, 'auto', false], // (a first visit: the default, never chosen)
  ];
  for (const [s, profile, lite] of cases) {
    assert.equal(P.migrate(s, rec), true);
    assert.equal(s.profile, profile); assert.equal(!!s.gfxLite, lite); assert.equal(s.gfxAdapt, true);
    assert.equal(P.migrate(s, rec), false, 'only once');
  }
  const weak = { graphics: 'high' };
  P.migrate(weak, () => ({ profile: 'performance', lite: true }));
  assert.equal(P.effectiveProfile(weak), 'performance'); assert.equal(weak.gfxLite, true);
  assert.equal(P.tierFor('performance', true), 'verylow');
});

test('a manual choice is never moved by Auto; stepping down goes Ultra, Balanced, Performance, least memory', () => {
  const s = { profile: 'ultra', autoPick: 'ultra' };
  assert.equal(P.stepUp(s), null, 'manual: no step up');
  assert.equal(P.stepDown(s), 'balanced'); assert.equal(s.profile, 'balanced');
  assert.equal(P.stepDown(s), 'performance');
  assert.equal(P.stepDown(s), 'performance'); assert.equal(s.gfxLite, true);
  assert.equal(P.stepDown(s), null);
  const a = { profile: 'auto', autoPick: 'balanced' };
  assert.equal(P.stepDown(a, { lite: false }), 'performance'); assert.equal(a.profile, 'auto'); assert.equal(a.autoPick, 'performance');
  assert.equal(P.stepDown(a, { lite: false }), null, 'Auto mid-match never goes to the least-memory tier');
  assert.equal(P.stepUp(a), 'balanced');
  assert.equal(P.tierFor('ultra'), 'high'); assert.equal(P.tierFor('balanced'), 'medium'); assert.equal(P.tierFor('performance'), 'low');
});

test('device scores: fast desktop Ultra, ordinary phone Balanced, weak or software Performance', () => {
  assert.equal(P.scoreDevice({ touch: false, memory: 8, cores: 12, gpu: 'ANGLE (NVIDIA GeForce RTX 3060)' }).profile, 'ultra');
  assert.equal(P.scoreDevice({ touch: false, memory: 8, cores: 8, gpu: 'Apple M2' }).profile, 'ultra');
  assert.equal(P.scoreDevice({ touch: false, cores: 4, gpu: 'Intel(R) UHD Graphics 620' }).profile, 'balanced');
  assert.equal(P.scoreDevice({ touch: true, cores: 6, gpu: 'Apple GPU' }).profile, 'balanced');
  assert.equal(P.scoreDevice({ touch: true, memory: 8, cores: 8, gpu: 'Adreno (TM) 740' }).profile, 'balanced');
  const weak = P.scoreDevice({ touch: true, cores: 6, gpu: 'Apple GPU', weakPhone: true });
  assert.equal(weak.profile, 'performance'); assert.equal(weak.lite, true);
  assert.equal(P.scoreDevice({ touch: true, memory: 2, cores: 4, gpu: 'Mali-G52' }).profile, 'performance');
  assert.equal(P.scoreDevice({ touch: false, gpu: 'Google SwiftShader' }).profile, 'performance');
  assert.equal(P.scoreDevice({ touch: false, webgl2: false, cores: 4 }).profile, 'performance');
});

function make(opts = {}) {
  const calls = { dpr: [], level: [], cpu: [] };
  const pm = new PerformanceManager({ renderer: null, setDpr: (d) => calls.dpr.push(d), applyQuality: (l) => calls.level.push(l), dpr: 1, dprMax: 1, dprFloor: 1, dprMin: 0.75, level: 2, ...opts });
  pm.applyCpu = (l) => calls.cpu.push(l);
  let now = 1000;
  const run = (ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) { now += ms; pm.sample(ms, true, now); } };
  return { pm, calls, run };
}

test('held up by the processor: its work is lowered first, not the resolution', () => {
  const { pm, calls, run } = make();
  pm.work(30, 8); // 30 ms of script, 8 ms of drawing
  assert.equal(pm.bound(), 'cpu');
  run(33, 6);
  assert.deepEqual(calls.cpu.slice(0, 2), [1, 2]);
  assert.equal(calls.dpr.length, 0);
  pm.work(5, 30); assert.equal(pm.bound(), 'gpu', 'the graphics chip');
  pm.work(5, null); assert.equal(pm.bound(), null, 'unknown without GPU timing (Safari)');
});

test('Adjust automatically off: only the resolution moves, never the quality level', () => {
  const { pm, calls, run } = make({ dpr: 1.5, dprMax: 1.5, dprFloor: 1 });
  pm.qualityFixed = true;
  run(33, 40);
  assert.ok(calls.dpr.length > 0);
  assert.deepEqual(calls.level, []); assert.deepEqual(calls.cpu, []);
});

test('Auto steps a profile down only after 30 s slow with nothing left to lower, and up after 2 min to spare', () => {
  const { pm, run } = make({ dpr: 0.75, dprMax: 0.75, dprFloor: 0.75, dprMin: 0.75, level: 0, maxLevel: 0 });
  let floors = 0, ceilings = 0;
  pm.onFloor = () => floors++; pm.onCeiling = () => ceilings++;
  run(40, 20); assert.equal(floors, 0, 'not after 20 s');
  run(40, 20); assert.equal(floors, 1, 'after 30+ s');
  run(16.7, 100); assert.equal(ceilings, 0, 'not after 100 s');
  run(16.7, 60); assert.equal(ceilings, 1, 'after 2 min to spare');
});

test('phones and tablets the game put on a profile go to Auto once; a choice made in Settings stays', () => {
  const rec = () => ({ profile: 'performance', lite: false });
  const a = { profile: 'balanced', gfx5: true };
  assert.equal(P.migrateTouch(a, { touch: true, recommend: rec }), true);
  assert.equal(a.profile, 'auto'); assert.equal(P.effectiveProfile(a), 'performance');
  assert.equal(P.migrateTouch(a, { touch: true, recommend: rec }), false, 'once');
  const b = { profile: 'balanced', gfxChosen: true };
  P.migrateTouch(b, { touch: true, recommend: rec }); assert.equal(b.profile, 'balanced');
  const c = { profile: 'ultra' };
  P.migrateTouch(c, { touch: false, recommend: rec }); assert.equal(c.profile, 'ultra');
  const d = { profile: 'performance', gfxLite: true };
  P.migrateTouch(d, { touch: true, recommend: rec }); assert.equal(d.gfxLite, true, 'least memory kept');
});

test('an iPad (Safari says Mac) is a tablet and starts on Performance; Auto never steps above the device score', () => {
  assert.equal(P.scoreDevice({ touch: true, tablet: true, cores: 6, gpu: 'Apple GPU' }).profile, 'performance');
  const s = { profile: 'auto', autoPick: 'performance', gfxRec: { profile: 'balanced' } };
  assert.equal(P.stepUp(s), 'balanced');
  assert.equal(P.stepUp(s), null, 'not up to Ultra');
});
