// The performance budget (docs/PERF_BUDGET.md): what a match may cost on a mid-range phone on its own profile
// (Balanced), with a full battle royale (20 players). Smoothness first: the frame rate's floor matters more than
// its average, and the graphics give way (PerformanceManager) before the frame rate does.
// The device test (?bench) checks its report against these and says which are over.
export const PERF_BUDGET = {
  fps: 60, // the target (16.7 ms a frame)
  low1: 30, // the 1% low (fps): the slowest frames still at 30 or better
  over33: 0.05, // at most this share of frames over 33 ms
  hitches: 2, // frames over 100 ms (a visible stall) in the whole test
  calls: 250, // draw calls in the busiest frame
  tris: 750e3, // triangles in the busiest frame
  heapMB: 300, // JavaScript memory
  playable: 12, // seconds from opening the page to playable (on Wi-Fi)
  logicMs: 5, // the game's own work in a frame (not drawing), on the phone
};

// The report's numbers against the budget: [{ key, label, value, limit, ok }] for each one measured.
export function checkBudget({ stats, peak, heap, load } = {}, B = PERF_BUDGET) {
  const rows = [];
  const add = (key, label, value, limit, ok) => { if (value !== null && value !== undefined && !Number.isNaN(value)) rows.push({ key, label, value, limit, ok: ok(value, limit) }); };
  const atMost = (v, l) => v <= l, atLeast = (v, l) => v >= l;
  add('fps', 'average fps', stats?.fps, B.fps * 0.95, atLeast); // (within 5% of the target counts)
  add('low1', '1% low fps', stats?.low1, B.low1, atLeast);
  add('over33', 'frames over 33 ms', stats?.over33, B.over33, atMost);
  add('hitches', 'stalls over 100 ms', stats?.hitches, B.hitches, atMost);
  add('calls', 'draw calls', peak?.calls, B.calls, atMost);
  add('tris', 'triangles', peak?.tris, B.tris, atMost);
  add('heapMB', 'JavaScript MB', heap ? heap / 1048576 : null, B.heapMB, atMost);
  add('playable', 'seconds to playable', load?.playable, B.playable, atMost);
  return rows;
}

// One line for the report: "Budget: all within" or what is over.
export function budgetLine(rows) {
  if (!rows.length) return '';
  const over = rows.filter((r) => !r.ok);
  const f = (r) => (r.key === 'over33' ? `${(r.value * 100).toFixed(1)}% (≤ ${r.limit * 100}%)` : `${+r.value.toFixed(r.value < 100 ? 1 : 0)} (${/fps/.test(r.key) ? '≥' : '≤'} ${+r.limit.toFixed(1)})`);
  return over.length ? `Budget: over on ${over.map((r) => `${r.label} ${f(r)}`).join('; ')}` : `Budget: all ${rows.length} within`;
}
