import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBudget, budgetLine, PERF_BUDGET } from '../src/perf/budget.js';

test('the budget check says what is over, and nothing for numbers not measured', () => {
  const good = checkBudget({ stats: { fps: 59, low1: 41, over33: 0.01, hitches: 0 }, peak: { calls: 230, tris: 680e3 }, heap: 250 * 1048576, load: { playable: 9.5 } });
  assert.equal(good.length, 8);
  assert.ok(good.every((r) => r.ok));
  assert.equal(budgetLine(good), 'Budget: all 8 within');
  const bad = checkBudget({ stats: { fps: 40, low1: 22, over33: 0.12, hitches: 5 }, peak: { calls: 320, tris: 680e3 } });
  assert.deepEqual(bad.filter((r) => !r.ok).map((r) => r.key), ['fps', 'low1', 'over33', 'hitches', 'calls']);
  assert.match(budgetLine(bad), /^Budget: over on average fps 40/);
  assert.match(budgetLine(bad), /frames over 33 ms 12\.0% \(≤ 5%\)/);
  assert.equal(checkBudget({}).length, 0);
  assert.ok(PERF_BUDGET.fps === 60 && PERF_BUDGET.low1 === 30);
});
