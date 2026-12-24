// The run's style (src/player/runStyle.js): which clips it shapes, and the run's own numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN_STYLE } from '../src/player/runStyle.js';
import { LEAN, BOOST } from '../src/player/action.js';
import { CADENCE } from '../src/player/gaitFit.js';

test('the forward run and sprint clips are shaped, nothing else', () => {
  for (const n of ['run_forward', 'run_forward_left', 'run_forward_right', 'sprint_forward', 'sprint_forward_right', 'run_empty']) assert.ok(RUN_STYLE.clips.test(n), n);
  for (const n of ['run_jump', 'run_throw_grenade', 'run_backward', 'run_left', 'sprint_backward_left', 'walk_forward', 'idle']) assert.ok(!RUN_STYLE.clips.test(n), n);
  assert.ok(RUN_STYLE.sprint.test('sprint_forward') && RUN_STYLE.sprint.test('run_empty') && !RUN_STYLE.sprint.test('run_forward'));
});

test('the run leans forward more on the sprint, bounces less and takes longer steps', () => {
  const lean = (v) => LEAN.max * Math.min(1, v / LEAN.top) ** LEAN.pow;
  assert.ok(lean(4.2) > 0.15 && lean(4.2) < 0.2, `run lean ${lean(4.2)}`);
  assert.ok(lean(6.6) > 0.28, `sprint lean ${lean(6.6)}`);
  assert.ok(BOOST.bob < 0, 'the clip bounce is made smaller');
  assert.ok(CADENCE.run < 0.8 && CADENCE.sprint < 0.85);
});
