import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOAST, TOAST_FLY, TOAST_SLAP, GUN, toastFire, toastHeat, toastSlap, toastAt, toastDamage, packToast, cleanToast, unpackToast } from '../src/net/protocol.js';
import { reloadSteps, RELOAD_STEPS } from '../src/weapons/gunAnim.js';
import { reloadKeys, reloadAt } from '../src/player/gunGrip.js';

test('toaster: it heats with each slice, cools after a pause, and the slices brown as it heats', () => {
  const st = {};
  assert.equal(toastFire(st, 0), 0);
  assert.ok(Math.abs(toastHeat(st, 0) - TOAST.shot) < 1e-9);
  let t = 0, stages = [];
  while (!st.over) { t += 0.05; stages.push(toastFire(st, t)); }
  assert.ok(stages.includes(1) && stages.includes(2), 'hot and burnt slices');
  assert.deepEqual([...stages].sort((a, b) => a - b), stages.filter((s) => s >= 0), 'they only brown, never back');
  assert.equal(toastHeat(st, t + 0.1), 1, 'jammed: full');
  assert.equal(toastFire(st, t + 0.1), -1, 'jammed: nothing fired');
  // once the jam ends it's at `after`, and cools from there
  const end = st.jam;
  assert.ok(Math.abs(toastHeat(st, end) - TOAST.after) < 1e-6);
  assert.ok(toastHeat(st, end + 0.5) < TOAST.after);
  assert.ok(toastFire(st, end + 0.01) >= 0);
  // a pause cools it, only after `wait`
  const c = {}; toastFire(c, 0); toastFire(c, 0.05);
  assert.equal(toastHeat(c, 0.05 + TOAST.wait * 0.9), c.h);
  assert.ok(toastHeat(c, 0.05 + TOAST.wait + 0.1) < c.h);
  assert.deepEqual([0, 1, 2, 9, -3].map(toastDamage), [TOAST.damage[0], TOAST.damage[1], TOAST.damage[2], TOAST.damage[2], TOAST.damage[0]]);
});

test('toaster: a slap clears the jam sooner, once, and never before the least time', () => {
  const st = {}; let t = 0;
  while (!st.over) { t += 0.05; toastFire(st, t); }
  const jammedAt = t, end = st.jam;
  assert.ok(toastSlap(st, jammedAt + 0.1));
  assert.ok(Math.abs(st.jam - (jammedAt + TOAST_SLAP.least)) < 1e-9, 'not sooner than `least` after it jammed');
  assert.ok(st.jam < end);
  assert.equal(toastSlap(st, jammedAt + 0.2), false, 'once a jam');
  assert.equal(toastSlap({}, 1), false, 'not jammed: nothing');
  // late in the jam: it clears `after` s after the slap
  const s2 = {}; t = 0;
  while (!s2.over) { t += 0.05; toastFire(s2, t); }
  assert.ok(toastSlap(s2, t + 1));
  assert.ok(Math.abs(s2.jam - (t + 1 + TOAST_SLAP.after)) < 1e-9);
  assert.equal(toastHeat(s2, s2.jam - 1e-6), 1);
  assert.ok(toastHeat(s2, s2.jam + 1e-6) <= TOAST.after + 1e-6, 'and it cooled as if the jam had been that short');
});

test('toaster: a slice flies at its speed, drops a little, and falls past its range', () => {
  const from = [0, 1.5, 0], dir = [0, 0, 1];
  const p = toastAt(from, dir, 0.5);
  assert.ok(Math.abs(p[2] - TOAST_FLY.speed * 0.5) < 1e-9);
  assert.ok(Math.abs(p[1] - (1.5 - 0.5 * TOAST_FLY.drop * 0.25)) < 1e-9);
  const tr = GUN.toaster.range / TOAST_FLY.speed;
  const a = toastAt(from, dir, tr), b = toastAt(from, dir, tr + 0.4);
  assert.ok(Math.abs(a[2] - GUN.toaster.range) < 1e-9);
  assert.ok(b[2] - a[2] < TOAST_FLY.speed * 0.4, 'slower past its range');
  assert.ok(a[1] - b[1] > 0.5 * TOAST_FLY.drop * ((tr + 0.4) ** 2 - tr ** 2), 'and falling faster');
  const out = [9, 9, 9]; assert.equal(toastAt(from, dir, 0, undefined, out), out);
  assert.deepEqual(out, from);
  assert.ok(TOAST_FLY.speed >= 50 && GUN.toaster.range <= 50, 'the playtest balance');
});

test('toaster: its state for other players packs, checks and unpacks', () => {
  const a = packToast({ h: 0.734, jam: true, reload: 0.5, tactical: true, inspect: 1.4 });
  assert.deepEqual(a, [0.73, 1, 0.5, 1, -1, -1]);
  assert.deepEqual(packToast(), [0, 0, -1, 0, -1, -1]);
  assert.deepEqual(packToast({ h: 3 }), [1, 0, -1, 0, -1, -1]);
  assert.deepEqual(cleanToast(a), a);
  assert.deepEqual(cleanToast([0.734, 7, 0.5, 0, 2, 0.333]), [0.73, 1, 0.5, 0, -1, 0.33]);
  for (const bad of [null, 'x', [1, 2, 3], [0, 0, 0, 0, 0, NaN], [0, 0, 0, 0, 0, 0, 0], {}]) assert.equal(cleanToast(bad), null);
  assert.deepEqual(unpackToast(a), { h: 0.73, jam: true, reload: 0.5, tactical: true, slap: -1, inspect: -1 });
  assert.equal(unpackToast(null), null);
});

test('toaster: its reload goes hatch, slices, hatch, knob; a tactical one skips the tray and the knob', () => {
  const full = reloadSteps('toaster', false), tac = reloadSteps('toaster', true);
  assert.equal(full, RELOAD_STEPS.toaster);
  const order = full.map((s) => s.s);
  for (const [a, b] of [['hatchOpen', 'trayOut'], ['trayOut', 'shellIn'], ['shellIn', 'hatchShut'], ['hatchShut', 'rackLever']]) assert.ok(order.indexOf(a) < order.indexOf(b), a + ' before ' + b);
  assert.ok(!tac.some((s) => s.full || /^rack/.test(s.s)));
  const keys = reloadKeys(full), tk = reloadKeys(tac);
  assert.ok(keys.some(([, k]) => k === 'charge') && keys.some(([, k]) => k === 'hatch') && keys.some(([, k]) => k === 'tray'));
  assert.ok(!tk.some(([, k]) => k === 'charge' || k === 'tray'));
  assert.equal(reloadAt(keys, 1).b, 'grip');
  for (let i = 1; i < keys.length; i++) assert.ok(keys[i][0] >= keys[i - 1][0]);
});
