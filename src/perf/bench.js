// The device test (open the game with ?bench in the address): the same run on every phone, so results can be
// compared. After loading it waits for a tap on Start, then plays by itself for about 75 s:
//  - you run 60 m straight ahead from where you start, firing a burst every few seconds;
//  - at the end you stand and look all the way round;
//  - and you run back;
//  with three enemy soldiers in the game (you can't be killed during the test). The PerformanceManager
// works as it always does (the resolution and quality settle where the frames are smooth), so the report
// shows both how smooth it was and what it took to get there.
// At the end a report shows: the device (browser, GPU, cores, memory, screen), the graphics profile, how long
// loading took, the frame rate (average and the worst 1% and 5% of frames), how many frames were slow,
// where the resolution and quality ended up, draw calls and triangles. "Copy report" puts it on the
// clipboard, to paste into a message. Nothing is sent anywhere.
//
import { checkBudget, budgetLine } from './budget.js';

// Everything about the run that isn't measuring is in the pure functions below, tested in tests/bench.test.mjs.

// The route: points ahead of where you start (BENCH_ROUTE in main.js), then a look round, then back.
export const BENCH = { lookTime: 8, maxTime: 110, burstEvery: 6, burstLength: 1.2, reach: 3, bots: 3 };

// Frame times (ms) -> the numbers in the report.
export function frameStats(ms) {
  const n = ms.length;
  if (!n) return null;
  const sorted = Float64Array.from(ms).sort();
  const total = ms.reduce((a, b) => a + b, 0);
  // "1% low": the frame rate of the slowest 1% of frames (their average), as benchmarks usually give it.
  const low = (q) => { const k = Math.max(1, Math.floor(n * q)); let s = 0; for (let i = n - k; i < n; i++) s += sorted[i]; return 1000 / (s / k); };
  return {
    frames: n,
    seconds: total / 1000,
    fps: 1000 / (total / n),
    avgMs: total / n,
    median: sorted[Math.floor(n / 2)],
    low1: low(0.01),
    low5: low(0.05),
    over33: ms.filter((t) => t > 33.4).length / n, // (frames that missed 30 fps)
    hitches: ms.filter((t) => t > 100).length, // (a visible stall)
    worst: sorted[n - 1],
  };
}

// Where the run is and what to do now. route: [[x, z], ...]; s: { phase, i, t, lookFrom } (kept between
// frames); pos: { x, z }; dt. Returns { phase, yaw (camera yaw: it looks along -sin, -cos), move (0..1),
// fire, done }. The camera yaw that faces (dx, dz) is atan2(-dx, -dz).
export function benchStep(route, s, pos, dt) {
  s.t += dt;
  const out = { phase: s.phase, yaw: null, move: 0, fire: false, done: false };
  if (s.t > BENCH.maxTime) { out.done = true; return out; }
  if (s.phase === 'look') {
    s.lookT = (s.lookT ?? 0) + dt;
    out.yaw = s.lookFrom + (s.lookT / BENCH.lookTime) * Math.PI * 2;
    if (s.lookT >= BENCH.lookTime) { s.phase = 'back'; s.i = route.length - 2; }
    return out;
  }
  // Running: on to the next point of the route (north), or back the way it came (south).
  const back = s.phase === 'back';
  let [x, z] = route[s.i];
  if (Math.hypot(x - pos.x, z - pos.z) < BENCH.reach) {
    s.i += back ? -1 : 1;
    if (!back && s.i >= route.length) { s.phase = 'look'; s.lookFrom = s.lastYaw ?? 0; s.lookT = 0; return benchStep(route, s, pos, 0); }
    if (back && s.i < 0) { out.done = true; return out; }
    [x, z] = route[s.i];
  }
  out.yaw = s.lastYaw = Math.atan2(-(x - pos.x), -(z - pos.z));
  out.move = 1;
  out.fire = s.t % BENCH.burstEvery < BENCH.burstLength;
  out.phase = s.phase;
  return out;
}

// The device, as far as the browser tells it.
export function deviceInfo(renderer) {
  const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return {
    browser: navigator.userAgent,
    gpu,
    cores: navigator.hardwareConcurrency ?? '?',
    memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB (as the browser rounds it)` : 'not given (Safari and Firefox don’t say)',
    screen: `${innerWidth}x${innerHeight} css px, pixel ratio ${devicePixelRatio}`,
    touch: navigator.maxTouchPoints > 0,
  };
}

// The report's text.
export function benchReport({ device, profile, bots, load, stats, perf, peak, heap, build, phases }) {
  const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '?' : v.toFixed(d));
  const s = stats;
  return [
    `D Battle Ground device test${build ? ` (${build})` : ''}`,
    `Device: ${device.browser}`,
    `GPU: ${device.gpu}; ${device.cores} cores; memory ${device.memory}; touch ${device.touch ? 'yes' : 'no'}`,
    `Screen: ${device.screen}`,
    `Graphics: ${profile}; enemy soldiers in the test: ${bots}`,
    `Loading: playable after ${f(load.playable)} s; whole map after ${f(load.world)} s; bots' map ready after ${f(load.nav)} s`,
    s ? `Frames: ${s.frames} in ${f(s.seconds)} s; average ${f(s.fps, 0)} fps (${f(s.avgMs)} ms, median ${f(s.median)} ms); 1% low ${f(s.low1, 0)} fps; 5% low ${f(s.low5, 0)} fps` : 'Frames: none recorded',
    s ? `Slow frames: ${f(s.over33 * 100)}% over 33 ms; ${s.hitches} over 100 ms; worst ${f(s.worst, 0)} ms` : '',
    phases ? `By part: ${phases.map((p) => `${p.name} ${f(p.fps, 0)} fps (1% low ${f(p.low1, 0)})`).join('; ')}` : '',
    `Ended at: resolution ${f(perf.dpr, 3)}x, quality ${perf.level}/${perf.maxLevel}; target ${f(1000 / perf.target, 0)} fps`,
    `Changes: ${perf.log.length ? perf.log.join(', ') : 'none'}`,
    `Busiest frame: ${peak.calls} draw calls, ${f(peak.tris / 1000, 0)}k triangles`,
    heap ? `JavaScript memory: ${f(heap / 1048576, 0)} MB` : '',
    budgetLine(checkBudget({ stats, peak, heap, load })), // (perf/budget.js)
  ].filter(Boolean).join('\n');
}
