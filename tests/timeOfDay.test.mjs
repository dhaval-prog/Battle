import { test } from 'node:test';
import assert from 'node:assert/strict';

test('a time of day sets the sun, sky, haze and effects grade; afternoon leaves the look as it is', async () => {
  globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
  const { applyTimeOfDay, TIMES } = await import('../src/world/timeOfDay.js');
  const { LOOK } = await import('../src/world/look.js');
  const { FX_LOOK } = await import('../src/fx/fxLook.js');
  const before = JSON.stringify(LOOK.sun);
  assert.equal(applyTimeOfDay('afternoon'), 'afternoon');
  assert.equal(JSON.stringify(LOOK.sun), before);
  assert.equal(applyTimeOfDay('nonsense'), 'afternoon');
  assert.equal(applyTimeOfDay('dusk'), 'dusk');
  assert.equal(LOOK.sun.color, TIMES.dusk.sun.color);
  assert.deepEqual(FX_LOOK.grade, TIMES.dusk.grade);
  // the dusk sun is lower than the morning's (longer shadows)
  const up = (o) => o[1] / Math.hypot(...o);
  assert.ok(up(TIMES.dusk.sun.offset) < up(JSON.parse(before).offset) && up(JSON.parse(before).offset) < up(TIMES.morning.sun.offset));
  assert.equal(applyTimeOfDay('random', () => 0.5), 'morning');
});
