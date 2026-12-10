import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickGait, pickDir, locomotionClip, DIRS, GAIT_EDGE } from '../src/player/locomotion.js';
import { readFileSync } from 'node:fs';
const main = () => readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

const base = { amount: 0, aim: false, walk: false, sprint: false, crouched: false, prone: false, fire: false, forward: 1, busy: false, peek: 0, handsEmpty: false, runToss: false };
const g = (prev, o) => pickGait(prev, { ...base, ...o });

test('gait: the same as before away from the edges', () => {
  assert.equal(g(null, { amount: 0.3 }), 'walk');
  assert.equal(g(null, { amount: 0.8 }), 'run');
  assert.equal(g(null, { amount: 1, handsEmpty: true }), 'sprint');
  assert.equal(g(null, { amount: 1 }), 'sprint'); // a gun in the hands: sprints too, at the same pace
  assert.equal(g(null, { amount: 1, aim: true }), 'walk');
  assert.equal(g(null, { amount: 1, walk: true }), 'walk');
  assert.equal(g(null, { amount: 1, crouched: true }), 'crouch');
  assert.equal(g(null, { amount: 1, prone: true }), 'prone');
  assert.equal(g(null, { amount: 0, prone: true, runToss: true }), 'run');
  for (const o of [{ fire: true }, { forward: 0.1 }, { busy: true }, { peek: 1 }]) assert.equal(g(null, { amount: 1, handsEmpty: true, ...o }), 'run');
});

test('gait: a thumb wobbling round the walk/run edge does not flip it', () => {
  let gait = 'walk', flips = 0;
  for (let i = 0; i < 600; i++) {
    const a = GAIT_EDGE.walkRun + 0.04 * Math.sin(i * 0.4);
    const n = g(gait, { amount: a });
    if (n !== gait) flips++;
    gait = n;
  }
  assert.ok(flips <= 1, `flips ${flips}`);
  // But a clear push either way still changes it.
  assert.equal(g('walk', { amount: 0.65 }), 'run');
  assert.equal(g('run', { amount: 0.45 }), 'walk');
});

test('gait: sprint holds through a small dip below the edge', () => {
  assert.equal(g('sprint', { amount: 0.95, handsEmpty: true }), 'sprint');
  assert.equal(g('run', { amount: 0.95, handsEmpty: true }), 'run');
  assert.equal(g('sprint', { amount: 0.9, handsEmpty: true }), 'run');
});

test('direction: the 8 sectors as before, with hysteresis at the edges', () => {
  const deg = Math.PI / 180;
  for (let i = 0; i < 8; i++) assert.equal(pickDir(null, i * 45 * deg), i);
  assert.equal(DIRS[pickDir(null, 30 * deg)], 'forward_right');
  assert.equal(pickDir(0, 30 * deg), 0); // within 10° past the edge: stays forward
  assert.equal(pickDir(0, 34 * deg), 1); // further: changes
  assert.equal(pickDir(2, 60 * deg), 2); // right holds down to 57.5°
  assert.equal(pickDir(4, -170 * deg), 4); // backward across the ±180° seam
  assert.equal(pickDir(4, 175 * deg), 4);
  // A move wobbling round 67.5° (forward-right / right) settles on one.
  let d = null, flips = 0;
  for (let i = 0; i < 600; i++) { const n = pickDir(d, (67.5 + 6 * Math.sin(i * 0.5)) * deg); if (d !== null && n !== d) flips++; d = n; }
  assert.ok(flips <= 1, `flips ${flips}`);
});

test('clips: standing, moving, aiming, turning, in the air', () => {
  const has = () => true;
  const s = { grounded: true, vy: 0, current: 'idle', moving: false, gait: 'walk', dir: 'forward', crouched: false, aim: false, fire: false, shooting: false, turning: false, turnRate: 0, has };
  const c = (o) => locomotionClip({ ...s, ...o }).clip;
  assert.equal(c({}), 'idle');
  assert.equal(c({ aim: true }), 'idle_aiming');
  assert.equal(c({ shooting: true }), 'firing_rifle');
  assert.equal(c({ crouched: true }), 'idle_crouching');
  assert.equal(c({ crouched: true, aim: true }), 'idle_crouching_aiming');
  assert.equal(c({ turning: true, turnRate: 1 }), 'walk_left');
  assert.equal(c({ turning: true, turnRate: -1, crouched: true }), 'walk_crouching_right');
  assert.equal(c({ moving: true, gait: 'run', dir: 'backward_left' }), 'run_backward_left');
  assert.equal(c({ moving: true, gait: 'crouch', dir: 'left' }), 'walk_crouching_left');
  assert.equal(c({ moving: true, gait: 'walk', dir: 'right', aim: true }), 'strafe_aim_right');
  assert.equal(c({ moving: true, gait: 'walk', dir: 'right', has: () => false, aim: true }), 'walk_right');
  assert.equal(c({ grounded: false, vy: 3, current: 'jump_up' }), 'jump_up');
  assert.equal(c({ grounded: false, vy: 3, current: 'run_forward' }), 'jump_loop');
  // Speeds: the run clip played to match the 4.2 m/s pace; the aimed strafe to 1.3 m/s.
  assert.ok(Math.abs(locomotionClip({ ...s, moving: true, gait: 'run' }).timeScale - 4.2 / 4.6) < 1e-9);
  assert.ok(Math.abs(locomotionClip({ ...s, moving: true, gait: 'walk', dir: 'left', aim: true }).timeScale - 1.3 / 1.41) < 1e-9);
  assert.equal(locomotionClip({ ...s, moving: true, gait: 'crouch' }).timeScale, 1);
});

test('the Dessert\'s paces: lower than the room\'s, slower again with a gun, the clips slowed to match', async () => {
  const L = await import('../src/player/locomotion.js');
  const has = () => true;
  const room = { ...L.SPEED };
  L.setPace('dessert');
  try {
    for (const g of ['walk', 'run', 'sprint', 'crouch']) assert.ok(L.SPEED[g] < room[g], `${g}: ${L.SPEED[g]} < ${room[g]}`);
    assert.ok(L.SPEED.walk >= 1.2 && L.SPEED.walk <= 1.5, 'a real walk');
    assert.ok(L.SPEED.sprint >= 5 && L.SPEED.sprint <= 6.5, 'a sprint in kit');
    for (const g of ['walk', 'run', 'sprint']) assert.ok(L.paceFor(g, false) < L.paceFor(g, true), `${g}: slower with a gun`);
    // the legs' clip slows with the pace, with the gun's share too: a stride the same length, no sliding
    const at = (gait, handsEmpty) => L.locomotionClip({ grounded: true, moving: true, gait, dir: 'forward', has, handsEmpty: !!handsEmpty, current: '' });
    const armed = at('run', false), room0 = (() => { L.setPace('standard'); const r = at('run', false); L.setPace('dessert'); return r; })();
    assert.ok(armed.timeScale < room0.timeScale);
    assert.ok(Math.abs(armed.timeScale / room0.timeScale - L.paceFor('run', false) / room.run) < 1e-9, 'played in step with the pace');
    assert.ok(main().includes("setPace(DESSERT_MAP ? 'dessert' : 'standard')"), 'the game sets it');
  } finally { L.setPace('standard'); }
  assert.deepEqual({ ...L.SPEED }, room, 'back to the room\'s');
});
