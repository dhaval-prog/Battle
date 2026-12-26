import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RELOAD_STEPS, reloadSteps, TACTICAL, MAG_CHECK } from '../src/weapons/gunAnim.js';
import { reloadKeys, reloadAt } from '../src/player/gunGrip.js';

test('an empty gun gets the full reload; one with rounds left skips chambering and keeps its magazine', () => {
  for (const kind of Object.keys(RELOAD_STEPS)) {
    assert.equal(reloadSteps(kind, false), RELOAD_STEPS[kind]);
    const t = reloadSteps(kind, true);
    assert.ok(t.every((s) => !/^(rack|bolt)/.test(s.s ?? '')), kind + ': nothing chambered');
    assert.ok(t.every((s) => !s.drop), kind + ': nothing dropped');
    assert.ok(t.length > 0 && t.length < RELOAD_STEPS[kind].length, kind);
    // the magazine (or the shells) still go in
    assert.ok(t.some((s) => s.s === 'magIn' || s.s === 'shellIn'), kind);
    // the left hand's path: no trip to the charging handle, back on the grip at the end
    const keys = reloadKeys(t);
    assert.ok(!keys.some(([, k]) => k === 'charge'), kind + ': no charging handle');
    assert.equal(reloadAt(keys, 1).b, 'grip');
  }
  assert.equal(reloadSteps('tommy', true), reloadSteps('tommy', true)); // (made once)
  assert.ok(TACTICAL.rate > 1);
});

test('the magazine check comes out after it starts and goes back before it ends', () => {
  assert.ok(MAG_CHECK.out > 0.1 && MAG_CHECK.back > MAG_CHECK.out && MAG_CHECK.back < 0.95 && MAG_CHECK.dur > 0.8);
});
